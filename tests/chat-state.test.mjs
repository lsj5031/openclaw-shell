import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { fixtureJpeg, fixturePng, inboundJpeg } from "./chat-recovery-peer.ts";

const existingProfile = {
  gatewayUrl: "wss://fixture.invalid",
  gatewayId: "fixture",
  deviceId: "fixture",
  sharedGatewayToken: "shared",
  settings: { EnableNodeMode: false },
};

globalThis.fixtureNative = {
  openArtifactPdf: (...args) => globalThis.fixtureOpenPdf(...args),
  saveArtifactPdf: (...args) => globalThis.fixtureSavePdf(...args),
  readState: () => "",
  writeState() {},
  log() {},
  releaseNodeLock() {},
  oldAppRunning: () => false,
  clearGateway: () => { globalThis.fixtureClearGateway = (globalThis.fixtureClearGateway ?? 0) + 1; },
  load: () => JSON.stringify(existingProfile),
};

globalThis.FixtureSocket = class {
  epoch = 1;
  constructor(role, url, credentials, profile, hooks, allowedPlaintext) {
    Object.assign(this, { role, url, credentials, profile, hooks, allowedPlaintext });
    globalThis.fixtureHooks = hooks;
    globalThis.fixtureSocket = this;
  }
  start() { this.hooks.onState(this.hooks.sign ? "connecting" : "ready"); }
  stop() { this.stopped = true; }
  request(method, args) { return globalThis.fixtureRequest(method, args, this); }
  async requestAttempt(method, args, epoch) {
    try {
      return { kind: "response", epoch, frame: { ok: true, payload: await this.request(method, args) } };
    } catch {
      return { kind: "handoffOutcomeUnknown", epoch };
    }
  }
};

const modules = {
  nsh: `export const openUrl = url => globalThis.fixtureOpenUrl(url); export const signal = value => Object.assign(() => value, { set: next => value = next, update: fn => value = fn(value) });`,
  "openclaw-shell/native": `export const Profile = globalThis.fixtureNative;`,
  "./gateway/node": `export const dispatchInvoke = () => {};`,
  "./gateway/socket": `export const GatewaySocket = globalThis.FixtureSocket;`,
};
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(modules, specifier)) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(modules[specifier])}` };
    if (specifier.startsWith("./") && !/\.[a-z]+$/i.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const state = await import("../lib/state.ts");
const { applyChatEvent, commitMessage, historyMessages, textOf } = await import("../lib/model/timeline.ts");
const turns = () => state.timeline().map(textOf);
const page = (text, rest = {}) => ({ messages: [{ id: text, role: "assistant", content: text }], ...rest });
const basicHello = {
  protocol: 4, server: { version: "2026.10.8" },
  auth: { role: "operator", scopes: ["operator.admin"] }, features: { methods: ["chat.history", "chat.send"] },
};

test("inbound JPEG requires scoped ticket metadata, matching media bytes and bounded dimensions", async (context) => {
  setupFixture(context);
  globalThis.fixtureRequest = async method => method === "sessions.list"
    ? { sessions: [{ key: "A", isMain: true }] }
    : { messages: [] };
  const socket = globalThis.fixtureSocket;
  socket.operatorHttpToken = "fixture-operator";
  socket.hooks.onHello({ ...basicHello, controlUiBasePath: "/dashboard" });
  await state.openSession("A");

  const source = `media://inbound/${inboundJpeg}`;
  const mimeType = "image/jpeg";
  const bytes = Buffer.from(fixtureJpeg, "base64");
  const oversizedFrame = Buffer.from(bytes);
  oversizedFrame.writeUInt16BE(4097, oversizedFrame.indexOf(Buffer.from([0xff, 0xc0])) + 7);
  const metadata = {
    available: true, mimeType, sizeBytes: bytes.length, mediaTicket: "fixture-ticket",
    mediaTicketExpiresAt: "2099-01-01T00:00:00.000Z",
  };
  const byteLimit = 2 * 1024 * 1024;
  const jpegAppSegment = Buffer.alloc(0x10001);
  jpegAppSegment.writeUInt16BE(0xffef);
  jpegAppSegment.writeUInt16BE(0xffff, 2);
  const oversizedBody = Buffer.concat([bytes.subarray(0, 2), ...Array(32).fill(jpegAppSegment), bytes.subarray(2)]);
  const reply = (body = bytes, type = mimeType, init = {}) =>
    new Response(body, { headers: { "content-type": type }, ...init });
  const cases = [
    { name: "valid", expected: bytes },
    { name: "metadata MIME mismatch", meta: { mimeType: "image/png" } },
    { name: "unavailable", meta: { available: false } },
    { name: "expired ticket", meta: { mediaTicketExpiresAt: "2000-01-01T00:00:00.000Z" } },
    { name: "oversized metadata", meta: { sizeBytes: byteLimit + 1 } },
    { name: "HTTP MIME mismatch", body: () => reply(bytes, "image/png") },
    { name: "HTTP failure", body: () => reply(bytes, mimeType, { status: 404 }) },
    { name: "wrong bytes", body: () => reply(Buffer.from(fixturePng, "base64")) },
    { name: "truncated JPEG", body: () => reply(bytes.subarray(0, -2)) },
    { name: "oversized frame", body: () => reply(oversizedFrame) },
    { name: "oversized response stream", body: () => reply(oversizedBody) },
    { name: "failed request", body: () => { throw Error("Fixture download failed"); } },
  ];
  const realFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = realFetch; });
  for (const entry of cases) {
    const requests = [];
    globalThis.fetch = async (url, init) => {
      requests.push({ url: new URL(url), init });
      return requests.length === 1 ? Response.json({ ...metadata, ...entry.meta }) : (entry.body ?? reply)();
    };
    const signal = new AbortController().signal;
    const received = await state.loadInboundImage(source, mimeType, signal);
    if (entry.expected) assert.ok(received?.equals(entry.expected), entry.name);
    else assert.ok(received === null, entry.name);
    assert.equal(requests.length, entry.meta ? 1 : 2, entry.name);
    for (const { url, init } of requests) {
      assert.equal(url.origin, "https://fixture.invalid");
      assert.equal(url.pathname, "/dashboard/__openclaw__/assistant-media");
      assert.equal(url.searchParams.get("sessionKey"), "A");
      assert.equal(url.searchParams.get("source"), source);
      assert.equal(url.searchParams.has("token"), false);
      assert.equal(init.signal, signal);
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
    }
    assert.equal(requests[0].url.searchParams.get("meta"), "1");
    assert.deepEqual(requests[0].init.headers, { Authorization: "Bearer fixture-operator" });
    assert.equal(requests[0].url.searchParams.has("mediaTicket"), false);
    if (requests[1]) {
      assert.equal(requests[1].url.searchParams.get("mediaTicket"), "fixture-ticket");
      assert.deepEqual(requests[1].init.headers, { Accept: mimeType });
    }
  }
});

function setupFixture(context, initialState = {}) {
  const bridge = globalThis.fixtureNative;
  const original = { ...bridge };
  const fixture = { profile: existingProfile, persisted: initialState, previews: [], saves: [], signatures: [] };
  const candidate = (url, token, friendlyName) => ({
    ...existingProfile,
    gatewayUrl: url,
    gatewayId: "shell-candidate",
    deviceId: "shell-device",
    sharedGatewayToken: token,
    friendlyName,
  });
  Object.assign(bridge, {
    readState: () => JSON.stringify(fixture.persisted),
    writeState: (next) => {
      if (fixture.writeError) throw fixture.writeError;
      fixture.persisted = JSON.parse(next);
    },
    load: () => JSON.stringify(fixture.profile),
    previewGateway: (...args) => {
      fixture.previews.push(args);
      return JSON.stringify(candidate(...args));
    },
    signShell: (payload) => {
      fixture.signatures.push(payload);
      return "shell-signature";
    },
    saveGateway: (...args) => {
      fixture.saves.push(args);
      if (fixture.saveError) throw fixture.saveError;
      fixture.profile = candidate(...args);
      return JSON.stringify(fixture.profile);
    },
  });
  globalThis.fixtureRequest = async () => ({});
  context.after(() => {
    state.stop();
    for (const key of Object.keys(bridge)) if (!Object.hasOwn(original, key)) delete bridge[key];
    Object.assign(bridge, original);
  });
  state.start();
  return fixture;
}

test("display preferences preserve supplied thinking across history, chat snapshots and commits", async () => {
  const reply = id => ({ role: "assistant", id, content: [
    { type: "thinking", thinking: `Summary ${id}` }, { type: "text", text: `Answer ${id}` },
  ] });
  let reads = 0;
  globalThis.fixtureRequest = async method => {
    if (method !== "chat.history") return {};
    reads++;
    return { messages: [reply("saved")] };
  };
  state.start();
  try {
    await state.openSession("example");
    const emit = globalThis.fixtureHooks.onEvent;
    emit("chat", { sessionKey: "example", runId: "live", state: "delta", message: reply("live") });
    emit("session.message", { sessionKey: "example", message: reply("committed") });
    const loaded = state.timeline();
    assert.equal(state.config().showThinking, false);
    assert.deepEqual(loaded.flatMap(message => message.blocks.filter(block => block.kind === "thinking").map(block => block.text)).sort(),
      ["Summary committed", "Summary live", "Summary saved"]);
    for (const showThinking of [true, false]) {
      assert.equal(state.patchConfig({ showThinking }), true);
      assert.equal(state.timeline(), loaded);
    }
    assert.equal(reads, 1);
  } finally {
    state.stop();
  }
});

test("a tool result replaces only its matching rows and a replay preserves the timeline", () => {
  const timeline = Array.from({ length: 2000 }, (_, index) => ({
    id: `row-${index}`, role: "assistant", ts: index,
    blocks: [{ kind: "tool", id: `tool-${index}`, name: "status", args: "{}", status: "running" }],
  }));
  const event = { message: { role: "toolResult", toolCallId: "tool-1200", content: "complete" } };
  const opts = { showThinking: false };
  const next = commitMessage(timeline, event, opts);
  assert.equal(next.filter((row, index) => row !== timeline[index]).length, 1);
  assert.equal(next[1200].blocks[0].status, "ok");
  assert.equal(timeline[1200].blocks[0].status, "running");
  assert.equal(commitMessage(next, event, opts), next);
});

for (const scenario of ["unaccepted", "accepted", "capability downgrade"]) {
  test(`scripted lost ACK with ${scenario}`, async (context) => {
    const accepted = scenario !== "unaccepted";
    context.after(() => state.stop());
    const hello = {
      ...basicHello,
      server: { version: "shell-scripted", namespace: "fixture-boot" },
      auth: { ...basicHello.auth, principal: "fixture-operator" },
      features: { methods: [...basicHello.features.methods, "sessions.messages.subscribe", "chat.abort"] },
    };
    const abortResponse = Promise.withResolvers();
    const sending = Promise.withResolvers();
    const frames = [];
    let heldHistory;
    let run;
    let recovered = false;
    const scope = { sessionKey: "A", sessionId: "A-instance" };
    const own = { id: "user-owned", role: "user", content: "same text", timestamp: 2 };
    const peer = { ...own, id: "user-peer", timestamp: 1 };
    globalThis.fixtureRequest = async (method, args) => {
      frames.push({ method, args });
      if (method === "sessions.list") return { sessions: [{ key: "A" }] };
      if (method === "chat.history") {
        if (args.sessionKey !== "A") return { sessionKey: args.sessionKey, sessionId: "B-instance", messages: [] };
        if (heldHistory) await heldHistory.promise;
        return {
          ...scope, messages: recovered ? accepted ? [peer, own] : [peer] : [],
          ...(recovered && accepted ? {
            inputReceipts: [{ runId: run, state: "consumed", consumedByEventId: own.id }],
            inFlightRun: { runId: run, text: "" },
          } : {}),
        };
      }
      if (method === "chat.send") {
        run = args.idempotencyKey;
        return sending.promise;
      }
      if (method === "chat.abort") return abortResponse.promise;
      return {};
    };
    state.startScriptedChat({ ...existingProfile, gatewayUrl: "ws://127.0.0.1:1" }, () => "scripted", {
      now: () => 500, uuid: () => "initial-key",
    });
    const socket = globalThis.fixtureSocket;
    socket.hooks.onState("ready");
    socket.hooks.onHello(hello);
    await new Promise(setImmediate);
    await state.openSession("A");
    state.editDraft("same text");
    const request = state.send("same text");
    state.editDraft("newer text");
    socket.hooks.onState("reconnecting");
    socket.epoch = 2;
    if (scenario === "capability downgrade") {
      socket.hooks.onState("ready");
      socket.hooks.onHello(basicHello);
      sending.reject(Error("socket closed"));
      assert.equal(await request, false);
      assert.equal(state.chatControls().status, "Delivery unconfirmed");
      assert.equal(state.retainedChatInput(), null);
      assert.equal(state.canSubmitChat("newer text", 0), true);
      assert.equal(state.chatControls().target, null);
      return;
    }
    sending.reject(Error("socket closed"));
    assert.equal(await request, false);
    assert.equal(state.drafts().A, "newer text");
    assert.equal(state.chatControls().target, null);
    recovered = true;
    socket.hooks.onState("ready");
    socket.hooks.onHello(hello);
    await new Promise(setImmediate);
    assert.equal(frames.filter(({ method }) => method === "chat.send").length, 1);
    assert.deepEqual(state.timeline().map(({ id }) => id), accepted ? [peer.id, own.id] : [peer.id]);
    if (!accepted) {
      assert.equal(state.chatControls().status, "Delivery unconfirmed");
      assert.equal(await state.send("same text"), false);
      await state.abort();
      assert.equal(frames.some(({ method }) => method === "chat.abort"), false);
      return;
    }
    assert.equal(state.chatControls().status, "Starting");
    await state.openSession("B");
    heldHistory = Promise.withResolvers();
    const reopening = state.openSession("A");
    await new Promise(setImmediate);
    assert.equal(state.loadingHistory(), true);
    assert.equal(state.chatControls().target, null);
    await state.abort();
    assert.equal(frames.some(({ method }) => method === "chat.abort"), false);
    heldHistory.resolve();
    await reopening;
    const emit = (payload, epoch = socket.epoch) => socket.hooks.onEvent("chat", { ...scope, ...payload }, socket, { epoch });
    emit({ runId: run, state: "final" }, 1);
    assert.equal(state.chatControls().target, run);
    const abort = state.abort();
    await state.abort();
    emit({ runId: "successor", state: "status" });
    assert.deepEqual(frames.filter(({ method }) => method === "chat.abort").map(({ args }) => args), [{ sessionKey: "A", runId: run }]);
    heldHistory = Promise.withResolvers();
    const refresh = state.loadHistory(false);
    abortResponse.resolve({ ok: true, aborted: true, runIds: [run] });
    await abort;
    heldHistory.resolve();
    await refresh;
    emit({ runId: run, state: "delta", text: "late token" });
    assert.equal(state.chatControls().status, "Stopped");
    assert.deepEqual(state.timeline().map(({ id }) => id), [peer.id, own.id]);
    assert.equal(state.chatControls().target, null);
  });
}

test("session routing, reconnect, paging, creation, deletion and ambiguous delivery", async () => {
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
    globalThis.fixtureHooks.onHello(basicHello);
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
    assert.equal(state.drafts().B, "");
    assert.equal(state.chatControls().status, "Delivery unconfirmed");
    assert.equal(state.retainedChatInput().params.message, "retry this");
    assert.ok(!turns().includes("retry this"));
    assert.equal(await state.send("retry this"), false);
    assert.equal(sends.length, 1);
    state.allowChatReplacement();
    const success = state.send("retry this");
    assert.notEqual(sends[1].args.idempotencyKey, sends[0].args.idempotencyKey);
    state.editDraft("next draft");
    sends[1].resolve({ runId: sends[1].args.idempotencyKey, status: "started" });
    await success;
    assert.equal(state.drafts().B, "next draft");
    globalThis.fixtureHooks.onHello(basicHello);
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

test("opening an unread session acknowledges its gateway marker and refreshes the unread count", async () => {
  let unread = 1;
  const invalidCounts = [true, "1", 1.5, -1, Infinity, Number.MAX_SAFE_INTEGER + 1];
  const acknowledgements = [];
  globalThis.fixtureRequest = async (method, args) => {
    if (method === "sessions.list") return { sessions: [
      { key: "read", updatedAt: 20 },
      { key: "unread", unread, updatedAt: 10, markedUnreadAt: 7 },
      ...invalidCounts.map((count, index) => ({ key: `invalid-${index}`, unread: count })),
    ] };
    if (method === "sessions.patch") {
      acknowledgements.push(args);
      unread = 0;
    }
    if (method === "chat.history") return { messages: [] };
    return {};
  };
  state.start();
  try {
    globalThis.fixtureHooks.onHello({});
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    for (const [index] of invalidCounts.entries()) {
      assert.equal(state.sessions().find((row) => row.key === `invalid-${index}`).unread, 0);
      await state.openSession(`invalid-${index}`);
    }
    await state.openSession("unread");
    assert.deepEqual(acknowledgements, [{ key: "unread", unread: false, expectedMarkedUnreadAt: 7 }]);
    await state.refreshSessions();
    assert.equal(state.sessions().find((row) => row.key === "unread").unread, 0);
    assert.equal(state.activeKey(), "unread");
  } finally {
    state.stop();
  }
});

const approvalHello = { ...basicHello, features: { methods: ["exec.approval.list"] } };
const approvalRow = (id, request = {}, now = Date.now()) => ({
  approvalKind: "exec", id, createdAtMs: now, expiresAtMs: now + 60_000,
  request: { sessionKey: "main", sessionId: "main-instance", command: `fixture ${id}`, allowedDecisions: ["allow-once", "deny"], ...request },
});

function approvalFixture(context, sessionList = () => ({ sessions: [{ key: "main", sessionId: "main-instance" }] }),
  otherRequest = () => ({})) {
  setupFixture(context);
  const lists = [];
  const decisions = [];
  globalThis.fixtureRequest = async (method, args) => {
    if (method === "sessions.list") return sessionList();
    if (method === "exec.approval.list") {
      const list = Promise.withResolvers();
      lists.push(list);
      return list.promise;
    }
    if (method === "exec.approval.resolve") decisions.push(args);
    return otherRequest(method, args);
  };
  const socket = globalThis.fixtureSocket;
  const hello = (epoch, payload = approvalHello) => {
    socket.epoch = epoch;
    socket.hooks.onState("ready");
    socket.hooks.onHello(payload);
  };
  const drop = () => {
    socket.epoch = null;
    socket.hooks.onState("reconnecting");
  };
  const event = (event, payload, epoch = socket.epoch) => socket.hooks.onEvent(event, payload, socket, { epoch });
  return { lists, decisions, hello, drop, event };
}

for (const order of ["sessions first", "approvals first"]) {
  test(`a same-key replacement keeps only its own approval with ${order}`, async (context) => {
    const original = { sessions: [{ key: "main", sessionId: "main-original" }] };
    const replacement = { sessions: [{ key: "main", sessionId: "main-replacement" }] };
    const sessionList = Promise.withResolvers();
    let currentList = original;
    const { lists, decisions, hello, drop, event } = approvalFixture(context, () => currentList);
    const old = approvalRow("old", { sessionId: "main-original" });
    const ambiguous = approvalRow("ambiguous", { sessionId: undefined });
    const current = approvalRow("current", { sessionId: "main-replacement" });
    const unrelated = approvalRow("unrelated", { sessionId: "main-unrelated" });
    const malformed = approvalRow("malformed-id", { sessionId: 42 });
    const snapshot = [old, ambiguous, current, unrelated, malformed];

    hello(1);
    lists[0].resolve([old, ambiguous]);
    await new Promise(setImmediate);
    assert.equal(state.activeKey(), "main");
    assert.deepEqual(state.chatApprovals().map(({ id }) => id), ["old", "ambiguous"]);
    assert.equal(state.canDecideChatApproval(state.chatApprovals()[0], "deny"), true);

    drop();
    currentList = sessionList.promise;
    hello(2);
    if (order === "sessions first") {
      sessionList.resolve(replacement);
    } else {
      lists[1].resolve(snapshot);
    }
    await new Promise(setImmediate);
    assert.equal(state.sessions()[0].sessionId, order === "sessions first" ? "main-replacement" : "main-original");
    assert.deepEqual(state.chatApprovals().map(({ id }) => id), order === "sessions first" ? [] : ["old", "ambiguous", "malformed-id"]);
    for (const { id } of snapshot) await state.decideChatApproval(id, "deny");
    assert.deepEqual(decisions, []);
    for (const item of state.chatApprovals()) {
      assert.equal(state.canDecideChatApproval(item, "allow-once"), false);
      assert.equal(state.canDecideChatApproval(item, "deny"), false);
    }

    if (order === "sessions first") lists[1].resolve(snapshot);
    else sessionList.resolve(replacement);
    await new Promise(setImmediate);
    assert.equal(state.sessions()[0].sessionId, "main-replacement");
    assert.deepEqual(state.chatApprovals().map(({ id, details }) => [id, details]), [["current", "fixture current"]]);

    for (const row of [old, ambiguous, unrelated, malformed]) {
      event("exec.approval.requested", row);
      await state.decideChatApproval(row.id, "deny");
    }
    assert.deepEqual(state.chatApprovals().map(({ id }) => id), ["current"]);
    assert.deepEqual(decisions, []);
    await state.decideChatApproval("current", "deny");
    assert.deepEqual(decisions, [{ id: "current", decision: "deny" }]);
    assert.deepEqual(state.chatApprovals(), []);

    drop();
    hello(3);
    lists[2].resolve(snapshot);
    await new Promise(setImmediate);
    assert.deepEqual(state.chatApprovals().map(({ id }) => id), ["current"]);
    await state.decideChatApproval("current", "allow-once");
    assert.deepEqual(decisions, [{ id: "current", decision: "deny" }, { id: "current", decision: "allow-once" }]);
    assert.deepEqual(state.chatApprovals(), []);
  });
}

test("approval decisions require exact IDs from the current session list and the request", async (context) => {
  let sessions = [{ key: "main", sessionId: "main-instance" }];
  const { lists, decisions, hello } = approvalFixture(context, () => ({ sessions }));
  const exact = approvalRow("exact");
  const missing = approvalRow("missing-id", { sessionId: undefined });
  const malformed = approvalRow("malformed-id", { sessionId: 42 });
  const different = approvalRow("different-id", { sessionId: "main-instance " });
  hello(1);
  lists[0].resolve([exact, missing, malformed, different]);
  await new Promise(setImmediate);

  for (const row of [missing, malformed, different]) await state.decideChatApproval(row.id, "deny");
  assert.deepEqual(decisions, []);
  assert.equal(state.chatApprovals().find((item) => item.id === exact.id)?.sessionId, "main-instance");

  for (const invalid of [
    [],
    [{ key: ["main"], sessionId: "main-instance" }],
    [null, { key: " ", sessionId: "main-instance" }],
    [{ key: "main" }],
    [{ key: "main", sessionId: 42 }],
    [{ key: "main", sessionId: " " }],
    [{ key: "main", sessionId: "main-instance" }, { key: "main", sessionId: "main-instance" }],
    [{ key: "main", sessionId: "different-instance", archived: true }, { key: "main", sessionId: "main-instance" }],
  ]) {
    sessions = invalid;
    await state.refreshSessions(true);
    assert.equal(state.activeKey(), "main");
    const cached = state.chatApprovals().find((item) => item.id === exact.id);
    assert.ok(cached);
    assert.equal(state.canDecideChatApproval(cached, "deny"), false);
    await state.decideChatApproval(exact.id, "deny");
    assert.deepEqual(decisions, []);
  }
  sessions = [{ key: "main", sessionId: "main-instance" }];
  await state.refreshSessions(true);
  await state.decideChatApproval(exact.id, "deny");
  assert.deepEqual(decisions, [{ id: exact.id, decision: "deny" }]);
});

test("overlapping lifecycle events require a list begun after the last event", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const reads = [];
  const { lists, decisions, hello, event, drop } = approvalFixture(context, () => {
    const read = Promise.withResolvers();
    reads.push(read);
    return read.promise;
  });
  const original = approvalRow("original");
  const current = approvalRow("current", { sessionId: "main-replacement" });
  const other = approvalRow("other", { sessionKey: "other", sessionId: "other-instance" });
  const originalPage = { sessions: [
    { key: "main", sessionId: "main-instance" }, { key: "other", sessionId: "other-instance" },
  ] };
  const replacementPage = { sessions: [
    { key: "main", sessionId: "main-replacement" }, { key: "other", sessionId: "other-replacement", unread: 3 },
  ] };
  hello(1);
  await state.openSession("main");
  lists[0].resolve([original, current, other]);
  await new Promise(setImmediate);
  event("sessions.changed", { key: "main", reason: "reset" });
  reads[0].resolve(originalPage);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals(), []);
  await state.decideChatApproval(original.id, "deny");
  assert.deepEqual(decisions, []);

  context.mock.timers.tick(400);
  assert.equal(reads.length, 2);
  event("session.deleted", { key: "other" });
  event("sessions.changed", { key: "main", reason: "reset" });
  reads[1].resolve(originalPage);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals(), []);

  context.mock.timers.tick(400);
  assert.equal(reads.length, 3);
  drop();
  hello(2);
  reads[2].resolve(replacementPage);
  lists[1].resolve([original, current, other]);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals(), []);
  reads[3].resolve(replacementPage);
  await new Promise(setImmediate);
  assert.equal(state.activeKey(), "main");
  assert.equal(state.sessions().find(({ key }) => key === "other").unread, 3);
  assert.deepEqual(state.chatApprovals().map(({ id }) => id), [current.id]);
  await state.decideChatApproval(current.id, "deny");
  assert.deepEqual(decisions, [{ id: current.id, decision: "deny" }]);
});

test("a reset preserves displayed approval details while waiting for replacement identity", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const replacement = Promise.withResolvers();
  let nextList = { sessions: [{ key: "main", sessionId: "main-instance" }] };
  const { lists, decisions, hello, event } = approvalFixture(context, () => nextList);
  const original = approvalRow("original");
  const current = approvalRow("current", { sessionId: "main-replacement" });
  hello(1);
  lists[0].resolve([original]);
  await new Promise(setImmediate);
  assert.equal(state.canDecideChatApproval(state.chatApprovals()[0], "deny"), true);

  event("sessions.changed", { key: "main", reason: "reset" });
  assert.deepEqual(state.chatApprovals().map(({ details }) => details), ["fixture original"]);
  for (const decision of ["allow-once", "deny"]) {
    assert.equal(state.canDecideChatApproval(state.chatApprovals()[0], decision), false);
    await state.decideChatApproval(original.id, decision);
  }
  assert.deepEqual(decisions, []);

  nextList = replacement.promise;
  context.mock.timers.tick(400);
  event("exec.approval.requested", current);
  replacement.resolve({ sessions: [{ key: "main", sessionId: "main-replacement" }] });
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals().map(({ id }) => id), [current.id]);
  assert.equal(state.canDecideChatApproval(state.chatApprovals()[0], "allow-once"), true);
});

test("delete completion fences older lists without retiring an already observed replacement", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const reads = [];
  const deletion = Promise.withResolvers();
  const { lists, decisions, hello, event } = approvalFixture(context, () => {
    const read = Promise.withResolvers();
    reads.push(read);
    return read.promise;
  }, (method) => method === "sessions.delete" ? deletion.promise : {});
  const oldPage = { sessions: [{ key: "main", sessionId: "main-instance" }] };
  const nextPage = { sessions: [{ key: "main", sessionId: "main-replacement" }] };
  const current = approvalRow("current", { sessionId: "main-replacement" });
  hello(1);
  reads[0].resolve(oldPage);
  lists[0].resolve([approvalRow("original")]);
  await new Promise(setImmediate);

  const deleting = state.deleteSession("main");
  event("session.deleted", { key: "main" });
  context.mock.timers.tick(400);
  reads[1].resolve(nextPage);
  event("exec.approval.requested", current);
  await new Promise(setImmediate);
  const inFlight = state.refreshSessions();
  deletion.resolve({});
  await new Promise(setImmediate);
  reads[2].resolve(nextPage);
  await inFlight;
  assert.equal(state.activeKey(), "main");
  assert.deepEqual(state.chatApprovals().map(({ id }) => id), [current.id]);
  await state.decideChatApproval(current.id, "deny");
  assert.deepEqual(decisions, []);
  reads[3].resolve(nextPage);
  await deleting;
  await state.decideChatApproval(current.id, "deny");
  assert.deepEqual(decisions, [{ id: current.id, decision: "deny" }]);
});

test("a reset rejects approvals for the retired ID even while the list still reports it", async (context) => {
  let sessionId = "main-original";
  const { lists, decisions, hello, event } = approvalFixture(context, () => ({ sessions: [{ key: "main", sessionId }] }));
  hello(1);
  await new Promise(setImmediate);
  event("sessions.changed", { key: "main", reason: "reset" });
  await state.refreshSessions();

  const old = approvalRow("old", { sessionId: "main-original" });
  const ambiguous = approvalRow("ambiguous", { sessionId: undefined });
  const current = approvalRow("current", { sessionId: "main-replacement" });
  lists[0].resolve([old, ambiguous, current]);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals(), []);
  await state.decideChatApproval("old", "deny");
  assert.deepEqual(decisions, []);

  sessionId = "main-replacement";
  await state.refreshSessions();
  assert.deepEqual(state.chatApprovals().map(({ id }) => id), ["current"]);
});

test("eligible hellos discover snapshot-only approvals with an empty or populated cache", async (context) => {
  const { lists, hello, drop } = approvalFixture(context);
  hello(1);
  assert.equal(lists.length, 1);
  lists[0].resolve([approvalRow("first"), approvalRow("unscoped", { sessionKey: null })]);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals().map((item) => item.id), ["first"]);
  assert.ok(state.isChatApprovalVerified(state.chatApprovals()[0]));

  drop();
  hello(2, { ...approvalHello, server: { version: "2026.11.8" } });
  lists[1].resolve([approvalRow("first"), approvalRow("offline")]);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals().map((item) => item.id).sort(), ["first", "offline"]);
});

test("an approval snapshot yields to newer requested, resolved and reset events", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const { lists, hello, event } = approvalFixture(context);
  hello(1);
  const fresh = approvalRow("updated", { command: "new details" });
  event("exec.approval.requested", fresh);
  event("exec.approval.requested", approvalRow("live-only"));
  event("exec.approval.resolved", { id: "never-seen" });
  event("sessions.changed", { key: "reset-chat", reason: "reset" });
  event("exec.approval.resolved", { id: "updated" }, 0);
  lists[0].resolve([
    approvalRow("updated"), approvalRow("never-seen"), approvalRow("snapshot-only"),
    approvalRow("reset", { sessionKey: "reset-chat" }),
    approvalRow("expired", {}, Date.now() - 60_001),
  ]);
  await new Promise(setImmediate);
  context.mock.timers.tick(400);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals().map(({ id, details }) => [id, details]).sort(), [
    ["live-only", "fixture live-only"], ["snapshot-only", "fixture snapshot-only"], ["updated", "new details"],
  ]);
});

test("reconnect replaces cached details and only submits explicitly available decisions", async (context) => {
  const { lists, decisions, hello, drop, event } = approvalFixture(context);
  const approval = approvalRow("once");
  hello(1, basicHello);
  assert.equal(lists.length, 0);
  await state.openSession("main");
  event("exec.approval.requested", approval);
  assert.ok(state.isChatApprovalVerified(state.chatApprovals()[0]));
  drop();
  assert.equal(state.chatApprovals()[0].details, "fixture once");
  assert.equal(state.isChatApprovalVerified(state.chatApprovals()[0]), false);
  await state.decideChatApproval("once", "deny");

  hello(2);
  assert.equal(state.isChatApprovalVerified(state.chatApprovals()[0]), false);
  lists[0].resolve([
    { ...approval, request: {
      ...approval.request, command: "updated command", commandPreview: "updated preview",
      systemRunPlan: { argv: ["fixture", "new"] }, cwd: "/fixture", host: "node", nodeId: "fixture-node",
      warningText: "updated warning", scope: { kind: "cron" }, allowedDecisions: ["deny"],
    } },
    approvalRow("missing", { allowedDecisions: undefined }),
    approvalRow("bad", { allowedDecisions: "allow-once deny" }),
    approvalRow("blocked", { allowedDecisions: ["allow-once", "deny"], unavailableDecisions: ["deny", "allow-once"] }),
    approvalRow("once-only", { allowedDecisions: ["allow-once"] }),
  ]);
  await new Promise(setImmediate);
  const current = state.chatApprovals().find((item) => item.id === "once");
  assert.ok(state.isChatApprovalVerified(current));
  assert.equal(current.details, 'updated command\nupdated preview\n["fixture","new"]\n/fixture\nnode\nfixture-node\nupdated warning\n{"kind":"cron"}');
  for (const id of ["missing", "bad", "blocked", "once-only"]) await state.decideChatApproval(id, "deny");
  for (const id of ["once", "missing", "bad", "blocked"]) await state.decideChatApproval(id, "allow-once");
  assert.deepEqual(decisions, []);
  await state.decideChatApproval("once", "deny");
  assert.deepEqual(decisions, [{ id: "once", decision: "deny" }]);
});

test("failed, malformed and superseded approval snapshots cannot restore actions", async (context) => {
  const { lists, decisions, hello, drop, event } = approvalFixture(context);
  const retained = approvalRow("retained");
  hello(1);
  event("exec.approval.requested", retained);
  drop();
  hello(2);
  lists[0].resolve([approvalRow("old-generation")]);
  lists[1].reject(Error("fixture offline"));
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals().map((item) => item.id), ["retained"]);
  await state.decideChatApproval("retained", "deny");
  assert.deepEqual(decisions, []);

  drop();
  hello(3);
  lists[2].resolve([retained, { id: "malformed", request: null }]);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals().map((item) => item.id), ["retained"]);
  assert.ok(!state.isChatApprovalVerified(state.chatApprovals()[0]));

  drop();
  hello(4);
  state.openSetup();
  lists[3].resolve([retained]);
  await new Promise(setImmediate);
  assert.deepEqual(state.chatApprovals(), []);
});

test("a basic list replacement retires an off-view draft and fences a delayed file read", async (context) => {
  setupFixture(context);
  let physicalId = "A-original";
  globalThis.fixtureRequest = async (method, params) => {
    if (method === "sessions.list") return { sessions: [{ key: "A", sessionId: physicalId }, { key: "B" }] };
    if (method === "chat.history") return { sessionKey: params.sessionKey, sessionId: params.sessionKey === "A" ? physicalId : "B", messages: [] };
    return {};
  };
  const socket = globalThis.fixtureSocket;
  socket.hooks.onHello(basicHello);
  await new Promise(setImmediate);
  state.editDraft("Old draft");
  const read = Promise.withResolvers();
  const file = { name: "late.png", type: "image/png", arrayBuffer: () => read.promise };
  const picking = state.readDraftImages([file], state.captureComposerView());
  await state.openSession("B");
  physicalId = "A-replacement";
  await state.refreshSessions();
  await state.openSession("A");
  assert.equal(state.composerDraft().text, "");
  state.editDraft("Replacement draft");
  read.resolve(Uint8Array.from(Buffer.from(fixturePng, "base64")).buffer);
  await picking;
  assert.equal(state.composerDraft().text, "Replacement draft");
  assert.equal(state.composerDraft().images.length, 0);
  assert.equal(state.composerDraft().error, "");
  const commit = (sessionId, id) => socket.hooks.onEvent("session.message", {
    sessionKey: "A", session: { sessionId }, messageId: id, message: { role: "user", content: id },
  }, socket, { epoch: socket.epoch });
  commit("A-original", "retired");
  commit(physicalId, "current");
  assert.deepEqual(turns(), ["current"]);
});

test("basic re-entry keeps fresh run evidence and reloads canonical replies after an unlinked final", async (context) => {
  setupFixture(context);
  const scope = { sessionKey: "A", sessionId: "A-instance" };
  const canonical = ["answer", "peer"].map((id) => ({
    __openclaw: { id, ...(id === "answer" ? { runId: "fresh" } : {}) },
    role: "assistant", content: "Same answer", timestamp: 100,
  }));
  let held;
  let finished = false;
  globalThis.fixtureRequest = async (method, params) => {
    if (method === "sessions.list") return { sessions: [{ key: "A" }, { key: "B" }] };
    if (method === "chat.history" && params.sessionKey === "A") {
      if (held) await held.promise;
      return { ...scope, messages: finished ? canonical : [] };
    }
    return {};
  };
  const socket = globalThis.fixtureSocket;
  socket.hooks.onHello(basicHello);
  await new Promise(setImmediate);
  const emit = (runId, status, content) => socket.hooks.onEvent("chat", {
    sessionKey: "A", runId, state: status, message: { role: "assistant", content },
  }, socket, { epoch: socket.epoch });
  emit("stale", "delta", "Old partial");
  await state.openSession("B");
  held = Promise.withResolvers();
  const opening = state.openSession("A");
  emit("fresh", "delta", "Fresh partial");
  held.resolve();
  await opening;
  assert.deepEqual(turns(), ["Fresh partial"]);
  assert.equal(state.canSubmitChat("Follow up", 0), false);
  finished = true;
  emit("fresh", "final", "Same answer");
  await new Promise(setImmediate);
  assert.deepEqual(state.timeline().map(({ canonicalId }) => canonicalId).sort(), ["answer", "peer"]);
  assert.ok(state.timeline().every(({ streaming, transient }) => !streaming && !transient));
  assert.equal(state.canSubmitChat("Follow up", 0), true);
});

for (const order of ["refresh", "pagination", "commit first"]) {
  test(`assistant transcript identity reconciles a live final through ${order}`, async (context) => {
    setupFixture(context);
    const scope = { sessionKey: "A", sessionId: "A-instance" };
    const runId = "wire-run";
    const idempotencyKey = "assistant-transcript-entry";
    const content = [{ type: "text", text: "Same answer" }];
    const durable = (id, key, seq) => ({
      role: "assistant", content, timestamp: 100 + seq, idempotencyKey: key,
      __openclaw: { id, idempotencyKey: key, seq },
    });
    const answer = durable("answer", idempotencyKey, 7);
    const peer = durable("peer", "independent-transcript-entry", 8);
    let finalPublished = false;
    const selectors = [];
    globalThis.fixtureRequest = async (method, params) => {
      if (method === "sessions.list") return { sessions: [{ key: "A", sessionId: scope.sessionId }] };
      if (method !== "chat.history" || params.sessionKey !== "A" || params.limit) return {};
      selectors.push(params);
      const messages = params.cursor === "before-peer" || (finalPublished && order === "refresh") ? [answer, peer] : [peer];
      return { ...scope, messages, ...(params.cursor ? {} : { olderCursor: "before-peer" }) };
    };
    const socket = globalThis.fixtureSocket;
    const emit = (event, payload) => socket.hooks.onEvent(event, { sessionKey: scope.sessionKey, ...payload }, socket, { epoch: socket.epoch });
    socket.hooks.onHello(basicHello);
    await new Promise(setImmediate);

    emit("chat", { runId, seq: 40, state: "delta", message: { role: "assistant", content: "Partial" } });
    const liveId = state.timeline().find(({ streaming }) => streaming).id;
    if (order === "commit first") {
      emit("session.message", { session: { sessionId: scope.sessionId }, messageId: "answer", message: answer });
    }
    finalPublished = true;
    emit("chat", { runId, seq: 42, state: "final", message: {
      role: "assistant", content, timestamp: 150, __openclaw: { runId, idempotencyKey },
    } });
    await new Promise(setImmediate);
    assert.equal(selectors.length, 2);
    if (order === "pagination") {
      assert.equal(state.timeline().find(({ id }) => id === liveId)?.canonicalId, undefined);
      await state.loadHistory(true);
      assert.deepEqual(selectors.at(-1), { sessionKey: "A", cursor: "before-peer" });
    }
    assert.deepEqual(state.timeline().map(({ canonicalId }) => canonicalId).sort(), ["answer", "peer"]);
    assert.deepEqual(turns(), ["Same answer", "Same answer"]);
    assert.equal(state.timeline().find(({ canonicalId }) => canonicalId === "answer")?.id, liveId);
    assert.ok(state.timeline().every(({ streaming, transient }) => !streaming && !transient));
  });
}

const keyedFinal = (key, seq, content = "Same answer", id) => ({
  runId: "shared-run", seq, state: "final",
  message: { role: "assistant", content, timestamp: 100, __openclaw: { id, idempotencyKey: key } },
});

test("a repeated keyed final reuses the provisional reply before durable arrival", () => {
  const opts = { showThinking: false };
  const final = keyedFinal("entry", 42);
  const live = applyChatEvent([], final, opts);
  assert.equal(live.length, 1);
  assert.equal(live[0].transient, true);
  assert.equal(applyChatEvent(live, final, opts), live);
  const updated = applyChatEvent(live, keyedFinal("entry", 43, "Updated live answer"), opts);
  assert.equal(updated.length, 1);
  assert.equal(updated[0].id, live[0].id);
  assert.equal(textOf(updated[0]), "Updated live answer");
  assert.equal(updated[0].seq, 43);
});

test("a repeated keyed final leaves the durable reply authoritative at any live sequence", () => {
  const opts = { showThinking: false };
  const final = keyedFinal("entry", 42);
  const live = applyChatEvent([], final, opts);
  const durable = commitMessage(live, {
    message: { role: "assistant", content: "Canonical answer", timestamp: 110,
      __openclaw: { id: "answer", idempotencyKey: "entry", seq: 7 } },
  }, opts);
  assert.deepEqual(durable.map(message => [message.id, message.canonicalId, textOf(message)]),
    [[live[0].id, "answer", "Canonical answer"]]);
  assert.equal(applyChatEvent(durable, final, opts), durable);
  assert.equal(applyChatEvent(durable, keyedFinal("entry", 43, "Stale live answer"), opts), durable);
  assert.equal(applyChatEvent(durable, keyedFinal("entry", 44, "Stale live answer", "answer"), opts), durable);
});

test("keyed finals preserve same-run same-text replies with distinct identities", () => {
  const opts = { showThinking: false };
  const settled = applyChatEvent([], {
    runId: "shared-run", seq: 50, state: "final", message: { role: "assistant", content: "Same answer" },
  }, opts);
  const first = applyChatEvent(settled, keyedFinal("first", 42), opts);
  const second = applyChatEvent(first, keyedFinal("second", 43, "Same answer", "second-id"), opts);
  assert.deepEqual(second.map(message => [message.assistantTranscriptKey, textOf(message)]),
    [[undefined, "Same answer"], ["first", "Same answer"], ["second", "Same answer"]]);
  assert.equal(second[0], settled[0]);
  assert.equal(second[1], first[1]);
  assert.equal(new Set(second.map(message => message.id)).size, 3);
  assert.equal(applyChatEvent(second, keyedFinal("first", 42), opts), second);
});

test("PNG composer keeps its draft when a proven release rejects the request locally", async (context) => {
  setupFixture(context);
  globalThis.fixtureRequest = async method => {
    if (method === "sessions.list") return { sessions: [{ key: "A" }] };
    if (method === "chat.history") return { sessionKey: "A", sessionId: "A-instance", messages: [] };
    assert.notEqual(method, "chat.send");
    return {};
  };
  const socket = globalThis.fixtureSocket;
  socket.hooks.onHello({ ...basicHello, policy: { maxPayload: 160 } });
  await new Promise(setImmediate);
  state.editDraft("Keep this prompt");
  const image = new File([Buffer.from(fixturePng, "base64")], "fixture.png", { type: "image/png" });
  await state.readDraftImages([image], state.captureComposerView());
  const draft = state.composerDraft();
  assert.equal(state.canSubmitChat(draft.text, draft.images.length), true);
  assert.equal(state.submitComposerDraft(), null);
  assert.equal(state.composerDraft(), draft);
  assert.equal(draft.images.length, 1);
  assert.match(state.sendErrors().A, /size limit/);
});

test("an unlinked live final survives history without its reply and reconciles on a later run-linked commit", async (context) => {
  setupFixture(context);
  const scope = { sessionKey: "A", sessionId: "A-instance" };
  const reply = { role: "assistant", content: "Completed answer", timestamp: 100 };
  const refresh = Promise.withResolvers();
  let historyReads = 0;
  globalThis.fixtureRequest = async (method) => {
    if (method === "sessions.list") return { sessions: [{ key: "A" }] };
    if (method === "chat.history") return ++historyReads === 1 ? { ...scope, messages: [] } : refresh.promise;
    return {};
  };
  const socket = globalThis.fixtureSocket;
  const emit = (event, payload) => socket.hooks.onEvent(event, { ...scope, ...payload }, socket, { epoch: socket.epoch });
  socket.hooks.onHello(basicHello);
  await new Promise(setImmediate);

  emit("chat", { runId: "reply-run", state: "delta", text: "Partial" });
  const rowId = state.timeline()[0].id;
  emit("chat", { runId: "reply-run", state: "final", message: reply });
  assert.equal(historyReads, 2);
  assert.deepEqual(turns(), ["Completed answer"]);
  assert.equal(state.timeline()[0].streaming, false);

  refresh.resolve({ ...scope, messages: [] });
  await new Promise(setImmediate);
  assert.deepEqual(turns(), ["Completed answer"]);
  assert.equal(state.timeline()[0].id, rowId);

  emit("session.message", { messageId: "peer", message: reply });
  assert.deepEqual(turns(), ["Completed answer", "Completed answer"]);
  emit("session.message", { messageId: "answer", runId: "reply-run", message: reply });
  assert.deepEqual(state.timeline().map(({ canonicalId }) => canonicalId).sort(), ["answer", "peer"]);
  const linked = state.timeline().find(({ canonicalId }) => canonicalId === "answer");
  assert.equal(linked.id, rowId);
  assert.ok(!linked.streaming && !linked.transient);
});

for (const overlap of [false, true]) {
  test(`history refresh with ${overlap ? "one canonical overlap" : "no rows"} preserves ambiguous same-run replies`, async (context) => {
    setupFixture(context);
    const scope = { sessionKey: "A", sessionId: "A-instance" };
    const runId = "shared-run";
    const reply = { role: "assistant", content: "Same answer" };
    const answer = { ...reply, id: "answer", runId, timestamp: 100 };
    const peer = { ...reply, id: "peer", runId, timestamp: 300 };
    const refresh = Promise.withResolvers();
    let historyReads = 0;
    globalThis.fixtureRequest = async (method) => {
      if (method === "sessions.list") return { sessions: [{ key: "A", sessionId: scope.sessionId }] };
      if (method === "chat.history") return ++historyReads === 1
        ? { ...scope, messages: [answer, peer] }
        : refresh.promise;
      return {};
    };
    const socket = globalThis.fixtureSocket;
    socket.hooks.onHello(basicHello);
    await new Promise(setImmediate);
    socket.hooks.onEvent("chat", {
      ...scope, runId, state: "final", message: { ...reply, timestamp: 200 },
    }, socket, { epoch: socket.epoch });
    assert.equal(historyReads, 2);
    assert.equal(state.loadingHistory(), true);

    const rows = () => state.timeline().map(({ id, canonicalId, ts, streaming }) => [id, canonicalId, ts, !!streaming]);
    const expected = [
      ["answer", "answer", 100, false],
      ["live-shared-run", undefined, 200, false],
      ["peer", "peer", 300, false],
    ];
    assert.deepEqual(rows(), expected);
    refresh.resolve({ ...scope, messages: overlap ? [answer] : [] });
    await new Promise(setImmediate);
    assert.equal(state.loadingHistory(), false);
    assert.deepEqual(rows(), expected);
    assert.deepEqual(turns(), ["Same answer", "Same answer", "Same answer"]);
  });
}

test("first-chat creation migrates the current empty-view draft and fences a stale create", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQSFjwHwADpAIQs3+0EAAAAABJRU5ErkJggg==", "base64");
  const image = new File([png], "first.png", { type: "image/png" });
  const invalid = new File(["not a PNG"], "invalid.png", { type: "image/png" });
  let completeCreate;
  let created = [];
  globalThis.fixtureRequest = async (method) => {
    if (method === "sessions.create") return new Promise((resolve) => { completeCreate = resolve; });
    if (method === "sessions.list") return { sessions: created.map((key) => ({ key })) };
    if (method === "chat.history") return { messages: [] };
    return {};
  };
  state.start();
  try {
    globalThis.fixtureHooks.onHello(basicHello);
    await new Promise(setImmediate);
    state.editDraft("Before create");
    const stalePick = state.captureComposerView();
    let finishRead;
    const slowImage = {
      name: "slow.png",
      type: "image/png",
      size: png.length,
      arrayBuffer: () => new Promise((resolve) => { finishRead = resolve; }),
    };
    const reading = state.readDraftImages([slowImage], stalePick);
    let focused = 0;
    const stale = state.newSession(() => focused++);
    await state.openSession("B");
    state.editDraft("B stays independent");
    await state.openSession("");
    finishRead(await image.arrayBuffer());
    await reading;
    created = ["stale"];
    completeCreate({ key: "stale" });
    await stale;
    assert.equal(state.activeKey(), "");
    assert.equal(focused, 0);
    assert.equal(state.composerDraft().text, "Before create");
    assert.deepEqual(state.composerDraft().images, []);
    assert.equal(state.sessions()[0].key, "stale");
    const first = state.newSession(() => focused++);
    state.editDraft("Newer text while creating");
    await state.readDraftImages([image, invalid], state.captureComposerView());
    created.push("fresh");
    completeCreate({ key: "fresh" });
    await first;
    assert.equal(state.activeKey(), "fresh");
    assert.equal(focused, 1);
    assert.equal(state.composerDraft().text, "Newer text while creating");
    assert.deepEqual(state.composerDraft().images.map((entry) => entry.fileName), ["first.png"]);
    assert.match(state.composerDraft().error, /valid PNG/);
    await state.openSession("B");
    assert.equal(state.composerDraft().text, "B stays independent");
    assert.equal(state.composerDraft().error, "");
    await state.openSession("fresh");
    await state.deleteSession("fresh");
    await state.openSession("fresh");
    assert.deepEqual(state.composerDraft(), { text: "", images: [], error: "" });
  } finally {
    state.stop();
  }
});

test("forgetting the gateway clears it and returns to setup", () => {
  globalThis.fixtureClearGateway = 0;
  state.start();
  try {
    state.forgetGateway();
    assert.equal(globalThis.fixtureClearGateway, 1);
    assert.equal(state.profile(), null);
    assert.equal(state.setupOpen(), true);
  } finally {
    state.stop();
  }
});

test("setup uses the entered token and shell signer, then promotes the paired operator after hello", async (context) => {
  const fixture = setupFixture(context, { tokens: { "shell-candidate": { operator: "cached-device-token" } } });
  const requests = [];
  globalThis.fixtureRequest = async (method, args, socket) => { requests.push({ method, socket }); return {}; };
  state.openSetup();
  const result = state.connectGateway({ url: " ws://candidate.invalid ", token: " entered ", friendlyName: " Home ", allowPlaintext: true });
  const socket = globalThis.fixtureSocket;
  assert.deepEqual(socket.credentials, [{ field: "token", source: "shared", value: "entered" }]);
  assert.deepEqual(socket.allowedPlaintext, ["candidate.invalid"]);
  assert.equal(socket.hooks.sign("challenge-payload"), "shell-signature");
  assert.deepEqual(fixture.signatures, ["challenge-payload"]);
  assert.deepEqual(fixture.previews, [["ws://candidate.invalid", "entered", "Home"]]);

  socket.hooks.onState("waiting-approval", "Approve this device.");
  assert.equal(state.setupOpen(), true);
  assert.equal(state.setupBusy(), true);
  assert.equal(state.setupDetail(), "Approve this device.");
  assert.equal(state.operatorState(), "idle");
  socket.hooks.onIssuedToken("paired-device-token");
  socket.hooks.onState("ready");
  assert.deepEqual(fixture.saves, []);
  assert.deepEqual(requests, []);
  assert.equal(fixture.persisted.allowPlaintext, undefined);
  assert.equal(fixture.persisted.tokens["shell-candidate"].operator, "cached-device-token");

  socket.hooks.onHello({});
  assert.equal(await result, null);
  assert.equal(state.setupOpen(), false);
  assert.equal(state.setupBusy(), false);
  assert.equal(state.setupDetail(), "");
  assert.equal(state.operatorState(), "ready");
  assert.equal(state.profile().gatewayId, "shell-candidate");
  assert.deepEqual(fixture.saves, fixture.previews);
  assert.deepEqual(fixture.persisted.allowPlaintext, ["candidate.invalid"]);
  assert.equal(fixture.persisted.tokens["shell-candidate"].operator, "paired-device-token");
  assert.deepEqual(requests.map(({ method }) => method), ["sessions.subscribe", "sessions.list"]);
  assert.ok(requests.every((request) => request.socket === socket));
  assert.equal(socket.stopped, undefined);
});

test("pairing rejection and cancelling setup preserve the existing gateway", async (context) => {
  const fixture = setupFixture(context, { gatewayId: "fixture", activeSession: "last-chat" });
  const previous = fixture.persisted;
  state.openSetup();
  const input = { url: "wss://candidate.invalid", token: "wrong" };
  const rejected = state.connectGateway(input);
  const rejectedSocket = globalThis.fixtureSocket;
  rejectedSocket.hooks.onState("waiting-approval");
  rejectedSocket.hooks.onState("error", "pairing rejected");
  assert.equal(await rejected, "pairing rejected");
  assert.equal(rejectedSocket.stopped, true);
  assert.equal(state.setupOpen(), true);
  assert.equal(state.setupBusy(), false);
  assert.equal(state.profile().gatewayId, "fixture");

  const cancelled = state.connectGateway(input);
  const cancelledSocket = globalThis.fixtureSocket;
  state.retryProfile();
  assert.equal(cancelledSocket.stopped, true);
  cancelledSocket.hooks.onIssuedToken("stale-device-token");
  cancelledSocket.hooks.onHello({});
  assert.equal(await cancelled, null);
  assert.deepEqual(fixture.saves, []);
  assert.deepEqual(fixture.persisted, previous);
  assert.equal(globalThis.fixtureSocket.url, existingProfile.gatewayUrl);
  assert.equal(state.setupOpen(), false);
});

test("every remote plaintext submit requires consent even for a previously allowed host", async (context) => {
  const fixture = setupFixture(context, { allowPlaintext: ["candidate.invalid"] });
  const existing = globalThis.fixtureSocket;
  const input = { url: "ws://candidate.invalid", token: "entered" };
  assert.match(await state.connectGateway(input), /plaintext.*not allowed/);
  assert.match(await state.connectGateway({ ...input, allowPlaintext: false }), /plaintext.*not allowed/);
  assert.deepEqual(fixture.previews, []);
  assert.deepEqual(fixture.saves, []);
  assert.equal(globalThis.fixtureSocket, existing);
});

test("a consent write failure blocks gateway replacement and a gateway write failure rolls back new consent", async (context) => {
  const originalState = { gatewayId: "fixture", allowPlaintext: ["previous.invalid"] };
  const fixture = setupFixture(context, originalState);
  state.openSetup();
  const input = { url: "ws://candidate.invalid", token: "entered", allowPlaintext: true };
  fixture.writeError = Error("read-only state");
  const consentFailure = state.connectGateway(input);
  globalThis.fixtureSocket.hooks.onHello({});
  assert.match(await consentFailure, /could not save.*plaintext consent/i);
  assert.deepEqual(fixture.saves, []);
  assert.deepEqual(fixture.persisted, originalState);

  fixture.writeError = null;
  fixture.saveError = Error("could not replace gateway");
  const gatewayFailure = state.connectGateway(input);
  globalThis.fixtureSocket.hooks.onHello({});
  assert.equal(await gatewayFailure, "could not replace gateway");
  assert.equal(globalThis.fixtureSocket.stopped, true);
  assert.deepEqual(fixture.persisted.allowPlaintext, originalState.allowPlaintext);
  assert.deepEqual(state.config().allowPlaintext, originalState.allowPlaintext);
  assert.equal(state.profile().gatewayId, "fixture");
  assert.equal(state.setupOpen(), true);
  assert.equal(state.setupBusy(), false);
});

test("gateway switching clears chat and tray state and invalidates work for equal session keys", async (context) => {
  setupFixture(context);
  const previous = globalThis.fixtureSocket;
  const oldSend = Promise.withResolvers();
  const oldHistory = Promise.withResolvers();
  const oldPreview = Promise.withResolvers();
  const oldFirst = Promise.withResolvers();
  const oldCreate = Promise.withResolvers();
  const oldList = Promise.withResolvers();
  const oldArtifact = Promise.withResolvers();
  const row = { key: "main", isMain: true, sessionId: "same-id", updatedAt: 42 };
  const subscriptions = [];
  const downloads = [];
  let oldRequestsPending = false;
  globalThis.fixtureRequest = async (method, args, socket) => {
    if (method === "sessions.list") {
      if (socket === previous && oldRequestsPending) return oldList.promise;
      return { sessions: [{ ...row, unread: socket === previous ? 1 : 0 }] };
    }
    if (method === "sessions.messages.subscribe") subscriptions.push({ socket, key: args.key });
    if (method === "sessions.preview") {
      return socket === previous ? oldPreview.promise
        : { previews: [{ key: "main", items: [{ role: "assistant", text: "New preview" }] }] };
    }
    if (method === "chat.history") {
      if (socket !== previous) return page("New transcript");
      if (args.limit === 1) return oldFirst.promise;
      return oldRequestsPending ? oldHistory.promise : page("Old transcript", { olderCursor: "old-page" });
    }
    if (method === "chat.send" && socket === previous) return oldSend.promise;
    if (method === "sessions.create" && socket === previous) return oldCreate.promise;
    if (method === "chat.abort") assert.fail("unqualified Stop issued an RPC");
    if (method === "artifacts.list" && socket === previous) return oldArtifact.promise;
    if (method === "artifacts.download") downloads.push({ socket, artifactId: args.artifactId });
    return {};
  };
  previous.hooks.onHello(basicHello);
  await new Promise(setImmediate);
  assert.deepEqual(turns(), ["Old transcript"]);
  assert.equal(state.hasOlderHistory(), true);
  assert.equal(state.sessions().find((row) => row.key === "main").unread > 0, true);
  previous.hooks.onState("ready", "old operator detail");
  state.nodeState.set("ready");
  state.nodeDetail.set("old node detail");
  state.editDraft("Same draft text");
  previous.hooks.onEvent("exec.approval.requested", approvalRow("old-approval", { sessionId: undefined }));
  oldRequestsPending = true;
  const sending = state.send("Same draft text");
  const history = state.loadHistory(false);
  const creating = state.newSession();
  const aborting = state.abort();
  const listing = state.refreshSessions();
  const artifact = state.openOrSaveArtifact({ path: "/remote/report.pdf" });
  state.requestSessionPreviews(["main"]);
  state.requestSessionFirstMessages(["main"]);
  assert.equal(state.sending().main, true);
  assert.equal(state.chatApprovals().length, 1);

  state.openSetup();
  assert.equal(previous.stopped, true);
  assert.deepEqual([state.operatorState(), state.nodeState(), state.operatorDetail(), state.nodeDetail()], ["idle", "idle", "", ""]);
  assert.equal(state.activeKey(), "");
  assert.deepEqual([state.sessions(), state.timeline(), state.chatApprovals()], [[], [], []]);
  assert.deepEqual([state.drafts(), state.sending(), state.sendErrors()], [{}, {}, {}]);
  assert.equal(state.hasOlderHistory(), false);
  assert.equal(state.loadingHistory(), false);
  assert.equal(state.creatingSession(), false);
  assert.equal(state.sessionsLoaded(), false);

  const switched = state.connectGateway({ url: "wss://candidate.invalid", token: "entered" });
  const current = globalThis.fixtureSocket;
  current.hooks.onHello({});
  assert.equal(await switched, null);
  await new Promise(setImmediate);
  assert.deepEqual(subscriptions.filter(({ socket }) => socket === current).map(({ key }) => key), ["main"]);
  assert.deepEqual(turns(), ["New transcript"]);
  state.editDraft("Same draft text");
  previous.hooks.onState("error", "old socket error");
  previous.hooks.onEvent("session.message", { sessionKey: "main", message: { role: "assistant", content: "Late commit" } });
  oldSend.resolve({});
  oldCreate.resolve({ key: "old-created" });
  oldHistory.resolve(page("Late history"));
  oldList.resolve({ sessions: [{ key: "old-session" }] });
  oldArtifact.resolve({ artifacts: [{ id: "old-artifact", path: "/remote/report.pdf" }] });
  oldPreview.resolve({ previews: [{ key: "main", items: [{ role: "assistant", text: "Old preview" }] }] });
  oldFirst.resolve({ totalMessages: 1 });
  assert.equal(await sending, false);
  assert.equal(await artifact, null);
  assert.deepEqual(downloads, []);
  await Promise.all([history, creating, aborting, listing]);
  await new Promise(setImmediate);
  assert.equal(state.activeKey(), "main");
  assert.equal(state.drafts().main, "Same draft text");
  assert.equal(state.operatorState(), "ready");
  assert.equal(state.banner(), null);
  assert.deepEqual(turns(), ["New transcript"]);
  assert.deepEqual(state.sessions().map(({ key }) => key), ["main"]);
  assert.equal(state.sessions()[0].preview, undefined);
  assert.equal(state.sessions()[0].firstMessage, undefined);
  state.requestSessionPreviews(["main"]);
  await new Promise(setImmediate);
  assert.equal(state.sessions()[0].preview, "New preview");
});

test("opening an unread session sends the official guarded read acknowledgement", async () => {
  const requests = [];
  globalThis.fixtureRequest = async (method, args) => {
    requests.push({ method, args });
    if (method === "sessions.list") {
      return { sessions: [{ key: "unread", unread: 1, markedUnreadAt: null }], hasMore: false };
    }
    if (method === "chat.history") return { messages: [] };
    return {};
  };
  state.start();
  try {
    globalThis.fixtureHooks.onHello({});
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    const patch = requests.find((request) => request.method === "sessions.patch");
    assert.deepEqual(patch?.args, { key: "unread", unread: false, expectedMarkedUnreadAt: null });
    assert.equal(state.activeKey(), "unread");
  } finally {
    state.stop();
  }
});

test("visible previews and Recent first messages are fetched lazily", async () => {
  let listArgs;
  let previewArgs;
  let downloadArgs;
  const firstReads = [];
  globalThis.fixtureRequest = async (method, args) => {
    if (method === "sessions.list") {
      listArgs = args;
      return { sessions: [{ key: "A", updatedAt: 10 }, { key: "B", updatedAt: 11 }] };
    }
    if (method === "sessions.preview") {
      previewArgs = args;
      return {
        ts: 1,
        previews: [{
          key: "A",
          status: "ok",
          items: [
            { role: "assistant", text: "older" },
            { role: "tool", text: "hidden" },
            { role: "assistant", text: "latest" },
          ],
        }],
      };
    }
    if (method === "chat.history") {
      if (args.sessionKey !== "B") return { messages: [] };
      firstReads.push(args);
      if (args.offset === undefined) return { totalMessages: 3, messages: [{ role: "assistant", content: "tail" }] };
      return { messages: [{ role: "user", content: [
        { type: "toolCall", id: "t1", name: "read" },
        { type: "text", text: "  First\n  message  " },
      ] }] };
    }
    if (method === "artifacts.list") return { artifacts: [{ id: "pdf-1", title: "Arachnids-Hard-A4.pdf", mimeType: "application/pdf" }] };
    if (method === "artifacts.download") {
      downloadArgs = args;
      return { url: "/api/chat/media/outgoing/example/full?mediaTicket=ticket" };
    }
    if (method === "chat.history") return { messages: [] };
    return {};
  };
  state.start();
  try {
    globalThis.fixtureHooks.onHello({});
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    assert.equal(listArgs.includeLastMessage, undefined);
    assert.equal(listArgs.includeDerivedTitles, undefined);
    state.requestSessionPreviews(["A", "B"]);
    await new Promise(setImmediate);
    assert.deepEqual(previewArgs.keys.sort(), ["A", "B"]);
    assert.equal(state.sessions().find((row) => row.key === "A")?.preview, "latest");
    state.requestSessionFirstMessages(["B"]);
    for (let index = 0; index < 4; index++) await new Promise(setImmediate);
    assert.deepEqual(firstReads, [
      { sessionKey: "B", limit: 1 },
      { sessionKey: "B", offset: 2, limit: 1 },
    ]);
    assert.equal(state.sessions().find((row) => row.key === "B")?.firstMessage, "First message");
    state.requestSessionFirstMessages(["B"]);
    await new Promise(setImmediate);
    assert.equal(firstReads.length, 2);
    assert.equal(await state.resolveArtifactUrl("/home/user/workspace/artifacts/Arachnids-Hard-A4.pdf"),
      "https://fixture.invalid/api/chat/media/outgoing/example/full?mediaTicket=ticket");
    assert.equal(await state.resolveArtifactUrl("Testudines-Hard-A4.pdf", "artifact_managed_media_1"),
      "https://fixture.invalid/api/chat/media/outgoing/example/full?mediaTicket=ticket");
    assert.deepEqual(downloadArgs, { sessionKey: "A", artifactId: "artifact_managed_media_1" });
    const fetches = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      fetches.push({ url: String(url), init });
      return { ok: true, json: async () => ({ available: true, mimeType: "audio/ogg", mediaTicket: "ticket-1" }) };
    };
    try {
      const ticket = new URL(await state.resolveArtifactUrl("media://inbound/voice.ogg"));
      assert.equal(ticket.origin, "https://fixture.invalid");
      assert.equal(ticket.pathname, "/__openclaw__/assistant-media");
      assert.equal(ticket.searchParams.get("source"), "media://inbound/voice.ogg");
      assert.equal(ticket.searchParams.get("sessionKey"), "A");
      assert.equal(ticket.searchParams.get("mediaTicket"), "ticket-1");
      assert.equal(ticket.searchParams.has("token"), false);
      const meta = new URL(fetches[0].url);
      assert.equal(meta.searchParams.get("meta"), "1");
      assert.equal(meta.searchParams.get("source"), "media://inbound/voice.ogg");
      assert.equal(meta.searchParams.has("token"), false);
      assert.equal(fetches[0].init.headers.Authorization, "Bearer shared");
    } finally {
      globalThis.fetch = realFetch;
    }
  } finally {
    state.stop();
  }
});

test("history is shown oldest first even when the page is out of order", async () => {
  globalThis.fixtureRequest = async (method) => {
    if (method === "sessions.list") return { sessions: [{ key: "A" }] };
    if (method === "chat.history") return { messages: [
      { id: "later", role: "assistant", timestamp: 200, content: "later" },
      { id: "earlier", role: "user", timestamp: 100, content: "earlier" },
    ] };
    return {};
  };
  state.start();
  try {
    globalThis.fixtureHooks.onHello({});
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    await state.openSession("A");
    assert.deepEqual(turns(), ["earlier", "later"]);
  } finally {
    state.stop();
  }
});

test("historical managed links open by ID and byte-backed PDFs distinguish viewing from saving", async (context) => {
  const fetched = [];
  const saved = [];
  const viewed = [];
  const downloads = [];
  const filename = "report.pdf";
  const data = Buffer.from("%PDF-1.4\nfixture\n%%EOF").toString("base64");
  const uuid = "09f2ffeb-6515-4ccc-99a1-98ba35a228a8";
  const managed = `/api/chat/media/outgoing/A/${uuid}/full`;
  const file = attachment => historyMessages({ messages: [{
    role: "assistant", content: [{ type: "attachment", attachment }],
  }] }, { showThinking: false, historical: true })[0].blocks[0];
  let response;
  let viewerFallback = null;
  globalThis.fixtureOpenPdf = async (...args) => { viewed.push(args); return viewerFallback; };
  globalThis.fixtureSavePdf = async (...args) => { saved.push(args); return "fixture/report.pdf"; };
  context.mock.method(globalThis, "fetch", async (url, init) => {
    fetched.push(url);
    assert.equal(init.headers.Authorization, "Bearer shared");
    assert.equal(init.redirect, "error");
    return new Response(Buffer.from(data, "base64"));
  });
  globalThis.fixtureRequest = async (method, args) => {
    if (method === "artifacts.download") { downloads.push(args.artifactId); return response; }
    if (method === "artifacts.list") assert.fail("An explicit or managed ID must win over the filename");
    return {};
  };
  state.start();
  try {
    await state.openSession("A");
    response = { url: `${managed}?mediaTicket=authorized` };
    await state.openOrSaveArtifact(file({ url: managed, label: filename }));
    assert.deepEqual(downloads, [`artifact_managed_media_${uuid}`]);
    const artifactId = "historical-pdf-id";
    response = { artifact: { id: artifactId, title: filename, mimeType: "application/pdf" }, encoding: "base64", data };
    const historical = file({ artifactId, url: `https://fixture.invalid${managed}`, label: filename });
    assert.deepEqual(await state.openOrSaveArtifact(historical), {});
    assert.deepEqual(downloads, [`artifact_managed_media_${uuid}`, artifactId]);
    const [inline] = historyMessages({ messages: [{ role: "user", content: [{
      type: "document", name: filename, source: { type: "base64", media_type: "application/pdf", data },
    }] }] }, { historical: true, showThinking: false });
    viewerFallback = "fixture/report.pdf";
    assert.deepEqual(await state.openOrSaveArtifact(inline.blocks[0]), { savedPath: viewerFallback });
    assert.deepEqual(await state.openOrSaveArtifact(inline.blocks[0], "save"), { savedPath: viewerFallback });
    assert.deepEqual(saved, [[filename, data]]);
    response = { ...response, artifact: { id: artifactId, title: "bad.exe", mimeType: "application/x-msdownload" } };
    await assert.rejects(state.openOrSaveArtifact(historical), /Only PDF/);
    assert.equal(saved.length, 1);
    assert.deepEqual(viewed, [[filename, data], [filename, data], [filename, data]]);
    assert.deepEqual(fetched, [`https://fixture.invalid${managed}?mediaTicket=authorized`]);
  } finally {
    state.stop();
    delete globalThis.fixtureOpenPdf;
    delete globalThis.fixtureSavePdf;
  }
});

test("rejected artifact RPCs and ambiguous filenames fall back to a session-bound authenticated ticket", async (context) => {
  const path = "/workspace/old/report.pdf";
  const fetches = [];
  const calls = [];
  const retrieved = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    const request = new URL(url);
    if (!request.searchParams.has("meta")) {
      retrieved.push(request);
      assert.equal(init.headers.Authorization, "Bearer shared");
      return new Response("%PDF-1.4\n%%EOF");
    }
    fetches.push({ url: request, init });
    return { ok: true, json: async () => ({ available: true, mediaTicket: "short-lived" }) };
  });
  let list;
  let download;
  globalThis.fixtureOpenPdf = async () => null;
  globalThis.fixtureRequest = async (method, args) => {
    if (method.startsWith("artifacts.")) calls.push([method, args.artifactId]);
    if (method === "artifacts.list") {
      if (!list) throw Error("RPC rejected");
      return { artifacts: list };
    }
    if (method === "artifacts.download") {
      if (!download) throw Error("RPC rejected");
      return download;
    }
    return {};
  };
  state.start();
  try {
    await state.openSession("A");
    await state.openOrSaveArtifact({ path });
    list = [{ id: "matched", title: "report.pdf" }];
    await state.openOrSaveArtifact({ path });
    await state.openOrSaveArtifact({ path, artifactId: "explicit" });
    list.push({ id: "other", title: "report.pdf" });
    await state.openOrSaveArtifact({ path });
    download = { url: "file:///C:/bad.exe" };
    await state.openOrSaveArtifact({ path, artifactId: "explicit" });
    assert.deepEqual(calls, [
      ["artifacts.list", undefined], ["artifacts.list", undefined], ["artifacts.download", "matched"],
      ["artifacts.download", "explicit"], ["artifacts.list", undefined], ["artifacts.download", "explicit"],
    ]);
    assert.equal(fetches.length, 5);
    assert.equal(retrieved.length, 5);
    for (const { url, init } of fetches) {
      assert.equal(init.headers.Authorization, "Bearer shared");
      assert.equal(url.searchParams.get("source"), path);
      assert.equal(url.searchParams.get("meta"), "1");
      assert.equal(url.searchParams.get("sessionKey"), "A");
    }
    for (const url of retrieved) {
      assert.equal(url.origin, "https://fixture.invalid");
      assert.equal(url.pathname, "/__openclaw__/assistant-media");
      assert.equal(url.searchParams.get("mediaTicket"), "short-lived");
      assert.equal(url.searchParams.get("source"), path);
      assert.ok(!url.href.includes("shared"));
    }
  } finally {
    state.stop();
    delete globalThis.fixtureOpenPdf;
  }
});

test("gateway PDF retrieval bounds the body, rejects incomplete or invalid downloads, and isolates credentials", async (context) => {
  const path = "https://fixture.invalid/api/artifacts/download/ticket";
  const file = { path, name: "fixture.pdf" };
  const limit = 20 * 1024 * 1024;
  let response;
  let signal;
  const opened = [];
  const saved = [];
  const requests = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    signal = init.signal;
    requests.push([url, init.headers.Authorization, init.redirect]);
    return response;
  });
  globalThis.fixtureSavePdf = async (...args) => { saved.push(args); return "fixture.pdf"; };
  globalThis.fixtureOpenUrl = async link => { opened.push(link); return { opened: true }; };
  globalThis.fixtureRequest = async () => ({});
  state.start();
  try {
    for (const [body, error] of [
      [new Response("denied", { status: 403 }), /HTTP 403/],
      [new Response("partial", { status: 206 }), /HTTP 206/],
      [new Response("bad", { headers: { "content-type": "application/pdf" } }), /does not contain a PDF/],
      [new Response("unused", { headers: { "content-length": String(limit + 1) } }), /20 MiB/],
      [new Response(new ReadableStream({ start(controller) {
        controller.enqueue(new Uint8Array(limit));
        controller.enqueue(Uint8Array.of(0));
        controller.close();
      } })), /20 MiB/],
    ]) {
      response = body;
      await assert.rejects(state.openOrSaveArtifact(file, "save"), error);
      assert.equal(signal.aborted, true);
    }
    assert.deepEqual(saved, []);
    assert.deepEqual(opened, []);
    assert.ok(requests.every(([url, auth, redirect]) => url === path && auth === "Bearer shared" && redirect === "error"));
    response = new Response(Uint8Array.of(37, 80, 68, 70, 45, 128, 255));
    await state.openOrSaveArtifact({ path: "https://fixture.invalid/public/other.pdf" }, "save");
    assert.equal(requests.at(-1)[1], undefined);
    assert.deepEqual(saved, [["other.pdf", "JVBERi2A/w=="]]);
    const before = requests.length;
    for (const link of ["https://elsewhere.invalid/report.pdf", "https://fixture.invalid/song.ogg"]) {
      await state.openOrSaveArtifact({ path: link });
    }
    assert.deepEqual(opened, ["https://elsewhere.invalid/report.pdf", "https://fixture.invalid/song.ogg"]);
    assert.equal(requests.length, before);
  } finally {
    state.stop();
    delete globalThis.fixtureSavePdf;
    delete globalThis.fixtureOpenUrl;
  }
});

test("displayed nested message sends restore their historical attachments", () => {
  const media = "/workspace/artifacts/arachnids/Arachnids-Hard-A4.pdf";
  const nested = { role: "custom", customType: "openclaw.nested-tool.v1", display: true, content: [
    { type: "toolCall", name: "message", arguments: { action: "send", media } },
    { type: "toolResult", content: [{ type: "text", text: "internal tool output" }] },
  ] };
  const result = historyMessages({ messages: [nested, { ...nested, display: false },
    { ...nested, customType: "other" }] }, { historical: true, showThinking: false });
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].blocks, [{ kind: "file", path: media }]);
});

test("tool-call media and message attachments become file blocks", () => {
  const pdf = "/home/user/.openclaw/workspace/artifacts/arachnids/Arachnids-Hard-A4.pdf";
  const [toolMessage] = historyMessages({
    messages: [{
      role: "assistant",
      content: [
        { type: "text", text: "Arachnids-Hard-A4.pdf" },
        { type: "toolCall", id: "send", name: "message", arguments: { action: "send", media: pdf } },
      ],
    }],
  }, { showThinking: false, historical: true });
  assert.deepEqual(toolMessage.blocks.filter((block) => block.kind === "file"),
    [{ kind: "file", path: pdf }]);

  const [attachmentMessage] = historyMessages({
    messages: [{
      role: "user",
      content: [{ type: "text", text: "two files" }],
      attachments: [{ path: "/tmp/notes.pdf", fileName: "notes.pdf" }],
    }, {
      role: "assistant",
      content: [{
        type: "toolCall", id: "send2", name: "message",
        arguments: JSON.stringify({ media: ["/tmp/a.pdf", "https://example.com/b"] }),
      }],
    }],
  }, { showThinking: false, historical: true });
  assert.deepEqual(attachmentMessage.blocks.filter((block) => block.kind === "file"),
    [{ kind: "file", path: "/tmp/notes.pdf", name: "notes.pdf" }]);
  assert.deepEqual(historyMessages({ messages: [{
    role: "assistant",
    content: [{ type: "toolCall", id: "send3", name: "message", arguments: JSON.stringify({ media: ["/tmp/a.pdf", "https://example.com/b"] }) }],
  }] }, { showThinking: false, historical: true })[0].blocks.filter((block) => block.kind === "file"),
  [{ kind: "file", path: "/tmp/a.pdf" }, { kind: "file", path: "https://example.com/b" }]);

  const [managedAttachment] = historyMessages({ messages: [{
    role: "assistant",
    content: [{
      type: "attachment",
      attachment: {
        artifactId: "artifact_managed_media_1",
        url: "/api/chat/media/outgoing/main/1/full",
        kind: "document",
        label: "Testudines-Hard-A4.pdf",
        mimeType: "application/pdf",
      },
    }],
  }] }, { showThinking: false, historical: true });
  assert.deepEqual(managedAttachment.blocks, [{
    kind: "file",
    path: "/api/chat/media/outgoing/main/1/full",
    name: "Testudines-Hard-A4.pdf",
    artifactId: "artifact_managed_media_1",
    mimeType: "application/pdf",
  }]);

  const [enriched] = historyMessages({ messages: [{
    role: "assistant",
    content: [{ type: "toolCall", id: "send", arguments: { media: pdf } }],
    attachments: [{ path: pdf, artifactId: "exact-pdf", mimeType: "application/pdf" }],
  }] }, { historical: true, showThinking: false });
  assert.deepEqual(enriched.blocks.filter(block => block.kind === "file"), [{
    kind: "file", path: pdf, artifactId: "exact-pdf", mimeType: "application/pdf",
  }]);

  const [voiceMessage] = historyMessages({ messages: [{
    role: "user",
    content: "[Audio transcript (machine-generated, untrusted)]: \"next topic\"",
    __openclaw: { media: [{ url: "media://inbound/voice.ogg", contentType: "audio/ogg", kind: "audio" }] },
  }] }, { showThinking: false, historical: true });
  assert.deepEqual(voiceMessage.blocks.at(-1),
    { kind: "file", path: "media://inbound/voice.ogg", name: "Voice message", mimeType: "audio/ogg" });
});
