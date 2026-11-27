import { Picker, host, mount } from "nsh";
import { Buffer } from "buffer";
import { activeKey, nodeState, startScriptedChat, stop } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixturePng } from "./chat-recovery-peer";
import { fixtureProfile } from "./fixture-profile";

const endpoint = "ws://127.0.0.1:1";
const now = Date.now();
const attention = Array.from({ length: 7 }, (_, index) => ({
  key: `review-${index}`,
  displayName: ["Release checklist", "Build handoff", "API notes", "QA sign-off", "Copy review", "Asset review", "Release archive"][index],
  unread: index === 0 ? 0 : 1,
  updatedAt: now - (index === 0 ? 30 : index === 6 ? 35 : index) * 60_000,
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
let listApprovals = true;
let rejection = "";
let approvalTtl = 120_000;
let approval: ReturnType<typeof createApproval> | undefined;
let emittedApproval = false;
let finishPicker: (() => void) | undefined;
let reviewSessionId = "review-original";
let replacementSnapshot: ReturnType<typeof createApproval>[] | undefined;
let finishSessionList: (() => void) | undefined;
let finishApprovalList: (() => void) | undefined;

function createApproval(id = "fixture-approval", command = "fixture approval", sessionId = reviewSessionId) {
  const createdAtMs = Date.now();
  return {
    approvalKind: "exec", id, createdAtMs, expiresAtMs: createdAtMs + approvalTtl,
    request: { sessionKey: "review-0", sessionId, command, allowedDecisions: ["allow-once", "deny"] },
  };
}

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
      if (rejection) {
        this.frame({ type: "res", id, ok: false, error: { code: rejection, message: rejection } });
        return;
      }
      respond({
        type: "hello-ok", protocol: 4, server: { version: "2026.11.8" },
        auth: { role: "operator", scopes: ["operator.admin"] },
        features: { methods: ["chat.history", ...(support ? ["chat.send"] : []), ...(listApprovals ? ["exec.approval.list"] : [])] },
      });
    } else if (method === "sessions.list") {
      if (!emittedApproval) {
        emittedApproval = true;
        approval = createApproval();
        this.frame({ type: "event", event: "exec.approval.requested", payload: approval });
      }
      const list = () => respond({ sessions: [{ ...attention[0], sessionId: reviewSessionId }, ...attention.slice(1),
        running, ...recent, { key: "invalid-unread", displayName: "Invalid unread", updatedAt: now - 90_000, unread: true }],
        hasMore: false });
      if (replacementSnapshot && reviewSessionId === "review-original") {
        finishSessionList = () => {
          reviewSessionId = "review-replacement";
          list();
        };
      } else list();
    } else if (method === "exec.approval.list") {
      if (!listApprovals) throw Error("Unadvertised approval list");
      if (replacementSnapshot) finishApprovalList = () => respond(replacementSnapshot);
      else respond(approval && approval.expiresAtMs > Date.now() ? [approval] : []);
    } else if (method === "exec.approval.resolve") {
      if (params.id !== "replacement-approval" || params.decision !== "allow-once") {
        throw Error("Expected Allow once for the replacement approval");
      }
      respond({});
    } else if (method === "sessions.patch") {
      const row = attention.find((item) => item.key === params.key);
      if (!row || !row.unread) throw Error("Read acknowledgement requires a validated unread count");
      row.unread = 0;
      respond({});
    } else if (method === "chat.history") {
      if (params.sessionKey === "review-0") {
        respond({ sessionKey: params.sessionKey, sessionId: reviewSessionId, messages: reviewSessionId === "review-replacement"
          ? [{ id: "replacement-history", role: "assistant", content: "Replacement chat history" }] : [] });
      } else {
        respond({ sessionKey: params.sessionKey, messages: ["recent-0", "review-6"].includes(params.sessionKey) ? history : [] });
      }
    } else {
      respond({});
    }
  }
}

Object.assign(globalThis, { WebSocket: FixtureSocket });
activeKey.set("recent-0");
startScriptedChat({ ...fixtureProfile, gatewayUrl: endpoint }, () => "fixture");
host.on("connect", () => socket.challenge());
host.on("approval-snapshot-only", () => {
  emittedApproval = true;
  approval = createApproval();
});
host.on("approval-deny-only", () => {
  if (approval) approval.request = { ...approval.request, command: "updated fixture approval", allowedDecisions: ["deny"] };
});
host.on("approval-resolved", () => {
  approval = undefined;
  socket.frame({ type: "event", event: "exec.approval.resolved", payload: { id: "fixture-approval" } });
});
host.on("approval-resolved-offline", () => { approval = undefined; });
host.on("approval-short-expiry", () => { approvalTtl = 2_000; });
host.on("replace-review-session", () => {
  replacementSnapshot = [
    createApproval("fixture-approval", "Original approval from snapshot"),
    createApproval("replacement-approval", "Replacement approval", "review-replacement"),
  ];
});
host.on("finish-session-list", () => {
  if (!finishSessionList) throw Error("Expected a pending session list");
  finishSessionList();
});
host.on("finish-approval-list", () => {
  if (!finishApprovalList) throw Error("Expected a pending approval list");
  finishApprovalList();
});
host.on("drop", () => socket.close());
host.on("no-approval-list", () => { listApprovals = false; socket.challenge(); });
host.on("unsupported", () => { support = false; socket.challenge(); });
host.on("node-ready", () => nodeState.set("ready"));
host.on("pairing", () => { rejection = "PAIRING_REQUIRED"; socket.challenge(); });
host.on("reject", () => { rejection = "AUTH_TOKEN_MISMATCH"; socket.challenge(); });
host.on("hold-picker", () => {
  Picker.pickImages = () => new Promise((resolve) => {
    finishPicker = () => resolve([{
      file: new File([Uint8Array.from(Buffer.from(fixturePng, "base64"))], "stale.png", { type: "image/png" }),
      size: { width: 1, height: 1 },
    }]);
  });
});
host.on("finish-picker", () => finishPicker?.());
host.on("offline", stop);

mount(ChatWindow);
