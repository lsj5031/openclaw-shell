import { expect, open, test } from "nsh/test";
import { fixtureProfile } from "./tests/fixture-profile";

const address = "label:Gateway address";
const token = "label:Gateway token";
const connect = "text:Connect";
const storedHost = "stored.example.invalid";
const otherHost = "other.example.invalid";
const storedConsent = `label:Allow unencrypted ws:// for ${storedHost}`;
const otherConsent = `label:Allow unencrypted ws:// for ${otherHost}`;
const pairing = "Approve this device in the gateway, then it connects on its own.";

function openFixture() {
  return open("./tests/SetupBoundaryFixture.tsx", {
    platform: "windows", width: 1040, height: 720, reducedMotion: true,
    modules: { "openclaw-shell/native": {
      "Profile.previewGateway": JSON.stringify({ ...fixtureProfile, gatewayId: "candidate" }),
      "Profile.signShell": "fixture-signature",
      "Profile.load": JSON.stringify(fixtureProfile),
      "Profile.readState": JSON.stringify({ nodeEnabled: false, allowPlaintext: [storedHost] }),
      "Profile.log": null,
      "Profile.releaseNodeLock": null,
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
  await app.type(address, `ws://${storedHost}:18789`);
  await app.type(token, "fixture-secret");
  await app.press(connect);
  expect(app.texts()).toContain(pairing);
  expect(app.enabled(address)).toBe(false);
  expect(app.enabled("text:Connecting…")).toBe(false);
  expect(app.enabled("text:Cancel and retry existing profile")).toBe(true);
  await app.press("text:Deny pairing");
  expect(app.texts()).toContain("pairing denied");
  expect(app.texts()).not.toContain(pairing);
  expect(app.enabled(connect)).toBe(true);
  await app.press(connect);
  expect(app.texts()).toContain(pairing);
  await app.press("text:Cancel and retry existing profile");
  expect(app.count("label:Message OpenClaw")).toBe(1);
  expect(app.shows(address)).toBe(false);
});

test("plaintext consent follows the hostname and an explicit off overrides stored consent", async () => {
  const app = await openFixture();
  await app.press("text:Toggle setup");
  await app.type(token, "fixture-secret");
  await app.type(address, `ws://${storedHost}:18789`);
  await app.press(storedConsent);
  await app.press(connect);
  expect(app.texts()).toContain(`${storedHost} is not loopback and the plaintext connection is not allowed yet.`);

  await app.clear(address);
  await app.type(address, `ws://${otherHost}:18789`);
  await app.press(otherConsent);
  await app.clear(address);
  await app.type(address, `ws://${storedHost}:9999`);
  await app.press(connect);
  expect(app.texts()).toContain(`${storedHost} is not loopback and the plaintext connection is not allowed yet.`);

  await app.clear(address);
  await app.type(address, "wss://secured.example.invalid");
  expect(app.shows(storedConsent)).toBe(false);
  expect(app.shows(otherConsent)).toBe(false);
  await app.clear(address);
  await app.type(address, "ws://127.0.0.1:18789");
  expect(app.shows("label:Allow unencrypted ws:// for 127.0.0.1")).toBe(false);
});

test("the composer drops completed and in-flight picks across setup and conversation changes", async () => {
  const app = await openFixture();
  let filename = "ready.png";
  app.onPick(() => [{ name: filename, type: "image/png", data: Uint8Array.of(1, 2, 3) }]);
  await app.press("label:Attach images");
  expect(app.texts()).toContain("ready.png");
  filename = "slow.png";
  await app.press("label:Attach images");
  await app.press("text:Switch chat");
  await app.press("text:Switch chat");
  await app.press("text:Finish pick");
  expect(app.texts()).not.toContain("ready.png");
  expect(app.texts()).not.toContain("slow.png");
  filename = "fresh.png";
  await app.press("label:Attach images");
  expect(app.texts()).toContain("fresh.png");
  filename = "slow.png";
  await app.press("label:Attach images");
  await app.press("text:Toggle setup");
  await app.press("text:Toggle setup");
  await app.press("text:Finish pick");
  expect(app.texts()).not.toContain("fresh.png");
  expect(app.texts()).not.toContain("slow.png");
});
