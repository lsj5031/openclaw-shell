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

test("one-shot approval survives reconnect and authoritative resolution removes it", async () => {
  const app = await openConsole();
  await app.host.send("connect");
  await app.press("label:Open Release checklist, Approval needed");
  await app.waitFor("text:Gateway execution approval");
  expect(app.enabled("label:Allow once")).toBe(true);
  await app.host.send("drop");
  await app.waitFor("text:Disconnected");
  expect(app.shows("label:Open Release checklist, Approval disconnected")).toBe(true);
  expect(app.enabled("label:Allow once")).toBe(false);
  await app.wait(1500);
  await app.host.send("connect");
  await app.waitFor("text:action needed");
  expect(app.enabled("label:Allow once")).toBe(true);
  await app.host.send("drop");
  await app.host.send("approval-resolved-offline");
  await app.wait(1500);
  await app.host.send("connect");
  await app.waitFor("text:Connected");
  expect(app.shows("text:Gateway execution approval")).toBe(false);
  expect(app.shows("text:Approval needed")).toBe(false);
});

test("a snapshot-only approval stays above unread in the collapsed list while disabled", async () => {
  const app = await openConsole(1040, 860);
  await app.host.send("approval-snapshot-only");
  await app.host.send("connect");
  await app.waitFor("label:Open Release checklist, Approval needed");
  expect(app.shows("text:5 of 7")).toBe(true);
  expect(app.shows(`text:${lastReply}`)).toBe(true);

  await app.host.send("drop");
  await app.waitFor("label:Open Release checklist, Approval disconnected");
  expect(app.shows("text:5 of 7")).toBe(true);
  await app.wait(1500);
  await app.host.send("no-approval-list");
  await app.waitFor("label:Open Release checklist, Approval unverified");
  expect(app.shows("text:5 of 7")).toBe(true);
  await app.press("label:Open Release checklist, Approval unverified");
  expect(app.enabled("label:Allow once")).toBe(false);
  expect(app.enabled("label:Deny")).toBe(false);
});

test("reconnect renders the snapshot command and disables a withdrawn Allow once", async () => {
  const app = await openConsole();
  await app.host.send("connect");
  await app.press("label:Open Release checklist, Approval needed");
  expect(app.shows("text:fixture approval")).toBe(true);
  expect(app.enabled("label:Allow once")).toBe(true);
  await app.host.send("drop");
  await app.host.send("approval-deny-only");
  await app.wait(1500);
  await app.host.send("connect");
  await app.waitFor("text:updated fixture approval");
  expect(app.shows("text:fixture approval")).toBe(false);
  expect(app.enabled("label:Allow once")).toBe(false);
  expect(app.enabled("label:Deny")).toBe(true);
});

for (const first of ["session", "approval"]) {
  test(`same-key replacement shows only its current approval with ${first} list first`, async () => {
    const app = await openConsole();
    await app.host.send("connect");
    await app.press("label:Open Release checklist, Approval needed");
    await app.waitFor("text:fixture approval");
    await app.host.send("drop");
    await app.waitFor("text:Disconnected");
    await app.host.send("replace-review-session");
    await app.wait(1500);
    await app.host.send("connect");
    await app.waitFor("text:Connected");
    expect(app.shows("text:fixture approval")).toBe(true);
    expect(app.enabled("label:Allow once")).toBe(false);
    expect(app.enabled("label:Deny")).toBe(false);

    if (first === "session") {
      await app.host.send("finish-session-list");
      await app.waitFor("text:Replacement chat history");
      expect(app.shows("text:Gateway execution approval")).toBe(false);
      expect(app.shows("label:Allow once")).toBe(false);
      expect(app.shows("label:Deny")).toBe(false);
    } else {
      await app.host.send("finish-approval-list");
      await app.waitFor("text:Original approval from snapshot");
      expect(app.shows("text:Replacement approval")).toBe(false);
      expect(app.enabled("label:Allow once")).toBe(false);
      expect(app.enabled("label:Deny")).toBe(false);
    }
    await app.host.send(first === "session" ? "finish-approval-list" : "finish-session-list");

    await app.waitFor("text:Replacement chat history");
    await app.waitFor("text:Replacement approval");
    expect(app.shows("label:Open Release checklist, Approval needed")).toBe(true);
    expect(app.count("text:Gateway execution approval")).toBe(1);
    expect(app.shows("text:Original approval from snapshot")).toBe(false);
    expect(app.enabled("label:Allow once")).toBe(true);
    expect(app.enabled("label:Deny")).toBe(true);
    await app.press("label:Allow once");
    expect(app.shows("text:Gateway execution approval")).toBe(false);
  });
}

test("approval expiry continues offline and an unverified reconnect cannot enable a decision", async () => {
  const app = await openConsole();
  await app.host.send("approval-short-expiry");
  await app.host.send("connect");
  await app.press("label:Open Release checklist, Approval needed");
  await app.host.send("drop");
  await app.waitFor("text:Disconnected");
  await app.wait(2100);
  expect(app.shows("text:Gateway execution approval")).toBe(false);

  const retained = await openConsole();
  await retained.host.send("connect");
  await retained.press("label:Open Release checklist, Approval needed");
  await retained.host.send("drop");
  await retained.wait(1500);
  await retained.host.send("no-approval-list");
  await retained.waitFor("text:Status unverified");
  expect(retained.enabled("label:Allow once")).toBe(false);
  expect(retained.shows("label:Open Release checklist, Approval unverified")).toBe(true);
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
  await app.type(search, " ");
  await app.keyboard.press("backspace");
  for (let step = 0; step < 8; step++) await app.keyboard.press("tab");
  await app.keyboard.press("enter");
  await app.waitFor("label:Open Release archive");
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
