// The pointer over the enabled Send button: the filled button's hover face.
import { test } from "nsh/test";
import { EDITOR, openApp, openEmptyChat, shot } from "./lib";

test("a control under the pointer", async () => {
  const app = await openApp();
  await openEmptyChat(app);
  await app.type(EDITOR, "Draft the release note for the desktop build.");
  await app.waitUntil(() => app.enabled("label:Send"), { timeout: 30_000 });
  await app.hover("label:Send");
  await shot(app, "10-hover-send.png", { hover: "label:Send" });
}, 240_000);
