// Settings: the connection, remote commands, and the shell-access gate.
// The chat behind the sheet is empty, so no half-cut bubble shows through.
import { test } from "nsh/test";
import { closeSettings, openApp, shot } from "./lib";

test("the settings panel", async () => {
  const app = await openApp();
  await closeSettings(app);
  await app.press("label:Open Scratchpad");
  await app.waitFor("text:Send your first message", { timeout: 60_000 });
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await shot(app, "03-settings.png");
}, 240_000);
