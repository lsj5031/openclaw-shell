// Keyboard focus on a session row: its ring and the preview tooltip.
import { test } from "nsh/test";
import { openApp, openEmptyChat, shot } from "./lib";

test("a keyboard focus ring on a session row", async () => {
  const app = await openApp();
  await openEmptyChat(app);
  await app.keyboard.press("tab");
  await app.wait(300);
  await shot(app, "19-focus-ring.png");
}, 240_000);
