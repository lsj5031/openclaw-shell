// Read-only protocol probe: proves the handshake, roles and read paths against
// the live gateway without sending a message or mutating the profile.
// Run: node tools/probe.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const BASE = path.join(process.env.APPDATA, "OpenClawTray");
const settings = JSON.parse(fs.readFileSync(path.join(BASE, "settings.json"), "utf8"));
const gatewaysDoc = JSON.parse(fs.readFileSync(path.join(BASE, "gateways.json"), "utf8"));
const active = gatewaysDoc.gateways.find((g) => g.id === gatewaysDoc.activeId);
if (!active) throw new Error("no active gateway");
const identity = JSON.parse(
  fs.readFileSync(path.join(BASE, "gateways", active.id, "device-key-ed25519.json"), "utf8"),
);
const URL = active.url || settings.GatewayUrl;
const PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
const privateKey = crypto.createPrivateKey({
  key: Buffer.concat([PKCS8, Buffer.from(identity.PrivateKeyBase64, "base64")]),
  format: "der",
  type: "pkcs8",
});
const sign = (s) => crypto.sign(null, Buffer.from(s, "utf8"), privateKey).toString("base64url");
// The profile stores standard base64; the wire wants base64url without padding.
const publicKeyB64Url = Buffer.from(identity.PublicKeyBase64, "base64").toString("base64url");
const redact = (v) => (typeof v === "string" && v.length > 48 ? v.slice(0, 12) + "…" : v);
const shape = (v, depth = 0) => {
  if (v === null) return "null";
  if (Array.isArray(v)) return `[${v.length}× ${v.length ? shape(v[0], depth + 1) : ""}]`;
  if (typeof v === "object" && depth < 2)
    return `{${Object.keys(v).slice(0, 14).map((k) => `${k}:${shape(v[k], depth + 1)}`).join(", ")}}`;
  return typeof v === "string" ? `str(${v.length})` : typeof v;
};

class Conn {
  constructor(name) {
    this.name = name;
    this.pending = new Map();
    this.seq = 0;
  }
  async open() {
    this.ws = new WebSocket(URL);
    this.challenge = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("no challenge in 5s")), 5000);
      this.onChallenge = (p) => { clearTimeout(t); resolve(p); };
    });
    this.ws.addEventListener("message", (e) => this.onMessage(JSON.parse(e.data)));
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", () => reject(new Error("socket error")), { once: true });
    });
    return this.challenge;
  }
  onMessage(msg) {
    if (msg.type === "event") {
      if (msg.event === "connect.challenge") return this.onChallenge?.(msg.payload);
      if (msg.event?.startsWith("chat") || msg.event?.startsWith("session"))
        console.log(`  [${this.name}] event ${msg.event} ${shape(msg.payload)}`);
      return;
    }
    if (msg.type === "res") {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      msg.ok ? p.resolve(msg.payload) : p.reject(new Error(`${msg.error?.code}: ${msg.error?.message}`));
    }
  }
  request(method, params, timeout = 15000) {
    const id = `probe-${this.name}-${++this.seq}`;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} timed out`)); }, timeout);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(t); resolve(v); },
        reject: (e) => { clearTimeout(t); reject(e); },
      });
      this.ws.send(JSON.stringify({ type: "req", id, method, params }));
    });
  }
  async connect({ clientId, mode, role, scopes, caps, commands, permissions, token, authField = "token", displayName }) {
    if (!this.ws) await this.open();
    const ch = await this.challenge;
    const signedAt = ch.ts;
    const payload = `v3|${identity.DeviceId}|${clientId}|${mode}|${role}|${scopes.join(",")}|${signedAt}|${token}|${ch.nonce}|win32|windows`;
    const signature = sign(payload);
    const hello = await this.request("connect", {
      minProtocol: 4,
      maxProtocol: 4,
      client: { id: clientId, version: "0.1.0", platform: "win32", deviceFamily: "windows", mode, displayName },
      role,
      scopes,
      caps,
      commands,
      permissions,
      auth: { [authField]: token },
      locale: "en-US",
      userAgent: "openclaw-shell/0.1.0",
      device: { id: identity.DeviceId, publicKey: publicKeyB64Url, signature, signedAt, nonce: ch.nonce },
    });
    return hello;
  }
  close() { try { this.ws.close(); } catch {} }
}

const t0 = Date.now();
const attempts = [
  { label: "deviceToken", field: "deviceToken", value: identity.DeviceToken },
  { label: "shared token", field: "token", value: active.sharedGatewayToken },
];
let hello = null;
let op = null;
for (const a of attempts) {
  const c = new Conn("operator");
  try {
    hello = await c.connect({
      clientId: "gateway-client",
      mode: "ui",
      role: "operator",
      scopes: ["operator.admin", "operator.pairing"],
      caps: ["exec-approvals", "model-selection-policy", "chat-only-assistant-text"],
      commands: [],
      permissions: {},
      token: a.value,
      authField: a.field,
      displayName: "OpenClaw Shell (probe)",
    });
    op = c;
    console.log(`operator auth via ${a.label}: ok in ${Date.now() - t0}ms`);
    break;
  } catch (e) {
    console.log(`operator auth via ${a.label}: ${e.message}`);
    c.close();
  }
}
if (!hello) throw new Error("no operator auth path worked");
console.log("operator hello-ok:", shape(hello));
if (process.env.METHODS) {
  const methods = (hello?.features?.methods ?? []).filter((name) => /session|read|chat/i.test(name));
  console.log("session/read methods:", methods.join(", "));
  const events = (hello?.features?.events ?? []).filter((name) => /session|read|chat/i.test(name));
  console.log("session/read events:", events.join(", "));
}
console.log("  issued deviceToken:", hello?.auth?.deviceToken ? `yes (${hello.auth.deviceToken.length})` : "no",
  "scopes:", JSON.stringify(hello?.auth?.scopes ?? null));
const opConn = op;
if (hello?.server) console.log("  server:", hello.server, "protocol:", hello.protocol);

try {
  const sessions = await opConn.request("sessions.list", {});
  console.log("sessions.list:", shape(sessions));
  const rows = Array.isArray(sessions) ? sessions : sessions?.sessions ?? sessions?.items ?? [];
  if (rows.length) {
    console.log("  first session keys:", Object.keys(rows[0]).join(","));
    console.log("  first key:", redact(rows[0].key ?? rows[0].sessionKey));
    const key = rows[0].key ?? rows[0].sessionKey;
    const history = await opConn.request("chat.history", { sessionKey: key });
    console.log("chat.history:", shape(history));
    const msgs = history?.messages ?? history?.items ?? [];
    console.log("  messages:", msgs.length, "first:", msgs[0] ? shape(msgs[0]) : "none");
    if (process.env.DUMP) {
      for (const m of msgs.slice(-10)) {
        const blocks = Array.isArray(m.content) ? m.content : typeof m.content === "string" ? [m.content] : [];
        const parts = blocks.map((b) =>
          typeof b === "string"
            ? `str(${b.slice(0, 24)}…)`
            : `${b.type}(id=${b.id ?? "-"},call=${b.toolCallId ?? "-"},name=${b.name ?? "-"},err=${b.isError ?? "-"})`,
        );
        console.log(`  [${m.role}] ${m.id ? "id=" + redact(m.id) : ""} ${parts.join(" | ")}`);
      }
    }
  }
} catch (e) {
  console.log("read calls failed:", e.message);
}

let node = null;
for (const a of [
  { label: "node deviceToken", field: "deviceToken", value: identity.NodeDeviceToken },
  { label: "shared token", field: "token", value: active.sharedGatewayToken },
]) {
  const c = new Conn("node");
  try {
    const nodeHello = await c.connect({
      clientId: "node-host",
      mode: "node",
      role: "node",
      scopes: [],
      caps: ["device.info", "device.status", "system.notify"],
      commands: ["device.info", "device.status", "system.notify"],
      permissions: {},
      token: a.value,
      authField: a.field,
      displayName: "OpenClaw Shell",
    });
    node = c;
    console.log(`node auth via ${a.label}: ok`);
    console.log("node hello-ok:", shape(nodeHello));
    break;
  } catch (e) {
    console.log(`node auth via ${a.label}: ${e.message}`);
    c.close();
  }
}

opConn.close();
node?.close();
setTimeout(() => process.exit(0), 300);
