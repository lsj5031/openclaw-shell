// Keyboard focus on the settings info trigger: its tooltip opens below the trigger, inside the sheet.
import { test } from "nsh/test";
import { closeSettings, openApp, openEmptyChat, shot, waitForWindowFocus } from "./lib";

test("the settings info tooltip", async () => {
  const app = await openApp();
  await closeSettings(app);
  await openEmptyChat(app);
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await waitForWindowFocus(app);
  await app.keyboard.press("tab");
  await app.keyboard.press("tab");
  await app.wait(400);
  // Only the focused info trigger shows this hint; the wait fails instead of capturing a missing tooltip.
  await app.waitFor("text:Shows the thinking text the model sends, when it sends any.", { timeout: 5_000 });
  await shot(app, "24-tooltip-info.png");
}, 240_000);
