import { Buffer } from "buffer";
import { expect, open, test } from "nsh/test";
import { fixturePng, imageName, prompt } from "./tests/chat-recovery-peer";

const editor = "label:Message OpenClaw";

async function openFixture(width = 1040, height = 720) {
  const app = await open("./tests/ChatRecoveryFixture.tsx", {
    platform: "windows", width, height, reducedMotion: true, clock: { time: 1781600000000 },
    modules: { "openclaw-shell/native": { "Profile.log": null, "Profile.writeState": null } },
  });
  app.onPick(() => [{ name: imageName, type: "image/png", data: Uint8Array.from(Buffer.from(fixturePng, "base64")) }]);
  return app;
}

test("native PNG send recovers before ACK or tokens, stops exactly once, and follows up", async () => {
  const app = await openFixture();
  await app.type(editor, prompt);
  await app.press("label:Attach images");
  expect(app.texts()).toContain(imageName);
  await app.press("label:Send");
  await app.wait(1400);
  expect(app.texts()).toContain("Sockets 2 · Sends 1 · Admissions 1 · Stops 0");
  expect(app.texts()).toContain("Starting");
  expect(app.texts().filter((text) => text === prompt).length).toBe(1);
  expect(app.texts().filter((text) => text === imageName).length).toBe(1);
  expect(app.count(`label:Image ${imageName}`)).toBe(1);
  await app.press("label:Stop");
  expect(app.texts()).toContain("Stopping");
  await expect(app.press("label:Stop")).rejects.toMatchObject({ code: "ERR_NSH_TEST_DISABLED" });
  expect(app.texts()).toContain("Sockets 2 · Sends 1 · Admissions 1 · Stops 1");
  await app.press("text:Confirm Stop");
  expect(app.texts()).toContain("Successor untouched");
  await app.press("text:Release stale evidence");
  expect(app.texts()).toContain("Stopped");
  expect(app.texts()).not.toContain("Late token");
  expect(app.texts()).not.toContain("Stale connection");
  expect(app.texts().filter((text) => text === prompt).length).toBe(1);
  expect(app.count(`label:Image ${imageName}`)).toBe(1);
  await app.type(editor, "Follow up");
  await app.submit(editor);
  expect(app.texts()).toContain("Follow-up complete");
  expect(app.texts()).toContain("Sockets 2 · Sends 2 · Admissions 2 · Stops 1");
});

test("indistinguishable unaccepted drop stays reviewable and sends nothing on recovery", async () => {
  const app = await openFixture(760, 520);
  await app.press("text:Drop without admission");
  await app.type(editor, prompt);
  await app.press("label:Attach images");
  await app.submit(editor);
  await app.wait(1400);
  expect(app.texts()).toContain("Delivery unconfirmed");
  expect(app.texts()).toContain("Sockets 2 · Sends 1 · Admissions 0 · Stops 0");
  expect(app.count("label:Stop")).toBe(0);
  expect(app.texts()).not.toContain(prompt);
  await app.press("text:Review message");
  expect(app.texts()).toContain(prompt);
  expect(app.texts()).toContain(imageName);
  expect(app.texts()).toContain("The gateway may already have received this message. Sending a replacement can create a duplicate turn.");
  expect(app.texts()).toContain("Sockets 2 · Sends 1 · Admissions 0 · Stops 0");
});
