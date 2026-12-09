// One gateway socket. Owns the challenge/hello handshake, credential fallback,
// request correlation and exponential reconnect. Events go to the store.

import { Profile } from "openclaw-shell/native";
import {
  connectParams,
  payloadFor,
  transportProblem,
  type Challenge,
  type Credential,
  type GatewayProfile,
  type Role,
} from "./protocol";

export type SocketState =
  | "idle"
  | "connecting"
  | "ready"
  | "reconnecting"
  | "waiting-approval"
  | "error";

export interface SocketHooks {
  onState: (state: SocketState, detail?: string) => void;
  onHello: (hello: Record<string, unknown>) => void;
  onEvent: (event: string, payload: unknown, socket: GatewaySocket, context: EventContext) => void;
  onIssuedToken: (token: string) => void;
  /** Answers an inbound `type:"req"`. Without it, the socket returns an error. */
  onRequest?: (method: string, params: unknown) => unknown;
  onLog?: (line: string) => void;
  sign?: (payload: string) => string;
}

export type EventContext = { epoch: number; seq?: number; stateVersion?: unknown };
type ResponseFrame = { ok: true; payload: unknown } | { ok: false; error: unknown };
export type RequestAttempt = { epoch: number } & (
  | { kind: "preHandoffFailure" | "handoffOutcomeUnknown" }
  | { kind: "response"; frame: ResponseFrame }
);

class GatewayError extends Error {
  code: string;
  details: Record<string, unknown> | null;
  constructor(code: string, message: string, details?: Record<string, unknown> | null) {
    super(message);
    this.code = code;
    this.details = details ?? null;
  }
}

interface Pending {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  onFrame?: (frame: ResponseFrame) => void;
}

const HANDSHAKE_TIMEOUT_MS = 12000;
/** A ready socket sends an app-level ping after this much silence. */
const KEEPALIVE_IDLE_MS = 30000;
const KEEPALIVE_TIMEOUT_MS = 10000;
/** Two unanswered pings retire the socket; one is tolerated. */
const KEEPALIVE_MISSES = 2;
/** The floor the gateway's own hello check accepts, and newer is fine. */
export const MIN_PROTOCOL = 3;

export class GatewaySocket {
  readonly role: Role;
  private ws: WebSocket | null = null;
  private pending = new Map<string, Pending>();
  private stopped = true;
  private attempt = 0;
  private credIndex = 0;
  private generation = 0;
  private phase: "closed" | "challenge" | "connect" | "approval" | "ready" = "closed";
  private retriedExpiry = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private challengeTimer: ReturnType<typeof setTimeout> | null = null;
  private keepaliveTimer: ReturnType<typeof setTimeout> | null = null;
  private keepaliveMisses = 0;

  private url: string;
  private credentials: Credential[];
  private profile: GatewayProfile;
  private hooks: SocketHooks;
  private allowedPlaintext: string[];
  private commands: readonly string[];
  private caps: readonly string[];

  // Plain fields, not constructor parameter properties: Node strips types
  // without transforming them, and only the transform accepts those.
  constructor(
    role: Role,
    url: string,
    credentials: Credential[],
    profile: GatewayProfile,
    hooks: SocketHooks,
    allowedPlaintext: string[],
    commands: readonly string[] = [],
    caps: readonly string[] = [],
  ) {
    this.role = role;
    this.url = url;
    this.credentials = credentials;
    this.profile = profile;
    this.hooks = hooks;
    this.allowedPlaintext = allowedPlaintext;
    this.commands = commands;
    this.caps = caps;
  }

  get stateDescription(): string {
    return this.credentials[this.credIndex]?.source ?? "none";
  }

  get epoch(): number | null {
    return this.phase === "ready" ? this.generation : null;
  }

  get operatorHttpToken(): string | undefined {
    return this.role === "operator" && this.phase === "ready"
      ? this.credentials[this.credIndex]?.value : undefined;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.credIndex = 0;
    this.retriedExpiry = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    this.retire("socket stopped");
  }

  request(method: string, params: unknown, timeoutMs = 15000): Promise<any> {
    if (this.phase !== "ready" || method === "connect") {
      return Promise.reject(new Error(`${this.role}: request unavailable outside an authenticated session`));
    }
    return this.sendRequest(method, params, timeoutMs);
  }

  async requestAttempt(method: string, params: unknown, epoch: number, timeoutMs = 15000): Promise<RequestAttempt> {
    if (this.epoch !== epoch || method === "connect" || this.ws?.readyState !== 1) {
      return { epoch, kind: "preHandoffFailure" };
    }
    let frame: ResponseFrame | undefined;
    let possibleHandoff = false;
    try {
      await this.sendRequest(method, params, timeoutMs, (response) => { frame = response; }, () => { possibleHandoff = true; });
    } catch {}
    if (frame) return { epoch, kind: "response", frame };
    return { epoch, kind: possibleHandoff ? "handoffOutcomeUnknown" : "preHandoffFailure" };
  }

  private sendRequest(
    method: string, params: unknown, timeoutMs: number,
    onFrame?: Pending["onFrame"], onHandoff?: () => void,
  ): Promise<any> {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1) {
      return Promise.reject(new Error(`${this.role}: socket is not open`));
    }
    const id = `${this.role}-${crypto.randomUUID()}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, onFrame });
      try {
        const serialized = JSON.stringify({ type: "req", id, method, params });
        onHandoff?.();
        ws.send(serialized);
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  private open(): void {
    if (this.stopped) return;
    const problem = transportProblem(this.url, this.allowedPlaintext);
    if (problem) {
      this.hooks.onLog?.(`${this.role} transport refused · ${problem}`);
      this.hooks.onState("error", problem);
      return;
    }
    const generation = ++this.generation;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (error) {
      this.hooks.onState("error", String(error));
      return;
    }
    this.ws = ws;
    this.phase = "challenge";
    this.challengeTimer = setTimeout(() => {
      if (generation === this.generation && this.phase === "challenge") {
        this.retry("gateway challenge timed out");
      }
    }, HANDSHAKE_TIMEOUT_MS);
    ws.onmessage = (event) => {
      let message: any;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      this.onMessage(message, generation);
    };
    ws.onclose = () => {
      if (generation === this.generation) this.retry("connection closed");
    };
    ws.onerror = (event) => {
      if (generation === this.generation) this.retry(event?.message ? `socket error · ${event.message}` : "socket error");
    };
    this.hooks.onState(this.attempt === 0 ? "connecting" : "reconnecting");
  }

  private onMessage(message: any, generation: number): void {
    if (generation !== this.generation || !message || typeof message !== "object") return;
    if (message.type === "res") {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.ok === true) pending.onFrame?.({ ok: true, payload: message.payload });
      if (message.ok === false) pending.onFrame?.({ ok: false, error: message.error });
      if (message.ok === true) pending.resolve(message.payload);
      else
        pending.reject(
          new GatewayError(
            String(message.error?.code ?? "ERROR"),
            String(message.error?.message ?? "request failed"),
            message.error?.details,
          ),
        );
      return;
    }
    if (message.type === "req") {
      this.answerRequest(message);
      return;
    }
    if (message.type !== "event") return;
    if (message.event === "connect.challenge") {
      if (this.phase !== "challenge") return;
      const payload = message.payload as Challenge;
      if (!payload || typeof payload.nonce !== "string" || !payload.nonce.trim() ||
          !Number.isSafeInteger(payload.ts) || payload.ts < 0) {
        this.retry("gateway sent a malformed challenge");
        return;
      }
      this.clearChallengeTimer();
      this.phase = "connect";
      void this.sendConnect(payload, generation);
      return;
    }
    if (message.event === "device.pair.resolved") {
      if (this.phase !== "approval") return;
      const decision = message.payload?.decision;
      if (decision === "approved") {
        this.retry("pairing approved", 60);
      } else {
        this.failHandshake(`pairing ${decision ?? "closed"}`);
      }
      return;
    }
    if (this.phase === "ready" && typeof message.event === "string") {
      this.hooks.onEvent(message.event, message.payload, this, {
        epoch: generation,
        ...(Number.isSafeInteger(message.seq) && message.seq >= 0 ? { seq: message.seq } : {}),
        stateVersion: message.stateVersion,
      });
    }
  }

  /** Sends a reply frame. A closed socket has nothing to answer to. */
  private reply(frame: Record<string, unknown>): void {
    try {
      if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(frame));
    } catch {
      /* the link is gone; the reconnect path reports it */
    }
  }

  private answerRequest(message: any): void {
    const id = message.id;
    const method = message.method;
    if (typeof id !== "string" || !id) return;
    if (method === "ping") {
      this.reply({ type: "res", id, ok: true, payload: { pong: true } });
      return;
    }
    const failure = (code: string, text: string) =>
      this.reply({ type: "res", id, ok: false, error: { code, message: text } });
    if (typeof method !== "string" || !this.hooks.onRequest) {
      failure("UNSUPPORTED_METHOD", `Unsupported request: ${String(method)}`);
      return;
    }
    // Answer asynchronously; the promise always ends in one reply frame.
    Promise.resolve()
      .then(() => this.hooks.onRequest?.(method, message.params))
      .then(
        (payload) => this.reply({ type: "res", id, ok: true, payload: payload ?? {} }),
        (error) => failure(
          typeof error?.code === "string" ? error.code : "INVALID_REQUEST",
          error instanceof Error ? error.message : String(error),
        ),
      );
  }

  private scheduleKeepalive(): void {
    if (this.keepaliveTimer !== null) clearTimeout(this.keepaliveTimer);
    this.keepaliveTimer = setTimeout(() => {
      this.keepaliveTimer = null;
      this.keepalive();
    }, KEEPALIVE_IDLE_MS);
  }

  /** Any reply, including an error reply, proves the link still carries frames. */
  private keepalive(): void {
    if (this.phase !== "ready" || this.ws?.readyState !== 1) return;
    this.sendRequest("ping", {}, KEEPALIVE_TIMEOUT_MS).then(
      () => {
        this.keepaliveMisses = 0;
        this.scheduleKeepalive();
      },
      (error) => {
        if (error instanceof GatewayError) {
          this.keepaliveMisses = 0;
          this.scheduleKeepalive();
          return;
        }
        this.keepaliveMisses += 1;
        this.hooks.onLog?.(`${this.role} keepalive missed (${this.keepaliveMisses})`);
        if (this.keepaliveMisses >= KEEPALIVE_MISSES) {
          this.retry("gateway stopped answering keepalives");
          return;
        }
        this.scheduleKeepalive();
      },
    );
  }

  private async sendConnect(challenge: Challenge, generation: number): Promise<void> {
    const credential = this.credentials[this.credIndex];
    if (!credential) {
      this.failHandshake("no credential worked; pair this device again");
      return;
    }
    const v2 = this.profile.requiresV2Signature;
    let hello: Record<string, any>;
    try {
      const payload = payloadFor(this.profile, this.role, credential, challenge, v2);
      const signature = this.hooks.sign ? this.hooks.sign(payload) : Profile.sign(payload);
      const params = connectParams({
        profile: this.profile,
        role: this.role,
        credential,
        challenge,
        signature,
        v2,
        displayName: this.role === "node" ? "OpenClaw Shell Node" : "OpenClaw Shell",
        commands: this.role === "node" ? this.commands : [],
        caps: this.role === "node" ? this.caps : undefined,
      });
      hello = await this.sendRequest("connect", params, HANDSHAKE_TIMEOUT_MS);
    } catch (error) {
      if (generation === this.generation) {
        if (error instanceof GatewayError) this.handleFailure(error);
        else this.retry(error instanceof Error ? error.message : String(error));
      }
      return;
    }
    if (generation !== this.generation) return;
    // The gateway accepts its floor and newer versions; only an older hello fails.
    if (hello?.type !== "hello-ok" || !Number.isSafeInteger(hello.protocol) ||
        hello.protocol < MIN_PROTOCOL || hello.auth?.role !== this.role) {
      this.failHandshake("invalid hello for the requested protocol or role");
      return;
    }
    this.phase = "ready";
    this.keepaliveMisses = 0;
    this.scheduleKeepalive();
    this.attempt = 0;
    this.retriedExpiry = false;
    const issued = hello.auth.deviceToken;
    if (typeof issued === "string" && issued.length > 0) {
      this.credentials = [
        { value: issued, field: "deviceToken", source: "state" },
        ...this.credentials.filter((entry) => entry.field === "token" ||
          (entry.source !== "state" && entry.value !== issued && entry.value !== credential.value)),
      ];
      this.credIndex = 0;
      this.hooks.onIssuedToken(issued);
    }
    if (generation !== this.generation) return;
    this.hooks.onState("ready");
    if (generation === this.generation) this.hooks.onHello(hello);
  }

  private handleFailure(error: GatewayError): void {
    const details = error.details ?? {};
    const text = [error.code, details.code, error.message].filter(Boolean).join(" ");
    this.hooks.onLog?.(`${this.role} connect rejected · ${text}`);
    if (error.code === "DEVICE_AUTH_SIGNATURE_EXPIRED" || details.code === "DEVICE_AUTH_SIGNATURE_EXPIRED") {
      if (this.retriedExpiry) this.failHandshake(text);
      else {
        this.retriedExpiry = true;
        this.retry("signature expired", 60);
      }
      return;
    }
    if (details.waitForResolution === true || /PAIRING_REQUIRED|NOT_PAIRED/.test(text)) {
      this.phase = "approval";
      this.hooks.onState(
        "waiting-approval",
        "Approve this device in the gateway, then it connects on its own.",
      );
      return;
    }
    if (/token mismatch|AUTH_TOKEN_MISMATCH|device token/i.test(text)) {
      if (this.credIndex + 1 < this.credentials.length) {
        this.credIndex += 1;
        this.retry("trying next credential", 60);
        return;
      }
      this.failHandshake("device and shared tokens were both rejected");
      return;
    }
    this.failHandshake(text);
  }

  private clearChallengeTimer(): void {
    if (this.challengeTimer !== null) clearTimeout(this.challengeTimer);
    this.challengeTimer = null;
  }

  private retire(reason: string): void {
    this.generation += 1;
    this.phase = "closed";
    this.clearChallengeTimer();
    if (this.keepaliveTimer !== null) clearTimeout(this.keepaliveTimer);
    this.keepaliveTimer = null;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const stale = this.ws;
    this.ws = null;
    this.failAll(new Error(reason));
    try {
      stale?.close();
    } catch {
      /* already gone */
    }
  }

  private failHandshake(reason: string): void {
    this.retire(reason);
    this.hooks.onState("error", reason);
  }

  private retry(reason: string, delay = Math.min(30000, 800 * 2 ** this.attempt) + Math.floor(Math.random() * 400)): void {
    this.retire(reason);
    const generation = this.generation;
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      if (generation !== this.generation) return;
      this.reconnectTimer = null;
      this.open();
    }, delay);
    this.hooks.onState("reconnecting", `${reason} · retrying in ${Math.round(delay / 1000)}s`);
  }

  private failAll(error: Error): void {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }
}
