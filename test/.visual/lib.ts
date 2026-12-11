// The README's screenshots, taken by the app itself on fixed demo data.
//
// This folder's name starts with a dot on purpose: `nsh test .` walks the app's
// test files and never enters a hidden folder, so the normal run stays headless
// and needs no gateway. `scripts/visual.sh` starts
// `tests/VisualConsoleFixture.tsx` in a window and drives it with
// `nsh test test/.visual/<flow>.test.tsx --attach=8797`.
//
// The window is 1440 x 900 points, the size the README uses: 2880 x 1800
// pixels at this machine's 2x scale.
import { open } from "nsh/test";

export type App = Awaited<ReturnType<typeof open>>;

/** Where the README reads them from; the working directory is the app folder. */
export const SHOTS = "docs/screenshots";

/** The entry `scripts/visual.sh` runs in a window. */
const ENTRY = "../../tests/VisualConsoleFixture.tsx";

/** The demo session the settings picture shows behind the sheet. */
export const CHAT = "Window tour";

/** The composer, by its accessibility label. */
export const EDITOR = "label:Message OpenClaw";

/** The session with an active run: the README's running-session picture. */
export const RUNNING = "Packaging";

/**
 * The window the visual run drives: the scripted fixture started by
 * `scripts/visual.sh`. The same file also works on its own with
 * `nsh test test/.visual/<flow>.test.tsx --target windows`.
 */
export async function openApp(): Promise<App> {
  let app: App;
  try {
    app = await open(ENTRY);
  } catch (error) {
    console.log(`[visual] no window to drive: ${error instanceof Error ? error.message : error}`);
    throw new Error("visual: start the fixture with `nsh run tests/VisualConsoleFixture.tsx --target windows` first");
  }
  await app.waitFor("text:OpenClaw Shell", { timeout: 120_000 });
  await app.setViewport(1440, 900);
  await settle(app);
  await closeSettings(app);
  await leaveSetup(app);
  return app;
}

/** The window keeps its place between flows: a sheet or setup left open hides the next view. */
export async function closeSettings(app: App): Promise<void> {
  if (!app.shows("label:Close settings")) return;
  await app.press("label:Close settings");
  await app.waitUntil(() => !app.shows("label:Close settings"), { timeout: 10_000 });
  await settle(app);
}

/** Setup is the last flow's picture; a run that starts there goes back to the chat first. */
async function leaveSetup(app: App): Promise<void> {
  if (!app.shows("text:Connect to your gateway")) return;
  await app.press("text:Retry existing profile");
  await app.waitUntil(() => !app.shows("text:Connect to your gateway"), { timeout: 30_000 });
  await settle(app);
}

/** Opens one demo session and waits until its transcript is on screen. */
export async function openChat(app: App, name: string, text: string): Promise<void> {
  await app.press(`label:Open ${name}`);
  await app.waitUntil(() => app.texts().some((line) => line.includes(text)), { timeout: 60_000 });
  await settle(app);
}

/** One picture, at the README's path, once the window has stopped moving. */
export async function shot(app: App, name: string): Promise<void> {
  await settle(app);
  const path = `${SHOTS}/${name}`;
  await app.screenshot(path);
  console.log(`[visual] ${path}`);
}

/** A short pause for the rows a session open inserts; the screenshot itself waits for quiet. */
async function settle(app: App): Promise<void> {
  await app.wait(400);
}
