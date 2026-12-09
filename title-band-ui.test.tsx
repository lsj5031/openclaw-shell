import { expect, open, test } from "nsh/test";

/** The band's and the window's widths in points, as the fixture's last line prints them. */
function reading(app: { texts: () => string[] }): { band: number; window: number } {
  const line = app.texts().find((text) => text.startsWith("band="));
  if (!line) throw new Error(`the fixture printed no reading: ${app.texts().join(" | ")}`);
  const match = /^band=([\d.]+) window=([\d.]+)$/.exec(line);
  if (!match) throw new Error(`unreadable: ${line}`);
  return { band: Number(match[1]), window: Number(match[2]) };
}

test("the title band is as wide as the window in points, not in pixels", async () => {
  const app = await open("./tests/TitleBandFixture.tsx", {
    platform: "windows",
    width: 1040,
    height: 720,
  });

  for (const [width, height] of [[1040, 720], [900, 640]]) {
    if (width !== 1040) await app.setViewport(width, height);
    const { band, window: windowWidth } = reading(app);
    expect(windowWidth).toBe(width);
    // A band laid out at the pixel width would be the scale times wider (2x at 200%).
    expect(Math.abs(band - windowWidth)).toBeLessThan(1);
  }
});
