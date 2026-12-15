// Keyboard focus on the status label: its tooltip names the gateway endpoint.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the endpoint tooltip", async () => {
  const app = await openApp();
  await app.type("label:Search sessions", "x");
  await app.keyboard.press("backspace");
  await app.keyboard.press("shift+tab");
  await app.keyboard.press("shift+tab");
  await app.wait(400);
  await shot(app, "21-tooltip-status.png");
}, 240_000);
