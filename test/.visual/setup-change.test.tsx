// Setup reached from Settings: the saved profile keeps its retry action.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the change-gateway card", async () => {
  const app = await openApp();
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await app.press("text:Change gateway");
  await app.waitFor("text:Connect to your gateway", { timeout: 30_000 });
  await shot(app, "11-setup-change.png");
}, 240_000);
