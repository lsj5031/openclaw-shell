// The promo take: drives the real demo window (`tests/VisualConsoleFixture.tsx`)
// through the README's main workflows while `tools/promo/record-promo.sh` records
// the screen. The window is the real app on the scripted demo gateway; the beats
// printed below are the cut points `tools/promo/compose_promo.py` reads.
import { open, test } from "nsh/test";

const ENTRY = "../../tests/VisualConsoleFixture.tsx";
const EDITOR = "label:Message OpenClaw";
const RUNNING = "Packaging";

function beat(name: string): void {
  console.log(`[promo] beat ${name}`);
}

async function openChat(app: Awaited<ReturnType<typeof open>>, name: string, expectText: string): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt > 0) {
      await app.hover("text:OpenClaw Shell").catch(() => {});
      await app.wait(150);
    }
    await app.press(`label:Open ${name}`).catch(() => {});
    try {
      await app.waitUntil(() => app.texts().some((line) => line.includes(expectText)), { timeout: attempt === 5 ? 20_000 : 2_500 });
      await app.wait(350);
      return;
    } catch (error) {
      if (attempt === 5) throw error;
    }
  }
}

test("promo take", async () => {
  const app = await open(ENTRY);
  await app.waitFor("text:OpenClaw Shell", { timeout: 60_000 });
  await app.setViewport(960, 540);
  await app.wait(900);

  // The window tour: a real transcript with headings, lists and links.
  beat("ready");
  await app.wait(600);
  await openChat(app, "Window tour", "It hides to the tray");
  beat("tour");
  await app.wait(3000);

  // A reply with a code block and a file card.
  await openChat(app, "Build notes", "Here is the script");
  beat("build");
  await app.wait(3000);

  // An inline image, enlarged in the viewer, then closed with Escape.
  await openChat(app, "Screenshot review", "The toolbar preview in both themes:");
  await app.waitFor("label:Enlarge toolbar-preview.png", { timeout: 20_000 });
  beat("image");
  await app.wait(1400);
  await app.press("label:Enlarge toolbar-preview.png");
  await app.waitFor("label:Close image viewer", { timeout: 10_000 });
  beat("viewer");
  await app.wait(1800);
  await app.press("label:Close image viewer");
  await app.waitUntil(() => !app.shows("label:Close image viewer"), { timeout: 5_000 });
  await app.wait(700);

  // Send a message in a session with a live run: the reply streams in and Stop
  // replaces Send once the gateway reports the run.
  await openChat(app, RUNNING, "Desktop build");
  await app.type(EDITOR, "Check the release notes before I send them.");
  await app.wait(650);
  beat("typing");
  await app.press("label:Send");
  await app.waitUntil(() => app.texts().some((line) => line.includes("I am checking the zip")), { timeout: 20_000 });
  await app.wait(500);
  await app.hover("text:OpenClaw Shell");
  await app.press(`label:Open ${RUNNING}`);
  await app.waitFor("label:Stop", { timeout: 20_000 });
  beat("running");
  await app.wait(2600);

  // A gateway approval card: Deny has focus; Allow once confirms.
  if (app.shows("label:Show more Recent sessions")) {
    await app.press("label:Show more Recent sessions");
    await app.wait(400);
  }
  await app.waitFor("label:Open Keyboard audit", { timeout: 20_000 });
  await openChat(app, "Keyboard audit", "Tab reaches every control in the header.");
  await app.waitFor("text:Gateway execution approval", { timeout: 20_000 });
  await app.waitFor("text:Approval needed", { timeout: 20_000 });
  beat("approval");
  await app.wait(2400);
  await app.press("text:Allow once");
  await app.wait(1700);

  // Settings: connection, remote commands and shell switches.
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 20_000 });
  await app.wait(450);
  beat("settings");
  await app.wait(2900);
  await app.press("label:Close settings");
  await app.waitUntil(() => !app.shows("label:Close settings"), { timeout: 10_000 });
  await app.wait(500);

  // Session search filters the list by message text.
  await app.type("label:Search sessions", "Build");
  await app.waitFor("label:Open Build notes", { timeout: 15_000 });
  await app.waitUntil(() => !app.shows("label:Open Window tour"), { timeout: 15_000 });
  beat("search");
  await app.wait(2400);
  await app.press("label:Clear search");
  await app.wait(900);

  beat("done");
  await app.wait(500);
}, 180_000);
