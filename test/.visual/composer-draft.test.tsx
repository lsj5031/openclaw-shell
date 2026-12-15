// A draft in the composer: the field focused, Send enabled.
import { test } from "nsh/test";
import { EDITOR, openApp, shot } from "./lib";

test("a composer draft", async () => {
  const app = await openApp();
  await app.press("label:Open Scratchpad");
  await app.waitFor("text:Send your first message", { timeout: 60_000 });
  await app.type(EDITOR, "Draft the release note for the desktop build.");
  await app.waitUntil(() => app.enabled("label:Send"), { timeout: 30_000 });
  await shot(app, "09-composer-draft.png");
}, 240_000);
