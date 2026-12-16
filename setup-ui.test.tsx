import { expect, open, test } from "nsh/test";
import { Buffer } from "buffer";
import { fixtureProfile } from "./tests/fixture-profile";
import { fixturePng } from "./tests/chat-recovery-peer";

const address = "label:Gateway address";
const token = "label:Gateway token";
const connect = "text:Connect";
const storedHost = "stored.example.invalid";
const otherHost = "other.example.invalid";
const storedConsent = `label:Allow unencrypted ws:// for ${storedHost}`;
const otherConsent = `label:Allow unencrypted ws:// for ${otherHost}`;
const pairing = "Approve this device in the gateway, then it connects on its own.";

function openFixture(load = JSON.stringify({ ...fixtureProfile, gatewayUrl: "ws://127.0.0.1:1", sharedGatewayToken: "fixture-token" })) {
  return open("./tests/SetupBoundaryFixture.tsx", {
    platform: "windows", width: 1040, height: 720, reducedMotion: true,
    host: {},
    modules: { "openclaw-shell/native": {
      "Profile.previewGateway": JSON.stringify({ ...fixtureProfile, gatewayId: "candidate" }),
      "Profile.signShell": "fixture-signature",
      "Profile.sign": "fixture-signature",
      "Profile.load": load,
      "Profile.readState": JSON.stringify({ nodeEnabled: false, allowPlaintext: [storedHost] }),
      "Profile.log": null,
      "Profile.releaseNodeLock": null,
      "Profile.writeState": null,
      "Profile.acquireNodeLock": false,
    } },
  });
}

test("setup hides chat with a retained profile and can cancel pairing or show rejection", async () => {
  const app = await openFixture();
  expect(app.count("label:Message OpenClaw")).toBe(1);
  expect(app.shows(address)).toBe(false);
  await app.press("text:Toggle setup");
  expect(app.count("label:Message OpenClaw")).toBe(0);
  expect(app.count("label:Settings")).toBe(0);
  expect(app.shows(address)).toBe(true);
  await app.type(address, `wss://${storedHost}:18789`);
  await app.type(token, "fixture-secret");
  await app.press(connect);
  expect(app.texts()).toContain(pairing);
  expect(app.enabled(address)).toBe(false);
  const connecting = app.accessibility("role:button[Connecting…]");
  expect(connecting?.busy).toBe(true);
  expect(connecting?.disabled).toBe(false);
  expect(app.viewStyle("text:Connecting…")?.effectiveOpacity).toBe(1);
  expect(app.enabled("text:Cancel")).toBe(true);
  expect(app.enabled("text:Use saved gateway")).toBe(true);
  await app.press("text:Deny pairing");
  expect(app.texts()).toContain("pairing denied");
  expect(app.texts()).not.toContain(pairing);
  expect(app.enabled(connect)).toBe(true);
  await app.press(connect);
  expect(app.texts()).toContain(pairing);
  await app.press("text:Use saved gateway");
  expect(app.count("label:Message OpenClaw")).toBe(1);
  expect(app.shows(address)).toBe(false);
});

test("a first run with no saved profile opens the card without a warning", async () => {
  const app = await openFixture("");
  expect(app.shows(address)).toBe(true);
  expect(app.shows(connect)).toBe(true);
  expect(app.texts()).not.toContain("OpenClaw profile not found. Start the OpenClaw desktop app once, finish pairing, then reopen OpenClaw Shell.");
});

test("a first run can cancel a connect attempt and keeps its typed values", async () => {
  const app = await openFixture("");
  await app.type(address, "wss://first-run.example.invalid:18789");
  await app.type(token, "fixture-secret");
  await app.press(connect);
  await app.waitFor("text:Cancel", { timeout: 3000 });
  expect(app.texts()).toContain("Connecting…");
  await app.press("text:Cancel");
  await app.waitFor(connect, { timeout: 3000 });
  expect(app.value(address)).toBe("wss://first-run.example.invalid:18789");
  expect(app.value(token)).toBe("fixture-secret");
  expect(app.shows("text:Cancel")).toBe(false);
});

test("plaintext consent starts off despite saved consent and names its consequence when on", async () => {
  const consequence = "The token and messages travel unencrypted on this network.";
  const app = await openFixture();
  await app.press("text:Toggle setup");
  await app.type(token, "fixture-secret");
  await app.type(address, `ws://${storedHost}:18789`);
  expect(app.texts()).not.toContain(consequence);
  await app.press(connect);
  expect(app.texts()).toContain(`${storedHost} is not loopback and the plaintext connection is not allowed yet.`);
  await app.press(storedConsent);
  expect(app.texts()).toContain(consequence);

  await app.clear(address);
  await app.type(address, `ws://${otherHost}:18789`);
  expect(app.texts()).not.toContain(consequence);
  await app.press(otherConsent);
  expect(app.texts()).toContain(consequence);
  await app.clear(address);
  await app.type(address, `ws://${storedHost}:9999`);
  expect(app.texts()).toContain(consequence);

  await app.clear(address);
  await app.type(address, "wss://secured.example.invalid");
  expect(app.shows(storedConsent)).toBe(false);
  expect(app.shows(otherConsent)).toBe(false);
  expect(app.texts()).not.toContain(consequence);
  await app.clear(address);
  await app.type(address, "ws://127.0.0.1:18789");
  expect(app.shows("label:Allow unencrypted ws:// for 127.0.0.1")).toBe(false);
});

test("drafts survive chat changes and window remount while stale picks and Setup images are discarded", async () => {
  const app = await openFixture();
  const editor = "label:Message OpenClaw";
  let filename = "ready.png";
  app.onPick(() => [{ name: filename, type: "image/png", data: Uint8Array.from(Buffer.from(fixturePng, "base64")) }]);
  await app.type(editor, "First draft");
  await app.press("label:Attach images");
  expect(app.texts()).toContain("ready.png");
  filename = "slow.png";
  await app.press("label:Attach images");
  await app.press("text:Switch chat");
  expect(app.value(editor)).toBe("");
  expect(app.texts()).not.toContain("ready.png");
  await app.type(editor, "Second draft");
  filename = "second.png";
  await app.press("label:Attach images");
  await app.press("text:Switch chat");
  await app.type(editor, "!");
  await app.host.send("finish-pick");
  await app.keyboard.press("backspace");
  expect(app.value(editor)).toBe("First draft");
  expect(app.texts()).toContain("ready.png");
  expect(app.texts()).not.toContain("second.png");
  expect(app.texts()).not.toContain("slow.png");
  await app.press("text:Toggle chat window");
  expect(app.count(editor)).toBe(0);
  await app.press("text:Toggle chat window");
  expect(app.value(editor)).toBe("First draft");
  expect(app.texts()).toContain("ready.png");
  filename = "fresh.png";
  await app.press("label:Attach images");
  expect(app.texts()).toContain("fresh.png");
  filename = "slow.png";
  await app.press("label:Attach images");
  await app.press("text:Toggle setup");
  await app.press("text:Toggle setup");
  await app.host.send("finish-pick");
  expect(app.value(editor)).toBe("First draft");
  expect(app.texts()).not.toContain("ready.png");
  expect(app.texts()).not.toContain("fresh.png");
  expect(app.texts()).not.toContain("slow.png");
  await app.press("text:Switch chat");
  expect(app.value(editor)).toBe("Second draft");
  expect(app.texts()).not.toContain("second.png");
});
