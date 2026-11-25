import { expect, open, test } from "nsh/test";

test("a streaming reply updates across a midnight divider in a long transcript", async () => {
  const app = await open("./tests/ChatStreamPerfFixture.tsx", {
    platform: "windows", width: 1040, height: 720, clock: { time: Date.UTC(2026, 5, 15, 12) },
    modules: { "openclaw-shell/native": {} },
  });
  for (let sequence = 1; sequence <= 11; sequence++) {
    await app.press("label:Advance stream");
    expect(app.texts()).toContain(`Live reply ${sequence}`);
    expect(app.texts().filter((text) => text === "Today").length).toBe(1);
  }
  expect(app.texts()).toContain("History 999");
  await app.press("label:Sample history");
  expect(app.texts()).toContain("Settled block reads 0");
  await app.press("label:Backfill history");
  const text = app.texts().filter((item) => ["Today", "Backfilled turn", "Live reply 11"].includes(item));
  expect(text).toEqual(["Today", "Backfilled turn", "Live reply 11"]);
});
