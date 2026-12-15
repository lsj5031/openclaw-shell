// Settings with the keyboard: the first Tab ring inside the sheet.
import { test } from "nsh/test";
import { closeSettings, openApp, openEmptyChat, shot } from "./lib";

test("keyboard focus in the settings sheet", async () => {
  const app = await openApp();
  await closeSettings(app);
  await openEmptyChat(app);
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await app.keyboard.press("tab");
  await app.wait(200);
  await shot(app, "23-settings-focus.png");
}, 240_000);
