import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

test("setup signs with the shell key and commits credentials only after a valid operator hello", async (context) => {
  const companion = {
    gatewayId: "companion", gatewayUrl: "wss://previous.invalid", deviceId: "companion-device",
    publicKey: "companion-public", settings: { EnableNodeMode: false },
  };
  const candidate = {
    gatewayId: "shell-next", gatewayUrl: "wss://next.invalid", deviceId: "shell-device",
    publicKey: "shell-public", sharedGatewayToken: "shared", requiresV2Signature: true,
    settings: { EnableNodeMode: false },
  };
  let savedProfile = companion;
  let savedConfig = { nodeEnabled: false, tokens: { [candidate.gatewayId]: { operator: "previous-token" } } };
  globalThis.setupTestProfile = {
    load: () => JSON.stringify(savedProfile),
    previewGateway: () => JSON.stringify(candidate),
    saveGateway: () => JSON.stringify(savedProfile = candidate),
    readState: () => JSON.stringify(savedConfig),
    writeState: value => { savedConfig = JSON.parse(value); },
    sign: () => "companion-signature",
    signShell: payload => `shell-signature/${payload.split("|")[0]}`,
    log() {}, releaseNodeLock() {}, oldAppRunning: () => false,
  };
  const modules = {
    nsh: "export const openUrl = () => {}; export const signal = value => Object.assign(() => value, {set: next => value = next, update: fn => value = fn(value)});",
    "openclaw-shell/native": "export const Profile = globalThis.setupTestProfile;",
    "./gateway/node": "export function dispatchInvoke() {}",
  };
  const loader = registerHooks({
    resolve(specifier, resolverContext, next) {
      if (Object.hasOwn(modules, specifier)) {
        return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(modules[specifier])}` };
      }
      if (specifier.startsWith(".") && !/\.\w+$/.test(specifier)) return next(`${specifier}.ts`, resolverContext);
      return next(specifier, resolverContext);
    },
  });
  const previousWebSocket = globalThis.WebSocket;
  let peer;
  globalThis.WebSocket = class {
    readyState = 1;
    requests = [];
    constructor() { peer = this; }
    close() { this.readyState = 3; }
    send(data) { this.requests.push(JSON.parse(data)); }
    receive(frame) { this.onmessage({ data: JSON.stringify(frame) }); }
  };
  context.after(() => {
    loader.deregister();
    globalThis.WebSocket = previousWebSocket;
    delete globalThis.setupTestProfile;
  });
  const state = await import("../lib/state.ts");
  const { PROTOCOL } = await import("../lib/gateway/protocol.ts");
  context.after(() => state.stop());
  state.configure();
  state.openSetup();
  const completion = state.connectGateway({ url: candidate.gatewayUrl, token: candidate.sharedGatewayToken });
  peer.receive({ type: "event", event: "connect.challenge", payload: { nonce: "challenge", ts: 1000 } });
  const [connect] = peer.requests;
  assert.equal(connect.method, "connect");
  assert.deepEqual(connect.params.auth, { token: "shared" });
  assert.equal(connect.params.device.id, candidate.deviceId);
  assert.equal(connect.params.device.signature, "shell-signature/v2");
  assert.equal(savedProfile, companion);
  assert.equal(state.setupOpen(), true);

  peer.receive({ type: "res", id: connect.id, ok: true, payload: {
    type: "hello-ok", protocol: PROTOCOL, auth: { role: "operator", deviceToken: "issued" },
  } });
  assert.equal(await completion, null);
  assert.equal(savedProfile, candidate);
  assert.equal(savedConfig.tokens[candidate.gatewayId].operator, "issued");
  assert.equal(state.setupOpen(), false);
  assert.equal(state.operatorState(), "ready");
});
