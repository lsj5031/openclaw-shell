// App state and gateway orchestration. Signals only; the UI reads them.

import { signal } from "nsh";
import { Profile } from "openclaw-shell/native";
import {
  OPERATOR_SCOPES,
  TIER_A,
  TIER_B,
  type Credential,
  type GatewayProfile,
  type Role,
} from "./gateway/protocol";
import { dispatchInvoke, type InvokeEvent } from "./gateway/node";
import { GatewaySocket, type SocketState } from "./gateway/socket";
import { applyChatEvent, commitMessage, historyMessages, upsert, type Message } from "./model/timeline";

export interface SessionSummary {
  key: string;
  name: string;
  updatedAt: number;
  isMain: boolean;
  hasActiveRun: boolean;
  unread: number;
}

interface Config {
  version: 1;
  gatewayId: string | null;
  allowPlaintext: string[];
  tokens: Record<string, Partial<Record<Role, string>>>;
  showThinking: boolean;
  showTools: boolean;
  nodeEnabled: boolean;
  tierB: boolean;
  allowAllCommands: boolean;
  startHidden: boolean;
  allowlist: Array<{ executable: string; args: string[] }>;
  activeSession: string | null;
}

const DEFAULT_CONFIG: Config = {
  version: 1,
  gatewayId: null,
  allowPlaintext: [],
  tokens: {},
  showThinking: false,
  showTools: true,
  nodeEnabled: true,
  tierB: false,
  allowAllCommands: false,
  startHidden: false,
  allowlist: [],
  activeSession: null,
};

export const profile = signal<GatewayProfile | null>(null);
export const config = signal<Config>(DEFAULT_CONFIG);
export const operatorState = signal<SocketState>("idle");
export const nodeState = signal<SocketState>("idle");
export const operatorDetail = signal("");
export const nodeDetail = signal("");
export const sessions = signal<SessionSummary[]>([]);
export const activeKey = signal("");
export const timeline = signal<Message[]>([]);
export const loadingHistory = signal(false);
export const banner = signal<string | null>(null);

let operator: GatewaySocket | null = null;
let node: GatewaySocket | null = null;
let started = false;
let nodeWatch: ReturnType<typeof setInterval> | null = null;
let sessionsTimer: ReturnType<typeof setTimeout> | null = null;

/** `sessions.changed` arrives in bursts; coalesce it. */
function scheduleRefresh(): void {
  if (sessionsTimer) return;
  sessionsTimer = setTimeout(() => {
    sessionsTimer = null;
    void refreshSessions();
  }, 400);
}

function loadConfig(): Config {
  try {
    const raw = Profile.readState();
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<Config>;
    const allowlist = Array.isArray(parsed.allowlist) ? parsed.allowlist.filter(entry =>
      entry && typeof entry.executable === "string" && Array.isArray(entry.args) &&
      entry.args.every(arg => typeof arg === "string")) : [];
    const next = { ...DEFAULT_CONFIG, ...parsed, tokens: parsed.tokens ?? {}, allowlist,
      nodeEnabled: parsed.nodeEnabled === undefined || parsed.nodeEnabled === true,
      tierB: parsed.tierB === true && allowlist.length > 0,
      allowAllCommands: parsed.allowAllCommands === true };
    return next;
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function log(line: string): void {
  try {
    Profile.log(line);
  } catch {
    /* logging is best effort */
  }
}

function saveConfig(next: Config): boolean {
  try {
    Profile.writeState(JSON.stringify(next, null, 2));
    config.set(next);
    return true;
  } catch (error) {
    banner.set(`Settings could not be saved: ${String(error)}. Check the state folder before restarting.`);
    return false;
  }
}

export function patchConfig(patch: Partial<Config>): boolean {
  const current = config();
  const next = { ...current, ...patch };
  if (next.tierB && next.allowlist.length === 0) {
    if (patch.tierB === true) {
      banner.set("Approve an executable and its arguments before enabling Tier B.");
      return false;
    }
    next.tierB = false;
  }
  const saved = saveConfig(next);
  if (!saved) {
    const retained = current.allowlist.filter(existing => next.allowlist.some(entry =>
      entry.executable === existing.executable && JSON.stringify(entry.args) === JSON.stringify(existing.args)));
    config.set({ ...current, nodeEnabled: current.nodeEnabled && next.nodeEnabled,
      tierB: current.tierB && next.tierB, allowAllCommands: current.allowAllCommands && next.allowAllCommands,
      allowlist: retained });
  }
  if (started && (patch.tierB !== undefined || patch.allowAllCommands !== undefined || patch.allowlist !== undefined)) refreshNode();
  return saved;
}

function credentialsFor(p: GatewayProfile, role: Role): Credential[] {
  const list: Credential[] = [];
  const saved = config().tokens[p.gatewayId]?.[role];
  if (saved) list.push({ value: saved, field: "deviceToken", source: "state" });
  const profileToken = role === "operator" ? p.operatorToken : p.nodeToken;
  if (profileToken) list.push({ value: profileToken, field: "deviceToken", source: "profile" });
  if (p.sharedGatewayToken) list.push({ value: p.sharedGatewayToken, field: "token", source: "shared" });
  return list;
}

function rememberToken(gatewayId: string, role: Role): (token: string) => void {
  return (token: string) => {
    const current = config();
    if (current.tokens[gatewayId]?.[role] === token) return;
    saveConfig({
      ...current,
      tokens: {
        ...current.tokens,
        [gatewayId]: { ...current.tokens[gatewayId], [role]: token },
      },
    });
  };
}

export function configure(): string | null {
  const loaded = loadConfig();
  config.set(loaded);
  try {
    const p = JSON.parse(Profile.load()) as GatewayProfile;
    profile.set(p);
    log(`profile loaded · gateway=${p.gatewayId} · host=${(p.gatewayUrl ?? "").replace(/\/\/[^/]*@/, "//")} · device=${p.deviceId.slice(0, 12)}`);
    if (!p.gatewayUrl) return "The profile has no gateway URL.";
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export function start(): void {
  if (started) return;
  const problem = configure();
  if (problem) {
    banner.set(problem);
    log(`configure failed · ${problem}`);
    return;
  }
  const p = profile();
  if (!p?.gatewayUrl) return;
  started = true;

  operator = new GatewaySocket(
    "operator",
    p.gatewayUrl,
    credentialsFor(p, "operator"),
    p,
    {
      onState: (state, detail) => {
        operatorState.set(state);
        operatorDetail.set(detail ?? "");
        log(`operator ${state}${detail ? ` · ${detail}` : ""}`);
      },
      onHello: (hello) => {
        log(`operator hello-ok · server=${(hello as any)?.server?.version ?? "?"} · protocol=${(hello as any)?.protocol ?? "?"}`);
        banner.set(null);
        void operator?.request("sessions.subscribe", {}).catch((error) => log(String(error)));
        if (activeKey()) void openSession(activeKey());
        void refreshSessions();
      },
      onEvent: onOperatorEvent,
      onIssuedToken: rememberToken(p.gatewayId, "operator"),
      onLog: log,
    },
    config().allowPlaintext,
  );
  operator.start();
  void maybeStartNode();
  nodeWatch = setInterval(() => void maybeStartNode(), 5000);
}

export function stop(): void {
  started = false;
  operator?.stop();
  node?.stop();
  operator = null;
  node = null;
  if (sessionsTimer) clearTimeout(sessionsTimer);
  sessionsTimer = null;
  if (nodeWatch) clearInterval(nodeWatch);
  nodeWatch = null;
  Profile.releaseNodeLock();
}

type TimelineUpdate = (list: Message[]) => Message[];
let replay: TimelineUpdate[] | null = null;
let historyVersion = 0;
let listVersion = 0;
let sessionLimit = 100;
const older = signal<{ cursor: string } | { offset: number } | null>(null);
export const moreSessions = signal(false);
export const creatingSession = signal(false);
export const drafts = signal<Record<string, string>>({});
export const sending = signal<Record<string, boolean>>({});
export const sendErrors = signal<Record<string, string>>({});
interface ChatApproval {
  id: string;
  key: string;
  details: string;
  expiresAt: number;
  allowOnce: boolean;
}
export const chatApprovals = signal<ChatApproval[]>([]);
const retries = new Map<string, { body: string; id: string }>();
export const hasOlderHistory = () => older() !== null;

export function editDraft(text: string): void {
  const key = activeKey();
  drafts.update((values) => ({ ...values, [key]: text }));
}

function updateConversation(key: string, change: TimelineUpdate): void {
  if (!key || activeKey() !== key) return;
  replay?.push(change);
  timeline.update(change);
}

function onOperatorEvent(event: string, payload: any): void {
  const key = payload?.sessionKey ?? payload?.key;
  if (event === "exec.approval.resolved") {
    chatApprovals.update((items) => items.filter((item) => item.id !== payload?.id));
    return;
  }
  if (event === "exec.approval.requested") {
    const request = payload?.request;
    if (!request?.sessionKey || typeof request.command !== "string" || typeof payload.id !== "string") return;
    const expiresAt = Number(payload.expiresAtMs);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return;
    const args = request.systemRunPlan?.argv ?? request.commandArgv;
    const approval: ChatApproval = {
      id: payload.id, key: request.sessionKey, expiresAt,
      details: [request.command, args && JSON.stringify(args), request.cwd, request.host, request.nodeId,
        request.warningText, request.scope && JSON.stringify(request.scope)].filter(Boolean).join("\n"),
      allowOnce: !request.unavailableDecisions?.includes("allow-once") &&
        (!request.allowedDecisions || request.allowedDecisions.includes("allow-once")),
    };
    chatApprovals.update((items) => [...items.filter((item) => item.id !== approval.id), approval]);
    setTimeout(() => chatApprovals.update((items) => items.filter((item) => item !== approval)), expiresAt - Date.now());
    return;
  }
  if (event === "chat" || event === "session.message") {
    const opts = { showThinking: config().showThinking };
    updateConversation(key, (list) => event === "chat" ? applyChatEvent(list, payload, opts) : commitMessage(list, payload, opts));
    return;
  }
  if (event === "sessions.changed" || event === "session.created" || event === "session.deleted") {
    if (key === activeKey() && (event === "session.deleted" || payload?.reason === "delete")) void openSession("");
    scheduleRefresh();
  }
}

export async function decideChatApproval(id: string, decision: "allow-once" | "deny"): Promise<void> {
  const item = chatApprovals().find((approval) => approval.id === id && approval.key === activeKey());
  if (!operator || operatorState() !== "ready" || !item || item.expiresAt <= Date.now()) return;
  if (decision === "allow-once" && !item.allowOnce) return;
  try {
    await operator.request("exec.approval.resolve", { id, decision });
    chatApprovals.update((items) => items.filter((approval) => approval !== item));
  } catch (error) {
    banner.set(String(error));
  }
}

export async function refreshSessions(): Promise<void> {
  if (!operator || operatorState() !== "ready") return;
  const version = ++listVersion;
  try {
    const page = await operator.request("sessions.list", { limit: sessionLimit });
    if (version !== listVersion) return;
    const rows: SessionSummary[] = (page?.sessions ?? []).map((row: any) => ({
      key: String(row.key ?? ""),
      name: String(row.displayName ?? row.label ?? row.key ?? "Session"),
      updatedAt: Number(row.updatedAt ?? row.lastActivityAt ?? 0),
      isMain: row.isMain === true,
      hasActiveRun: row.hasActiveRun === true,
      unread: Number(row.unread ?? 0),
    }));
    sessions.set(rows);
    moreSessions.set(rows.length < Number(page?.totalCount ?? rows.length));
    log(`sessions.list · ${rows.length} sessions`);
    // Never navigate away from what the user is reading: choose once, then
    // only refresh the list.
    const current = activeKey();
    const saved = config().activeSession;
    if (current && (rows.some((row) => row.key === current) || moreSessions())) return;
    const chosen =
      (saved && rows.some((row) => row.key === saved) ? saved : null) ??
      rows.find((row) => row.isMain)?.key ??
      rows[0]?.key ??
      "";
    if (chosen !== current) await openSession(chosen);
  } catch (error) {
    if (version === listVersion) banner.set(String(error));
  }
}

export function loadMoreSessions(): void {
  sessionLimit += 100;
  void refreshSessions();
}

export async function newSession(): Promise<void> {
  if (!operator || operatorState() !== "ready" || creatingSession()) return;
  creatingSession.set(true);
  const previous = activeKey();
  try {
    const result = await operator.request("sessions.create", {});
    if (!result?.key) throw new Error("Gateway did not return a session key");
    ++listVersion;
    if (activeKey() === previous) {
      if (!previous && drafts()[""]) {
        drafts.update((values) => ({ ...values, "": "", [result.key]: values[""] }));
      }
      await openSession(result.key);
    }
    await refreshSessions();
  } catch (error) {
    banner.set(String(error));
  } finally {
    creatingSession.set(false);
  }
}

export async function deleteSession(key: string): Promise<void> {
  if (!key || activeKey() !== key || operatorState() !== "ready" || !operator) return;
  try {
    await operator.request("sessions.delete", { key });
    if (activeKey() === key) await openSession("");
    await refreshSessions();
  } catch (error) {
    banner.set(String(error));
  }
}

export async function openSession(key: string): Promise<void> {
  const previous = activeKey();
  if (previous && previous !== key) {
    void operator?.request("sessions.messages.unsubscribe", { key: previous }).catch((error) => log(String(error)));
  }
  ++historyVersion;
  replay = null;
  activeKey.set(key);
  patchConfig({ activeSession: key });
  if (previous !== key) timeline.set([]);
  older.set(null);
  loadingHistory.set(false);
  if (!key || !operator) return;
  void operator.request("sessions.messages.subscribe", { key }).catch((error) => log(String(error)));
  await loadHistory(false);
}

export async function loadHistory(earlier: boolean): Promise<void> {
  const key = activeKey();
  const selector = earlier ? older() : {};
  if (!operator || !key || !selector || (earlier && loadingHistory())) return;
  const version = ++historyVersion;
  const pending: TimelineUpdate[] = [];
  if (!earlier) replay = pending;
  loadingHistory.set(true);
  try {
    const page = await operator.request("chat.history", { sessionKey: key, ...selector });
    if (version !== historyVersion || (page.sessionKey && page.sessionKey !== key)) return;
    const reduced = historyMessages(page, { showThinking: config().showThinking, historical: true });
    const offset = "offset" in selector ? Number(selector.offset) : 0;
    const nextOffset = page.nextOffset ?? (page.hasMore && Array.isArray(page.messages) ? offset + page.messages.length : null);
    older.set(typeof page.olderCursor === "string" && page.olderCursor !== ("cursor" in selector ? selector.cursor : null)
      ? { cursor: page.olderCursor }
      : Number.isInteger(nextOffset) && nextOffset > offset ? { offset: nextOffset } : null);
    let merged = reduced;
    if (earlier) merged = timeline().reduce(upsert, reduced);
    else {
      if (page.inFlightRun) merged = applyChatEvent(merged, { ...page.inFlightRun, state: "delta" }, { showThinking: config().showThinking });
      merged = pending.reduce((list, update) => update(list), merged);
    }
    timeline.set(merged);
    log(`chat.history · ${reduced.length} rendered · ${(page as any)?.totalMessages ?? "?"} total · ${key}`);
  } catch (error) {
    if (version === historyVersion) banner.set(String(error));
  } finally {
    if (version === historyVersion) {
      replay = null;
      loadingHistory.set(false);
    }
  }
}

export async function send(text: string): Promise<boolean> {
  const body = text.trim();
  const key = activeKey();
  if (!body || !key || !operator || operatorState() !== "ready" || sending()[key]) return false;
  const retry = retries.get(key);
  const idempotencyKey = retry?.body === body ? retry.id : crypto.randomUUID();
  retries.set(key, { body, id: idempotencyKey });
  sending.update((values) => ({ ...values, [key]: true }));
  sendErrors.update((values) => ({ ...values, [key]: "" }));
  const ts = Date.now();
  const known = new Set(timeline().map((message) => message.id));
  try {
    await operator.request("chat.send", { sessionKey: key, message: body, idempotencyKey });
    retries.delete(key);
    if (drafts()[key] === text) drafts.update((values) => ({ ...values, [key]: "" }));
    updateConversation(key, (list) => {
      if (list.some((message) => message.role === "user" && !known.has(message.id) &&
        message.blocks.some((block) => block.kind === "text" && block.text === body))) return list;
      const local: Message = { id: `local-${idempotencyKey}`, role: "user", runId: idempotencyKey,
        transient: true, blocks: [{ kind: "text", text: body }], ts };
      const reply = list.findIndex((message) => message.role === "assistant" && message.runId === idempotencyKey);
      return reply < 0 ? [...list, local] : [...list.slice(0, reply), local, ...list.slice(reply)];
    });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    sendErrors.update((values) => ({ ...values, [key]: message }));
    log(`send failed · ${message}`);
    return false;
  } finally {
    sending.update((values) => ({ ...values, [key]: false }));
  }
}

export async function abort(): Promise<void> {
  if (!operator || operatorState() !== "ready" || !activeKey()) return;
  try {
    await operator.request("chat.abort", { sessionKey: activeKey() });
  } catch (error) {
    banner.set(error instanceof Error ? error.message : String(error));
  }
}

export function acceptPlaintext(host: string): void {
  const next = Array.from(new Set([...config().allowPlaintext, host]));
  if (!patchConfig({ allowPlaintext: next })) return;
  banner.set(null);
  stop();
  start();
}

async function maybeStartNode(force = false): Promise<void> {
  const p = profile();
  if (!started || !p?.gatewayUrl || !config().nodeEnabled) return;
  if (Profile.oldAppRunning()) {
    node?.stop();
    node = null;
    nodeState.set("idle");
    nodeDetail.set("The installed OpenClaw tray app is running; node yielded to it.");
    Profile.releaseNodeLock();
    return;
  }
  // A deterministic failure (no consent, bad transport) must not spawn a
  // socket every poll; the user's action restarts the app.
  if (!force && node) return;
  const enabled = p.settings?.EnableNodeMode !== false;
  if (!enabled) {
    nodeState.set("idle");
    nodeDetail.set("Node mode is off in the profile.");
    return;
  }
  const lockName = `Local\\OpenClawShell-${p.gatewayId}-${p.deviceId}`;
  if (!Profile.acquireNodeLock(lockName)) {
    nodeState.set("error");
    nodeDetail.set("Another OpenClaw Shell owns this node.");
    return;
  }
  const commands = config().allowAllCommands || config().tierB ? [...TIER_A, ...TIER_B] : [...TIER_A];
  node?.stop();
  node = new GatewaySocket(
    "node",
    p.gatewayUrl,
    credentialsFor(p, "node"),
    p,
    {
      onState: (state, detail) => {
        nodeState.set(state);
        nodeDetail.set(detail ?? "");
        log(`node ${state}${detail ? ` · ${detail}` : ""}`);
      },
      onHello: () => {
        nodeDetail.set(`registered · ${commands.length} commands`);
        log(`node registered · ${commands.length} commands`);
      },
      onEvent: (event, payload, socket) => {
        if (event === "node.invoke.request") {
          const invoke = payload as InvokeEvent;
          log(`node invoke · ${invoke?.command ?? "?"}`);
          void dispatchInvoke(socket, invoke, {
            tierB: config().tierB,
            allowlist: config().allowlist,
            allowAllCommands: config().allowAllCommands,
          });
        }
      },
      onIssuedToken: rememberToken(p.gatewayId, "node"),
      onLog: log,
    },
    config().allowPlaintext,
    commands,
    ["device", "system"],
  );
  node.start();
}

function refreshNode(): void {
  node?.stop();
  node = null;
  void maybeStartNode(true);
}

export function restartNode(): void {
  if (!config().nodeEnabled && !patchConfig({ nodeEnabled: true })) return;
  refreshNode();
}

export function nodeIsReady(): boolean {
  return nodeState() === "ready";
}

export function turnOffNode(): void {
  patchConfig({ nodeEnabled: false });
  node?.stop();
  node = null;
  nodeState.set("idle");
  nodeDetail.set("Node off");
  Profile.releaseNodeLock();
}

export function operatorReady(): boolean {
  return operatorState() === "ready";
}

export function operatorScopes(): readonly string[] {
  return OPERATOR_SCOPES;
}
