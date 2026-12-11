// First run: the one card that stores the gateway and this shell's device key.
// It is the last flow, so no later view has to leave setup.
import { test } from "nsh/test";
import { CHAT, closeSettings, openApp, openChat, shot } from "./lib";

test("the first-run card", async () => {
  const app = await openApp();
  await closeSettings(app);
  await openChat(app, CHAT, "Everything for a gateway chat lives in this one window.");
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await app.press("text:Change gateway");
  await app.waitFor("text:Connect to your gateway", { timeout: 30_000 });
  await shot(app, "04-first-run.png");
}, 240_000);
