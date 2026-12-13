// The main window's own chrome: no system frame and no system title bar, so the header's `TitleBar`
// is the only bar, and the title Windows shows in the taskbar and the window switcher.
//
// `nsh.json` asks for the same (`window.frame: "none"`, `window.titleBar.style: "hidden"`), but the
// development host draws its own framed window and ignores them, which showed a second, native bar
// above the app's header. Setting the attributes where the app runs makes the window the same in a
// `nsh run` session and in the packaged app.
import { Window } from "nsh/desktop";

/** The app's name, as the taskbar, the window switcher and assistive technologies read it. */
export const WINDOW_TITLE = "OpenClaw Shell";

/** The height of the system window buttons' band; the app draws its own header over it. */
const TITLE_BAR_HEIGHT = 44;

/**
 * Applies the app's window chrome to the main window. Set every attribute: a call that leaves one
 * out puts that one back to the platform's default, which would bring the system title bar back.
 */
export function applyWindowChrome(): void {
  const main = Window.get("main");
  if (!main) return;
  main.set({
    title: WINDOW_TITLE,
    frame: "none",
    titleBar: { style: "hidden", height: TITLE_BAR_HEIGHT },
  });
}
