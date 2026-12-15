// The window the README's pictures show: one scripted operator gateway with
// fixed demo data. No real gateway, no real shell, and no network: the socket
// is an object in this file.
//
// The first-run window is the app's own launch: `start()` with no saved gateway
// and an empty %APPDATA% (no companion profile), so its picture is a clean
// machine's first run.
//
// The window starts with no chat open, so `01-console` is the app at rest.
// `02-running-session` opens "Packaging", types a demo message and sends it;
// the scripted gateway starts a run it can stop, so the picture shows the
// normal Stop button and no busy notice.

import { effect, mount, setColorScheme } from "nsh";
import { Window } from "nsh/desktop";
import { profile, start, startScriptedChat } from "../lib/state";
import { applyWindowChrome } from "../lib/ui/window-chrome";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";
import "../lib/ui/appearance";

/** A fixed local time today, so the same clock shows on every run. */
function at(hour: number, minute: number): number {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

type DemoMessage = { id: string; role: "user" | "assistant"; timestamp: number; content: string };

const tour: DemoMessage[] = [
  { id: "tour-1", role: "user", timestamp: at(9, 12), content: "Give me the short tour of this window." },
  {
    id: "tour-2", role: "assistant", timestamp: at(9, 13),
    content:
      "Everything for a gateway chat lives in this one window.\n\n" +
      "- **Sessions** on the left, grouped by what needs you.\n" +
      "- The transcript in the middle, as native text.\n" +
      "- The composer at the bottom: Enter sends, Shift+Enter adds a line.\n\n" +
      "Settings holds the connection and the remote-command switches.",
  },
  { id: "tour-3", role: "user", timestamp: at(9, 17), content: "What happens when I close it?" },
  {
    id: "tour-4", role: "assistant", timestamp: at(9, 18),
    content: "It hides to the tray and keeps the chat connected. Quit is in the tray menu.",
  },
];

const packaging: DemoMessage[] = [
  { id: "pack-1", role: "user", timestamp: at(8, 50), content: "Write the short note for the desktop build." },
  {
    id: "pack-2", role: "assistant", timestamp: at(8, 53),
    content:
      "## Desktop build\n\n" +
      "The portable folder is ready:\n\n" +
      "1. The exe sits beside its `nsh` folder.\n" +
      "2. The same folder zips for another PC.\n" +
      "3. No installer and no setup wizard.\n\n" +
      "The device key stays in the app folder, so an upgrade keeps it.",
  },
  { id: "pack-3", role: "user", timestamp: at(8, 54), content: "Keep it to the three lines." },
  {
    id: "pack-4", role: "assistant", timestamp: at(8, 55),
    content: "Done. Three lines, no paths, and the folder stays portable.",
  },
];

type DemoSession = {
  key: string;
  sessionId: string;
  displayName: string;
  unread: number;
  updatedAt: number;
  preview: string;
  history: DemoMessage[];
};

const sessions: DemoSession[] = [
  {
    key: "release-brief", sessionId: "session-release-brief", displayName: "Release brief",
    unread: 2, updatedAt: at(9, 42),
    preview: "The release brief is ready for your read.",
    history: [{ id: "brief-1", role: "assistant" as const, content: "The release brief is ready for your read.", timestamp: at(9, 42) }],
  },
  {
    key: "window-tour", sessionId: "session-window-tour", displayName: "Window tour",
    unread: 0, updatedAt: at(9, 18),
    preview: "It hides to the tray and keeps the chat connected.",
    history: tour,
  },
  {
    key: "packaging", sessionId: "session-packaging", displayName: "Packaging",
    unread: 0, updatedAt: at(8, 55),
    preview: "Done. Three lines, no paths, and the folder stays portable.",
    history: packaging,
  },
  {
    key: "build-notes", sessionId: "session-build-notes", displayName: "Build notes",
    unread: 0, updatedAt: at(9, 30),
    preview: "The build script and the zip are ready.",
    history: [
      { id: "build-1", role: "user" as const, timestamp: at(9, 28), content: "Show the build script and the zip." },
      {
        id: "build-2", role: "assistant" as const, timestamp: at(9, 30),
        content:
          "Here is the script:\n\n" +
          "```tsx\nexport function build() {\n  return \"ok\";\n}\n```\n\n" +
          "Download the zip:\n\nhttps://example.com/build.zip",
      },
    ],
  },
  {
    key: "scratchpad", sessionId: "session-scratchpad", displayName: "Scratchpad",
    unread: 0, updatedAt: at(9, 5), preview: "", history: [],
  },
  {
    key: "changelog", sessionId: "session-changelog", displayName: "Changelog draft",
    unread: 0, updatedAt: at(8, 12),
    preview: "The changelog draft follows the same order as the notes.",
    history: [{ id: "log-1", role: "assistant" as const, content: "The changelog draft follows the same order as the notes.", timestamp: at(8, 12) }],
  },
  {
    key: "keyboard-audit", sessionId: "session-keyboard-audit", displayName: "Keyboard audit",
    unread: 0, updatedAt: at(7, 50),
    preview: "Tab reaches every control in the header.",
    history: [{ id: "key-1", role: "assistant" as const, content: "Tab reaches every control in the header.", timestamp: at(7, 50) }],
  },
];

/** The demo session a run happens in. */
const RUNNING = "packaging";
/** What the sent message and the streamed reply say, both fixed. */
const SENT = "Check the release notes before I send them.";
// Short enough to fit the window whole: the running picture cuts no bubble at the edge.
const STREAMED =
  "The portable folder is ready. The exe sits beside its `nsh` folder, and the same folder zips for another PC.\n\n" +
  "I am checking the zip for a state folder now.";

/** The fixture's endpoint. `startScriptedChat` accepts this one only. */
const endpoint = "ws://127.0.0.1:1";
/** What the header and Settings show instead: a reserved demo name. */
const demoUrl = "wss://gateway.example.invalid";

let activeRun = "";
let runText = "";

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
        server: { version: "shell-scripted", namespace: "visual-demo" },
        controlUiBasePath: "/demo",
        auth: { role: "operator", scopes: ["operator.admin"], principal: "demo-operator" },
        features: { methods: ["chat.history", "chat.send", "chat.abort", "sessions.messages.subscribe"] },
      });
    } else if (method === "sessions.list") {
      respond({
        sessions: sessions.map(({ key, displayName, unread, updatedAt }) => ({
          key, displayName, unread, updatedAt, sessionId: `session-${key}`,
          hasActiveRun: key === RUNNING && !!activeRun,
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
      const shared = {
        sessionKey: params.sessionKey,
        sessionId: row?.sessionId,
        ...(row?.key === RUNNING && activeRun
          ? { inFlightRun: { runId: activeRun, text: runText, sessionAbortable: false } }
          : {}),
      };
      // A one-message first read asks for the head with an offset that counts
      // back from the end: `total - 1` is the first row.
      if (params?.limit === 1 && params?.offset === undefined) {
        respond({ ...shared, messages: messages.slice(-1), totalMessages: messages.length });
      } else if (params?.offset !== undefined) {
        const index = Math.max(0, messages.length - 1 - Number(params.offset));
        respond({ ...shared, messages: messages.slice(index, index + 1), totalMessages: messages.length });
      } else {
        respond({ ...shared, messages });
      }
    } else if (method === "chat.send") {
      activeRun = String(params?.idempotencyKey ?? "");
      runText = "";
      const sent = {
        id: "pack-sent", role: "user" as const, timestamp: at(9, 0),
        content: [{ type: "text", text: String(params?.message ?? SENT) }],
      };
      if (row) row.history.push({ id: sent.id, role: "user", timestamp: sent.timestamp, content: SENT });
      respond({ runId: activeRun, status: "started" });
      this.frame({ type: "event", event: "session.message", payload: {
        sessionKey: RUNNING, sessionId: row?.sessionId, message: sent,
      } });
      // The run answers after the send is accepted, as a live gateway would.
      setTimeout(() => {
        if (!activeRun) return;
        runText = STREAMED;
        this.frame({ type: "event", event: "chat", payload: {
          sessionKey: RUNNING, sessionId: row?.sessionId, runId: activeRun, state: "delta", seq: 1,
          deltaText: STREAMED,
          message: {
            id: "pack-reply", role: "assistant", timestamp: at(9, 1),
            content: [{ type: "text", text: STREAMED }],
          },
        } });
        this.frame({ type: "event", event: "sessions.changed", payload: { key: RUNNING } });
      }, 350);
    } else if (method === "chat.abort") {
      const stopped = activeRun;
      activeRun = "";
      respond({ ok: true, aborted: true, runIds: stopped ? [stopped] : [] });
      this.frame({ type: "event", event: "chat", payload: {
        sessionKey: RUNNING, sessionId: row?.sessionId, runId: stopped, state: "aborted",
      } });
      this.frame({ type: "event", event: "sessions.changed", payload: { key: RUNNING } });
    } else {
      respond({});
    }
  }
}

Object.assign(globalThis, { WebSocket: FixtureSocket });

/**
 * Starts the demo window with its appearance pinned to `scheme`, before it mounts: a picture must
 * not follow the machine's own look. `tests/VisualConsoleFixture.tsx` passes `"dark"` (the WinUI 3
 * look the hand shots had) and `tests/VisualSetupFixture.tsx` passes `"dark"` with `firstRun`, which
 * keeps the profile empty so the window opens on the first-run card.
 */
export function startVisualWindow(scheme: "light" | "dark", options: { firstRun?: boolean } = {}): void {
  setColorScheme(scheme);
  if (!options.firstRun) {
    startScriptedChat({ ...fixtureProfile, gatewayUrl: endpoint }, () => "visual-fixture");
    // The socket keeps the loopback endpoint; the window shows the demo name only.
    profile.set({ ...fixtureProfile, gatewayUrl: demoUrl, friendlyName: "Demo gateway" });
  } else {
    // The first launch itself: no saved gateway and no companion profile, as on a clean machine.
    start();
  }

  // `nsh.json` opens the main window hidden: the tray shows it after a moment.
  // The script waits for this line before it attaches.
  function FixtureWindow() {
    effect(() => {
      const timer = setTimeout(() => {
        applyWindowChrome();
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
}
