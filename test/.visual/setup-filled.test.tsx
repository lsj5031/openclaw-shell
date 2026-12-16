// The setup card with a gateway typed in: the fields filled, Connect enabled.
import { test } from "nsh/test";
import { openApp, openChangeGateway, shot } from "./lib";

test("the setup card filled in", async () => {
  const app = await openApp();
  await openChangeGateway(app);
  await app.type("label:Gateway address", "wss://gateway.example.com:18789");
  await app.type("label:Gateway token", "demo-token");
  await app.clear("label:Gateway name");
  await app.type("label:Gateway name", "Home gateway");
  await app.waitUntil(() => app.enabled("text:Connect"), { timeout: 30_000 });
  await shot(app, "12-setup-filled.png");
}, 240_000);
