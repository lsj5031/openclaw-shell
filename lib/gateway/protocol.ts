// Wire contract for the gateway's connect handshake (protocol 4).
// Verified against the live gateway 2026-11-25; see JOURNAL.md.

export const PROTOCOL = 4;
// The next line is written from version.json by tools/version.ts. Do not edit it.
export const APP_VERSION = "0.1.0";

/** The strings the companion tray sends. The v3 payload lower-cases both. */
export const PLATFORM = "windows";
export const PLATFORM_FAMILY = "Windows";

export const OPERATOR_SCOPES = ["operator.admin", "operator.pairing"] as const;
export const OPERATOR_CAPS = [
  "exec-approvals",
  "model-selection-policy",
  "chat-only-assistant-text",
] as const;

export const TIER_A = ["device.info", "device.status", "system.notify"] as const;
export const TIER_B = ["system.which", "system.run.prepare", "system.run"] as const;

/** Tier B callers must send direct argv in `params.command`. The stock Windows
 * exec client's shell wrapper is unsupported. Use the locally configured
 * absolute executable path and every fixed argument as separate array entries. */
export interface LocalAction {
  executable: string;
  args: string[];
}

export interface ActionPolicy {
  tierB: boolean;
  allowlist: LocalAction[];
  allowAllCommands?: boolean;
  /** Separate opt-in: all-commands mode refuses raw shells without it. */
  allowShellInterpreters?: boolean;
}

const shellPrograms = /^(?:cmd|powershell|pwsh|sh|bash|wsl)\.exe$/i;
const shellNames = /^(?:cmd|powershell|pwsh|sh|bash|wsl)$/i;

/** True for a shell interpreter, with or without `.exe`, bare name or path. */
export function isShellInterpreter(program: string): boolean {
  const name = program.split(/[\\/]/).at(-1) ?? "";
  return shellNames.test(name.replace(/\.exe$/i, ""));
}

export function isLocalAction(value: unknown): value is LocalAction {
  if (typeof value !== "object" || value === null) return false;
  const action = value as Partial<LocalAction>;
  return Object.keys(action).every(key => key === "executable" || key === "args") &&
    typeof action.executable === "string" && /^[a-z]:[\\/]/i.test(action.executable) &&
    /\.exe$/i.test(action.executable) &&
    !shellPrograms.test(action.executable.split(/[\\/]/).at(-1) ?? "") &&
    action.executable.slice(3).split(/[\\/]/).every(part =>
      !!part && !/[ .]$|[\u0000-\u001f\u007f-\u009f":*?<>|]/u.test(part)) &&
    Array.isArray(action.args) && action.args.every(arg => typeof arg === "string" && !arg.includes("\0"));
}

const runFields = new Set(["command", "rawCommand", "cwd", "timeoutMs", "agentId", "sessionKey",
  "approved", "approvalDecision", "approvalSource", "runId", "suppressNotifyOnExit",
  "needsScreenRecording", "systemRunPlan", "env", "executionContext"]);
const prepareFields = new Set(["command", "rawCommand", "cwd", "agentId", "sessionKey",
  "security", "ask", "strictInlineEval", "env", "executionContext"]);
const planFields = new Set(["argv", "commandText", "commandPreview", "cwd", "agentId", "sessionKey"]);

function displayCommand(argv: string[]): string {
  return argv.map(arg => !arg || /[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg).join(" ");
}

function validRoutingEnv(env: unknown): boolean {
  if (env === null || typeof env !== "object" || Array.isArray(env)) return false;
  return Object.entries(env).every(([name, value]) => {
    if (name === "OPENCLAW_SUBAGENT_EXEC") return value === "1";
    if (name !== "OPENCLAW_CHANNEL_CONTEXT" || typeof value !== "string") return false;
    try {
      const context = JSON.parse(value);
      if (!context || typeof context !== "object" || Array.isArray(context)) return false;
      const entries = Object.entries(context);
      return entries.length > 0 && entries.every(([key, entry]) => {
        if ((key !== "sender" && key !== "chat") || !entry || typeof entry !== "object") return false;
        const id = (entry as { id?: unknown }).id;
        return Object.keys(entry).length === 1 && typeof id === "string" && id.trim().length > 0 &&
          !/[\u0000-\u001f\u007f-\u009f]/u.test(id);
      });
    } catch {
      return false;
    }
  });
}

function validRunMetadata(params: Record<string, unknown>, argv: string[], allowAll: boolean): boolean {
  if (!allowAll && (params.cwd != null || params.env != null || params.executionContext != null)) return false;
  if (allowAll) {
    if (params.cwd != null && (typeof params.cwd !== "string" || !params.cwd.trim() || params.cwd.includes("\0"))) return false;
    if (params.env != null && !validRoutingEnv(params.env)) return false;
    if (params.executionContext != null) return false;
  }
  for (const key of ["agentId", "sessionKey", "runId"]) {
    if (params[key] != null && typeof params[key] !== "string") return false;
  }
  for (const key of ["approved", "suppressNotifyOnExit"]) {
    if (params[key] != null && typeof params[key] !== "boolean") return false;
  }
  if (params.needsScreenRecording != null && params.needsScreenRecording !== false) return false;
  if (params.approvalDecision != null && params.approvalDecision !== "allow-once" && params.approvalDecision !== "allow-always") return false;
  if (params.approvalSource != null && params.approvalSource !== "ask-fallback" && params.approvalSource !== "auto-review") return false;
  const text = displayCommand(argv);
  const preview = allowAll && argv.length === 5 && argv[0].toLowerCase() === "cmd.exe" &&
    argv[1] === "/d" && argv[2] === "/s" && argv[3] === "/c" ? argv[4] : null;
  if (params.rawCommand != null && params.rawCommand !== text && params.rawCommand !== preview) return false;
  if (params.systemRunPlan == null) return true;
  if (typeof params.systemRunPlan !== "object" || Array.isArray(params.systemRunPlan)) return false;
  const plan = params.systemRunPlan as Record<string, unknown>;
  const planned = plan.argv;
  return Object.keys(plan).every(key => planFields.has(key)) && plan.commandText === text &&
    (plan.cwd ?? null) === (params.cwd ?? null) &&
    Array.isArray(planned) && planned.length === argv.length && argv.every((arg, index) => arg === planned[index]) &&
    (plan.commandPreview == null || plan.commandPreview === text || plan.commandPreview === preview) &&
    (plan.agentId ?? null) === (params.agentId ?? null) && (plan.sessionKey ?? null) === (params.sessionKey ?? null);
}

export function actionPermission(
  options: ActionPolicy,
  command: string,
  params: unknown,
): "INVALID_ARGS" | "PERMISSION_DENIED" | "UNSUPPORTED_COMMAND" | null {
  if (!(TIER_B as readonly string[]).includes(command)) return "UNSUPPORTED_COMMAND";
  const allowAll = options?.allowAllCommands === true;
  if (!allowAll && (options?.tierB !== true || !Array.isArray(options.allowlist) || !options.allowlist.length ||
      !options.allowlist.every(isLocalAction))) return "PERMISSION_DENIED";
  if (!params || typeof params !== "object" || Array.isArray(params)) return "INVALID_ARGS";
  const fields = Object.keys(params);
  if (command === "system.which") {
    const bins = (params as { bins?: unknown }).bins;
    return fields.length === 1 && Array.isArray(bins) && bins.length > 0 && bins.length <= 128 &&
      bins.every(name => typeof name === "string") ? null : "INVALID_ARGS";
  }
  const preparing = command === "system.run.prepare";
  const acceptedFields = preparing ? prepareFields : runFields;
  if (fields.some(key => !acceptedFields.has(key))) return "INVALID_ARGS";
  const request = params as Record<string, unknown>;
  if (preparing) {
    if (("security" in request && !["deny", "allowlist", "full"].some(value => value === request.security)) ||
        ("ask" in request && !["off", "on-miss", "always"].some(value => value === request.ask)) ||
        ("strictInlineEval" in request && typeof request.strictInlineEval !== "boolean")) return "INVALID_ARGS";
    if (request.security === "deny") return "PERMISSION_DENIED";
  }
  const { command: argv, timeoutMs } = request;
  if (!Array.isArray(argv) || !argv.length || argv.length > 128 ||
      !argv.every(arg => typeof arg === "string" && arg.length <= 32767 && !arg.includes("\0")) ||
      !argv[0].trim() ||
      (timeoutMs != null && (typeof timeoutMs !== "number" || !Number.isSafeInteger(timeoutMs) ||
        timeoutMs <= 0 || timeoutMs > 0xffffffff)) || !validRunMetadata(request, argv, allowAll)) return "INVALID_ARGS";
  if (allowAll) {
    return options.allowShellInterpreters === true || !isShellInterpreter(argv[0])
      ? null
      : "PERMISSION_DENIED";
  }
  return options.allowlist.some(action => action.executable === argv[0] &&
    action.args.length === argv.length - 1 && action.args.every((arg, index) => arg === argv[index + 1]))
    ? null : "PERMISSION_DENIED";
}

export type Role = "operator" | "node";

export interface GatewayProfile {
  profileRoot: string;
  appDir: string;
  stateDir: string;
  gatewayId: string;
  gatewayUrl: string | null;
  friendlyName: string | null;
  isLocal: boolean;
  requiresV2Signature: boolean;
  sharedGatewayToken: string | null;
  deviceId: string;
  publicKey: string;
  operatorToken: string | null;
  operatorScopes: string[] | null;
  nodeToken: string | null;
  nodeScopes: string[] | null;
  createdAt: number | null;
  settings: Record<string, unknown>;
}

export interface Challenge {
  nonce: string;
  ts: number;
}

export interface Credential {
  value: string;
  /** `deviceToken` for a per-device bearer, `token` for the shared secret. */
  field: "deviceToken" | "token";
  source: "state" | "profile" | "shared";
}

/** `v3|device|client|mode|role|scopes|signedAt|token|nonce|platform|family`. */
export function signedPayload(args: {
  deviceId: string;
  clientId: string;
  mode: string;
  role: string;
  scopes: readonly string[];
  signedAt: number;
  token: string;
  nonce: string;
  platform: string;
  deviceFamily: string;
  v2: boolean;
}): string {
  const head = `${args.v2 ? "v2" : "v3"}|${args.deviceId}|${args.clientId}|${args.mode}|${args.role}|${args.scopes.join(",")}|${args.signedAt}|${args.token}|${args.nonce}`;
  return args.v2 ? head : `${head}|${args.platform.toLowerCase()}|${args.deviceFamily.toLowerCase()}`;
}

export function connectParams(opts: {
  profile: GatewayProfile;
  role: Role;
  credential: Credential;
  challenge: Challenge;
  signature: string;
  v2: boolean;
  displayName: string;
  commands?: readonly string[];
  caps?: readonly string[];
  permissions?: Record<string, boolean>;
}): Record<string, unknown> {
  const { profile, role, credential, challenge, signature } = opts;
  const isOperator = role === "operator";
  const clientId = isOperator ? "gateway-client" : "node-host";
  const mode = isOperator ? "ui" : "node";
  return {
    minProtocol: PROTOCOL,
    maxProtocol: PROTOCOL,
    client: {
      id: clientId,
      version: APP_VERSION,
      platform: PLATFORM,
      deviceFamily: PLATFORM_FAMILY,
      mode,
      displayName: opts.displayName,
    },
    role,
    scopes: isOperator ? [...OPERATOR_SCOPES] : [],
    caps: opts.caps ?? (isOperator ? [...OPERATOR_CAPS] : []),
    commands: opts.commands ?? [],
    permissions: opts.permissions ?? {},
    auth: { [credential.field]: credential.value },
    locale: "en-US",
    userAgent: `openclaw-shell/${APP_VERSION}`,
    device: {
      id: profile.deviceId,
      publicKey: profile.publicKey,
      signature,
      signedAt: challenge.ts,
      nonce: challenge.nonce,
    },
  };
}

export function payloadFor(
  profile: GatewayProfile,
  role: Role,
  credential: Credential,
  challenge: Challenge,
  v2: boolean,
): string {
  const isOperator = role === "operator";
  return signedPayload({
    deviceId: profile.deviceId,
    clientId: isOperator ? "gateway-client" : "node-host",
    mode: isOperator ? "ui" : "node",
    role,
    scopes: isOperator ? OPERATOR_SCOPES : [],
    signedAt: challenge.ts,
    token: credential.value,
    nonce: challenge.nonce,
    platform: PLATFORM,
    deviceFamily: PLATFORM_FAMILY,
    v2,
  });
}

/** `ws://` is allowed for loopback, or for a host the user explicitly allowed. */
export function transportProblem(url: string, allowedPlaintext: string[]): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `Not a valid URL: ${url}`;
  }
  if (parsed.protocol === "wss:") return null;
  if (parsed.protocol !== "ws:") return `Unsupported scheme ${parsed.protocol}`;
  const host = parsed.hostname;
  const loopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  if (loopback) return null;
  return allowedPlaintext.includes(host)
    ? null
    : `${host} is not loopback and the plaintext connection is not allowed yet.`;
}
