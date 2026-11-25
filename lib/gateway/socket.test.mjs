import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const loader = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "openclaw-shell/native") {
      const stub = "export const Profile = { sign: payload => payload.split('|')[0] };";
      return { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true };
    }
    return nextResolve(specifier === "./protocol" ? "./protocol.ts" : specifier, context);
  },
});
const { GatewaySocket } = await import("./socket.ts");
const { PROTOCOL } = await import("./protocol.ts");
loader.deregister();

const device = { value: "initial", field: "deviceToken", source: "profile" };
const shared = { value: "shared", field: "token", source: "shared" };

function fixture(context, { role = "operator", v2 = false } = {}) {
  const peers = [];
  const states = [];
  const hellos = [];
  const events = [];
  const tokens = [];
  const original = globalThis.WebSocket;
  context.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.WebSocket = class {
    readyState = 1;
    sent = [];

    constructor() { peers.push(this); }
    send(data) { this.sent.push(JSON.parse(data)); }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
    frame(message) { this.onmessage({ data: JSON.stringify(message) }); }
    event(event, payload) { this.frame({ type: "event", event, payload }); }
    challenge(nonce = "first", ts = 1000) { this.event("connect.challenge", { nonce, ts }); }
    reply(response) {
      this.frame({ type: "res", id: this.sent.at(-1).id, ...response });
    }
  };
  const socket = new GatewaySocket(role, "wss://gateway.invalid", [device, shared],
    { deviceId: "fixture", publicKey: "fixture", requiresV2Signature: v2 }, {
      onState: (state, detail) => states.push({ state, detail }),
      onHello: (hello) => hellos.push(hello),
      onEvent: (event, payload, socket, frame) => {
        events.push(event);
        frames.push(frame);
      },
      onIssuedToken: (token) => tokens.push(token),
    }, []);
  context.after(() => {
    socket.stop();
    globalThis.WebSocket = original;
  });
  const frames = [];
  socket.start();
  return {
    peers, socket, states, events, frames, hellos, tokens,
    tick: (milliseconds) => context.mock.timers.tick(milliseconds),
    hello: { type: "hello-ok", protocol: PROTOCOL, auth: { role, deviceToken: "rotated" } },
  };
}

test("typed attempts preserve handoff ambiguity and fence authenticated epochs", async (context) => {
  const { peers, socket, frames, tick, hello } = fixture(context);
  assert.equal((await socket.requestAttempt("chat.send", {}, 1)).kind, "preHandoffFailure");
  const [first] = peers;
  first.challenge();
  first.reply({ ok: true, payload: hello });
  await Promise.resolve();
  const epoch = socket.epoch;
  first.frame({ type: "event", event: "chat", seq: 10, stateVersion: { presence: 1 } });
  assert.deepEqual(frames, [{ epoch, seq: 10, stateVersion: { presence: 1 } }]);
  const request = socket.requestAttempt("chat.send", {}, epoch);
  first.close();
  assert.deepEqual(await request, { epoch, kind: "handoffOutcomeUnknown" });
  tick(1200);
  const second = peers[1];
  second.challenge();
  second.reply({ ok: true, payload: hello });
  await Promise.resolve();
  first.event("chat", {});
  assert.equal(frames.length, 1);
  assert.equal((await socket.requestAttempt("chat.send", {}, epoch)).kind, "preHandoffFailure");
  const correlated = socket.requestAttempt("chat.send", {}, socket.epoch);
  second.reply({ ok: false, error: { code: "INVALID_REQUEST" } });
  assert.deepEqual((await correlated).frame, { ok: false, error: { code: "INVALID_REQUEST" } });
  const timeout = socket.requestAttempt("chat.send", {}, socket.epoch, 10);
  tick(10);
  assert.equal((await timeout).kind, "handoffOutcomeUnknown");
});

for (const role of ["operator", "node"]) {
  test(`${role} gates traffic on a correlated hello and reconnects with its rotated token`, async (context) => {
    const { socket, peers, events, states, tokens, tick, hello } = fixture(context, { role });
    const [first] = peers;
    first.challenge();
    first.challenge("duplicate");
    first.frame({ type: "res", id: "unrelated", ok: true, payload: hello });
    first.event("status", {});
    await assert.rejects(socket.request("status", {}), /authenticated/);
    assert.equal(first.sent.length, 1);
    assert.deepEqual(events, []);
    assert.deepEqual(tokens, []);

    first.reply({ ok: true, payload: hello });
    await Promise.resolve();
    assert.equal(states.at(-1).state, "ready");
    assert.deepEqual(tokens, ["rotated"]);
    first.event("status", {});
    assert.deepEqual(events, ["status"]);
    const request = socket.request("status", {});
    first.reply({ ok: true, payload: "received" });
    assert.equal(await request, "received");

    const pending = socket.request("status", {});
    first.close();
    await assert.rejects(pending, /closed/);
    tick(1200);
    peers[1].challenge("second", 2000);
    assert.deepEqual(peers[1].sent[0].params.auth, { deviceToken: "rotated" });
    assert.equal(peers[1].sent[0].params.role, role);
    peers[1].reply({ ok: false, error: { code: "AUTH_TOKEN_MISMATCH" } });
    await Promise.resolve();
    tick(60);
    peers[2].challenge();
    assert.deepEqual(peers[2].sent[0].params.auth, { token: "shared" });
  });
}

for (const [label, change] of [
  ["type", { type: "other" }],
  ["protocol", { protocol: PROTOCOL + 1 }],
  ["role", { auth: { role: "node", deviceToken: "unused" } }],
  ["missing auth", { auth: null }],
]) {
  test(`invalid hello (${label}) closes without publishing readiness or credentials`, async (context) => {
    const { peers, states, hello, tokens, hellos, tick } = fixture(context);
    peers[0].challenge();
    peers[0].reply({ ok: true, payload: { ...hello, ...change } });
    await Promise.resolve();
    assert.equal(states.at(-1).state, "error");
    assert.equal(peers[0].readyState, 3);
    assert.deepEqual(tokens, []);
    assert.deepEqual(hellos, []);
    tick(30000);
    assert.equal(peers.length, 1);
  });
}

test("missing challenge and missing connect response each retire their socket", async (context) => {
  const { peers, tick, states } = fixture(context);
  tick(12000);
  assert.match(states.at(-1).detail, /challenge timed out/);
  assert.equal(peers[0].readyState, 3);
  tick(1200);
  tick(11000);
  peers[1].challenge();
  tick(1000);
  assert.equal(peers[1].readyState, 1);
  tick(11000);
  await Promise.resolve();
  assert.match(states.at(-1).detail, /connect timed out/);
  assert.equal(peers[1].readyState, 3);
});

for (const [nonce, timestamp] of [["", 0], ["nonce", -1], ["nonce", 1.5]]) {
  test(`rejects invalid challenge fields ${JSON.stringify([nonce, timestamp])}`, (context) => {
    const { peers, states } = fixture(context);
    peers[0].challenge(nonce, timestamp);
    assert.equal(peers[0].sent.length, 0);
    assert.equal(peers[0].readyState, 3);
    assert.match(states.at(-1).detail, /malformed challenge/);
  });
}

for (const v2 of [false, true]) {
  test(`signature expiry retries once with a fresh v${v2 ? 2 : 3} challenge`, async (context) => {
    const { peers, states, tick } = fixture(context, { v2 });
    const code = "DEVICE_AUTH_SIGNATURE_EXPIRED";
    peers[0].challenge();
    peers[0].reply({ ok: false, error: { code: "INVALID_REQUEST", details: { code } } });
    await Promise.resolve();
    assert.equal(peers[0].readyState, 3);
    assert.equal(peers[0].sent.length, 1);
    tick(60);
    assert.equal(peers[1].sent.length, 0);
    peers[1].challenge("second", 2000);
    const params = peers[1].sent[0].params;
    assert.equal(params.device.signature, v2 ? "v2" : "v3");
    assert.equal(params.device.nonce, "second");
    assert.equal(params.device.signedAt, 2000);
    assert.deepEqual(params.auth, peers[0].sent[0].params.auth);
    peers[1].reply({ ok: false, error: { code } });
    await Promise.resolve();
    assert.equal(states.at(-1).state, "error");
    assert.match(states.at(-1).detail, /DEVICE_AUTH_SIGNATURE_EXPIRED/);
    tick(30000);
    assert.equal(peers.length, 2);
  });
}

test("pairing decisions affect only the socket waiting for approval", async (context) => {
  const { peers, events, states, tick } = fixture(context);
  const [first] = peers;
  first.event("device.pair.resolved", { decision: "approved" });
  first.challenge();
  first.reply({ ok: false, error: { code: "NOT_PAIRED" } });
  await Promise.resolve();
  assert.equal(states.at(-1).state, "waiting-approval");
  first.event("status", {});
  assert.deepEqual(events, []);
  first.event("device.pair.resolved", { decision: "approved" });
  tick(60);
  assert.equal(peers.length, 2);
});

test("stop and restart discard a resolved hello and late callbacks from its generation", async (context) => {
  const { peers, socket, states, hello, hellos, tokens, events } = fixture(context);
  const [first] = peers;
  first.challenge();
  first.reply({ ok: true, payload: hello });
  socket.stop();
  socket.start();
  first.close();
  first.onerror();
  first.event("status", {});
  await Promise.resolve();
  assert.deepEqual(hellos, []);
  assert.deepEqual(tokens, []);
  assert.deepEqual(events, []);
  assert.equal(states.at(-1).state, "connecting");
  peers[1].challenge();
  peers[1].reply({ ok: true, payload: hello });
  await Promise.resolve();
  assert.equal(hellos.length, 1);
});

test("remote close during connect preserves reconnect state and stop cancels backoff", async (context) => {
  const { peers, states, socket, tick } = fixture(context);
  peers[0].challenge();
  peers[0].close();
  await Promise.resolve();
  assert.equal(states.at(-1).state, "reconnecting");
  socket.stop();
  tick(30000);
  assert.equal(peers.length, 1);
  socket.start();
  peers[1].close();
  tick(1200);
  assert.equal(peers.length, 3);
});

test("stop cancels immediate retry and resets credentials on restart", async (context) => {
  const { peers, socket, tick } = fixture(context);
  peers[0].challenge();
  peers[0].reply({ ok: false, error: { code: "AUTH_TOKEN_MISMATCH" } });
  await Promise.resolve();
  socket.stop();
  socket.start();
  tick(60);
  assert.equal(peers.length, 2);
  peers[1].challenge();
  assert.deepEqual(peers[1].sent[0].params.auth, { deviceToken: "initial" });
});
