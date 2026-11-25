import { mount, signal, Text, View } from "nsh";
import type { Message } from "../lib/model/timeline";
import { profile, timeline } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";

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
const reply: Message = {
  id: "reply", role: "assistant", ts: start, streaming: true,
  blocks: [{ kind: "text", text: "Live reply" }],
};
let sequence = 0;
profile.set(fixtureProfile);
timeline.set([...history, reply]);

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

mount(() => (
  <View style={{ flex: 1 }}>
    <View role="button" accessibilityLabel="Advance stream" onPress={advance}><Text>Advance stream</Text></View>
    <View role="button" accessibilityLabel="Sample history" onPress={() => settledReads.set(reads)}>
      <Text>{`Settled block reads ${settledReads()}`}</Text>
    </View>
    <View role="button" accessibilityLabel="Backfill history" onPress={backfill}><Text>Backfill history</Text></View>
    <ChatWindow />
  </View>
));
