// Entry point: one tray icon, one chat window that closes into it.

import { effect, mount, untracked } from "nsh";
import { displays, Tray, Window, type TrayClickEvent } from "nsh/desktop";

import trayIcon from "./assets/claw.svg";

import "./lib/ui/appearance";
import { applyWindowChrome } from "./lib/ui/window-chrome";

import { ChatWindow } from "./windows/ChatWindow";
import { TrayPanel } from "./windows/TrayPanel";
import { trayPanelPosition, trayPanelSize } from "./windows/tray-placement";
import { config, nodeState, operatorState, restartNode, start, stop, turnOffNode } from "./lib/state";

function showMain(): void {
  const main = Window.get("main");
  main?.show();
  main?.focus();
}

function showTrayPanel({ bounds }: TrayClickEvent): void {
  const panel = Window.open(() => <TrayPanel />, {
    id: "tray-panel",
    kind: "popup",
    defaultSize: trayPanelSize,
    defaultPosition: trayPanelPosition(bounds, displays()),
    closeOnBlur: true,
  });
  panel.show();
  panel.focus();
}

function App() {
  effect(() => {
    // The close button hides the window into the tray; Quit is in the tray menu.
    const main = Window.get("main");
    if (!main) return;
    return main.on("closePress", () => main.hide());
  });

  effect(() => {
    untracked(start);
    const timer = setTimeout(() => {
      // Once the window exists: its header has laid out, so the chrome the app sets stays clear of
      // the buttons the header takes presses for.
      //
      // 0.9 retired `window.defaultVisible`, so the main window is visible as it is created: set the
      // chrome first (a `set` call brings the window up), then show it for an app that starts
      // visible and hide it for one that starts in the tray.
      applyWindowChrome();
      if (!config().startHidden) showMain();
      else Window.get("main")?.hide();
    }, 350);
    return () => {
      clearTimeout(timer);
      untracked(stop);
    };
  });

  effect(() => {
    // Read the states so the tooltip and the node item follow them.
    const op = operatorState();
    const nd = nodeState();
    Tray.set({
      icon: trayIcon,
      tooltip: `OpenClaw · operator ${op} · node ${nd}`,
      menu: [
        { label: "Open chat", onSelect: showMain },
        { type: "separator" },
        { label: config().nodeEnabled ? "Retry node" : "Turn node on", onSelect: () => restartNode() },
        ...(config().nodeEnabled ? [{ label: "Turn node off", onSelect: () => turnOffNode() }] : []),
        { type: "separator" },
        { label: "Quit", role: "quit" },
      ],
      onClick: showTrayPanel,
    });
    return () => Tray.set(null);
  });

  return <ChatWindow />;
}

mount(App);
