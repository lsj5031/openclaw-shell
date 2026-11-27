import { effect, mount, signal, Text, View } from "nsh";
import type { Bounds, ScrollEvent } from "nsh";
import type { Message } from "../lib/model/timeline";
import { draftImageAvailability, startScriptedChat, timeline } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";
import { installRecoveryPeer } from "./chat-recovery-peer";

const midnight = new Date();
midnight.setHours(0, 0, 0, 0);
const start = midnight.getTime();
const history: Message[] = Array.from({ length: 1000 }, (_, index) => ({
  id: `history-${index}`,
  role: "user",
  ts: start - 1000 + index,
  blocks: [{ kind: "text", text: `History ${index}` }],
}));
let reads = 0;
const neighbor = history[history.length - 1]!;
const blocks = neighbor.blocks;
Object.defineProperty(neighbor, "blocks", { get() { reads++; return blocks; } });
const settledReads = signal(-1);
const geometry = signal("");
const layout = signal({ timeline: { height: 0, y: 0 }, composer: { height: 0, y: 0 } });
const reply: Message = {
  id: "reply", role: "assistant", ts: start, streaming: true,
  blocks: [{ kind: "text", text: "Live reply" }],
};
let sequence = 0;
installRecoveryPeer(() => {}, { listSession: false });
startScriptedChat({ ...fixtureProfile, gatewayUrl: "ws://127.0.0.1:1" }, () => "fixture");

function advance() {
  if (sequence === 0) reads = 0;
  sequence++;
  timeline.set([...history, { ...reply, blocks: [{ kind: "text", text: `Live reply ${sequence}` }] }]);
}

function backfill() {
  timeline.update((messages) => [
    ...messages.slice(0, -1),
    { id: "backfill", role: "user", ts: start, blocks: [{ kind: "text", text: "Backfilled turn" }] },
    messages[messages.length - 1]!,
  ]);
}

function recordGeometry(event: ScrollEvent) {
  const { offset, size, contentSize } = event;
  const gap = contentSize.height - size.height - offset.y;
  geometry.set(`Viewport ${size.height.toFixed(2)} · Offset ${offset.y.toFixed(2)} · Gap ${gap.toFixed(2)}`);
}

function recordLayout(region: "timeline" | "composer", bounds: Bounds) {
  layout.update((current) => ({ ...current, [region]: { height: bounds.size.height, y: bounds.origin.y } }));
}

function growReply() {
  timeline.update((messages) => [
    ...messages.slice(0, -1),
    { ...reply, blocks: [{ kind: "text", text: `Live reply ${sequence}\n${"Reply continues on another line\n".repeat(12)}` }] },
  ]);
}

mount(() => {
  effect(() => {
    if (draftImageAvailability() === "available") timeline.set([...history, reply]);
  });
  return (
  <View style={{ flex: 1 }}>
    <View role="button" accessibilityLabel="Advance stream" onPress={advance}><Text>Advance stream</Text></View>
    <View role="button" accessibilityLabel="Sample history" onPress={() => settledReads.set(reads)}>
      <Text>{`Settled block reads ${settledReads()}`}</Text>
    </View>
    <View role="button" accessibilityLabel="Backfill history" onPress={backfill}><Text>Backfill history</Text></View>
    <View role="button" accessibilityLabel="Grow reply" onPress={growReply}><Text>Grow reply</Text></View>
    <Text>{geometry()}</Text>
    <Text>{`Layout ${layout().timeline.height} · ${layout().timeline.y + layout().timeline.height} · ${layout().composer.y}`}</Text>
    <ChatWindow onTimelineScroll={recordGeometry} onChatLayout={recordLayout} />
  </View>
  );
});
