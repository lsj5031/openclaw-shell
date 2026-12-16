// Two switches on and two off in the same row, in both themes.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("mixed switch states in one row", async () => {
  const app = await openApp({ simple: true });
  await app.waitFor("label:Switch one", { timeout: 30_000 });
  await app.waitFor("label:Switch four", { timeout: 30_000 });
  await shot(app, "31-switch-states.png");
}, 240_000);
