import { expect, open, test } from "nsh/test";

function geometry(texts: string[]) {
  const sample = texts.find((text) => text.startsWith("Viewport "));
  const fields = sample?.match(/^Viewport ([\d.]+) · Offset ([\d.]+) · Gap (-?[\d.]+)$/);
  if (!fields) throw Error(`Missing committed timeline geometry (${sample})`);
  return { viewport: Number(fields[1]), offset: Number(fields[2]), gap: Number(fields[3]) };
}

function layout(texts: string[]) {
  const sample = texts.find((text) => text.startsWith("Layout "));
  const fields = sample?.match(/^Layout ([\d.]+) · ([\d.]+) · ([\d.]+)$/);
  if (!fields) throw Error(`Missing committed chat layout (${sample})`);
  return { height: Number(fields[1]), bottom: Number(fields[2]), composerTop: Number(fields[3]) };
}

test("a streaming reply updates across a midnight divider in a long transcript", async () => {
  const app = await open("./tests/ChatStreamPerfFixture.tsx", {
    platform: "windows", width: 1040, height: 720, clock: { time: Date.UTC(2026, 5, 15, 12) },
    modules: { "openclaw-shell/native": {} },
  });
  for (let sequence = 1; sequence <= 100; sequence++) {
    await app.press("label:Advance stream");
    expect(app.texts()).toContain(`Live reply ${sequence}▌`);
    expect(app.texts().filter((text) => text === "Today").length).toBe(1);
  }
  expect(app.texts()).toContain("History 999");
  await app.press("label:Sample history");
  expect(app.texts()).toContain("Settled block reads 0");
  await app.press("label:Backfill history");
  const text = app.texts().filter((item) => ["Today", "Backfilled turn", "Live reply 100▌"].includes(item));
  expect(text).toEqual(["Today", "Backfilled turn", "Live reply 100▌"]);
  expect(Math.abs(geometry(app.texts()).gap) <= 16).toBe(true);
});

test("attachment dock changes preserve end-follow and a reader's offset while a reply grows", async () => {
  const app = await open("./tests/ChatStreamPerfFixture.tsx", {
    platform: "windows", width: 760, height: 520, reducedMotion: true,
    clock: { time: Date.UTC(2026, 5, 15, 12) }, modules: { "openclaw-shell/native": {} },
  });
  const initial = geometry(app.texts());
  const initialLayout = layout(app.texts());
  expect(Math.abs(initial.gap) <= 16).toBe(true);
  await app.paste("label:Message OpenClaw", { files: ["assets/icon.png"] });
  await app.wait(300);
  expect(app.count("label:Remove icon.png")).toBe(1);
  const withImage = geometry(app.texts());
  const withImageLayout = layout(app.texts());
  if (withImageLayout.height >= initialLayout.height) {
    throw Error(`Expected a shorter timeline with the image dock: ${JSON.stringify({ initialLayout, withImageLayout })}`);
  }
  expect(withImageLayout.bottom <= withImageLayout.composerTop).toBe(true);
  expect(Math.abs(withImage.gap) <= 16).toBe(true);
  await app.scroll("id:chat-timeline", -340);
  const reading = geometry(app.texts());
  expect(reading.gap > 16).toBe(true);
  await app.press("label:Grow reply");
  await app.wait(300);
  const grown = geometry(app.texts());
  expect(Math.abs(grown.offset - reading.offset) <= 2).toBe(true);
  expect(grown.gap > 16).toBe(true);
  await app.press("label:Remove icon.png");
  await app.wait(300);
  const removed = geometry(app.texts());
  expect(layout(app.texts()).height).toBe(initialLayout.height);
  expect(Math.abs(removed.offset - reading.offset) <= 2).toBe(true);
  await app.press("label:Scroll to end");
  await app.wait(300);
  expect(Math.abs(geometry(app.texts()).gap) <= 16).toBe(true);
  await app.setViewport(1040, 720);
  await app.wait(300);
  const resized = layout(app.texts());
  expect(resized.height > initialLayout.height).toBe(true);
  expect(resized.bottom <= resized.composerTop).toBe(true);
  expect(Math.abs(geometry(app.texts()).gap) <= 16).toBe(true);
});
