import { host, mount } from "nsh";
import { activeKey, startScriptedChat, stop } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";

const endpoint = "ws://127.0.0.1:1";
const now = Date.now();
const attention = Array.from({ length: 7 }, (_, index) => ({
  key: `review-${index}`,
  displayName: ["Release checklist", "Build handoff", "API notes", "QA sign-off", "Copy review", "Asset review", "Release archive"][index],
  unread: index === 0 ? 0 : 1,
  updatedAt: now - (index + 1) * 60_000,
}));
const recent = Array.from({ length: 7 }, (_, index) => ({
  key: `recent-${index}`,
  displayName: ["Desktop trial", "Changelog draft", "Media notes", "Layout review", "Keyboard audit", "Archive notes", "March planning"][index],
  updatedAt: now - (index + 10) * 60_000,
}));
const running = { key: "running", displayName: "Packaging", hasActiveRun: true, updatedAt: now - 9 * 60_000 };
const history = [
  { id: "fixture-prompt", role: "user", content: "What should we verify in the desktop trial?", timestamp: now - 6 * 60_000 },
  { role: "assistant", content: "Start with the narrow window. Check the connection status, then navigate the chat list using only the keyboard.", timestamp: now - 5 * 60_000 },
  { role: "user", content: "What about attachments?", timestamp: now - 4 * 60_000 },
  { role: "assistant", content: "Try a PNG from the picker and from the clipboard. Open it from the transcript, then press Escape to return.", timestamp: now - 3 * 60_000 },
];
let socket: FixtureSocket;
let support = true;
let pendingApproval = true;

class FixtureSocket {
  readyState = 1;
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;

  constructor(url: string) {
    if (url !== endpoint) throw Error("Expected the loopback fixture");
    socket = this;
  }

  frame(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }

  challenge() {
    this.frame({ type: "event", event: "connect.challenge", payload: { nonce: "daily-fixture", ts: 1 } });
  }

  close() {
    this.readyState = 3;
    this.onclose?.();
  }

  send(serialized: string) {
    const { id, method, params } = JSON.parse(serialized);
    const respond = (payload: unknown) => this.frame({ type: "res", id, ok: true, payload });
    if (method === "connect") {
      respond({
        type: "hello-ok", protocol: 4, server: { version: "2026.11.8" },
        auth: { role: "operator", scopes: ["operator.admin"] },
        features: { methods: support ? ["chat.send", "chat.history"] : ["chat.history"] },
      });
    } else if (method === "sessions.list") {
      if (pendingApproval) {
        this.frame({ type: "event", event: "exec.approval.requested", payload: {
          id: "fixture-approval", expiresAtMs: Date.now() + 120_000,
          request: { sessionKey: "review-0", command: "fixture approval" },
        } });
      }
      respond({ sessions: [...attention, running, ...recent], hasMore: false });
    } else if (method === "chat.history") {
      respond({ sessionKey: params.sessionKey, messages: params.sessionKey === "recent-0" ? history : [] });
    } else {
      respond({});
    }
  }
}

Object.assign(globalThis, { WebSocket: FixtureSocket });
activeKey.set("recent-0");
startScriptedChat({ ...fixtureProfile, gatewayUrl: endpoint }, () => "fixture");
host.on("connect", () => socket.challenge());
host.on("approval-resolved", () => {
  pendingApproval = false;
  socket.frame({ type: "event", event: "exec.approval.resolved", payload: { id: "fixture-approval" } });
});
host.on("drop", () => socket.close());
host.on("unsupported", () => { support = false; socket.challenge(); });
host.on("offline", stop);

mount(ChatWindow);
