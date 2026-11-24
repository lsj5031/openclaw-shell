import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const modules = {
  nsh: `export const signal = value => Object.assign(() => value, { set: next => value = next, update: fn => value = fn(value) });`,
  "openclaw-shell/native": `export const Profile = { readState: () => '', writeState() {}, log() {}, releaseNodeLock() {}, oldAppRunning: () => false, load: () => JSON.stringify({gatewayUrl:'wss://fixture.invalid',gatewayId:'fixture',deviceId:'fixture', settings:{EnableNodeMode:false}}) };`,
  "./gateway/node": `export const dispatchInvoke = () => {};`,
  "./gateway/socket": `export const GatewaySocket = class { constructor(role, url, credentials, profile, hooks) { this.hooks = hooks; globalThis.fixtureHooks = hooks; } start() { this.hooks.onState('ready'); } stop() {} request(method, args) { return globalThis.fixtureRequest(method, args); } };`,
};
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(modules, specifier)) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(modules[specifier])}` };
    if (specifier.startsWith("./") && context.parentURL?.endsWith("/state.ts")) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const state = await import("../lib/state.ts");
const { textOf } = await import("../lib/model/timeline.ts");
const turns = () => state.timeline().map(textOf);
const page = (text, rest = {}) => ({ messages: [{ id: text, role: "assistant", content: text }], ...rest });

test("session routing, reconnect, paging, creation, deletion and retry", async () => {
  let keys = ["A", "B"];
  const histories = [];
  const sends = [];
  globalThis.fixtureRequest = async (method, args) => {
    if (method === "sessions.list") return { sessions: keys.map(key => ({ key })) };
    if (method === "sessions.create") { keys.push("C"); return { key: "C" }; }
    if (method === "sessions.delete") { keys = keys.filter(key => key !== args.key); return {}; }
    if (method === "chat.history") return new Promise(resolve => histories.push({ args, resolve }));
    if (method === "chat.send") return new Promise((resolve, reject) => sends.push({ args, resolve, reject }));
    return {};
  };
  state.start();
  try {
    const first = state.openSession("A");
    state.editDraft("For A");
    const second = state.openSession("B");
    globalThis.fixtureHooks.onEvent("chat", { sessionKey: "A", runId: "foreign", deltaText: "wrong chat" });
    globalThis.fixtureHooks.onEvent("session.message", { sessionKey: "B", message: { id: "new", role: "assistant", content: "new reply" } });
    histories[1].resolve(page("B history", { olderCursor: "older" }));
    await second;
    histories[0].resolve(page("A history"));
    await first;
    assert.deepEqual(turns(), ["B history", "new reply"]);
    assert.equal(state.drafts().A, "For A");
    const older = state.loadHistory(true);
    assert.deepEqual(histories[2].args, { sessionKey: "B", cursor: "older" });
    histories[2].resolve(page("earlier"));
    await older;
    assert.deepEqual(turns(), ["earlier", "B history", "new reply"]);
    state.editDraft("retry this");
    state.operatorState.set("reconnecting");
    assert.equal(await state.send("retry this"), false);
    state.operatorState.set("ready");
    const fail = state.send("retry this");
    sends[0].reject(Error("timed out"));
    assert.equal(await fail, false);
    assert.equal(state.drafts().B, "retry this");
    assert.ok(!turns().includes("retry this"));
    const success = state.send("retry this");
    assert.equal(sends[1].args.idempotencyKey, sends[0].args.idempotencyKey);
    state.editDraft("next draft");
    sends[1].resolve({});
    await success;
    assert.equal(state.drafts().B, "next draft");
    globalThis.fixtureHooks.onHello({});
    assert.equal(histories[3].args.sessionKey, "B");
    histories[3].resolve(page("missed while offline"));
    await new Promise(setImmediate);
    assert.deepEqual(turns(), ["missed while offline"]);
    keys = [];
    await state.refreshSessions();
    assert.equal(state.activeKey(), "");
    state.editDraft("first turn");
    const create = state.newSession();
    await new Promise(setImmediate);
    assert.equal(state.activeKey(), "C");
    histories[4].resolve({ messages: [] });
    await create;
    assert.equal(state.drafts().C, "first turn");
    await state.deleteSession("C");
    assert.equal(state.activeKey(), "");
  } finally {
    state.stop();
  }
});
