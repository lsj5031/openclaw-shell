// The setup card with Connect in flight: busy fields, button and status.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the setup card while connecting", async () => {
  const app = await openApp();
  await app.waitFor("text:Connect to your gateway", { timeout: 30_000 });
  await app.type("label:Gateway address", "wss://gateway.example.com:18789");
  await app.type("label:Gateway token", "demo-token");
  await app.waitUntil(() => app.enabled("text:Connect"), { timeout: 30_000 });
  await app.press("text:Connect");
  await app.waitFor("text:Connecting to the gateway…", { timeout: 30_000 });
  await shot(app, "30-setup-busy.png");
}, 240_000);
