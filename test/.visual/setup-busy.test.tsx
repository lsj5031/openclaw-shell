// The setup card with Connect in flight: busy fields, button and status.
import { test } from "nsh/test";
import { openApp, openChangeGateway, shot } from "./lib";

test("the setup card while connecting", async () => {
  const app = await openApp();
  await openChangeGateway(app);
  await app.type("label:Gateway address", "wss://gateway.example.com:18789");
  await app.type("label:Gateway token", "demo-token");
  await app.clear("label:Gateway name");
  await app.type("label:Gateway name", "Home gateway");
  await app.waitUntil(() => app.enabled("text:Connect"), { timeout: 30_000 });
  await app.press("text:Connect");
  await app.waitFor("text:Connecting…", { timeout: 30_000 });
  await shot(app, "30-setup-busy.png");
}, 240_000);
