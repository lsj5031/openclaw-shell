// Keyboard focus on the settings info trigger: its tooltip opens over the sheet.
import { test } from "nsh/test";
import { closeSettings, openApp, openEmptyChat, shot } from "./lib";

test("the settings info tooltip", async () => {
  const app = await openApp();
  await closeSettings(app);
  await openEmptyChat(app);
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await app.keyboard.press("tab");
  await app.keyboard.press("tab");
  await app.wait(400);
  await shot(app, "24-tooltip-info.png");
}, 240_000);
