// A gateway execution approval: the attention row and the approval card.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("a gateway execution approval", async () => {
  const app = await openApp();
  if (app.shows("label:Show more Recent sessions")) {
    await app.press("label:Show more Recent sessions");
  }
  await app.waitFor("label:Open Keyboard audit", { timeout: 30_000 });
  await app.press("label:Open Keyboard audit");
  await app.waitFor("text:Tab reaches every control in the header.", { timeout: 30_000 });
  await app.waitFor("text:Gateway execution approval", { timeout: 30_000 });
  await app.waitFor("text:Approval needed", { timeout: 30_000 });
  await shot(app, "28-approval.png");
}, 240_000);
