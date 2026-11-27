import { expect, open, test } from "nsh/test";

const editor = "label:Message OpenClaw";
const attach = "label:Attach images";
const search = "label:Search sessions";
const copy = "id:chat-turn-fixture-prompt >> label:Copy message";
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

test("attention reasons and counts follow filtering, expansion and resolution", async () => {
  const app = await openConsole(1040, 860);
  await app.host.send("connect");
  await app.waitFor("text:Approval needed");
  expect(app.texts()).toContain("5 of 7");
  expect(app.count("text:Unread")).toBe(4);
  await app.press("label:Show more Needs attention sessions");
  expect(app.texts()).not.toContain("5 of 7");
  expect(app.count("text:Unread")).toBe(6);
  expect(app.texts()).toContain("7");
  await app.type(search, "Release");
  expect(app.texts()).toContain("2");
  expect(app.texts()).toContain("Approval needed");
  expect(app.texts()).toContain("Unread");
  expect(app.texts()).not.toContain("Packaging");
  await app.host.send("approval-resolved");
  expect(app.texts()).not.toContain("Approval needed");
  expect(app.texts()).toContain("1");
  expect(app.texts()).toContain("Unread");
  expect(app.texts()).toContain("RECENT");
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
  expect(app.viewStyle(copy)?.opacity).toBe(0);
  await app.hover("text:What should we verify in the desktop trial?");
  expect(app.viewStyle(copy)?.opacity).toBe(1);
  await app.hover("text:Connected");
  expect(app.viewStyle(copy)?.opacity).toBe(0);
  await app.type(editor, "draft");
  await app.keyboard.press("shift+tab");
  await app.keyboard.press("shift+tab");
  await app.keyboard.press("enter");
  expect(app.clipboard()).toBe(lastReply);
  expect(app.value(editor)).toBe("draft");
});

test("a coarse pointer reveals and activates the same copy action", async () => {
  const app = await openConsole();
  await app.host.send("connect");
  await app.waitFor(`text:${lastReply}`);
  expect(app.viewStyle(copy)?.opacity).toBe(0);
  await app.dragAndHold("text:What should we verify in the desktop trial?", { x: 0, y: 0 });
  expect(app.viewStyle(copy)?.opacity).toBe(1);
  await app.drop();
  await app.press(copy);
  expect(app.clipboard()).toBe("What should we verify in the desktop trial?");
});
