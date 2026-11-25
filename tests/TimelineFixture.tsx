// A visual fixture for the transcript: two days, a tool result, and a reply.
// Run `nsh run tests/TimelineFixture.tsx`; it uses no gateway or profile.

import { mount } from "nsh";

import { profile, timeline } from "../lib/state";
import { historyMessages } from "../lib/model/timeline";
import { ChatWindow } from "../windows/ChatWindow";

const now = Date.now();
const yesterday = now - 24 * 60 * 60 * 1000;

profile.set({
  gatewayUrl: "wss://192.168.1.164:49199", gatewayId: "fixture", friendlyName: "Fixture", isLocal: false,
  appDir: "", profileRoot: "", stateDir: "", deviceId: "", publicKey: "", requiresV2Signature: false,
  sharedGatewayToken: "fixture-token", operatorToken: null, operatorScopes: null, nodeToken: null,
  nodeScopes: null, createdAt: null, settings: {},
});

timeline.set([
  {
    id: "fixture-yesterday",
    role: "user",
    ts: yesterday,
    blocks: [{ kind: "text", text: "Can you check whether the gateway is healthy?" }],
  },
  {
    id: "fixture-tools-1",
    role: "assistant",
    ts: now - 2000,
    blocks: [
      {
        kind: "tool",
        id: "fixture-tool-1",
        name: "device.info",
        args: "{}",
        status: "ok",
        result: '{\n  "hostname": "studio",\n  "os": "Windows"\n}',
      },
    ],
  },
  {
    id: "fixture-tools-2",
    role: "assistant",
    ts: now - 1000,
    blocks: [
      {
        kind: "tool",
        id: "fixture-tool-2",
        name: "device.status",
        args: "{}",
        status: "ok",
        result: '{\n  "cpu": "12 cores"\n}',
      },
    ],
  },
  {
    id: "fixture-assistant",
    role: "assistant",
    ts: now,
    blocks: [
      {
        kind: "tool",
        id: "fixture-tool",
        name: "device.status",
        args: "{}",
        status: "ok",
        result: '{\n  "os": "Windows",\n  "cpu": "12 cores",\n  "memory": { "freeBytes": 17179869184 }\n}',
      },
      {
        kind: "text",
        text: "## Status\n\nThe gateway is **healthy** and the node is `ready`.\n\n- CPU: 12 cores\n- Memory: 16 GB free\n\nMEDIA:/home/leo/.openclaw/workspace/reports/gateway-health.md",
      },
    ],
  },
  ...historyMessages({ messages: [{
    id: "historical-pdf", role: "assistant", timestamp: now + 1,
    content: [{ type: "attachment", attachment: {
      label: "Reference.pdf", mimeType: "application/pdf", url: "https://example.invalid/reference.pdf",
    } }],
  }, {
    id: "historical-pdf-bytes", role: "assistant", timestamp: now + 2,
    content: [{ type: "document", name: "Archived.pdf", mimeType: "application/pdf", data: "JVBERi0xLjQKJSVFT0Y=" }],
  }, {
    id: "gateway-pdf", role: "assistant", timestamp: now + 3,
    content: [{ type: "attachment", attachment: {
      label: "Kitchenware-Hard-A4.pdf", url: "https://192.168.1.164:49199/api/artifacts/download/fixture-ticket",
    } }],
  }] }, { historical: true, showThinking: false }),
]);

mount(ChatWindow);
