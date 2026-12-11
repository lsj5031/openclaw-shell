// The app at rest: sessions on the left, the chat pane waiting for one.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the console at rest", async () => {
  const app = await openApp();
  // The app opens the last chat on start. The empty demo chat is the idle pane.
  await app.press("label:Open Scratchpad");
  await app.waitFor("text:Send your first message", { timeout: 60_000 });
  await shot(app, "01-console.png");
}, 240_000);
