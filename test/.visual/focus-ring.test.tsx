// Keyboard focus on a session row: its ring and the preview tooltip beside the row.
import { test } from "nsh/test";
import { openApp, openEmptyChat, shot, waitForWindowFocus } from "./lib";

test("a keyboard focus ring on a session row", async () => {
  const app = await openApp();
  await openEmptyChat(app);
  await waitForWindowFocus(app);
  const before = new Set(app.texts());
  await app.keyboard.press("tab");
  await app.wait(300);
  // The next row's preview shows in its tooltip only when Tab moved focus to a row;
  // the preview line is longer than any row label already on screen.
  await app.waitUntil(
    () => app.texts().some((line) => !before.has(line) && line.length > 20),
    { timeout: 5_000 },
  );
  await shot(app, "19-focus-ring.png");
}, 240_000);
