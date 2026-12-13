// First run: the one card that stores the gateway and this shell's device key.
// The window has no saved profile, so the card is the first thing it shows.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the first-run card", async () => {
  const app = await openApp();
  await app.waitFor("text:Connect to your gateway", { timeout: 30_000 });
  await shot(app, "04-first-run.png");
}, 240_000);
