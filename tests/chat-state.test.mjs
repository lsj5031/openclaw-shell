import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const modules = {
  nsh: `export const openUrl = url => globalThis.fixtureOpenUrl(url); export const signal = value => Object.assign(() => value, { set: next => value = next, update: fn => value = fn(value) });`,
  "openclaw-shell/native": `export const Profile = { openArtifactPdf: (...args) => globalThis.fixtureOpenPdf(...args), saveArtifactPdf: (...args) => globalThis.fixtureSavePdf(...args), readState: () => '', writeState() {}, log() {}, releaseNodeLock() {}, oldAppRunning: () => false, load: () => JSON.stringify({gatewayUrl:'wss://fixture.invalid',gatewayId:'fixture',deviceId:'fixture',sharedGatewayToken:'shared', settings:{EnableNodeMode:false}}) };`,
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
const { commitMessage, historyMessages, textOf } = await import("../lib/model/timeline.ts");
const turns = () => state.timeline().map(textOf);
const page = (text, rest = {}) => ({ messages: [{ id: text, role: "assistant", content: text }], ...rest });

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

test("an opened unread session stays in Needs attention without its badge", async () => {
  globalThis.fixtureRequest = async (method) => {
    if (method === "sessions.list") return { sessions: [{ key: "unread", unread: 1, updatedAt: 10 }] };
    if (method === "chat.history") return { messages: [] };
    return {};
  };
  state.start();
  try {
    globalThis.fixtureHooks.onHello({});
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    await state.openSession("unread");
    assert.equal(state.attentionKeep().has("unread"), true);
  } finally {
    state.stop();
  }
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
