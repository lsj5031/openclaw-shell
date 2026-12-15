// Recent sessions expanded: Show more reveals the hidden rows.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the recent list expanded", async () => {
  const app = await openApp();
  await app.press("label:Show more Recent sessions");
  await app.waitFor("label:Open Keyboard audit", { timeout: 30_000 });
  await app.waitFor("label:Open Screenshot review", { timeout: 30_000 });
  await shot(app, "16-more-sessions.png");
}, 240_000);
