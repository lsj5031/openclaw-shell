import { Picker, Text, View, mount } from "nsh";
import { activeKey, config, profile, setupOpen } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";

class FixtureSocket {
  readyState = 1;
  onmessage?: (event: { data: string }) => void;

  constructor(url: string) {
    if (url !== fixtureProfile.gatewayUrl) {
      queueMicrotask(() => this.message({
        type: "event",
        event: "connect.challenge",
        payload: { nonce: "fixture", ts: 1 },
      }));
    }
  }

  message(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  send(data: string) {
    const request = JSON.parse(data);
    this.message({ type: "res", id: request.id, ok: false, error: { code: "PAIRING_REQUIRED" } });
    rejectPairing = () => this.message({
      type: "event",
      event: "device.pair.resolved",
      payload: { decision: "denied" },
    });
  }

  close() {
    this.readyState = 3;
  }
}

let rejectPairing = () => {};
Object.assign(globalThis, { WebSocket: FixtureSocket });

let finishPick = () => {};
const pickImages = Picker.pickImages.bind(Picker);
Picker.pickImages = async (options) => {
  const picked = await pickImages(options);
  if (picked.some(({ file }) => file.name === "slow.png")) {
    await new Promise<void>((resolve) => { finishPick = resolve; });
  }
  return picked;
};

profile.set(fixtureProfile);
activeKey.set("first");
config.update((current) => ({ ...current, allowPlaintext: ["stored.example.invalid"] }));

mount(() => (
  <View style={{ flex: 1 }}>
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View role="button" onPress={() => setupOpen.set(!setupOpen())}><Text>Toggle setup</Text></View>
      <View role="button" onPress={() => activeKey.set(activeKey() === "first" ? "second" : "first")}><Text>Switch chat</Text></View>
      <View role="button" onPress={() => finishPick()}><Text>Finish pick</Text></View>
      <View role="button" onPress={() => rejectPairing()}><Text>Deny pairing</Text></View>
    </View>
    <ChatWindow />
  </View>
));
