// Settings: the connection, remote commands, and the shell-access gate.
import { test } from "nsh/test";
import { CHAT, closeSettings, openApp, openChat, shot } from "./lib";

test("the settings panel", async () => {
  const app = await openApp();
  await closeSettings(app);
  await openChat(app, CHAT, "Everything for a gateway chat lives in this one window.");
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await shot(app, "03-settings.png");
}, 240_000);
