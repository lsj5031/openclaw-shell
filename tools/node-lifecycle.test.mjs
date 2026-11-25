import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const sockets = [];
let persisted = JSON.stringify({ tokens: { example: { operator: "test-token" } } });
let writable = true;
const signal = initial => {
  let value = initial;
  const read = () => value;
  read.set = next => { value = next; };
  read.update = update => { value = update(value); };
  return read;
};
class Socket {
  constructor(role, url, credentials, profile, hooks, plaintext, commands = []) {
    Object.assign(this, { role, url, credentials, commands });
    sockets.push(this);
  }
  start() {}
  stop() { this.stopped = true; }
}
globalThis.nodeLifecycleFixture = {
  signal, Socket,
  Profile: {
    readState: () => persisted,
    writeState: next => {
      if (!writable) throw Error("read-only fixture");
      persisted = next;
    },
    load: () => JSON.stringify({ gatewayId: "example", deviceId: "example-device",
      gatewayUrl: "wss://example.invalid", nodeToken: "node-fixture", settings: {} }),
    acquireNodeLock: () => true, releaseNodeLock() {}, oldAppRunning: () => false, log() {},
  },
};
const mocks = {
  nsh: "export const { signal } = globalThis.nodeLifecycleFixture; export function openUrl() { throw Error('unexpected openUrl'); }",
  "openclaw-shell/native": "export const { Profile } = globalThis.nodeLifecycleFixture",
  "./gateway/socket": "export const { Socket: GatewaySocket } = globalThis.nodeLifecycleFixture",
  "./gateway/node": "export function dispatchInvoke() {}",
};
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(mocks, specifier)) {
      return { url: `data:text/javascript,${encodeURIComponent(mocks[specifier])}`, shortCircuit: true };
    }
    if (specifier.startsWith(".") && !/\.\w+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

test("node off survives watcher checks, restart and a failed attempt to re-enable", async context => {
  context.mock.timers.enable({ apis: ["setInterval"] });
  const state = await import("../lib/state.ts");
  context.after(() => state.stop());
  const nodes = () => sockets.filter(socket => socket.role === "node");
  state.start();
  assert.equal(nodes().length, 1);
  assert.equal(sockets[0].credentials[0].source, "state");
  state.turnOffNode();
  assert.ok(nodes()[0].stopped);
  context.mock.timers.tick(15000);
  assert.equal(nodes().length, 1);
  state.stop();
  state.start();
  assert.equal(nodes().length, 1);
  writable = false;
  state.restartNode();
  assert.equal(nodes().length, 1);
  writable = true;
  state.restartNode();
  assert.equal(nodes().length, 2);
  assert.equal(nodes().at(-1).commands.includes("system.run"), false);
  const approval = { executable: "C:\\Tools\\sample.exe", args: ["--version"] };
  assert.equal(state.patchConfig({ tierB: true }), false);
  assert.equal(state.patchConfig({ allowlist: [approval], tierB: true }), true);
  assert.ok(nodes().at(-1).commands.includes("system.run"));
  writable = false;
  assert.equal(state.patchConfig({ allowlist: [] }), false);
  assert.equal(state.config().tierB, false);
  assert.equal(nodes().at(-1).commands.includes("system.run"), false);
  writable = true;
  const starts = nodes().length;
  state.stop();
  context.mock.timers.tick(15000);
  assert.equal(nodes().length, starts);
});

test("unrestricted commands require an explicit saved choice and revocation takes effect immediately", async context => {
  const state = await import("../lib/state.ts");
  context.after(() => { state.stop(); writable = true; });
  const allowlist = [{ executable: "C:\\Tools\\sample.exe", args: [] }];
  for (const policy of [null, {}, { allowAllCommands: "true" }, { tierB: true, allowlist }, { allowAllCommands: true }]) {
    persisted = policy === null ? "" : JSON.stringify(policy);
    const original = persisted;
    state.start();
    assert.equal(state.config().allowAllCommands, policy?.allowAllCommands === true);
    assert.equal(state.config().tierB, policy?.tierB === true);
    assert.equal(persisted, original);
    state.stop();
  }
  state.start();
  writable = false;
  assert.equal(state.patchConfig({ allowAllCommands: false }), false);
  assert.equal(state.config().allowAllCommands, false);
  assert.equal(sockets.at(-1).commands.includes("system.run"), false);
});
