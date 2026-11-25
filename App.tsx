// Entry point: one tray icon, one chat window that closes into it.

import { effect, mount, untracked } from "nsh";
import { Tray, Window } from "nsh/desktop";

import trayIcon from "./assets/claw.svg";

import { ChatWindow } from "./windows/ChatWindow";
import { TrayPanel } from "./windows/TrayPanel";
import { config, nodeState, operatorState, restartNode, start, stop, turnOffNode } from "./lib/state";

function showMain(): void {
  const main = Window.get("main");
  main?.show();
  main?.focus();
}

function showTrayPanel(bounds: { origin: { x: number; y: number }; size: { width: number; height: number } } | null): void {
  const width = 340;
  const height = 372;
  const options: Parameters<typeof Window.open>[1] = {
    id: "tray-panel",
    kind: "popup",
    defaultSize: { width, height },
    closeOnBlur: true,
  };
  if (bounds) {
    options.defaultPosition = {
      x: Math.max(8, Math.round(bounds.origin.x + bounds.size.width - width)),
      y: Math.max(8, Math.round(bounds.origin.y - height - 8)),
    };
  }
  const panel = Window.open(() => <TrayPanel />, options);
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
      if (!config().startHidden) showMain();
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
      onClick: (event) => showTrayPanel(event.bounds),
    });
    return () => Tray.set(null);
  });

  return <ChatWindow />;
}

mount(App);
