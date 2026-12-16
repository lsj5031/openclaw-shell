// The setup card with Connect enabled under the pointer.
import { test } from "nsh/test";
import { openApp, openChangeGateway, shot } from "./lib";

test("the setup Connect button under the pointer", async () => {
  const app = await openApp();
  await openChangeGateway(app);
  await app.type("label:Gateway address", "wss://gateway.example.com:18789");
  await app.type("label:Gateway token", "demo-token");
  await app.clear("label:Gateway name");
  await app.type("label:Gateway name", "Home gateway");
  await app.waitUntil(() => app.enabled("text:Connect"), { timeout: 30_000 });
  await app.hover("text:Connect");
  await app.wait(200);
  await shot(app, "29-setup-hover.png", { hover: "text:Connect" });
}, 240_000);
