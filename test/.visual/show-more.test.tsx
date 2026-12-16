// Recent sessions expanded: Show more reveals the hidden rows.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the recent list expanded", async () => {
  const app = await openApp();
  for (let attempt = 0; attempt < 3; attempt++) {
    if (app.shows("label:Open Keyboard audit")) break;
    if (app.shows("label:Show more Recent sessions")) await app.press("label:Show more Recent sessions");
    try {
      await app.waitFor("label:Open Keyboard audit", { timeout: 3000 });
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
  await app.waitFor("label:Open Keyboard audit", { timeout: 30_000 });
  await app.waitFor("label:Open Screenshot review", { timeout: 30_000 });
  await shot(app, "16-more-sessions.png");
}, 240_000);
