// Reducer tests use the shapes recorded from the live gateway (JOURNAL.md).
import { expect, open, test } from "nsh/test";

import { applyChatEvent, commitMessage, historyMessages, textOf } from "./lib/model/timeline";

const history = {
  messages: [
    {
      role: "user",
      timestamp: 1000,
      content: [{ type: "text", text: "hello" }],
    },
    {
      role: "assistant",
      timestamp: 1100,
      responseId: "resp-1",
      content: [
        { type: "thinking", thinking: "think" },
        { type: "toolCall", id: "call-1", name: "device.status", arguments: { a: 1 } },
        { type: "text", text: "working on it" },
      ],
    },
    {
      role: "toolResult",
      timestamp: 1200,
      content: [
        { type: "toolResult", toolCallId: "call-1", toolName: "device.status", isError: false, content: "ok" },
      ],
    },
    { role: "custom", timestamp: 1300, content: [{ type: "text", text: "marker" }] },
    { role: "assistant", timestamp: 1400, content: ["a bare string block"] },
  ],
};

test("settings scroll on a small window and Close stays reachable", async () => {
  const app = await open("./tests/ChatFixture.tsx", { platform: "windows", width: 760, height: 360 });
  await app.press("label:Settings");
  await app.scroll("id:settings-content", 700);
  expect(app.texts()).toContain("Start hidden in tray");
  await app.press("label:Close settings");
  expect(app.count("id:settings-content")).toBe(0);
});

test("history becomes one flat timeline", () => {
  const messages = historyMessages(history, { showThinking: false });
  expect(messages.length).toBe(3);
  expect(messages[0].role).toBe("user");
  expect(textOf(messages[0])).toBe("hello");
  expect(messages[1].blocks.length).toBe(2);
  expect(messages[1].blocks[0].kind).toBe("tool");
  expect((messages[1].blocks[0] as any).status).toBe("ok");
  expect((messages[1].blocks[0] as any).result).toBe("ok");
  expect(textOf(messages[1])).toBe("working on it");
  expect(textOf(messages[2])).toBe("a bare string block");
});

test("thinking is opt-in", () => {
  const messages = historyMessages(history, { showThinking: true });
  expect(messages[1].blocks[0].kind).toBe("thinking");
});

test("Show thinking reveals and hides summaries in the open conversation", async () => {
  // The panel reloads the saved config when it opens, and a stand-in function answers a call with a
  // promise, so the read is the value the stub holds: it is stubbed as well as the write.
  const appWith = (showThinking: boolean) => open("./tests/ThinkingFixture.tsx", {
    platform: "windows", width: 1040, height: 720,
    modules: { "openclaw-shell/native": {
      "Profile.readState": JSON.stringify({ version: 1, showThinking }),
      "Profile.writeState": null,
      "Profile.log": null,
      "Profile.releaseNodeLock": null,
    } },
  });

  const app = await appWith(false);
  for (const summary of ["Earlier summary", "Reply summary"]) {
    expect(app.texts().includes(summary)).toBe(false);
  }
  expect(app.texts()).toContain("Visible answer");

  await app.press("label:Settings");
  await app.press("label:Show thinking");
  await app.press("label:Close settings");
  for (const summary of ["Earlier summary", "Reply summary"]) {
    expect(app.texts()).toContain(summary);
  }

  // The config starts from the defaults; the panel's open reads the saved value.
  const shown = await appWith(true);
  await shown.press("label:Settings");
  await shown.press("label:Close settings");
  expect(shown.texts()).toContain("Reply summary");
  await shown.press("label:Settings");
  await shown.press("label:Show thinking");
  await shown.press("label:Close settings");
  for (const summary of ["Earlier summary", "Reply summary"]) {
    expect(shown.texts().includes(summary)).toBe(false);
  }
  expect(shown.texts()).toContain("Visible answer");
});

test("a streamed delta updates one assistant row, a final closes it", () => {
  let list = historyMessages({ messages: [] }, { showThinking: false });
  list = applyChatEvent(list, { runId: "run-1", delta: { text: "Hel" } }, { showThinking: false });
  list = applyChatEvent(list, { runId: "run-1", delta: { text: "lo" } }, { showThinking: false });
  expect(list.length).toBe(1);
  expect(textOf(list[0])).toBe("Hello");
  expect(list[0].streaming).toBe(true);
  list = applyChatEvent(list, { runId: "run-1", delta: { text: "!" }, final: true }, { showThinking: false });
  expect(list.length).toBe(1);
  expect(textOf(list[0])).toBe("Hello!");
  expect(list[0].streaming).toBe(false);
});

test("a full live message is upserted once", () => {
  const opts = { showThinking: false };
  const message = { role: "assistant", timestamp: 2000, content: [{ type: "text", text: "done" }], __openclaw: { id: "m1" } };
  const final = { sessionKey: "main", runId: "run", seq: 4, state: "final", message };
  let list = applyChatEvent([], final, opts);
  list = applyChatEvent(list, final, opts);
  expect(list.length).toBe(1);
  list = commitMessage(list, { sessionKey: "main", messageId: "m1", message }, opts);
  expect(list.map(({ canonicalId }) => canonicalId)).toEqual(["m1"]);
  list = commitMessage(list, { sessionKey: "main", messageId: "peer", message: { ...message, __openclaw: { id: "peer" } } }, opts);
  expect(list.map(({ canonicalId }) => canonicalId)).toEqual(["m1", "peer"]);
});

test("snapshots, replacement, append, final and commit produce one completed row", () => {
  const opts = { showThinking: false };
  const run = { runId: "run", state: "delta" };
  let list = applyChatEvent([], { ...run, seq: 1, message: { role: "assistant", content: "Hi" }, deltaText: "Hi" }, opts);
  expect(textOf(list[0])).toBe("Hi");
  list = applyChatEvent(list, { ...run, seq: 2, replace: true, deltaText: "Hello" }, opts);
  list = applyChatEvent(list, { ...run, seq: 3, deltaText: " there" }, opts);
  list = applyChatEvent(list, { ...run, seq: 3, deltaText: " there" }, opts);
  expect(textOf(list[0])).toBe("Hello there");
  const message = { role: "assistant", content: "Hello there!", __openclaw: { id: "committed" } };
  const final = { ...run, seq: 4, state: "final", message };
  const commit = { sessionKey: "main", messageId: "committed", message };
  const completions = [
    commitMessage(applyChatEvent(list, final, opts), commit, opts),
    applyChatEvent(commitMessage(list, commit, opts), final, opts),
  ];
  for (const completed of completions) {
    const settled = applyChatEvent(completed, { ...run, seq: 2, deltaText: "late" }, opts);
    expect(settled.length).toBe(1);
    expect(settled[0].canonicalId).toBe("committed");
    expect(textOf(settled[0])).toBe("Hello there!");
    expect(!!settled[0].streaming).toBe(false);
  }
});

test("textless terminal frames settle only their run", () => {
  const opts = { showThinking: false };
  for (const state of ["aborted", "error", "final"]) {
    let list = applyChatEvent([], { runId: "a", state: "delta", deltaText: "One" }, opts);
    list = applyChatEvent(list, { runId: "b", state: "delta", deltaText: "Two" }, opts);
    list = applyChatEvent(list, { runId: "a", state, errorMessage: "failed" }, opts);
    expect(list.length).toBe(2);
    expect(list[0].streaming).toBe(false);
    expect(list[1].streaming).toBe(true);
  }
});

test("uncorrelated tool calls stay unknown and correlated live failures update their call", () => {
  const opts = { showThinking: false };
  const messages = [{ role: "assistant", content: [{ type: "toolCall", id: "call", name: "read" }] }];
  const history = historyMessages({ messages }, { ...opts, historical: true });
  expect((history[0].blocks[0] as any).status).toBe("unknown");
  const live = commitMessage(history, { message: { role: "toolResult", toolCallId: "call", isError: true, content: "failure" } }, opts);
  expect((live[0].blocks[0] as any).status).toBe("error");
  expect((live[0].blocks[0] as any).result).toBe("failure");
});
