import { Button } from "../components/ui/button";
import { Text, View, mount, signal } from "nsh";
import { Window } from "nsh/desktop";
import { activeKey, loadHistory, openSession, startScriptedChat } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";
import { installRecoveryPeer, scope } from "./chat-recovery-peer";

const revision = signal(0);
const peer = installRecoveryPeer(() => revision.update((value) => value + 1));
activeKey.set(scope.sessionKey);
startScriptedChat({ ...fixtureProfile, gatewayUrl: "ws://127.0.0.1:1" }, () => "fixture");

mount(() => (
  <View style={{ flex: 1 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Button size="sm" onPress={peer.dropWithoutAdmission}>Drop without admission</Button>
      <Button size="sm" onPress={peer.finishStop}>Confirm Stop</Button>
      <Button size="sm" onPress={() => { peer.lateFrames(); void loadHistory(false); }}>Release stale evidence</Button>
      <Text>{(revision(), peer.metrics())}</Text>
      <Text>{(revision(), peer.successor() ? "Successor untouched" : "")}</Text>
    </View>
    <View style={{ flexDirection: "row", gap: 6 }}>
      <Button size="sm" onPress={peer.holdAcknowledgments}>Hold ACK</Button>
      <Button size="sm" onPress={peer.finishAcknowledgment}>Release ACK</Button>
      <Text>{(revision(), peer.composerWire())}</Text>
    </View>
    <View style={{ flexDirection: "row", gap: 6 }}>
      <Button size="sm" onPress={peer.completeBeforeHistory}>Finish before recovery history</Button>
      <Button size="sm" onPress={peer.showArtifactExamples}>Show PNG artifacts</Button>
      <Button size="sm" onPress={() => { peer.showInboundPhotos(); void loadHistory(false); }}>Show Telegram photos</Button>
      <Text>{(revision(), `Media requests ${peer.mediaRequests()}`)}</Text>
    </View>
    <View style={{ flexDirection: "row", gap: 6 }}>
      <Button size="sm" onPress={() => { peer.showDelayedPhoto(); void loadHistory(false); }}>Show delayed photo</Button>
      <Button size="sm" onPress={() => { void openSession(""); peer.finishMedia(); }}>Leave and release ticket</Button>
      <Button size="sm" onPress={() => { peer.showInboundJpeg(); void openSession(scope.sessionKey); }}>Open Telegram history</Button>
    </View>
    <View style={{ flexDirection: "row", gap: 6 }}>
      <Button size="sm" onPress={() => peer.publishProgress(false)}>Publish retired progress</Button>
      <Button size="sm" onPress={() => peer.publishProgress(true)}>Publish progress and tail</Button>
      <Button size="sm" onPress={() => { peer.advanceHistory(); void loadHistory(false); }}>Refresh transcript</Button>
      <Button size="sm" onPress={() => setTimeout(() => { void openSession(""); }, 2400)}>Switch chat shortly</Button>
      <Button size="sm" onPress={() => {
        const window = Window.get("main");
        setTimeout(() => {
          window?.hide();
          setTimeout(() => window?.show(), 450);
        }, 900);
      }}>Hide window briefly</Button>
    </View>
    <ChatWindow />
  </View>
));
