import { Buffer } from "buffer";
import { expect, open, test } from "nsh/test";
import { fixturePng, imageName, inboundJpeg, inboundJpegDocument, inboundPhoto, invalidPng, managedPng, progressText, prompt, secondPng, tailText } from "./tests/chat-recovery-peer";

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

test("the current terminal beats stale activity during lost-ACK PNG recovery", async () => {
  const app = await openFixture();
  await app.press("text:Finish before recovery history");
  await app.type(editor, prompt);
  await app.press("label:Attach images");
  await app.submit(editor);
  await app.wait(1400);
  expect(app.texts()).toContain("Sockets 2 · Sends 1 · Admissions 1 · Stops 0");
  expect(app.texts()).toContain("Finished during recovery");
  expect(app.texts()).not.toContain("Stale recovery text");
  expect(app.texts()).not.toContain("Stopped");
  expect(app.count("label:Stop")).toBe(0);
  expect(app.count(`label:Image ${imageName}`)).toBe(1);
  await app.type(editor, "Follow up");
  await app.submit(editor);
  expect(app.texts()).toContain("Follow-up complete");
});

test("managed PNG previews and invalid-preview fallbacks keep Open and Download", async () => {
  const app = await openFixture();
  await app.press("text:Show PNG artifacts");
  expect(app.count(`label:Image ${managedPng.name}`)).toBe(1);
  expect(app.count(`label:Image ${invalidPng.name}`)).toBe(0);
  for (const png of [managedPng, invalidPng]) {
    await app.press(`label:Open artifact ${png.name}`);
    await app.press(`label:Download ${png.name}`);
  }
  expect(app.openedUrls()).toEqual([managedPng.url, managedPng.url, invalidPng.url, invalidPng.url]);
});

test("Telegram PNG history references preview through a scoped media ticket", async () => {
  const app = await openFixture();
  await app.press("text:Show Telegram photos");
  await app.wait(100);
  expect(app.texts()).toContain("From Telegram");
  expect(app.count(`label:Image ${inboundPhoto}`)).toBe(1);
  expect(app.count(`label:Open artifact ${inboundPhoto}`)).toBe(1);
  expect(app.count("label:Image corrupt.png")).toBe(0);
  expect(app.count("label:Open artifact corrupt.png")).toBe(1);
  expect(app.texts()).toContain("Media requests 4");
});

test("Telegram JPEG previews on opening and refreshing stored history", async () => {
  const app = await openFixture();
  await app.press("text:Leave and release ticket");
  await app.press("text:Open Telegram history");
  await app.wait(100);
  expect(app.texts()).toContain("JPEG from Telegram");
  expect(app.count(`label:Open artifact ${inboundJpeg}`)).toBe(1);
  expect(app.count(`label:Image ${inboundJpeg}`)).toBe(1);
  await app.press("text:Refresh transcript");
  await app.wait(100);
  expect(app.count(`label:Image ${inboundJpeg}`)).toBe(1);
  expect(app.count(`label:Download ${inboundJpeg}`)).toBe(1);
  expect(app.count(`label:Image ${inboundJpegDocument}`)).toBe(1);
  for (const name of ["corrupt.jpg", "missing.jpg"]) {
    expect(app.count(`label:Image ${name}`)).toBe(0);
    expect(app.count(`label:Open artifact ${name}`)).toBe(1);
    expect(app.count(`label:Download ${name}`)).toBe(1);
  }
});

test("a delayed Telegram ticket cannot fetch bytes after leaving its session", async () => {
  const app = await openFixture();
  await app.press("text:Show delayed photo");
  expect(app.count("label:Open artifact delayed.png")).toBe(1);
  expect(app.texts()).toContain("Media requests 1");
  await app.press("text:Leave and release ticket");
  expect(app.count("label:Open artifact delayed.png")).toBe(0);
  expect(app.texts()).toContain("Media requests 1");
});

test("retired progress appears once through commit, terminal replay and history", async () => {
  const app = await openFixture();
  await app.press("text:Publish retired progress");
  expect(app.texts().filter(text => text === progressText).length).toBe(1);
  await app.press("text:Refresh transcript");
  expect(app.texts().filter(text => text === progressText).length).toBe(1);
});

test("terminal display keeps its tail and distinct same-run same-text transcript replies", async () => {
  const app = await openFixture();
  await app.press("text:Publish progress and tail");
  expect(app.texts().filter(text => text === progressText).length).toBe(1);
  expect(app.texts().filter(text => text === tailText).length).toBe(1);
  await app.press("text:Refresh transcript");
  expect(app.texts().filter(text => text === progressText).length).toBe(2);
  expect(app.texts().filter(text => text === tailText).length).toBe(1);
});

test("the composer submits once and preserves text and replacement image through a held ACK", async () => {
  const app = await openFixture();
  await app.press("text:Hold ACK");
  const image = (name: string, png: string) => ({ name, type: "image/png", data: Uint8Array.from(Buffer.from(png, "base64")) });
  app.onPick(() => [image(imageName, fixturePng), { name: "bad.png", type: "image/png", data: Uint8Array.of(1, 2, 3) },
    image("remove.png", secondPng)]);
  await app.press("label:Attach images");
  expect(app.texts().filter((text) => [imageName, "bad.png", "remove.png"].includes(text))).toEqual([imageName, "remove.png"]);
  expect(app.texts()).toContain("Choose a valid PNG image of up to 2 MiB and 4096 pixels per side.");
  await app.press("label:Remove remove.png");
  expect(app.texts()).not.toContain("remove.png");
  app.onPick(() => null);
  await app.press("label:Attach images");
  expect(app.count(`label:Remove ${imageName}`)).toBe(1);
  await app.type(editor, prompt);
  await app.keyboard.press("shift+enter");
  expect(app.value(editor)).toBe(`${prompt}\n`);
  expect(app.texts()).toContain("Sockets 1 · Sends 0 · Admissions 0 · Stops 0");
  await app.keyboard.press("enter");
  expect(app.value(editor)).toBe("");
  expect(app.count(`label:Remove ${imageName}`)).toBe(0);
  expect(app.texts()).toContain("Sending");
  await app.type(editor, "edit");
  await app.clear(editor);
  await app.type(editor, prompt);
  await app.keyboard.press("enter");
  expect(app.enabled("label:Send")).toBe(false);
  expect(app.texts()).toContain("Sockets 1 · Sends 1 · Admissions 1 · Stops 0");
  app.onPick(() => [image(imageName, secondPng)]);
  await app.press("label:Attach images");
  await app.press("text:Release ACK");
  expect(app.value(editor)).toBe(prompt);
  expect(app.count(`label:Remove ${imageName}`)).toBe(1);
  await app.press("label:Send");
  expect(app.texts()).toContain(`${prompt}:first | ${prompt}:replacement · distinct keys`);
  expect(app.texts()).toContain("Sockets 1 · Sends 2 · Admissions 2 · Stops 0");
});

test("mixed file paste keeps the valid PNG and leaves the editor focused", async () => {
  const app = await openFixture(760, 520);
  await app.type(editor, "draft");
  await app.paste(editor, { files: ["assets/icon.png", "assets/claw.svg"] });
  expect(app.count("label:Remove icon.png")).toBe(1);
  expect(app.count("label:Remove claw.svg")).toBe(0);
  expect(app.texts().some((text) => text.includes("Choose a PNG"))).toBe(true);
  await app.keyboard.press("backspace");
  expect(app.value(editor)).toBe("draf");
});

test("marked IME text does not activate Send", async () => {
  const app = await openFixture();
  await app.press("text:Hold ACK");
  await app.type(editor, "draft");
  expect(app.enabled("label:Send")).toBe(true);
  await app.compose(editor, "かな");
  expect(app.enabled("label:Send")).toBe(false);
  await app.keyboard.press("enter");
  expect(app.texts()).toContain("Sockets 1 · Sends 0 · Admissions 0 · Stops 0");
  await app.compose(editor, "");
  expect(app.value(editor)).toBe("draft");
  expect(app.enabled("label:Send")).toBe(true);
});

test("removing a chip hands keyboard focus to its neighbor and then Attach", async () => {
  const app = await openFixture();
  const data = Uint8Array.from(Buffer.from(fixturePng, "base64"));
  app.onPick(() => [{ name: "one.png", type: "image/png", data }, { name: "two.png", type: "image/png", data }]);
  await app.press("label:Attach images");
  await app.press("label:Remove one.png");
  await app.keyboard.press("enter");
  expect(app.count("label:Remove two.png")).toBe(0);
  await app.keyboard.press("enter");
  expect(app.picks().length).toBe(2);
});
