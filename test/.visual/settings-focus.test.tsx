// Settings with the keyboard: the first Tab ring inside the sheet.
import { test } from "nsh/test";
import { closeSettings, openApp, openEmptyChat, shot, waitForWindowFocus } from "./lib";

test("keyboard focus in the settings sheet", async () => {
  const app = await openApp();
  await closeSettings(app);
  await openEmptyChat(app);
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await waitForWindowFocus(app);
  await app.keyboard.press("tab");
  await app.wait(200);
  await shot(app, "23-settings-focus.png");
  // The picture above only shows the ring if Tab really moved focus to Close settings;
  // Enter closes the sheet only when that button holds the focus.
  await app.keyboard.press("enter");
  await app.waitUntil(() => !app.shows("label:Close settings"), { timeout: 5_000 });
}, 240_000);
