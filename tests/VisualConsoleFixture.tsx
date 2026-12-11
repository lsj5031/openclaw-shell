// The window the README's screenshots show: one scripted operator gateway with
// fixed demo data. No real gateway, no real shell, no state folder, and no
// network: the socket is an object in this file. `scripts/visual.sh` starts it
// in a window and drives that window with the flows in `test/.visual/`.

import { effect, mount, setColorScheme } from "nsh";
import { Window } from "nsh/desktop";
import { activeKey, profile, startScriptedChat } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";
import "../lib/ui/appearance";

/** A fixed local time today, so the same clock shows on every run. */
function at(hour: number, minute: number): number {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

const tour = [
  {
    id: "tour-1",
    role: "user",
    content: "Give me the short tour of this window.",
    timestamp: at(9, 12),
  },
  {
    id: "tour-2",
    role: "assistant",
    content:
      "Everything for a gateway chat lives in this one window.\n\n" +
      "- **Sessions** on the left, grouped by what needs you.\n" +
      "- The transcript in the middle, as native text.\n" +
      "- The composer at the bottom: Enter sends, Shift+Enter adds a line.\n\n" +
      "Settings holds the connection and the remote-command switches.",
    timestamp: at(9, 13),
  },
  {
    id: "tour-3",
    role: "user",
    content: "What happens when I close it?",
    timestamp: at(9, 17),
  },
  {
    id: "tour-4",
    role: "assistant",
    content:
      "It hides to the tray and keeps the chat connected. Quit is in the tray menu.",
    timestamp: at(9, 18),
  },
];

const packaging = [
  {
    id: "pack-1",
    role: "user",
    content: "Write the short note for the desktop build.",
    timestamp: at(8, 50),
  },
  {
    id: "pack-2",
    role: "assistant",
    content:
      "## Desktop build\n\n" +
      "The portable folder is ready:\n\n" +
      "1. The exe sits beside its `nsh` folder.\n" +
      "2. The same folder zips for another PC.\n" +
      "3. No installer and no setup wizard.\n\n" +
      "The device key stays in the app folder, so an upgrade keeps it.",
    timestamp: at(8, 53),
  },
  {
    id: "pack-3",
    role: "user",
    content: "Keep it to the three lines.",
    timestamp: at(8, 54),
  },
  {
    id: "pack-4",
    role: "assistant",
    content: "Done. Three lines, no paths, and the folder stays portable.",
    timestamp: at(8, 55),
  },
];

const sessions = [
  {
    key: "release-brief",
    displayName: "Release brief",
    unread: 2,
    updatedAt: at(9, 42),
    preview: "The release brief is ready for your read.",
    history: [
      { id: "brief-1", role: "assistant", content: "The release brief is ready for your read.", timestamp: at(9, 42) },
    ],
  },
  {
    key: "window-tour",
    displayName: "Window tour",
    unread: 0,
    updatedAt: at(9, 18),
    preview: "It hides to the tray and keeps the chat connected.",
    history: tour,
  },
  {
    key: "packaging",
    displayName: "Packaging",
    unread: 0,
    updatedAt: at(8, 55),
    hasActiveRun: true,
    preview: "Done. Three lines, no paths, and the folder stays portable.",
    history: packaging,
  },
  {
    key: "changelog",
    displayName: "Changelog draft",
    unread: 0,
    updatedAt: at(8, 12),
    preview: "The changelog draft follows the same order as the notes.",
    history: [
      { id: "log-1", role: "assistant", content: "The changelog draft follows the same order as the notes.", timestamp: at(8, 12) },
    ],
  },
  {
    key: "keyboard-audit",
    displayName: "Keyboard audit",
    unread: 0,
    updatedAt: at(7, 50),
    preview: "Tab reaches every control in the header.",
    history: [
      { id: "key-1", role: "assistant", content: "Tab reaches every control in the header.", timestamp: at(7, 50) },
    ],
  },
];

/** The fixture's endpoint. `startScriptedChat` accepts this one only. */
const endpoint = "ws://127.0.0.1:1";
/** What the header and Settings show instead: a reserved demo name. */
const demoUrl = "wss://gateway.example.invalid";

class FixtureSocket {
  readyState = 1;
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;

  constructor(url: string) {
    if (url !== endpoint) throw Error("Expected the scripted fixture");
    queueMicrotask(() => this.challenge());
  }

  frame(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }

  challenge() {
    this.frame({ type: "event", event: "connect.challenge", payload: { nonce: "visual-fixture", ts: 1 } });
  }

  close() {
    this.readyState = 3;
    this.onclose?.();
  }

  send(serialized: string) {
    const { id, method, params } = JSON.parse(serialized);
    const respond = (payload: unknown) => this.frame({ type: "res", id, ok: true, payload });
    const row = sessions.find((session) => session.key === params?.sessionKey);
    if (method === "connect") {
      respond({
        type: "hello-ok",
        protocol: 4,
        server: { version: "2026.11.8" },
        auth: { role: "operator", scopes: ["operator.admin"] },
        features: { methods: ["chat.history", "chat.send"] },
      });
    } else if (method === "sessions.list") {
      respond({
        sessions: sessions.map(({ key, displayName, unread, updatedAt, hasActiveRun }) => ({
          key, displayName, unread, updatedAt, hasActiveRun,
        })),
        hasMore: false,
      });
    } else if (method === "sessions.preview") {
      const keys: string[] = Array.isArray(params?.keys) ? params.keys : [];
      respond({
        ts: 1,
        previews: sessions
          .filter((session) => keys.includes(session.key))
          .map((session) => ({
            key: session.key,
            status: "ok",
            items: [{ role: "assistant", text: session.preview }],
          })),
      });
    } else if (method === "chat.history") {
      const messages = row?.history ?? [];
      // A one-message first read asks for the head with `offset`: `totalMessages` says where.
      if (params?.limit === 1 && params?.offset === undefined) {
        respond({ sessionKey: params.sessionKey, messages: messages.slice(-1), totalMessages: messages.length });
      } else if (params?.offset !== undefined) {
        // The gateway's offset counts back from the end: `total - 1` is the first row.
        const index = Math.max(0, messages.length - 1 - Number(params.offset));
        respond({ sessionKey: params.sessionKey, messages: messages.slice(index, index + 1), totalMessages: messages.length });
      } else {
        respond({ sessionKey: params.sessionKey, messages });
      }
    } else {
      respond({});
    }
  }
}

Object.assign(globalThis, { WebSocket: FixtureSocket });
// The README's pictures are the dark WinUI 3 look, as the earlier hand shots were.
setColorScheme("dark");
activeKey.set("window-tour");
startScriptedChat({ ...fixtureProfile, gatewayUrl: endpoint }, () => "visual-fixture");
// The socket keeps the loopback endpoint; the window shows the demo name only.
profile.set({ ...fixtureProfile, gatewayUrl: demoUrl, friendlyName: "Demo gateway" });

// `nsh.json` opens the main window hidden: the tray shows it after a moment.
// The script waits for this line before it attaches.
function FixtureWindow() {
  effect(() => {
    const timer = setTimeout(() => {
      const main = Window.get("main");
      main?.show();
      main?.focus();
      console.log("[visual] window ready");
    }, 250);
    return () => clearTimeout(timer);
  });
  return <ChatWindow />;
}

mount(FixtureWindow);
