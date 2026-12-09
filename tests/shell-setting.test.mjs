import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// The Settings switch calls the same two functions this file checks: config()
// for the stored value and patchConfig() to write it.
let disk = "";
globalThis.fixtureNative = {
  readState: () => disk,
  writeState: (contents) => { disk = contents; },
  load: () => JSON.stringify({ gatewayUrl: "wss://fixture.invalid", gatewayId: "fixture", deviceId: "fixture" }),
  log() {},
  releaseNodeLock() {},
  oldAppRunning: () => false,
  clearGateway() {},
  acquireNodeLock: () => true,
};

const modules = {
  nsh: `export const openUrl = () => {};
    export const Notifications = { show: async () => {} };
    export const signal = value => Object.assign(() => value, { set: next => value = next, update: fn => value = fn(value) });`,
  "openclaw-shell/native": `export const Profile = globalThis.fixtureNative;`,
  "./gateway/node": `export const dispatchInvoke = () => {};`,
  "./gateway/socket": `export class GatewaySocket { start() {} stop() {} }`,
};
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(modules, specifier)) {
      return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(modules[specifier])}` };
    }
    if (specifier.startsWith("./") && !/\.[a-z]+$/i.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const state = await import("../lib/state.ts");
const { actionPermission } = await import("../lib/gateway/protocol.ts");

const policy = () => ({
  tierB: state.config().tierB,
  allowlist: state.config().allowlist,
  allowAllCommands: state.config().allowAllCommands,
  allowShellInterpreters: state.config().allowShellInterpreters,
});
const shellRun = { command: ["cmd.exe", "/c", "whoami"] };

test("the switch is off by default and a hand-edited key is read", () => {
  disk = "";
  state.reloadConfig();
  assert.equal(state.config().allowShellInterpreters, false);

  disk = JSON.stringify({ allowAllCommands: true, allowShellInterpreters: true });
  state.reloadConfig();
  assert.equal(state.config().allowShellInterpreters, true);
});

test("the switch writes allowShellInterpreters to state", () => {
  disk = JSON.stringify({ allowAllCommands: true });
  state.reloadConfig();
  assert.equal(state.patchConfig({ allowShellInterpreters: true }), true);
  assert.equal(JSON.parse(disk).allowShellInterpreters, true);
  assert.equal(state.config().allowShellInterpreters, true);

  assert.equal(state.patchConfig({ allowShellInterpreters: false }), true);
  assert.equal(JSON.parse(disk).allowShellInterpreters, false);
  assert.equal(state.config().allowShellInterpreters, false);
});

test("a shell command is refused while the switch is off", () => {
  disk = JSON.stringify({ allowAllCommands: true });
  state.reloadConfig();
  assert.equal(actionPermission(policy(), "system.run", shellRun), "PERMISSION_DENIED");
  assert.equal(actionPermission(policy(), "system.run.prepare", shellRun), "PERMISSION_DENIED");

  assert.equal(state.patchConfig({ allowShellInterpreters: true }), true);
  assert.equal(actionPermission(policy(), "system.run", shellRun), null);
  // The switch does not widen anything else: a plain program was always allowed
  // with remote commands on, and it still is.
  assert.equal(actionPermission(policy(), "system.run", { command: ["C:\\Tools\\status.exe"] }), null);
});
