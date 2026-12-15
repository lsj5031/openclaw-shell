// The setup card's own validation: Connect with no token.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the setup card's error", async () => {
  const app = await openApp();
  await app.waitFor("text:Connect to your gateway", { timeout: 30_000 });
  await app.type("label:Gateway address", "wss://gateway.example.com:18789");
  await app.press("text:Connect");
  await app.waitFor("text:Enter the gateway token.", { timeout: 30_000 });
  await shot(app, "14-setup-error.png");
}, 240_000);
