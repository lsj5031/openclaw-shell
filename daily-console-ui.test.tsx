import { expect, open, test } from "nsh/test";

const editor = "label:Message OpenClaw";
const attach = "label:Attach images";
const search = "label:Search sessions";
const copy = "id:chat-turn-fixture-prompt >> label:Copy message";
const copyGlyph = "id:chat-turn-fixture-prompt >> id:copy-glyph";
const lastReply = "Try a PNG from the picker and from the clipboard. Open it from the transcript, then press Escape to return.";

function openConsole(width = 1040, height = 720) {
  return open("./tests/DailyConsoleFixture.tsx", {
    platform: "windows", width, height, reducedMotion: true, host: {},
    modules: { "openclaw-shell/native": {
      "Profile.log": null, "Profile.writeState": null, "Profile.releaseNodeLock": null,
    } },
  });
}

test("connection and attachment intake follow the current operator hello", async () => {
  const app = await openConsole();
  const picks: string[] = [];
  app.onPick(() => { picks.push("picker"); return []; });
  expect(app.texts()).toContain("Connecting");
  expect(app.enabled(attach)).toBe(false);
  await app.paste(editor, { files: ["assets/icon.png"] });
  expect(app.shows("label:Remove icon.png")).toBe(false);
  await app.host.send("connect");
  await app.waitFor("text:Connected");
  await app.waitFor("text:What about attachments?");
  expect(app.enabled(attach)).toBe(true);
  await app.press(attach);
  expect(picks).toEqual(["picker"]);
  await app.type(editor, "Draft");
  await app.keyboard.press("shift+tab");
  await app.keyboard.press("enter");
  expect(picks).toEqual(["picker", "picker"]);
  expect(app.value(editor)).toBe("Draft");
  await app.paste(editor, { files: ["assets/icon.png"] });
  await app.waitFor("label:Remove icon.png");
  await app.host.send("drop");
  await app.waitFor("text:Connecting");
  expect(app.enabled(attach)).toBe(false);
  await app.wait(1500);
  await app.host.send("unsupported");
  await app.waitFor("text:Connected");
  expect(app.enabled(attach)).toBe(false);
  expect(app.shows("label:Remove icon.png")).toBe(true);
  await app.paste(editor, { files: ["assets/icon.png"] });
  expect(app.count("label:Remove icon.png")).toBe(1);
  expect(picks).toEqual(["picker", "picker"]);
  await app.host.send("offline");
  await app.waitFor("text:Offline");
  expect(app.enabled(attach)).toBe(false);
});

test("the narrow sidebar keeps icon-only New chat visible and gated by the connection", async () => {
  const app = await openConsole(760, 520);
  const newChat = "label:New chat";
  const hint = "text:New chat";
  expect(app.shows(newChat)).toBe(true);
  expect(app.shows(hint)).toBe(false);
  expect(app.enabled(newChat)).toBe(false);

  await app.host.send("connect");
  await app.waitFor("text:What about attachments?");
  expect(app.enabled(newChat)).toBe(true);
  const rest = app.viewStyle(newChat)?.backgroundColor;
  await app.hover(newChat);
  expect(app.viewStyle(newChat)?.backgroundColor).not.toBe(rest);
  await app.waitFor(hint);
  await app.hover("text:Connected");
  await app.waitFor(hint, { state: "gone" });
  expect(app.viewStyle(newChat)?.backgroundColor).toBe(rest);

  await app.type(search, "missing");
  expect(app.texts()).toContain("No matching chats");
  expect(app.shows(newChat)).toBe(true);
  await app.press("label:Clear search");
  expect(app.value(search)).toBe("");
  expect(app.texts()).not.toContain("No matching chats");

  await app.type(search, "");
  await app.keyboard.press("tab");
  await app.waitFor(hint);
  // 0.9: a shown tooltip binds no key, so Escape goes to the app and the hint stays until the
  // focus leaves or the control is pressed (nsh#4163).
  await app.keyboard.press("escape");
  await app.wait(300);
  expect(app.shows(hint)).toBe(true);
  await app.keyboard.press("enter");
  await app.waitFor("text:Send your first message");
  await app.waitFor(hint, { state: "gone" });

  await app.host.send("offline");
  await app.waitFor("text:Offline");
  expect(app.enabled(newChat)).toBe(false);
});

test("New chat tooltip appears on hover at the default width and dismisses on click", async () => {
  const app = await openConsole();
  const newChat = "label:New chat";
  await app.host.send("connect");
  await app.waitFor("text:What about attachments?");
  await app.hover(newChat);
  await app.waitFor("text:New chat");
  await app.press(newChat);
  await app.waitFor("text:New chat", { state: "gone" });
  await app.waitFor("text:Send your first message");
});

test("attention reasons follow filtering, expansion and resolution", async () => {
  const app = await openConsole(1040, 860);
  await app.host.send("connect");
  await app.waitFor("text:Approval needed");
  // The list shows five rows first; the sixth row comes with Show more.
  expect(app.shows("label:Open Release archive, Unread")).toBe(false);
  await app.press("label:Show more Needs attention sessions");
  expect(app.shows("label:Open Release archive, Unread")).toBe(true);
  await app.type(search, "Release");
  expect(app.texts()).toContain("Approval needed");
  expect(app.shows("label:Open Release checklist, Approval needed")).toBe(true);
  expect(app.texts()).not.toContain("Packaging");
  await app.host.send("approval-resolved");
  expect(app.texts()).not.toContain("Approval needed");
  expect(app.texts()).toContain("RESULTS");
  await app.host.send("mark-review-unread");
  await app.waitFor("label:Open Release checklist, Unread");
});

test("the unread badge shows the count while approval takes precedence in the row label", async () => {
  const app = await openConsole(1040, 860);
  await app.host.send("connect");
  await app.waitFor("label:Open Release checklist, Approval needed");
  await app.type(search, "Release");
  expect(app.shows("text:3")).toBe(false);
  await app.host.send("mark-review-unread");
  await app.waitFor("text:3");
  expect(app.shows("label:Open Release checklist, Approval needed")).toBe(true);
  await app.host.send("approval-resolved");
  await app.waitFor("label:Open Release checklist, Unread");
  expect(app.shows("text:3")).toBe(true);
  await app.press("label:Open Release checklist, Unread");
  await app.waitFor("label:Open Release checklist");
  expect(app.shows("text:3")).toBe(false);
});

test("an approval event keeps its baseline controls across reconnect and clears on resolution", async () => {
  const app = await openConsole();
  await app.host.send("connect");
  await app.press("label:Open Release checklist, Approval needed");
  await app.waitFor("text:Gateway execution approval");
  expect(app.enabled("text:Allow once")).toBe(true);
  await app.host.send("drop");
  await app.waitFor("text:Connecting");
  expect(app.shows("text:fixture approval")).toBe(true);
  expect(app.enabled("text:Allow once")).toBe(false);
  expect(app.enabled("text:Deny")).toBe(false);
  await app.wait(1500);
  await app.host.send("connect");
  await app.waitFor("text:Connected");
  expect(app.enabled("text:Allow once")).toBe(true);
  expect(app.enabled("text:Deny")).toBe(true);
  await app.host.send("approval-resolved");
  expect(app.shows("text:Gateway execution approval")).toBe(false);
  expect(app.shows("text:Approval needed")).toBe(false);
});

test("the approval card keeps the composer column and its side margin in a narrow window", async () => {
  const app = await openConsole(760, 520);
  await app.host.send("connect");
  await app.press("label:Open Release checklist, Approval needed");
  await app.waitFor("text:Gateway execution approval");
  const card = app.layout("id:approval-card");
  const column = app.layout("id:composer-column");
  expect(card).not.toBeNull();
  expect(column).not.toBeNull();
  expect(card!.clipped).toBe(false);
  expect(card!.x).toBe(column!.x);
  expect(card!.x + card!.width).toBe(column!.x + column!.width);
  expect(760 - (card!.x + card!.width)).toBe(16);
});

test("the connection status leaves padding for its focus ring", async () => {
  const app = await openConsole(760, 520);
  await app.host.send("connect");
  await app.waitFor("text:Connected");
  const status = app.layout("id:connection-status");
  const label = app.layout("text:Connected");
  expect(status).not.toBeNull();
  expect(label).not.toBeNull();
  expect(status!.x + status!.width - (label!.x + label!.width)).toBeGreaterThanOrEqual(6);
  expect(status!.y + status!.height - (label!.y + label!.height)).toBeGreaterThanOrEqual(4);
});

test("a pending approval expires while offline", async () => {
  const app = await openConsole();
  await app.host.send("approval-short-expiry");
  await app.host.send("connect");
  await app.press("label:Open Release checklist, Approval needed");
  await app.waitFor("text:Gateway execution approval");
  await app.host.send("drop");
  await app.waitFor("text:Connecting");
  await app.wait(2100);
  expect(app.shows("text:Gateway execution approval")).toBe(false);
  expect(app.shows("text:Approval needed")).toBe(false);
});

for (const nodeReady of [false, true]) {
  test(`operator actions stay visible with the node ${nodeReady ? "ready" : "off"}`, async () => {
    const pairing = await openConsole();
    if (nodeReady) await pairing.host.send("node-ready");
    await pairing.host.send("pairing");
    await pairing.waitFor("text:Approval required");
    expect(pairing.shows("text:Approve this device in the gateway, then it connects on its own.")).toBe(true);
    const rejected = await openConsole();
    if (nodeReady) await rejected.host.send("node-ready");
    await rejected.host.send("reject");
    await rejected.waitFor("text:Connection failed");
    expect(rejected.shows("text:device and shared tokens were both rejected")).toBe(true);
  });
}

test("read acknowledgement keeps the selected chat available after moving to Recent", async () => {
  const app = await openConsole(1040, 860);
  await app.host.send("connect");
  await app.press("label:Show more Needs attention sessions");
  expect(app.shows("label:Open Release archive, Unread")).toBe(true);
  await app.type(search, " ");
  await app.keyboard.press("backspace");
  for (let step = 0; step < 8; step++) await app.keyboard.press("tab");
  await app.keyboard.press("enter");
  await app.waitFor("label:Open Release archive");
  expect(app.shows("label:Open Release archive, Unread")).toBe(false);
  expect(app.shows(`text:${lastReply}`)).toBe(true);
  await app.type(search, "Invalid unread");
  expect(app.shows("label:Open Invalid unread")).toBe(true);
  expect(app.shows("label:Open Release archive")).toBe(false);
  expect(app.shows(`text:${lastReply}`)).toBe(true);
});

test("a stale picker result leaves staged chips and returns keyboard focus to the composer", async () => {
  const app = await openConsole();
  await app.host.send("connect");
  await app.waitFor(`text:${lastReply}`);
  await app.paste(editor, { files: ["assets/icon.png"] });
  await app.waitFor("label:Remove icon.png");
  await app.host.send("hold-picker");
  await app.keyboard.press("shift+tab");
  await app.keyboard.press("enter");
  await app.host.send("drop");
  await app.host.send("finish-picker");
  await app.keyboard.press("x");
  expect(app.value(editor)).toBe("x");
  expect(app.shows("label:Remove icon.png")).toBe(true);
  expect(app.shows("label:Remove stale.png")).toBe(false);
});

test("recent search and sort use all loaded rows without replacing the current chat", async () => {
  const app = await openConsole(1040, 1000);
  await app.host.send("connect");
  await app.waitFor(`text:${lastReply}`);
  expect(app.shows("text:March planning")).toBe(false);
  await app.press("label:Sort recent chats, newest first");
  expect(app.shows("text:March planning")).toBe(true);
  expect(app.shows("text:What about attachments?")).toBe(true);
  await app.type(search, "Changelog");
  expect(app.texts()).toContain("Changelog draft");
  expect(app.shows("text:What about attachments?")).toBe(true);
  await app.type(search, " missing");
  expect(app.texts()).toContain("No matching chats");
  await app.press("text:Reset filter");
  expect(app.value(search)).toBe("");
  expect(app.shows("label:Sort recent chats, oldest first")).toBe(true);
  expect(app.shows("text:What about attachments?")).toBe(true);
});

test("copy appears on hover and keyboard focus without moving the transcript", async () => {
  const app = await openConsole(760, 620);
  await app.host.send("connect");
  await app.waitFor(`text:${lastReply}`);
  await app.press("label:Collapse sidebar");
  expect(app.viewStyle(copyGlyph)?.opacity).toBe(0);
  await app.hover("text:What should we verify in the desktop trial?");
  expect(app.viewStyle(copyGlyph)?.opacity).toBe(1);
  await app.hover("text:Connected");
  expect(app.viewStyle(copyGlyph)?.opacity).toBe(0);
  await app.type(editor, "draft");
  await app.keyboard.press("shift+tab");
  await app.keyboard.press("shift+tab");
  await app.keyboard.press("enter");
  expect(app.clipboard()).toBe(lastReply);
  expect(app.value(editor)).toBe("draft");
});

test("semantic message copy can activate without visual reveal", async () => {
  const app = await openConsole();
  await app.host.send("connect");
  await app.waitFor(`text:${lastReply}`);
  expect(app.viewStyle(copyGlyph)?.opacity).toBe(0);
  await app.press(copy);
  expect(app.clipboard()).toBe("What should we verify in the desktop trial?");
});

test("a coarse pointer reveals and activates the same copy action", async () => {
  const app = await openConsole();
  await app.host.send("connect");
  await app.waitFor(`text:${lastReply}`);
  expect(app.viewStyle(copyGlyph)?.opacity).toBe(0);
  await app.dragAndHold("text:What should we verify in the desktop trial?", { x: 0, y: 0 });
  expect(app.viewStyle(copyGlyph)?.opacity).toBe(1);
  await app.drop();
  await app.press(copy);
  expect(app.clipboard()).toBe("What should we verify in the desktop trial?");
});
