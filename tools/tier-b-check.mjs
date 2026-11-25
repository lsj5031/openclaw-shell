// Tier B round-trip: authenticates as the operator, finds the shell's node, and
// invokes one approved `system.run` command through the gateway.
//
//   node tools/tier-b-check.mjs "C:\\Windows\\System32\\whoami.exe"
//
// The executable and its (empty) argument list must already be approved in the
// app and Tier B must be enabled. Run while the shell is connected.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const hostnameCheck = process.argv[2] === "--hostname";
const executable = process.argv[2] ?? "C:\\Windows\\System32\\whoami.exe";
const BASE = path.join(process.env.APPDATA, "OpenClawTray");
const gateways = JSON.parse(fs.readFileSync(path.join(BASE, "gateways.json"), "utf8"));
const active = gateways.gateways.find((g) => g.id === gateways.activeId);
const identity = JSON.parse(
  fs.readFileSync(path.join(BASE, "gateways", active.id, "device-key-ed25519.json"), "utf8"),
);
const seed = Buffer.from(identity.PrivateKeyBase64, "base64");
const key = crypto.createPrivateKey({
  key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]),
  format: "der",
  type: "pkcs8",
});
const publicKey = Buffer.from(identity.PublicKeyBase64, "base64").toString("base64url");
const sign = (value) => crypto.sign(null, Buffer.from(value, "utf8"), key).toString("base64url");

const ws = new WebSocket(active.url);
const pending = new Map();
let challenge;
const challengeReady = new Promise((resolve) => {
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "event" && message.event === "connect.challenge") {
      challenge = message.payload;
      resolve();
      return;
    }
    if (message.type === "res") {
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      message.ok ? entry.resolve(message.payload) : entry.reject(new Error(JSON.stringify(message.error)));
    }
  };
});
await new Promise((resolve) => (ws.onopen = resolve));
await challengeReady;

const request = (method, params, timeout = 20000) =>
  new Promise((resolve, reject) => {
    const id = `tier-b-${crypto.randomUUID()}`;
    const timer = setTimeout(() => reject(new Error(`${method} timed out`)), timeout);
    pending.set(id, {
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); },
    });
    ws.send(JSON.stringify({ type: "req", id, method, params }));
  });

const payload = `v3|${identity.DeviceId}|gateway-client|ui|operator|operator.admin,operator.pairing|${challenge.ts}|${active.sharedGatewayToken}|${challenge.nonce}|win32|windows`;
const hello = await request("connect", {
  minProtocol: 4,
  maxProtocol: 4,
  client: { id: "gateway-client", version: "0.1.0", platform: "win32", deviceFamily: "windows", mode: "ui", displayName: "Tier B check" },
  role: "operator",
  scopes: ["operator.admin", "operator.pairing"],
  caps: ["chat-only-assistant-text"],
  commands: [],
  permissions: {},
  auth: { token: active.sharedGatewayToken },
  locale: "en-US",
  userAgent: "openclaw-shell/0.1.0",
  device: { id: identity.DeviceId, publicKey, signature: sign(payload), signedAt: challenge.ts, nonce: challenge.nonce },
});
console.log("operator ok · protocol", hello.protocol);

const list = await request("node.list", {});
const nodes = Array.isArray(list) ? list : list.nodes ?? list.items ?? [];
const mine = nodes.find((node) => node.connected !== false &&
  [node.nodeId, node.id, node.deviceId].includes(identity.DeviceId));
if (!mine) {
  console.log("the shell's node is not registered");
  ws.close();
  process.exit(1);
}
const nodeId = mine.nodeId ?? mine.id ?? mine.deviceId;
console.log("paired node commands:", (mine.commands ?? mine.capabilities ?? []).join(", "));

let runParams = { command: [executable], timeoutMs: 15000 };
if (hostnameCheck) {
  const command = ["cmd.exe", "/d", "/s", "/c", "hostname"];
  const prepared = await request("node.invoke", {
    nodeId, command: "system.run.prepare",
    params: { command, rawCommand: "hostname", security: "full", ask: "off" },
    idempotencyKey: crypto.randomUUID(), timeoutMs: 15000,
  });
  const { plan, execPolicy } = prepared.payload ?? {};
  if (execPolicy?.security !== "full" || execPolicy.ask !== "off" ||
      !plan || JSON.stringify(plan.argv) !== JSON.stringify(command)) {
    ws.close();
    throw new Error("Hostname check requires an unrestricted prepared plan. Use chat for an approval.");
  }
  console.log("system.run.prepare returned the hostname plan");
  runParams = { command, rawCommand: plan.commandText, systemRunPlan: plan, timeoutMs: 15000 };
}
const result = await request("node.invoke", {
  nodeId,
  command: "system.run",
  params: runParams,
  idempotencyKey: crypto.randomUUID(),
  timeoutMs: 20000,
});
console.log("system.run ->", JSON.stringify(result).slice(0, 1200));
ws.close();
setTimeout(() => process.exit(result?.payload?.success === true ? 0 : 1), 200);
