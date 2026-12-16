// A session mid-run: the reply streams in, Stop sits beside the composer.
import { test } from "nsh/test";
import { EDITOR, openApp, openChat, RUNNING, shot } from "./lib";

test("a session mid-run", async () => {
  const app = await openApp();
  await openChat(app, RUNNING, "Desktop build");
  await app.type(EDITOR, "Check the release notes before I send them.");
  await app.press("label:Send");
  await app.waitUntil(() => app.texts().some((line) => line.includes("I am checking the zip")), { timeout: 60_000 });
  // The gateway now reports the run in its history. Re-opening the same chat
  // reads that report, which makes the app's Stop target real.
  // The pointer rests on the row after the first press; its tooltip would take the next press.
  await app.hover("text:OpenClaw Shell");
  for (let attempt = 0; attempt < 4; attempt++) {
    await app.press(`label:Open ${RUNNING}`);
    try {
      await app.waitFor("label:Stop", { timeout: attempt === 3 ? 60_000 : 3_000 });
      break;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
  await shot(app, "02-running-session.png");
}, 240_000);
