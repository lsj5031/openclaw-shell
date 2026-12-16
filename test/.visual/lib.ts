// The README's screenshots, taken by the app itself on fixed demo data.
//
// This folder's name starts with a dot on purpose: `nsh test .` walks the app's
// test files and never enters a hidden folder, so the normal run stays headless
// and needs no gateway. `scripts/visual.sh` starts
// `tests/VisualConsoleFixture.tsx` in a window and drives it with
// `nsh test test/.visual/<flow>.test.tsx --attach=8797`.
//
// Every flow writes two pictures: the README's 1440 x 900 points and the app's
// narrow 760 x 520. `scripts/visual.sh` runs the same flow against a dark window
// and a light one (`tests/VisualConsoleLight.tsx`, port 8799), so the light
// picture is the app's own light tokens, not a filter over the dark one. The
// fixture pins the scheme before it mounts; a runtime switch cannot change a
// pinned scheme, which is why the two schemes have a window each.
import { open } from "nsh/test";

export type App = Awaited<ReturnType<typeof open>>;

/** Where the README reads them from; the working directory is the app folder. */
export const SHOTS = "docs/screenshots";

/** The entry `scripts/visual.sh` runs in a window. */
const ENTRY = "../../tests/VisualConsoleFixture.tsx";

/** The composer, by its accessibility label. */
export const EDITOR = "label:Message OpenClaw";

/** The session with an active run: the README's running-session picture. */
export const RUNNING = "Packaging";

/** The README's window, and the app's minimum: the narrow picture. */
const NORMAL = { width: 1440, height: 900 } as const;
const NARROW = { width: 760, height: 520 } as const;

/**
 * The window the visual run drives: the scripted fixture started by
 * `scripts/visual.sh`. The same file also works on its own with
 * `nsh test test/.visual/<flow>.test.tsx --target windows`.
 */
export async function openApp(options: { simple?: boolean } = {}): Promise<App> {
  let app: App;
  try {
    app = await open(ENTRY);
  } catch (error) {
    console.log(`[visual] no window to drive: ${error instanceof Error ? error.message : error}`);
    throw new Error("visual: start the fixture with `nsh run tests/VisualConsoleFixture.tsx --target windows` first");
  }
  await app.waitFor("text:OpenClaw Shell", { timeout: 120_000 });
  await app.setViewport(NORMAL.width, NORMAL.height);
  await settle(app);
  if (options.simple) return app;
  await closeSettings(app);
  if (app.shows("label:Close image viewer")) {
    await app.press("label:Close image viewer");
    await app.waitUntil(() => !app.shows("label:Close image viewer"), { timeout: 10_000 });
    await settle(app);
  }
  // The flows share one window: leave the previous flow's search, draft, sidebar
  // and setup behind before the next state is built. The fixture restores the
  // scripted demo profile (saved name and URL) instead of re-reading real state.
  if (app.shows("label:Gateway address") && app.shows("label:Visual reset")) {
    await app.press("label:Visual reset");
    await app.waitUntil(() => !app.shows("label:Gateway address"), { timeout: 10_000 });
    await settle(app);
  }
  if (app.shows("text:Use saved gateway")) {
    await app.press("text:Use saved gateway");
    await settle(app);
  }
  if (app.shows("label:Gateway address")) {
    // Clear only what a flow typed, in reverse order, so the first required field keeps the focus.
    if (app.value("label:Gateway name")) await app.clear("label:Gateway name");
    if (app.value("label:Gateway token")) await app.clear("label:Gateway token");
    if (app.value("label:Gateway address")) await app.clear("label:Gateway address");
    await settle(app);
  }
  if (app.shows("label:Expand sidebar")) {
    await app.press("label:Expand sidebar");
    await settle(app);
  }
  if (app.shows("label:Sort recent chats, oldest first")) {
    await app.press("label:Sort recent chats, oldest first");
    await settle(app);
  }
  if (app.shows("label:Clear search")) {
    await app.press("label:Clear search");
    await app.waitFor("label:Open Window tour", { timeout: 10_000 }).catch(() => {});
    await settle(app);
  } else if (app.value("label:Search sessions")) {
    await app.clear("label:Search sessions");
    await app.waitFor("label:Open Window tour", { timeout: 10_000 }).catch(() => {});
    await settle(app);
  }
  if (app.value(EDITOR)) {
    await app.clear(EDITOR);
    await settle(app);
  }
  await clearHover(app);
  return app;
}

/** The window keeps its place between flows: a sheet or setup left open hides the next view. */
export async function closeSettings(app: App): Promise<void> {
  if (!app.shows("label:Close settings")) return;
  await app.press("label:Close settings");
  await app.waitUntil(() => !app.shows("label:Close settings"), { timeout: 10_000 });
  await settle(app);
  // The pointer sat over the gear; move it off so the next flow starts calm.
  await clearHover(app);
}

/**
 * Waits until the demo window reports keyboard focus. Windows delivers Tab traversal only
 * to the foreground window; `scripts/focus-window.ps1` puts it there before the flow.
 */
export async function waitForWindowFocus(app: App, timeout = 8_000): Promise<void> {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (app.window("main").state()?.focused) return;
    await app.wait(100);
  }
  throw new Error("visual: the demo window is not the foreground window; run scripts/focus-window.ps1");
}

/** Opens the setup card from Settings, keeping the saved demo gateway as the saved-profile case. */
export async function openChangeGateway(app: App): Promise<void> {
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await app.press("text:Change gateway");
  await app.waitFor("text:Connect to your gateway", { timeout: 30_000 });
}

/** Opens one demo session and waits until its transcript is on screen. */
export async function openChat(app: App, name: string, text: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    // A focused row's tooltip can swallow the press that dismisses it; rest the pointer and press again.
    if (attempt > 0) await clearHover(app);
    await app.press(`label:Open ${name}`);
    try {
      await app.waitUntil(() => app.texts().some((line) => line.includes(text)), { timeout: attempt === 3 ? 60_000 : 3_000 });
      await settle(app);
      return;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

/** Opens the empty Scratchpad chat, retrying once if a focused tooltip swallowed the press. */
export async function openEmptyChat(app: App, name = "Scratchpad"): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    // A row tooltip left by the previous step can swallow the press; rest the pointer first.
    if (attempt > 0) await clearHover(app);
    await app.press(`label:Open ${name}`);
    try {
      await app.waitFor("text:Send your first message", { timeout: 3000 });
      await settle(app);
      return;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

/**
 * Moves the pointer off the rows and controls. The settings sheet opens over the gear,
 * which leaves the gear's hover face stuck until the pointer enters and leaves the gear
 * again; the sheet is closed at this point, so do that and rest on the title text,
 * which paints no hover face and exists on every screen.
 */
export async function clearHover(app: App): Promise<void> {
  if (!app.shows("label:Settings")) return;
  await app.hover("label:Settings");
  await app.wait(80);
  await app.hover("text:OpenClaw Shell");
  await settle(app);
}

/**
 * The two pictures of one state: the README's normal size and the app's narrow
 * size. The dark window writes the base name; the light window adds `-light`.
 */
export async function shot(app: App, name: string, options: { hover?: string; hoverWait?: number } = {}): Promise<void> {
  const stem = name.replace(/\.png$/, "");
  const suffix = isLight(app) ? "-light" : "";
  await app.setViewport(NORMAL.width, NORMAL.height);
  await settle(app);
  if (options.hover) await hover(app, options.hover, options.hoverWait);
  await capture(app, `${stem}${suffix}.png`);

  await app.setViewport(NARROW.width, NARROW.height);
  await settle(app);
  // A resize moves the control out from under the pointer; put it back.
  if (options.hover) await hover(app, options.hover, options.hoverWait);
  await capture(app, `${stem}-narrow${suffix}.png`);

  await app.setViewport(NORMAL.width, NORMAL.height);
  await settle(app);
}

async function hover(app: App, selector: string, wait = 120): Promise<void> {
  await app.hover(selector);
  await app.wait(wait);
}

/**
 * The window's scheme, read from the root's own background token. The fixture
 * pins the scheme before it mounts, and `nsh test` does not pass an environment
 * variable through, so the picture's name follows what the app really painted.
 */
function isLight(app: App): boolean {
  const color = app.viewStyle("id:app-root")?.backgroundColor ?? "";
  const oklch = color.match(/oklch\(\s*([0-9.]+)/i);
  if (oklch) return Number(oklch[1]) > 0.5;
  const hex = color.match(/^#([0-9a-f]{3,8})$/i)?.[1];
  if (hex) {
    const full = hex.length === 3 ? hex.split("").map((part) => part + part).join("") : hex.slice(0, 6);
    const value = Number.parseInt(full, 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.5;
  }
  const rgb = color.match(/rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)/i);
  if (rgb) {
    const [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.5;
  }
  return false;
}

async function capture(app: App, name: string): Promise<void> {
  const path = `${SHOTS}/${name}`;
  await app.screenshot(path);
  console.log(`[visual] ${path}`);
}

/** A short pause for the rows a session open inserts; the screenshot itself waits for quiet. */
async function settle(app: App): Promise<void> {
  await app.wait(400);
}
