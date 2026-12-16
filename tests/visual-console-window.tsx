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

import { effect, mount, setColorScheme, View } from "nsh";
import { Window } from "nsh/desktop";
import { banner, profile, setupBusy, setupDetail, setupOpen, start, startScriptedChat, stop } from "../lib/state";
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

type DemoMessage = { id: string; role: "user" | "assistant"; timestamp: number; content: string | unknown[] };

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

const screenshotReview: DemoMessage[] = [
  {
    id: "shot-1", role: "assistant", timestamp: at(9, 26),
    content: [
      { type: "text", text: "The toolbar preview in both themes:" },
      {
        type: "image", mimeType: "image/png", name: "toolbar-preview.png",
        data: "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",
      },
    ],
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
    key: "screenshot-review", sessionId: "session-screenshot-review", displayName: "Screenshot review",
    unread: 0, updatedAt: at(9, 26),
    preview: "The toolbar preview in both themes.",
    history: screenshotReview,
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
let approvalEmitted = false;

class FixtureSocket {
  readyState = 1;
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;

  constructor(url: string) {
    // The setup card's busy state: the handshake stays open with no answer.
    if (url === "wss://gateway.example.com:18789") return;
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
      const row = sessions.find((session) => session.key === params.sessionKey);
      if (row?.key === "keyboard-audit" && !approvalEmitted) {
        approvalEmitted = true;
        this.frame({ type: "event", event: "exec.approval.requested", payload: {
          id: "approval-fixture", expiresAtMs: Date.now() + 120_000,
          request: { sessionKey: "keyboard-audit", command: "npm run release:check" },
        } });
      }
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

  // Leave setup between visual flows without re-reading the machine's real profile: restore
  // the same scripted demo gateway and saved name the window started with.
  function resetDemo(): void {
    stop();
    setupBusy.set(false);
    setupDetail.set("");
    banner.set(null);
    setupOpen.set(false);
    startScriptedChat({ ...fixtureProfile, gatewayUrl: endpoint }, () => "visual-fixture");
    profile.set({ ...fixtureProfile, gatewayUrl: demoUrl, friendlyName: "Demo gateway" });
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
    return (
      <View style={{ flex: 1 }}>
        <ChatWindow />
        {/* Test-only hook for console flows: 1 point and transparent, never in a picture. The
            first-run window has no saved profile to reset to, so it stays on the setup card. */}
        <If when={!options.firstRun}>
          <View
            role="button"
            focusable
            accessibilityLabel="Visual reset"
            onPress={resetDemo}
            style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, backgroundColor: "transparent" }}
          />
        </If>
      </View>
    );
  }

  mount(FixtureWindow);
}
