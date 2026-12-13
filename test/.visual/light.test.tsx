// The app at rest again, this time in the light appearance: the same view as
// `01-console.png`, from the window `tests/VisualConsoleLight.tsx` starts.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the console at rest in the light appearance", async () => {
  const app = await openApp();
  await app.press("label:Open Scratchpad");
  await app.waitFor("text:Send your first message", { timeout: 60_000 });
  await shot(app, "05-console-light.png");
}, 240_000);
