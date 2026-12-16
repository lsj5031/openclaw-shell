// Keyboard focus on the status label: its tooltip names the gateway endpoint.
import { test } from "nsh/test";
import { openApp, shot, waitForWindowFocus } from "./lib";

test("the endpoint tooltip", async () => {
  const app = await openApp();
  await waitForWindowFocus(app);
  await app.type("label:Search sessions", "x");
  await app.keyboard.press("backspace");
  await app.keyboard.press("shift+tab");
  await app.keyboard.press("shift+tab");
  await app.wait(400);
  // The endpoint only shows in the focused status tooltip; wait for it before the capture.
  await app.waitFor("text:gateway.example.invalid", { timeout: 5_000 });
  await shot(app, "21-tooltip-status.png");
}, 240_000);
