// App state and gateway orchestration. Signals only; the UI reads them.

import { openUrl, signal } from "nsh";
import { Buffer } from "buffer";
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
import { gatewayHost, gatewayUrlProblem, needsPlaintextConsent, normalizeGatewayUrl } from "./gateway/setup";
import { GatewaySocket, type EventContext, type SocketHooks, type SocketState } from "./gateway/socket";
import { parseChatApproval, parseChatApprovalSnapshot, type ChatApprovalDecision, type ChatApprovalRequest } from "./gateway/chat-approval";
import { activeSnapshot, chatCapabilities, chatPngLimit, confirmedAbort, consumedUser, isAbortNoOp, isChatPng, prepareSend, sendCustody, validateChatImage, type ChatAttachment } from "./gateway/chat-protocol";
import { blocksSend, recordRun, reserveDelivery, retentionMs, settleDelivery, stopTarget, type Delivery, type RunFact } from "./model/chat-delivery";
import { hasBoundedJpegFrame, type HistoryImageMime } from "./model/history-image";
import { applyChatEvent, chatMessageId, commitMessage, historyMessages, isInboundMediaReference, prependHistoryPage, type Message } from "./model/timeline";

export interface SessionSummary {
  key: string;
  name: string;
  updatedAt: number;
  isMain: boolean;
  hasActiveRun: boolean;
  unread: number;
  pinned?: boolean;
  archived?: boolean;
  status?: string;
  markedUnreadAt?: number | null;
  /** The session incarnation: a reset gives it a new id and a new first message. */
  sessionId?: string;
  /** The newest message, fetched in a small `sessions.preview` batch for the visible rows. */
  preview?: string;
  /** The first message, fetched lazily for visible Recent rows. */
  firstMessage?: string;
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
/** The setup screen is showing: no profile yet, or the user chose to change it. */
export const setupOpen = signal(false);
export const setupBusy = signal(false);
export const setupDetail = signal("");

let operator: GatewaySocket | null = null;
let node: GatewaySocket | null = null;
let started = false;
let nodeWatch: ReturnType<typeof setInterval> | null = null;
let sessionsTimer: ReturnType<typeof setTimeout> | null = null;
let cancelSetup: (() => void) | null = null;
let gatewayVersion = 0;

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
    if (!p.gatewayUrl) throw new Error("The profile has no gateway URL.");
    profile.set(p);
    setupOpen.set(false);
    log(`profile loaded · gateway=${p.gatewayId} · host=${p.gatewayUrl.replace(/\/\/[^/]*@/, "//")} · device=${p.deviceId.slice(0, 12)}`);
    return null;
  } catch (error) {
    profile.set(null);
    setupOpen.set(true);
    return error instanceof Error ? error.message : String(error);
  }
}

/** Leave the chat for setup, stopping both sockets first. */
export function openSetup(): void {
  setupOpen.set(true);
  cancelSetup?.();
  stopConnections(true);
  banner.set(null);
}

/**
 * Forget the gateway this shell saved in `state\gateway.json` and return to
 * setup. The device key stays; a companion profile, if any, is available
 * through setup's retry.
 */
export function forgetGateway(): void {
  const p = profile();
  try {
    Profile.clearGateway();
  } catch (error) {
    banner.set(error instanceof Error ? error.message : String(error));
    return;
  }
  stop();
  if (p?.gatewayId.startsWith("shell-")) {
    const current = config();
    const tokens = { ...current.tokens };
    delete tokens[p.gatewayId];
    const saved = saveConfig({
      ...current,
      gatewayId: current.gatewayId === p.gatewayId ? null : current.gatewayId,
      activeSession: current.gatewayId === p.gatewayId ? null : current.activeSession,
      tokens,
    });
    profile.set(null);
    if (saved) banner.set(null);
  } else {
    profile.set(null);
    banner.set(null);
  }
  setupOpen.set(true);
  log(`gateway forgotten · ${p?.gatewayId ?? "none"}`);
}

/** Re-read the companion profile or a gateway this shell saved earlier. */
export function retryProfile(): void {
  const previous = setupOpen() ? profile() : null;
  cancelSetup?.();
  stopConnections(!!previous);
  banner.set(null);
  start(previous);
}

/** Try the shell identity and persist the candidate only after an operator hello. */
export async function connectGateway(input: {
  url: string;
  token: string;
  friendlyName?: string;
  allowPlaintext?: boolean;
}): Promise<string | null> {
  if (cancelSetup) return null;
  const url = normalizeGatewayUrl(input.url);
  const consentHost = input.allowPlaintext === true && needsPlaintextConsent(url) ? gatewayHost(url) : null;
  const candidateConsent = consentHost ? [consentHost] : [];
  const problem = gatewayUrlProblem(url, candidateConsent);
  if (problem) return problem;
  const token = input.token.trim();
  if (!token) return "Enter the gateway token.";
  const friendlyName = input.friendlyName?.trim() ?? "";
  let candidate: GatewayProfile;
  try {
    candidate = JSON.parse(Profile.previewGateway(url, token, friendlyName)) as GatewayProfile;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return new Promise((resolve) => {
    let issuedToken: string | undefined;
    let timeout: ReturnType<typeof setTimeout>;
    const cancel = () => finish(null);
    const finish = (problem: string | null, keepSocket = false) => {
      cancelSetup = null;
      clearTimeout(timeout);
      if (!keepSocket) socket.stop();
      setupBusy.set(false);
      setupDetail.set("");
      resolve(problem);
    };
    const socket = createOperator(candidate, url, candidateConsent, {
      token,
      sign: (payload) => Profile.signShell(payload),
      onState: (state, detail) => {
        if (cancelSetup !== cancel) return;
        if (state === "error") {
          finish(detail ?? "The gateway rejected the connection.");
        } else if (state === "waiting-approval") {
          clearTimeout(timeout);
          setupDetail.set(detail ?? "Approve this device in the gateway to continue.");
        } else if (state === "connecting" || state === "reconnecting") {
          setupDetail.set(detail ? `Connecting to the gateway… ${detail}` : "Connecting to the gateway…");
        }
      },
      onIssuedToken: (token) => { issuedToken = token; },
      onHello: (hello) => {
        if (cancelSetup !== cancel) return;
        const current = config();
        const newConsent = consentHost !== null && !current.allowPlaintext.includes(consentHost);
        const allowedPlaintext = newConsent ? [...current.allowPlaintext, consentHost] : current.allowPlaintext;
        if (newConsent && !saveConfig({ ...current, allowPlaintext: allowedPlaintext })) {
          finish("Could not save the plaintext consent.");
          return;
        }
        let saved: GatewayProfile;
        try {
          saved = JSON.parse(Profile.saveGateway(url, token, friendlyName)) as GatewayProfile;
        } catch (error) {
          if (newConsent && !saveConfig(current)) config.set(current);
          finish(error instanceof Error ? error.message : String(error));
          return;
        }
        stopConnections();
        banner.set(null);
        const tokens = issuedToken ? {
          ...current.tokens,
          [saved.gatewayId]: { ...current.tokens[saved.gatewayId], operator: issuedToken },
        } : current.tokens;
        const next = {
          ...current,
          gatewayId: saved.gatewayId,
          activeSession: null,
          allowPlaintext: allowedPlaintext,
          tokens,
        };
        if (!saveConfig(next)) config.set(next);
        profile.set(saved);
        operator = socket;
        operatorState.set("ready");
        startNodeWatch();
        setupOpen.set(false);
        finish(null, true);
        operatorHello(socket, hello);
      },
    });
    cancelSetup = cancel;
    timeout = setTimeout(() => finish("Could not reach the gateway. Check the address and try again."), 30_000);
    setupOpen.set(true);
    banner.set(null);
    setupBusy.set(true);
    setupDetail.set("Connecting to the gateway…");
    socket.start();
  });
}

function operatorHello(socket: GatewaySocket, hello: Record<string, unknown>): void {
  const next = chatCapabilities(hello, scriptedOperator === socket);
  if (next.recoveryOwner) {
    if (draftOwner && next.recoveryOwner !== draftOwner) {
      ++viewGeneration;
      composerDrafts.set({});
      sendErrors.set({});
    }
    draftOwner = next.recoveryOwner;
  }
  if (!next.recoveryOwner || next.recoveryOwner !== lastRecoveryOwner) {
    for (const session of chatSessions.values()) {
      if (session.owner && session.owner !== next.recoveryOwner && session.delivery) {
        setDelivery(session, { ...session.delivery, phase: "unconfirmed", params: undefined });
        session.owner = null;
      }
      if (next.recoveryOwner !== lastRecoveryOwner) session.physicalId = undefined;
      session.physicalEpoch = null;
      session.verifiedView = undefined;
      session.runs.clear();
      session.overflow = false;
      session.stop = undefined;
    }
    timeline.set([]);
  }
  if (next.recoveryOwner !== lastRecoveryOwner) notifyChat();
  lastRecoveryOwner = next.recoveryOwner;
  chatPolicy.set(next);
  if (next.approvalList) void reconcileChatApprovals(socket);
  else approvalLookup = undefined;
  log(`operator hello-ok · server=${(hello as any)?.server?.version ?? "?"} · protocol=${hello.protocol ?? "?"}`);
  void socket.request("sessions.subscribe", {}).catch((error) => log(String(error)));
  if (activeKey()) void subscribeToChat(socket, activeKey(), viewGeneration);
  void refreshSessions();
}

function createOperator(
  p: GatewayProfile,
  url: string,
  allowedPlaintext: string[],
  stage?: Pick<SocketHooks, "onState" | "onHello" | "onIssuedToken" | "sign"> & { token: string },
): GatewaySocket {
  const remember = rememberToken(p.gatewayId, "operator");
  const socket = new GatewaySocket(
    "operator",
    url,
    stage ? [{ value: stage.token, field: "token", source: "shared" }] : credentialsFor(p, "operator"),
    p,
    {
      onState: (state, detail) => {
        if (operator !== socket) return stage?.onState(state, detail);
        if (state !== "ready") {
          approvalLookup = undefined;
          chatPolicy.set(chatCapabilities(null));
          ++historyVersion;
          ++listVersion;
          pendingChatView = undefined;
          loadingHistory.set(false);
        }
        operatorState.set(state);
        operatorDetail.set(detail ?? "");
        log(`operator ${state}${detail ? ` · ${detail}` : ""}`);
      },
      onHello: (hello) => {
        if (operator !== socket) return stage?.onHello(hello);
        banner.set(null);
        operatorHello(socket, hello);
      },
      onEvent: (event, payload, source, context) => {
        if (operator === socket && (!context || source.epoch === context.epoch)) onOperatorEvent(event, payload, context);
      },
      onIssuedToken: (token) => {
        if (operator === socket) remember(token);
        else stage?.onIssuedToken(token);
      },
      onLog: log,
      sign: stage?.sign,
    },
    allowedPlaintext,
  );
  return socket;
}

export function start(previous: GatewayProfile | null = null): void {
  if (started) return;
  cancelSetup?.();
  const problem = configure();
  const p = profile();
  if (previous && (!p || previous.gatewayId !== p.gatewayId || previous.gatewayUrl !== p.gatewayUrl ||
    previous.deviceId !== p.deviceId)) composerDrafts.set({});
  if (problem) {
    banner.set(problem);
    log(`configure failed · ${problem}`);
    return;
  }
  if (!p?.gatewayUrl) return;
  operator = createOperator(p, p.gatewayUrl, config().allowPlaintext);
  operator.start();
  startNodeWatch();
}

export function startScriptedChat(
  p: GatewayProfile, sign: NonNullable<SocketHooks["sign"]>,
  sources?: { now: () => number; uuid: () => string },
): void {
  if (operator || p.gatewayUrl !== "ws://127.0.0.1:1") throw Error("Expected an isolated scripted chat.");
  profile.set(p);
  operator = createOperator(p, p.gatewayUrl, [], {
    sign, token: "scripted", onState() {}, onHello() {}, onIssuedToken() {},
  });
  scriptedOperator = operator;
  chatSources = sources ?? defaultChatSources;
  operator.start();
}

function startNodeWatch(): void {
  started = true;
  void maybeStartNode();
  nodeWatch = setInterval(() => void maybeStartNode(), 5000);
}

export function stop(): void {
  cancelSetup?.();
  stopConnections();
}

function stopConnections(keepDraftText = false): void {
  ++gatewayVersion;
  started = false;
  const oldOperator = operator;
  const oldNode = node;
  operator = null;
  scriptedOperator = null;
  node = null;
  oldOperator?.stop();
  oldNode?.stop();
  if (sessionsTimer) clearTimeout(sessionsTimer);
  sessionsTimer = null;
  if (nodeWatch) clearInterval(nodeWatch);
  nodeWatch = null;
  operatorState.set("idle");
  operatorDetail.set("");
  nodeState.set("idle");
  nodeDetail.set("");
  clearChat(keepDraftText);
  Profile.releaseNodeLock();
}

let historyVersion = 0;
let viewGeneration = 0;
let listVersion = 0;
let sessionLimit = 100;
const older = signal<{ cursor: string } | { offset: number } | null>(null);
export const moreSessions = signal(false);
export const sessionsLoaded = signal(false);
export const creatingSession = signal(false);
type DraftImage = ChatAttachment & { readonly id: string };
type ComposerDraft = { readonly text: string; readonly images: readonly DraftImage[]; readonly error: string };
const emptyDraft: ComposerDraft = { text: "", images: [], error: "" };
const composerDrafts = signal<Record<string, ComposerDraft>>({});
const composerImageBudget = 32 * 1024 * 1024;
function draftFor(key: string, values = composerDrafts()): ComposerDraft {
  return Object.hasOwn(values, key) ? values[key]! : emptyDraft;
}
export const composerDraft = () => draftFor(activeKey());
export const drafts = () => Object.fromEntries(Object.entries(composerDrafts()).map(([key, draft]) => [key, draft.text]));
export const sending = signal<Record<string, boolean>>({});
export const sendErrors = signal<Record<string, string>>({});
type ChatApproval = ChatApprovalRequest & { readonly epoch: number };
const pendingChatApprovals = signal<ChatApproval[]>([]);
const approvalSessionList = signal<{
  socket: GatewaySocket;
  epoch: number;
  identities: ReadonlyMap<string, string | undefined>;
} | null>(null);
const retiredApprovalSessions = new Map<string, Set<string>>();
let approvalExpiryTimer: ReturnType<typeof setTimeout> | undefined;
let approvalLookup: { changedIds: Set<string> } | undefined;

export function chatApprovals(): ChatApproval[] {
  const pending = pendingChatApprovals();
  chatChanged();
  return pending.filter((item) => item.sessionId === undefined ||
    item.sessionId === (chatSessions.get(item.key)?.physicalId ??
      sessions().find((row) => row.key === item.key)?.sessionId));
}

function acceptsChatApproval(item: ChatApprovalRequest): boolean {
  const retired = retiredApprovalSessions.get(item.key);
  return !retired || (item.sessionId !== undefined && !retired.has(item.sessionId));
}

function setChatApprovals(items: ChatApproval[]): void {
  if (approvalExpiryTimer !== undefined) clearTimeout(approvalExpiryTimer);
  const now = Date.now();
  const pending = items.filter((item) => item.expiresAt > now);
  const nextExpiry = pending.reduce((earliest, item) => Math.min(earliest, item.expiresAt), Infinity);
  approvalExpiryTimer = pending.length
    ? setTimeout(() => setChatApprovals(pendingChatApprovals()), Math.min(nextExpiry - now, 0x7fffffff))
    : undefined;
  pendingChatApprovals.set(pending);
}

export function isChatApprovalVerified(item: ChatApproval): boolean {
  const listed = approvalSessionList();
  chatChanged();
  return !setupOpen() && operatorState() === "ready" && item.expiresAt > Date.now() &&
    listed !== null && listed.socket === operator && listed.epoch === operator.epoch && item.epoch === listed.epoch &&
    item.sessionId !== undefined && item.sessionId === listed.identities.get(item.key) &&
    item.sessionId === chatSessions.get(item.key)?.physicalId &&
    !retiredApprovalSessions.get(item.key)?.has(item.sessionId);
}

export function canDecideChatApproval(item: ChatApproval, decision: ChatApprovalDecision): boolean {
  return isChatApprovalVerified(item) && item.decisions.includes(decision);
}

function removeChatApproval(id: string): void {
  approvalLookup?.changedIds.add(id);
  const current = pendingChatApprovals();
  if (current.some((item) => item.id === id)) setChatApprovals(current.filter((item) => item.id !== id));
}

async function reconcileChatApprovals(socket: GatewaySocket): Promise<void> {
  const epoch = socket.epoch;
  if (epoch === null || setupOpen()) return;
  const lookup = { changedIds: new Set<string>() };
  approvalLookup = lookup;
  const isCurrent = () => approvalLookup === lookup && operator === socket &&
    socket.epoch === epoch && operatorState() === "ready" && !setupOpen();
  try {
    const payload: unknown = await socket.request("exec.approval.list", {});
    if (!isCurrent()) return;
    const pending = parseChatApprovalSnapshot(payload);
    if (!pending) return;
    setChatApprovals([
      ...pendingChatApprovals().filter((item) => lookup.changedIds.has(item.id)),
      ...pending.filter((item) => !lookup.changedIds.has(item.id) && acceptsChatApproval(item))
        .map((item) => ({ ...item, epoch })),
    ]);
  } catch (error) {
    if (isCurrent()) log(`exec.approval.list failed · ${String(error)}`);
  } finally {
    if (approvalLookup === lookup) approvalLookup = undefined;
  }
}
let scriptedOperator: GatewaySocket | null = null;
let lastRecoveryOwner: string | null = null;
let draftOwner: string | null = null;
const chatPolicy = signal(chatCapabilities(null));
const chatChanged = signal(0);
const defaultChatSources: { now: () => number; uuid: () => string } = {
  now: () => Date.now(),
  uuid: () => crypto.randomUUID(),
};
let chatSources = defaultChatSources;
type ChatSession = {
  delivery?: Delivery;
  timer?: ReturnType<typeof setTimeout>;
  owner: string | null;
  physicalId?: string;
  physicalEpoch: number | null;
  verifiedView?: number;
  snapshotRun?: string;
  reads: number;
  trailingRead?: boolean;
  runs: Map<string, RunFact>;
  overflow: boolean;
  stop?: { runId: string; phase: "stopping" | "unconfirmed" | "denied" };
};
const chatSessions = new Map<string, ChatSession>();
type ScopedChatEvent = { event: "chat" | "session.message"; payload: any; context: EventContext; physicalId: string };
let pendingChatView: {
  key: string; view: number; epoch: number; frames: ScopedChatEvent[]; size: number; overflow: boolean;
} | undefined;
const notifyChat = () => chatChanged.update((value) => value + 1);

function sessionChat(key: string): ChatSession {
  let session = chatSessions.get(key);
  if (!session) {
    session = { owner: null, physicalEpoch: null, reads: 0, runs: new Map(), overflow: false };
    chatSessions.set(key, session);
  }
  return session;
}

function retireChatSession(key: string, replacementId?: string): void {
  if (key === activeKey()) ++viewGeneration;
  if (pendingChatView?.key === key) pendingChatView = undefined;
  const session = chatSessions.get(key);
  if (session?.timer !== undefined) clearTimeout(session.timer);
  const retired = retiredApprovalSessions.get(key) ?? new Set<string>();
  const physicalId = session?.physicalId ?? sessions().find((row) => row.key === key)?.sessionId;
  if (physicalId) retired.add(physicalId);
  retiredApprovalSessions.set(key, retired);
  chatSessions.delete(key);
  if (replacementId) sessionChat(key).physicalId = replacementId;
  const pending = pendingChatApprovals();
  const remaining = pending.filter((item) => {
    if (item.key !== key || (item.sessionId !== undefined &&
        (replacementId === undefined || item.sessionId === replacementId))) return true;
    approvalLookup?.changedIds.add(item.id);
    return false;
  });
  if (remaining.length !== pending.length) setChatApprovals(remaining);
  composerDrafts.update((values) => {
    if (!Object.hasOwn(values, key)) return values;
    const next = { ...values };
    delete next[key];
    return next;
  });
  sending.update((values) => { const next = { ...values }; delete next[key]; return next; });
  sendErrors.update((values) => { const next = { ...values }; delete next[key]; return next; });
  notifyChat();
}

function invalidateSessionList(key: string): void {
  ++listVersion;
  const listed = approvalSessionList();
  if (listed?.identities.has(key)) {
    const identities = new Map(listed.identities);
    identities.delete(key);
    approvalSessionList.set({ ...listed, identities });
  }
}

function retireActiveObservations(session: ChatSession | undefined): void {
  if (!session) return;
  for (const [id, run] of session.runs) {
    if (run.phase === "active") session.runs.delete(id);
  }
  session.snapshotRun = undefined;
  session.verifiedView = undefined;
  notifyChat();
}

function setDelivery(session: ChatSession, delivery: Delivery): void {
  session.delivery = delivery;
  if (!delivery.params && session.timer !== undefined) {
    clearTimeout(session.timer);
    session.timer = undefined;
  }
  notifyChat();
}

export const hasOlderHistory = () => older() !== null;

function clearChat(keepDraftText: boolean): void {
  const textDrafts = keepDraftText ? Object.fromEntries(Object.entries(composerDrafts())
    .filter(([, draft]) => draft.text)
    .map(([key, draft]) => [key, { ...emptyDraft, text: draft.text }])) : {};
  ++historyVersion;
  ++listVersion;
  ++viewGeneration;
  pendingChatView = undefined;
  sessionLimit = 100;
  previewChecked.clear();
  previewPending.clear();
  firstChecked.clear();
  firstPending.clear();
  for (const key of chatSessions.keys()) retireChatSession(key);
  chatPolicy.set(chatCapabilities(null));
  lastRecoveryOwner = null;
  if (!keepDraftText) draftOwner = null;
  chatSources = defaultChatSources;
  sessions.set([]);
  activeKey.set("");
  timeline.set([]);
  older.set(null);
  loadingHistory.set(false);
  moreSessions.set(false);
  sessionsLoaded.set(false);
  creatingSession.set(false);
  composerDrafts.set(textDrafts);
  sending.set({});
  sendErrors.set({});
  approvalLookup = undefined;
  approvalSessionList.set(null);
  retiredApprovalSessions.clear();
  setChatApprovals([]);
}

export function editDraft(text: string): void {
  if (composerDraft().text !== text) updateDraft({ text });
}

function updateDraft(change: Partial<ComposerDraft>): void {
  const key = activeKey();
  const draft = composerDraft();
  composerDrafts.update((values) => ({ ...values, [key]: { ...draft, ...change } }));
}

export function captureComposerView(): () => boolean {
  const view = viewGeneration;
  const key = activeKey();
  const gateway = profile();
  return () => view === viewGeneration && key === activeKey() && gateway === profile() && !setupOpen();
}

function attachmentBytes(images: readonly ChatAttachment[] = []): number {
  return images.reduce((size, image) => size + image.content.length, 0);
}

function retainedImageBytes(): number {
  return [...chatSessions.values()].reduce((size, session) => size + attachmentBytes(session.delivery?.params?.attachments), 0);
}

function draftImageBytes(): number {
  return Object.values(composerDrafts()).reduce((size, draft) => size + attachmentBytes(draft.images), 0);
}

function appendDraftImages(images: readonly ChatAttachment[], error = ""): void {
  const next = [...composerDraft().images];
  let used = draftImageBytes() + retainedImageBytes();
  for (const image of images) {
    if (next.length === 4) {
      error ||= "Attach up to four PNG images.";
      break;
    }
    if (used + image.content.length > composerImageBudget) {
      error ||= "Image drafts are full. Remove images from another chat and try again.";
      continue;
    }
    used += image.content.length;
    next.push({ ...image, id: crypto.randomUUID() });
  }
  updateDraft({ images: next, error });
}

export function draftImageAvailability(): "available" | "offline" | "unsupported" {
  if (operatorState() !== "ready") return "offline";
  return chatPolicy().images ? "available" : "unsupported";
}

export function captureDraftImageIntake(current: () => boolean): () => boolean {
  const policy = chatPolicy();
  return () => chatPolicy() === policy && draftImageAvailability() === "available" && current();
}

export async function readDraftImages(files: readonly File[], current: () => boolean): Promise<void> {
  const canRead = captureDraftImageIntake(current);
  const images: ChatAttachment[] = [];
  let error = "";
  for (const file of files) {
    if (!canRead()) return;
    if (images.length === 4) {
      error ||= "Attach up to four PNG images.";
      break;
    }
    try {
      if (file.size > 2 * 1024 * 1024) throw Error("Choose a PNG image of up to 2 MiB.");
      const bytes = await file.arrayBuffer();
      if (!canRead()) return;
      images.push(validateChatImage({
        fileName: file.name || "image.png",
        mimeType: file.type || "image/png",
        content: Buffer.from(new Uint8Array(bytes)).toString("base64"),
      }));
    } catch (failure) {
      error ||= failure instanceof Error ? failure.message : "Could not read the image.";
    }
  }
  if (canRead() && files.length) appendDraftImages(images, error);
}

export function removeDraftImage(id: string): void {
  updateDraft({ images: composerDraft().images.filter((image) => image.id !== id), error: "" });
}

export function setDraftImageError(error: string): void {
  updateDraft({ error });
}

export function restoreChatDraft(): boolean {
  const retained = retainedChatInput();
  if (!retained || composerDraft().text || composerDraft().images.length) return false;
  const images = retained.params.attachments ?? [];
  if (draftImageBytes() + retainedImageBytes() + attachmentBytes(images) > composerImageBudget) {
    setDraftImageError("Image drafts are full. Remove images from another chat and try again.");
    return false;
  }
  updateDraft({ text: retained.params.message, images: images.map(({ fileName, mimeType, content }) => ({
    fileName, mimeType, content, id: crypto.randomUUID(),
  })), error: "" });
  if (retained.ambiguous) allowChatReplacement();
  return true;
}

/** Oldest first, stable for messages sharing a timestamp. */
function inTimeOrder(list: Message[]): Message[] {
  return list.slice().sort((a, b) => a.ts - b.ts);
}

function updateConversation(key: string, change: (list: Message[]) => Message[]): void {
  if (!key || activeKey() !== key) return;
  timeline.update((list) => {
    const next = change(list);
    return next === list || next.length === list.length ? next : inTimeOrder(next);
  });
}

function storeRun(session: ChatSession, fact: RunFact): boolean {
  const previous = session.runs.get(fact.runId);
  if (!previous && session.runs.size >= 64) {
    session.overflow = true;
    notifyChat();
    return false;
  }
  const next = recordRun(previous, fact);
  if (next === previous) return false;
  session.runs.set(fact.runId, next);
  if (next.phase !== "active" && session.stop?.runId === fact.runId) session.stop = undefined;
  if (!previous || previous.phase !== next.phase ||
      (previous.phase === "active" && next.phase === "active" &&
        (previous.responding !== next.responding || previous.route !== next.route || previous.epoch !== next.epoch))) notifyChat();
  return true;
}

function onOperatorEvent(event: string, payload: any, context?: EventContext): void {
  if (event === "exec.approval.requested" || event === "exec.approval.resolved") {
    const epoch = operator?.epoch;
    const id: unknown = payload?.id;
    if (epoch == null || operatorState() !== "ready" || setupOpen() || typeof id !== "string" || !id.trim()) return;
    const approval = event === "exec.approval.requested" ? parseChatApproval(payload)?.approval : undefined;
    if (approval && acceptsChatApproval(approval)) {
      approvalLookup?.changedIds.add(id);
      setChatApprovals([...pendingChatApprovals().filter((item) => item.id !== id), { ...approval, epoch }]);
    } else {
      removeChatApproval(id);
    }
    return;
  }
  const key = payload?.sessionKey ?? payload?.key ?? payload?.session?.key ?? payload?.id;
  if (event === "chat" || event === "session.message") {
    if (!key || (context && operatorState() !== "ready")) return;
    const physicalId = payload?.sessionId ?? (event === "session.message" ? payload?.session?.sessionId : undefined);
    const pending = pendingChatView;
    if (physicalId !== undefined) {
      if (typeof physicalId !== "string" || !physicalId) return;
      if (context && pending && pending.key === key && pending.view === viewGeneration && pending.epoch === context.epoch) {
        if (!pending.overflow) {
          pending.size += JSON.stringify(payload).length;
          if (pending.frames.length >= 64 || pending.size > 4 * 1024 * 1024) pending.overflow = true;
          else pending.frames.push({ event, payload, context, physicalId });
        }
        return;
      }
      if (physicalId !== chatSessions.get(key)?.physicalId) return;
    } else if (event === "chat" && chatPolicy().recoveryOwner) {
      return;
    }
    if (event === "chat" && context && typeof payload?.runId === "string" && payload.runId &&
      (key === activeKey() || chatSessions.has(key))) {
      const session = sessionChat(key);
      const phase = payload.state;
      const runId = payload.runId;
      if (phase === "final" || phase === "error" || phase === "aborted") {
        if (!storeRun(session, { runId, phase }) && session.runs.has(runId)) return;
      } else if (phase === "delta" || phase === "status") {
        if (key !== activeKey()) return;
        if (session.runs.get(runId)?.phase && session.runs.get(runId)?.phase !== "active") return;
        storeRun(session, { runId, phase: "active", epoch: context.epoch, route: false,
          responding: phase === "delta" && (!!payload.text || !!payload.deltaText || !!payload.message?.content?.length) });
      }
    }
    updateConversation(key, (list) => event === "chat"
      ? applyChatEvent(list, payload, transcriptOptions)
      : commitMessage(list, payload, transcriptOptions));
    if (event === "chat" && context && key === activeKey() &&
      payload.state === "final" && typeof payload.runId === "string" && !chatMessageId(payload.message)) {
      requestChatRefresh(sessionChat(key), key);
    }
    return;
  }
  if (event === "sessions.changed" || event === "session.created" || event === "session.deleted") {
    if (typeof key === "string" && key.trim() &&
        (event === "session.deleted" || payload?.reason === "delete" || payload?.reason === "reset")) {
      invalidateSessionList(key);
      retireChatSession(key);
      if (key === activeKey()) {
        timeline.set([]);
        void openSession(payload?.reason === "reset" ? key : "");
      }
    }
    scheduleRefresh();
  }
}

export async function decideChatApproval(id: string, decision: ChatApprovalDecision): Promise<void> {
  const socket = operator;
  const item = chatApprovals().find((approval) => approval.id === id && approval.key === activeKey());
  if (!socket || !item || !canDecideChatApproval(item, decision)) return;
  try {
    await socket.request("exec.approval.resolve", { id, decision });
    if (operator === socket && socket.epoch === item.epoch && chatApprovals().includes(item)) removeChatApproval(id);
  } catch (error) {
    if (operator === socket && chatApprovals().includes(item) && isChatApprovalVerified(item)) banner.set(String(error));
  }
}

export async function refreshSessions(keepSelection = false): Promise<void> {
  const socket = operator;
  const epoch = socket?.epoch;
  if (!socket || epoch == null || operatorState() !== "ready") return;
  const version = ++listVersion;
  const isCurrent = () => operator === socket && socket.epoch === epoch &&
    operatorState() === "ready" && version === listVersion;
  const previous = new Map(sessions().map((row) => [row.key, row]));
  const previousIdentities = new Map([...chatSessions].map(([key, session]) => [key, session.physicalId]));
  let reopen = false;
  try {
    // `sessions.list` returns the index only. Preview text is a transcript read per row, so it is
    // fetched after the list paints, for the visible attention/recent rows only.
    const page = await socket.request("sessions.list", { limit: sessionLimit });
    if (!isCurrent()) return;
    const rawRows: unknown = page?.sessions ?? [];
    if (!Array.isArray(rawRows)) throw new Error("Gateway returned an invalid session list");
    const listedRows = rawRows.flatMap((row) => {
      const key: unknown = row?.key;
      return typeof key === "string" && key.trim() ? [{ key, row }] : [];
    });
    const identities = new Map<string, string | undefined>();
    for (const { key, row } of listedRows) {
      const id: unknown = row.sessionId;
      const valid = typeof id === "string" && id.trim() && !retiredApprovalSessions.get(key)?.has(id);
      identities.set(key, identities.has(key) || row.archived === true || !valid ? undefined : id);
    }
    const rows: SessionSummary[] = listedRows
      .map(({ key, row }) => {
        const updatedAt = Number(row.updatedAt ?? row.lastActivityAt ?? 0);
        const unread = row.unread;
        const before = previous.get(key);
        const current = before?.updatedAt === updatedAt ? before : undefined;
        const knownId = chatSessions.get(key)?.physicalId;
        const listedId = identities.get(key);
        if (listedId && knownId !== listedId && knownId === previousIdentities.get(key)) {
          if (knownId) {
            retireChatSession(key, listedId);
            if (key === activeKey()) {
              reopen = true;
              timeline.set([]);
            }
          } else {
            sessionChat(key).physicalId = listedId;
            notifyChat();
          }
        }
        const sessionId = chatSessions.get(key)?.physicalId ?? before?.sessionId;
        const sameIncarnation = !before?.sessionId || !sessionId || before.sessionId === sessionId;
        return {
          key,
          sessionId,
          name: String(row.displayName ?? row.label ?? row.key ?? "Session"),
          updatedAt,
          isMain: row.isMain === true,
          hasActiveRun: row.hasActiveRun === true || (Array.isArray(row.activeRunIds) && row.activeRunIds.length > 0),
          unread: typeof unread === "number" && Number.isSafeInteger(unread) && unread > 0 ? unread : 0,
          pinned: row.pinned === true,
          archived: row.archived === true,
          status: typeof row.status === "string" ? row.status : undefined,
          markedUnreadAt: typeof row.markedUnreadAt === "number" ? row.markedUnreadAt : null,
          preview: typeof row.lastMessagePreview === "string" && row.lastMessagePreview.trim()
            ? row.lastMessagePreview
            : sameIncarnation ? current?.preview : undefined,
          firstMessage: sameIncarnation ? before?.firstMessage : undefined,
        };
      })
      .filter((row: { archived?: boolean }) => !row.archived);
    approvalSessionList.set({ socket, epoch, identities });
    sessions.set(rows);
    sessionsLoaded.set(true);
    const hasMore = page?.hasMore;
    moreSessions.set(hasMore === true || (hasMore === undefined && rows.length < Number(page?.totalCount ?? rows.length)));
    log(`sessions.list · ${rows.length} sessions`);
    // Never navigate away from what the user is reading: choose once, then
    // only refresh the list.
    const current = activeKey();
    if (reopen) {
      await openSession(current);
      return;
    }
    if (keepSelection || (creatingSession() && !current)) return;
    const currentConfig = config();
    const saved = currentConfig.gatewayId === profile()?.gatewayId ? currentConfig.activeSession : null;
    if (current && (rows.some((row) => row.key === current) || moreSessions())) return;
    const chosen =
      (saved && rows.some((row) => row.key === saved) ? saved : null) ??
      rows.find((row) => row.isMain)?.key ??
      rows[0]?.key ??
      "";
    if (chosen !== current) await openSession(chosen);
  } catch (error) {
    if (isCurrent()) {
      approvalSessionList.set(null);
      banner.set(String(error));
    }
  }
}

const previewChecked = new Set<string>();
const previewPending = new Set<string>();

/** A row's preview identity: a newer `updatedAt` makes its preview eligible again. */
function previewSignature(row: SessionSummary): string {
  return `${row.key}\u0000${row.sessionId ?? ""}\u0000${row.updatedAt}`;
}

/** The newest user/assistant line in a `sessions.preview` item list (the list is chronological). */
function latestPreview(items: unknown): string | undefined {
  if (!Array.isArray(items)) return undefined;
  let latest: string | undefined;
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role;
    const text = (item as { text?: unknown }).text;
    if (role !== "assistant" && role !== "user") continue;
    if (typeof text !== "string" || !text.trim()) continue;
    latest = text.replace(/\s+/g, " ").trim();
  }
  return latest;
}

/**
 * Fetch previews for exactly the rows the sidebar can see. `sessions.preview` is one bounded
 * transcript read per key, so this runs after the list and only for attention/recent rows.
 */
export function requestSessionPreviews(keys: readonly string[]): void {
  const socket = operator;
  if (!socket || operatorState() !== "ready") return;
  const epoch = socket.epoch;
  const wanted = [...new Set(keys)].filter(Boolean);
  if (!wanted.length) return;
  const rows = new Map(sessions().map((row) => [row.key, row]));
  const batch = wanted
    .map((key) => rows.get(key))
    .filter((row): row is SessionSummary => !!row)
    .filter((row) => {
      if (row.preview) return false;
      const signature = previewSignature(row);
      return !previewChecked.has(signature) && !previewPending.has(signature);
    });
  if (!batch.length) return;
  // The gateway caps one preview request at 64 keys; the normal sidebar sends ten or fewer.
  for (let index = 0; index < batch.length; index += 64) {
    const chunk = batch.slice(index, index + 64);
    const signatures = new Map(chunk.map((row) => [row.key, previewSignature(row)]));
    for (const row of chunk) previewPending.add(previewSignature(row));
    void socket.request("sessions.preview", {
      keys: chunk.map((row) => row.key),
      limit: 4,
      maxChars: 240,
    }).then((page: any) => {
      if (operator !== socket || socket.epoch !== epoch) return;
      const updates = new Map<string, string>();
      for (const entry of page?.previews ?? []) {
        const key = String(entry?.key ?? "");
        const text = latestPreview(entry?.items);
        if (key && text) updates.set(key, text);
      }
      if (updates.size) {
        sessions.update((list) => list.map((row) => {
          if (signatures.get(row.key) !== previewSignature(row)) return row;
          const preview = updates.get(row.key);
          return preview && preview !== row.preview ? { ...row, preview } : row;
        }));
      }
      for (const row of chunk) previewChecked.add(previewSignature(row));
    }).catch((error) => {
      if (operator === socket) log(`sessions.preview failed · ${String(error)}`);
    }).finally(() => {
      if (operator === socket) for (const row of chunk) previewPending.delete(previewSignature(row));
    });
  }
}

const firstChecked = new Set<string>();
const firstPending = new Set<string>();

/** A session incarnation's first-message identity; a reset must read again. */
function firstSignature(row: SessionSummary): string {
  return `${row.key}\u0000${row.sessionId ?? ""}`;
}

/** The visible text of one transcript message's content blocks. */
function messageText(content: unknown): string {
  if (typeof content === "string") return content.replace(/\s+/g, " ").trim();
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (typeof block === "string") {
      const clean = block.replace(/\s+/g, " ").trim();
      if (clean) parts.push(clean);
      continue;
    }
    if (!block || typeof block !== "object") continue;
    const { type, text } = block as { type?: unknown; text?: unknown };
    if (type !== "text" || typeof text !== "string") continue;
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean) parts.push(clean);
  }
  return parts.join(" ");
}

/** The first user/assistant line on a transcript page, in the order the gateway returned it. */
function firstMessageText(items: unknown): string | undefined {
  if (!Array.isArray(items)) return undefined;
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role;
    if (role !== "assistant" && role !== "user") continue;
    const text = messageText((item as { content?: unknown }).content);
    if (text) return text;
  }
  return undefined;
}

/**
 * Fetch the first message for visible Recent rows. The gateway has no head-of-transcript
 * read: a one-message tail page supplies `totalMessages`, and `total - 1` is the first row.
 */
export function requestSessionFirstMessages(keys: readonly string[]): void {
  if (!operator || operatorState() !== "ready") return;
  const socket = operator;
  const wanted = [...new Set(keys)].filter(Boolean);
  if (!wanted.length) return;
  const rows = new Map(sessions().map((row) => [row.key, row]));
  const batch = wanted
    .map((key) => rows.get(key))
    .filter((row): row is SessionSummary => !!row)
    .filter((row) => {
      if (row.firstMessage) return false;
      const signature = firstSignature(row);
      return !firstChecked.has(signature) && !firstPending.has(signature);
    });
  for (const row of batch) {
    const signature = firstSignature(row);
    firstPending.add(signature);
    void (async () => {
      const tail = await socket.request("chat.history", { sessionKey: row.key, limit: 1 }) as any;
      if (operator !== socket) return;
      const total = Number(tail?.totalMessages ?? 0);
      // An empty session keeps its slot unchecked: its first message has not been written yet.
      if (!Number.isInteger(total) || total <= 0) return;
      const page = await socket.request("chat.history", {
        sessionKey: row.key,
        offset: total - 1,
        limit: 1,
      }) as any;
      if (operator !== socket) return;
      const text = firstMessageText(page?.messages);
      firstChecked.add(signature);
      if (!text) return;
      sessions.update((list) => list.map((session) => session.key === row.key && session.sessionId === row.sessionId
        ? { ...session, firstMessage: text }
        : session));
    })().catch((error) => {
      if (operator === socket) log(`chat.history first message failed · ${String(error)}`);
    }).finally(() => {
      if (operator === socket) firstPending.delete(signature);
    });
  }
}

export function loadMoreSessions(): void {
  sessionLimit += 100;
  void refreshSessions();
}

export async function newSession(onSelect?: () => void): Promise<void> {
  const socket = operator;
  if (!socket || operatorState() !== "ready" || creatingSession()) return;
  creatingSession.set(true);
  const previous = activeKey();
  const view = viewGeneration;
  const epoch = socket.epoch;
  try {
    const result = await socket.request("sessions.create", {});
    if (operator !== socket || socket.epoch !== epoch) return;
    if (!result?.key) throw new Error("Gateway did not return a session key");
    ++listVersion;
    const current = viewGeneration === view && activeKey() === previous;
    if (current) {
      if (!previous && !Object.hasOwn(composerDrafts(), result.key)) {
        composerDrafts.update((values) => ({ ...values, "": emptyDraft, [result.key]: draftFor("", values) }));
      }
      const opened = openSession(result.key);
      onSelect?.();
      await opened;
    }
    if (operator === socket) await refreshSessions(!current);
  } catch (error) {
    if (operator === socket && socket.epoch === epoch && viewGeneration === view) banner.set(String(error));
  } finally {
    if (operator === socket) creatingSession.set(false);
  }
}

export async function deleteSession(key: string): Promise<void> {
  const socket = operator;
  if (!key.trim() || operatorState() !== "ready" || !socket) return;
  const epoch = socket.epoch;
  const deleting = sessionChat(key);
  try {
    await socket.request("sessions.delete", { key });
    if (operator !== socket || socket.epoch !== epoch) return;
    invalidateSessionList(key);
    if (chatSessions.get(key) === deleting) {
      retireChatSession(key);
      if (activeKey() === key) await openSession("");
    }
    if (operator === socket) await refreshSessions();
  } catch (error) {
    if (operator === socket) banner.set(String(error));
  }
}

/** A read acknowledgement on the gateway, guarded by the row's manual-unread marker. */
async function acknowledgeRead(key: string): Promise<void> {
  const socket = operator;
  if (!socket || operatorState() !== "ready") return;
  const row = sessions().find((session) => session.key === key);
  if (!row || row.unread <= 0) return;
  try {
    await socket.request("sessions.patch", {
      key,
      unread: false,
      expectedMarkedUnreadAt: row.markedUnreadAt ?? null,
    });
    if (operator !== socket) return;
    log(`sessions.patch · read ${key}`);
    scheduleRefresh();
  } catch (error) {
    if (operator === socket) log(`sessions.patch read failed · ${String(error)}`);
  }
}

export async function openSession(key: string): Promise<void> {
  const previous = activeKey();
  if (previous && previous !== key) {
    retireActiveObservations(chatSessions.get(previous));
    void operator?.request("sessions.messages.unsubscribe", { key: previous }).catch((error) => log(String(error)));
  }
  pendingChatView = undefined;
  ++historyVersion;
  const view = ++viewGeneration;
  activeKey.set(key);
  const gatewayId = profile()?.gatewayId;
  if (gatewayId !== undefined && (config().activeSession !== key || config().gatewayId !== gatewayId)) {
    patchConfig({ activeSession: key, gatewayId });
  }
  if (previous !== key) timeline.set([]);
  older.set(null);
  loadingHistory.set(false);
  if (!key || !operator) return;
  void acknowledgeRead(key);
  await subscribeToChat(operator, key, view);
}

async function subscribeToChat(socket: GatewaySocket, key: string, view: number): Promise<void> {
  const epoch = socket.epoch;
  retireActiveObservations(chatSessions.get(key));
  if (epoch !== null) pendingChatView = { key, view, epoch, frames: [], size: 0, overflow: false };
  const subscribed = socket.request("sessions.messages.subscribe", { key }).catch(() => false);
  if (chatPolicy().recoveryOwner && await subscribed === false) return;
  if (operator === socket && socket.epoch === epoch && view === viewGeneration && activeKey() === key) {
    await loadHistory(false);
  }
}

/** A gateway-relative artifact URL, resolved against the active WebSocket's HTTP origin. */
function artifactHttpUrl(url: string, gateway?: string | null): string | null {
  if (!/^https?:\/\//i.test(url) && !url.startsWith("/api/")) return null;
  if (/[\\\u0000-\u0020]/.test(url)) return null;
  try {
    const parsed = new URL(url, gateway?.replace(/^ws(s?):\/\//i, "http$1://"));
    return /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Mints a short-lived Control UI media ticket for a Gateway-host path or an
 * inbound media reference. The returned URL is safe to hand to the browser:
 * the Gateway token stays in this request and never reaches the URL.
 */
async function resolveMediaTicketUrl(
  source: string, key: string, p: GatewayProfile | null,
  preview?: { basePath: string; signal: AbortSignal; token: string; mimeType: HistoryImageMime },
): Promise<ArtifactLink | null> {
  if (!source || /^https?:/i.test(source)) return null;
  if (!p?.gatewayUrl || !key) return null;
  let gateway: URL;
  try {
    gateway = new URL(p.gatewayUrl.replace(/^ws(s?):\/\//i, "http$1://"));
  } catch {
    return null;
  }
  const route = `${gateway.origin}${preview?.basePath || gateway.pathname.replace(/\/+$/, "")}/__openclaw__/assistant-media`;
  const meta = new URLSearchParams({ meta: "1", source, sessionKey: key });
  const token = preview?.token ?? p.sharedGatewayToken ?? p.operatorToken;
  if (!token) return null;
  const headers = { Authorization: `Bearer ${token}` };
  try {
    const response = await fetch(`${route}?${meta}`, {
      headers, redirect: "error", credentials: "omit", signal: preview?.signal ?? AbortSignal.timeout(15000),
    });
    if (!response.ok) return null;
    const result: {
      available?: unknown; mediaTicket?: unknown; mimeType?: unknown;
      sizeBytes?: unknown; mediaTicketExpiresAt?: unknown;
    } | null = preview
      ? JSON.parse((await readMediaBytes(response, 32 * 1024)).toString("utf8"))
      : await response.json();
    if (result?.available !== true || typeof result.mediaTicket !== "string" || !result.mediaTicket) return null;
    if (preview && (result.mimeType !== preview.mimeType || typeof result.sizeBytes !== "number" ||
      !Number.isSafeInteger(result.sizeBytes) ||
      result.sizeBytes <= 0 || result.sizeBytes > chatPngLimit ||
      typeof result.mediaTicketExpiresAt !== "string" ||
      !(Date.parse(result.mediaTicketExpiresAt) > Date.now()))) return null;
    const ticket = new URLSearchParams({ source, sessionKey: key, mediaTicket: result.mediaTicket });
    return { url: `${route}?${ticket}`, mimeType: typeof result.mimeType === "string" ? result.mimeType : undefined };
  } catch {
    return null;
  }
}

async function readMediaBytes(response: Response, limit: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) throw Error("Missing media body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (Number(response.headers.get("content-length")) > limit) throw Error("Media exceeds limit");
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) throw Error("Media exceeds limit");
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export async function loadInboundImage(source: string, mimeType: HistoryImageMime, signal: AbortSignal): Promise<Buffer | null> {
  const key = activeKey();
  const gateway = profile();
  const socket = operator;
  const epoch = socket?.epoch;
  const token = socket?.operatorHttpToken;
  const basePath = chatPolicy().mediaBasePath;
  const ready = operatorState() === "ready";
  const viewIsCurrent = captureComposerView();
  const current = () => !signal.aborted && viewIsCurrent() && operator === socket && socket?.epoch === epoch;
  if (!ready || epoch == null || !token || basePath === null || !isInboundMediaReference(source) || !current()) return null;
  try {
    const ticket = await resolveMediaTicketUrl(source, key, gateway, { basePath, signal, token, mimeType });
    if (!ticket || !current()) return null;
    const response = await fetch(ticket.url, {
      headers: { Accept: mimeType }, signal, redirect: "error", credentials: "omit", cache: "no-store",
    });
    if (!current() || response.status !== 200 || response.headers.get("content-type")?.split(";")[0]?.trim() !== mimeType) {
      void response.body?.cancel().catch(() => {});
      return null;
    }
    const bytes = await readMediaBytes(response, chatPngLimit);
    return current() && (mimeType === "image/png" ? isChatPng(bytes) : hasBoundedJpegFrame(bytes)) ? bytes : null;
  } catch {
    return null;
  }
}

type ArtifactFile = Omit<Extract<import("./model/timeline").Block, { kind: "file" }>, "kind">;
type ArtifactLink = { url: string; name?: string; mimeType?: string };
type ArtifactTarget = ArtifactLink | { data: string; name: string };
interface ArtifactDownload {
  url?: unknown;
  encoding?: string;
  data?: unknown;
  artifact?: { id?: string; title?: string; mimeType?: string };
}

async function resolveArtifact(file: ArtifactFile): Promise<ArtifactTarget | null> {
  const version = gatewayVersion;
  const { path } = file;
  const key = activeKey();
  const socket = operator;
  const gateway = profile();
  const baseName = (value: unknown): string => {
    if (typeof value !== "string") return "";
    const raw = value.split(/[?#]/)[0]?.split(/[\\/]/).pop() ?? "";
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  };
  const wanted = baseName(file.name || path);
  const pdf = (data: string, name: string, mime?: string): ArtifactTarget => {
    if (!(mime?.toLowerCase() === "application/pdf" || ((!mime || mime === "application/octet-stream") && /\.pdf$/i.test(name)))) {
      throw new Error("Only PDF attachments can be saved from inline bytes.");
    }
    return { data, name };
  };
  const direct = artifactHttpUrl(path, gateway?.gatewayUrl);
  const managed = direct && new URL(direct).origin === artifactHttpOrigin(gateway?.gatewayUrl)
    ? new URL(direct).pathname.match(/^\/api\/chat\/media\/outgoing\/[^/]+\/([0-9a-f-]{36})\/full$/i)
    : null;
  let id = file.artifactId || (managed ? `artifact_managed_media_${managed[1]}` : undefined);
  if (!id && file.data !== undefined) return pdf(file.data, wanted, file.mimeType);
  if (!id && direct && /^https?:/i.test(path)) return { url: direct };
  if (key && socket && operatorState() === "ready") {
    let downloaded: ArtifactDownload | null = null;
    try {
      if (!id && wanted) {
        const listed = await socket.request("artifacts.list", { sessionKey: key }) as { artifacts?: any[] } | null;
        if (version !== gatewayVersion) return null;
        const entries = Array.isArray(listed?.artifacts) ? listed.artifacts : [];
        const exact = entries.filter(entry => entry?.path === path);
        const matches = exact.length ? exact : entries.filter(entry =>
          [entry?.title, entry?.filename, entry?.path].some(value => baseName(value) === wanted));
        if (matches.length === 1 && typeof matches[0]?.id === "string") id = matches[0].id;
      }
      if (id) downloaded = await socket.request("artifacts.download", { sessionKey: key, artifactId: id }) as ArtifactDownload | null;
    } catch {
      if (version === gatewayVersion) log("Artifact RPC unavailable; trying the transcript source.");
    }
    if (version !== gatewayVersion) return null;
    if (downloaded && (!downloaded.artifact?.id || downloaded.artifact.id === id)) {
      if (typeof downloaded.url === "string") {
        const url = artifactHttpUrl(downloaded.url, gateway?.gatewayUrl);
        if (url) return { url, name: downloaded.artifact?.title, mimeType: downloaded.artifact?.mimeType };
      }
      if (downloaded.encoding === "base64" && typeof downloaded.data === "string") {
        return pdf(downloaded.data, downloaded.artifact?.title || wanted, downloaded.artifact?.mimeType ?? file.mimeType);
      }
    }
  }
  if (file.data !== undefined) return pdf(file.data, wanted, file.mimeType);
  if (direct && (!id || new URL(direct).searchParams.has("mediaTicket"))) return { url: direct };
  return resolveMediaTicketUrl(path, key, gateway);
}

function artifactHttpOrigin(gateway?: string | null): string | null {
  try { return new URL(gateway?.replace(/^ws(s?):\/\//i, "http$1://") ?? "").origin; } catch { return null; }
}

const MAX_ARTIFACT_PDF_BYTES = 20 * 1024 * 1024;

async function fetchGatewayPdf(url: URL, gateway: GatewayProfile): Promise<string> {
  const token = gateway.sharedGatewayToken || gateway.operatorToken;
  const headers: Record<string, string> = { Accept: "application/pdf, application/octet-stream" };
  if (token && /^(?:\/api\/(?:artifacts\/download|chat\/media)\/|(?:\/[^/]+)*\/__openclaw__\/assistant-media$)/.test(url.pathname)) {
    headers.Authorization = `Bearer ${token}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url.href, { headers, signal: controller.signal, redirect: "error", credentials: "omit" });
    if (response.status !== 200 || !response.body) throw new Error(`Could not retrieve the PDF (HTTP ${response.status}).`);
    const limitError = "PDF exceeds the 20 MiB limit.";
    if (Number(response.headers.get("content-length")) > MAX_ARTIFACT_PDF_BYTES) throw new Error(limitError);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ARTIFACT_PDF_BYTES) throw new Error(limitError);
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks, size);
    if (bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46 || bytes[4] !== 0x2d) {
      throw new Error("The downloaded file does not contain a PDF.");
    }
    return bytes.toString("base64");
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export async function openOrSaveArtifact(file: ArtifactFile, action: "open" | "save" = "open"): Promise<{ savedPath?: string } | null> {
  const version = gatewayVersion;
  try {
    return await deliverArtifact(file, action, version);
  } catch (error) {
    if (version !== gatewayVersion) return null;
    throw error;
  }
}

async function deliverArtifact(file: ArtifactFile, action: "open" | "save", version: number): Promise<{ savedPath?: string } | null> {
  const gateway = profile();
  let target = await resolveArtifact(file);
  if (!target || version !== gatewayVersion) return null;
  if ("url" in target) {
    const url = new URL(target.url);
    const name = file.name || target.name || file.path.split(/[?#]/)[0]?.split(/[\\/]/).pop() || "document";
    const mime = (target.mimeType || file.mimeType || "").split(";")[0]?.trim().toLowerCase();
    const isPdf = mime === "application/pdf" || ((!mime || mime === "application/octet-stream") &&
      [name, url.pathname].some(value => /\.pdf$/i.test(value)));
    if (!gateway || url.origin !== artifactHttpOrigin(gateway.gatewayUrl) || !isPdf) {
      const { opened } = await openUrl(target.url);
      if (version !== gatewayVersion) return null;
      if (!opened) throw new Error(`No app opened ${name}.`);
      return {};
    }
    target = { name, data: await fetchGatewayPdf(url, gateway) };
  }
  if (version !== gatewayVersion) return null;
  if (action === "save") {
    const savedPath = await Profile.saveArtifactPdf(target.name, target.data);
    return version === gatewayVersion ? { savedPath } : null;
  }
  const fallback = await Profile.openArtifactPdf(target.name, target.data);
  if (version !== gatewayVersion) return null;
  return fallback ? { savedPath: fallback } : {};
}

export async function resolveArtifactUrl(path: string, artifactId?: string): Promise<string | null> {
  const version = gatewayVersion;
  const target = await resolveArtifact({ path, artifactId });
  return version === gatewayVersion && target && "url" in target ? target.url : null;
}

const transcriptOptions = { showThinking: true };

export async function loadHistory(earlier: boolean): Promise<void> {
  const key = activeKey();
  const socket = operator;
  const selector = earlier ? older() : {};
  if (!socket || !key || !selector || loadingHistory()) return;
  const epoch = socket.epoch;
  const version = ++historyVersion;
  const policy = chatPolicy();
  let session = sessionChat(key);
  const delivery = session.delivery;
  const receiptId = !earlier && policy.recoveryOwner && session.owner === policy.recoveryOwner &&
    delivery && blocksSend(delivery) && session.reads < 2 && chatSources.now() < delivery.deadline ? delivery.id : null;
  if (receiptId) session.reads++;
  const current = () => operator === socket && socket.epoch === epoch && version === historyVersion &&
    chatSessions.get(key) === session;
  loadingHistory.set(true);
  try {
    const page = await socket.request("chat.history", {
      sessionKey: key, ...selector, ...(receiptId ? { inputRunIds: [receiptId] } : {}),
    });
    if (!current() || !page || (page.sessionKey && page.sessionKey !== key)) return;
    const pending = pendingChatView?.key === key && pendingChatView.view === viewGeneration &&
      pendingChatView.epoch === epoch ? pendingChatView : undefined;
    if (earlier && page.sessionId && session.physicalId && page.sessionId !== session.physicalId) return;
    if (!earlier && page.sessionKey === key && typeof page.sessionId === "string" && page.sessionId && epoch !== null) {
      if (session.physicalId !== page.sessionId) {
        if (session.physicalId) {
          retireChatSession(key, page.sessionId);
          session = sessionChat(key);
          timeline.set([]);
          older.set(null);
        } else {
          session.physicalId = page.sessionId;
          notifyChat();
        }
      }
      session.physicalEpoch = epoch;
      session.verifiedView = viewGeneration;
      if (sessions().some((row) => row.key === key && row.sessionId !== page.sessionId)) {
        sessions.update((rows) => rows.map((row) => row.key === key
          ? { ...row, sessionId: page.sessionId, preview: undefined, firstMessage: undefined, hasActiveRun: false }
          : row));
      }
      if (pending) {
        pendingChatView = undefined;
        if (pending.overflow) session.overflow = true;
        for (const frame of pending.frames) {
          if (frame.physicalId === page.sessionId) onOperatorEvent(frame.event, frame.payload, frame.context);
        }
      }
    }
    if (!earlier && policy.recoveryOwner && session.verifiedView === viewGeneration &&
      page.sessionKey === key && page.sessionId === session.physicalId && epoch !== null) {
      if (receiptId && session.delivery?.id === receiptId && session.owner === policy.recoveryOwner) {
        const id = consumedUser(page, receiptId);
        if (id) setDelivery(session, settleDelivery(session.delivery, "accepted", chatSources.now(), id));
      }
      const snapshot = pending?.overflow ? null : activeSnapshot(page);
      session.snapshotRun = snapshot?.runId;
      if (snapshot && storeRun(session, {
        runId: snapshot.runId, phase: "active", epoch, route: true, responding: !!snapshot.text,
      }) && snapshot.text && !timeline().some((message) => message.runId === snapshot.runId)) {
        updateConversation(key, (list) => applyChatEvent(list,
          { ...snapshot, replace: true, state: "delta" }, transcriptOptions));
      }
      notifyChat();
    }
    const reduced = historyMessages(page, { ...transcriptOptions, historical: true });
    const offset = "offset" in selector ? Number(selector.offset) : 0;
    const nextOffset = page.nextOffset ?? (page.hasMore && Array.isArray(page.messages) ? offset + page.messages.length : null);
    if (earlier || older() === null) older.set(typeof page.olderCursor === "string" && page.olderCursor !== ("cursor" in selector ? selector.cursor : null)
      ? { cursor: page.olderCursor }
      : Number.isInteger(nextOffset) && nextOffset > offset ? { offset: nextOffset } : null);
    let merged = prependHistoryPage(reduced, timeline());
    if (!earlier && !policy.recoveryOwner && !pending?.overflow) {
      const snapshot = activeSnapshot(page);
      if (snapshot?.text && !session.runs.has(snapshot.runId)) {
        merged = applyChatEvent(merged, { ...snapshot, replace: true, state: "delta" }, transcriptOptions);
      }
    }
    timeline.set(inTimeOrder(merged));
    log(`chat.history · ${reduced.length} rendered · ${(page as any)?.totalMessages ?? "?"} total · ${key}`);
  } catch (error) {
    if (current()) banner.set("Could not load chat history.");
  } finally {
    if (current()) {
      loadingHistory.set(false);
      if (session.trailingRead) {
        session.trailingRead = false;
        void loadHistory(false);
      }
    }
  }
}

function requestChatRefresh(session: ChatSession, key: string): void {
  if (activeKey() !== key) return;
  if (loadingHistory()) session.trailingRead = true;
  else void loadHistory(false);
}

export type { ChatAttachment } from "./gateway/chat-protocol";

export function canSubmitChat(text: string, imageCount: number): boolean {
  chatChanged();
  const key = activeKey();
  const policy = chatPolicy();
  const session = chatSessions.get(key);
  return !!key && operatorState() === "ready" && policy.text && (imageCount > 0 || !!text.trim()) &&
    (imageCount === 0 || policy.images) &&
    (!policy.recoveryOwner || (session?.physicalEpoch === operator?.epoch && session?.verifiedView === viewGeneration)) &&
    !blocksSend(session?.delivery) && ![...(session?.runs.values() ?? [])].some(
      (run) => run.phase === "active" && run.epoch === operator?.epoch,
    );
}

export function submitComposerDraft(): Promise<boolean> | null {
  const draft = composerDraft();
  return submitChat(draft.text, draft.images, draft);
}

function submitChat(text: string, attachments: readonly ChatAttachment[], captured?: ComposerDraft): Promise<boolean> | null {
  const key = activeKey();
  const socket = operator;
  const epoch = socket?.epoch;
  if (!socket || epoch == null || !canSubmitChat(text, attachments.length)) return null;
  const session = sessionChat(key);
  const policy = chatPolicy();
  let params;
  try {
    if ([...chatSessions.values()].filter((item) => item !== session && item.delivery?.params).length >= 4) {
      throw Error("Wait for another delivery to settle before sending.");
    }
    params = prepareSend(policy, key, chatSources.uuid(), text, attachments);
    const transferred = captured ? attachmentBytes(captured.images) : 0;
    if (draftImageBytes() + retainedImageBytes() - attachmentBytes(session.delivery?.params?.attachments) -
      transferred + attachmentBytes(params.attachments) > composerImageBudget) {
      throw Error("Image drafts are full. Remove images from another chat and try again.");
    }
  } catch (error) {
    sendErrors.update((values) => ({ ...values, [key]: String((error as Error).message) }));
    return null;
  }
  const delivery = reserveDelivery(params, chatSources.now());
  if (session.timer !== undefined) clearTimeout(session.timer);
  session.owner = policy.recoveryOwner;
  session.reads = 0;
  session.stop = undefined;
  setDelivery(session, delivery);
  session.timer = setTimeout(() => {
    if (session.delivery?.id !== delivery.id) return;
    setDelivery(session, settleDelivery(session.delivery, "unconfirmed", chatSources.now()));
  }, retentionMs);
  sending.update((values) => ({ ...values, [key]: true }));
  sendErrors.update((values) => ({ ...values, [key]: "" }));
  composerDrafts.update((values) => {
    const draft = draftFor(key, values);
    if (captured ? draft !== captured : draft.text !== text) return values;
    return { ...values, [key]: captured ? emptyDraft : { ...draft, text: "" } };
  });
  return socket.requestAttempt("chat.send", params, epoch).then((attempt) => {
    if (operator !== socket || chatSessions.get(key) !== session || session.delivery?.id !== delivery.id) return false;
    sending.update((values) => ({ ...values, [key]: false }));
    if (session.owner !== policy.recoveryOwner) return false;
    if (session.delivery.phase === "accepted") return true;
    const custody = attempt.kind === "response" && attempt.frame.ok && socket.epoch === attempt.epoch
      ? sendCustody(attempt.frame.payload, delivery.id) : null;
    const phase = custody === "started" ? "accepted" : custody === "queued" ? "queued"
      : attempt.kind === "preHandoffFailure" ? "notSent" : "uncertain";
    setDelivery(session, settleDelivery(session.delivery, phase, chatSources.now()));
    if (phase === "uncertain" && socket.epoch === epoch && policy.recoveryOwner) requestChatRefresh(session, key);
    return custody !== null;
  });
}

export async function send(text: string, attachments: ChatAttachment[] = []): Promise<boolean> {
  return await submitChat(text, attachments) ?? false;
}

export function chatControls() {
  chatChanged();
  const ready = operatorState() === "ready";
  const policy = chatPolicy();
  const session = chatSessions.get(activeKey());
  const delivery = session?.delivery;
  const epoch = ready ? operator?.epoch ?? null : null;
  const target = session && !session.overflow && policy.stop && !!session.physicalId && session.physicalEpoch === epoch &&
    session.verifiedView === viewGeneration && session.owner === policy.recoveryOwner &&
    session.snapshotRun === delivery?.id ? stopTarget(session.runs.values(), delivery, epoch) : null;
  const run = delivery ? session?.runs.get(delivery.id) : undefined;
  const busy = sessions().find((row) => row.key === activeKey())?.hasActiveRun ||
    [...(session?.runs.values() ?? [])].some((fact) => fact.phase === "active" && fact.epoch === epoch);
  let status = "";
  if (delivery?.phase === "sending") status = "Sending";
  else if (delivery?.phase === "uncertain" || delivery?.phase === "unconfirmed") status = "Delivery unconfirmed";
  else if (delivery?.phase === "notSent") status = "Message was not sent";
  else if (delivery?.phase === "queued") status = "Queued";
  else if (session?.stop?.phase === "stopping") status = "Stopping";
  else if (session?.stop?.phase === "unconfirmed") status = "Stop could not be confirmed";
  else if (session?.stop?.phase === "denied") status = "Stop was unavailable for this run";
  else if (run?.phase === "aborted") status = "Stopped";
  else if (busy && !target) status = "Session is busy. Stop is unavailable for this run.";
  else if (target && run?.phase === "active") status = run.responding ? "Responding" : "Starting";
  return { status, target: session?.stop ? null : target, stopping: session?.stop?.phase === "stopping",
    review: delivery?.params && (delivery.phase === "uncertain" || delivery.phase === "notSent" || delivery.phase === "unconfirmed")
      ? delivery.phase : null,
    expired: delivery?.phase === "unconfirmed" && !delivery.params,
    imageAvailable: policy.images,
    unavailable: ready && !policy.text };
}

export function retainedChatInput(): { params: NonNullable<Delivery["params"]>; ambiguous: boolean } | null {
  const delivery = chatSessions.get(activeKey())?.delivery;
  if (!delivery?.params || (delivery.phase !== "notSent" && delivery.phase !== "uncertain" && delivery.phase !== "unconfirmed")) return null;
  return { params: delivery.params, ambiguous: delivery.phase !== "notSent" };
}

export function allowChatReplacement(): void {
  const session = chatSessions.get(activeKey());
  if (!session?.delivery || session.delivery.phase !== "uncertain") return;
  setDelivery(session, { ...session.delivery, phase: "unconfirmed" });
}

export async function abort(): Promise<void> {
  const key = activeKey();
  const socket = operator;
  const epoch = socket?.epoch;
  const target = chatControls().target;
  const session = chatSessions.get(key);
  if (!socket || epoch == null || !target || !session) return;
  const stop = { runId: target, phase: "stopping" as const };
  session.stop = stop;
  notifyChat();
  const attempt = await socket.requestAttempt("chat.abort", { sessionKey: key, runId: target }, epoch);
  if (operator !== socket || chatSessions.get(key) !== session || session.stop !== stop) return;
  if (socket.epoch === attempt.epoch && attempt.kind === "response" && attempt.frame.ok &&
    confirmedAbort(attempt.frame.payload, target)) {
    storeRun(session, { runId: target, phase: "aborted" });
    updateConversation(key, (list) => applyChatEvent(list, { runId: target, state: "aborted" }, transcriptOptions));
  } else {
    const response = attempt.kind === "response" && socket.epoch === attempt.epoch ? attempt.frame : null;
    const noOp = response?.ok && isAbortNoOp(response.payload);
    session.stop = { runId: target, phase: response?.ok === false || noOp ? "denied" : "unconfirmed" };
    notifyChat();
    if (socket.epoch === epoch) requestChatRefresh(session, key);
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
