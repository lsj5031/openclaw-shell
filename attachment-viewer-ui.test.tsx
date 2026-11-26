import { expect, open, test } from "nsh/test";
import { inboundJpeg, inboundJpegDocument, inboundPhoto } from "./tests/chat-recovery-peer";

async function openFixture() {
  return open("./tests/ChatRecoveryFixture.tsx", {
    platform: "windows", width: 1040, height: 720, reducedMotion: true,
  });
}

function expectFileCard(app: Awaited<ReturnType<typeof openFixture>>, name: string) {
  expect(app.count(`label:Open artifact ${name}`)).toBe(1);
  expect(app.count(`label:Download ${name}`)).toBe(1);
  expect(app.count(`label:Enlarge ${name}`)).toBe(0);
}

async function paintsImages(app: Awaited<ReturnType<typeof openFixture>>) {
  try {
    await app.screenshot();
    return true;
  } catch (error) {
    if (!String(error).includes("a screenshot needs a real platform")) throw error;
    return false;
  }
}

test("historical JPEG opens by click and keyboard, keeps its bytes, and restores focus", async () => {
  const app = await openFixture();
  await app.press("text:Leave and release ticket");
  await app.press("text:Open Telegram history");
  await app.wait(400);
  if (!await paintsImages(app)) {
    await app.failImages("blob:*");
    expectFileCard(app, inboundJpeg);
    expect(app.texts()).toContain("Media requests 2");
    return;
  }
  const trigger = `label:Enlarge ${inboundJpeg}`;
  const viewer = `label:Image ${inboundJpeg}`;
  expect(app.count(trigger)).toBe(1);
  expect(app.count(`label:Open artifact ${inboundJpeg}`)).toBe(0);
  expect(app.count(`label:Download ${inboundJpeg}`)).toBe(1);
  expect(app.count("label:Copy artifact path")).toBe(1);
  await app.screenshot("target/01-jpeg-inline.png");
  await app.press(trigger);
  expect(app.shows(viewer)).toBe(true);
  await app.wait(250);
  await app.screenshot("target/02-jpeg-viewer.png");
  await app.keyboard.press("escape");
  expect(app.shows(viewer)).toBe(false);
  await app.keyboard.press("enter");
  expect(app.shows(viewer)).toBe(true);
  await app.press("label:Close image viewer");
  expect(app.shows(viewer)).toBe(false);
  expect(app.texts()).toContain("Media requests 2");
  expect(app.openedUrls()).toEqual([]);
  await app.press("text:Hide window briefly");
  await app.press(trigger);
  expect(app.shows(viewer)).toBe(true);
  await app.wait(1600);
  expect(app.shows(viewer)).toBe(false);
  expect(app.count(trigger)).toBe(1);
  expect(app.texts()).toContain("Media requests 2");
  await app.press("text:Refresh transcript");
  await app.wait(400);
  expect(app.count(trigger)).toBe(1);
  expect(app.count(`label:Enlarge ${inboundJpegDocument}`)).toBe(1);
  expectFileCard(app, "corrupt.jpg");
  expectFileCard(app, "missing.jpg");
  await app.press("text:Switch chat shortly");
  await app.press(trigger);
  expect(app.shows(viewer)).toBe(true);
  await app.wait(2600);
  expect(app.shows(viewer)).toBe(false);
  expect(app.count(trigger)).toBe(0);
});

test("historical PNG keeps a compact attachment row and the corrupt file keeps its card", async () => {
  const app = await openFixture();
  await app.press("text:Show Telegram photos");
  await app.wait(400);
  expectFileCard(app, "corrupt.png");
  if (!await paintsImages(app)) {
    expectFileCard(app, inboundPhoto);
    return;
  }
  expect(app.count(`label:Open artifact ${inboundPhoto}`)).toBe(0);
  expect(app.count(`label:Download ${inboundPhoto}`)).toBe(1);
  await app.press(`label:Enlarge ${inboundPhoto}`);
  expect(app.shows(`label:Image ${inboundPhoto}`)).toBe(true);
  await app.press("label:Close image viewer");
  expect(app.shows(`label:Image ${inboundPhoto}`)).toBe(false);
  expect(app.texts()).toContain("Media requests 4");
});
