// A gateway execution approval: the attention row and the approval card.
import { test } from "nsh/test";
import { openApp, openChat, shot } from "./lib";

test("a gateway execution approval", async () => {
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
  await openChat(app, "Keyboard audit", "Tab reaches every control in the header.");
  await app.waitFor("text:Gateway execution approval", { timeout: 30_000 });
  await app.waitFor("text:Approval needed", { timeout: 30_000 });
  await shot(app, "28-approval.png");
}, 240_000);
