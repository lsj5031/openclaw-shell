import { expect, open, test } from "nsh/test";

import "./tests/ThemeFixture";

/** How light a #rrggbbaa color is, 0 (black) to 255 (white). */
function lightness(color: string): number {
  return (
    Number.parseInt(color.slice(1, 3), 16) * 0.299 +
    Number.parseInt(color.slice(3, 5), 16) * 0.587 +
    Number.parseInt(color.slice(5, 7), 16) * 0.114
  );
}

test("WinUI is the applied theme and the system appearance changes the tokens", async () => {
  const light = await open("./tests/ThemeFixture.tsx", {
    platform: "windows",
    width: 720,
    height: 480,
    colorScheme: "light",
  });
  expect(light.texts()).toContain("winui");
  expect(light.texts()).toContain("light");
  const lightSwatch = light.viewStyle("id:theme-swatch")?.backgroundColor ?? "";

  const dark = await open("./tests/ThemeFixture.tsx", {
    platform: "windows",
    width: 720,
    height: 480,
    colorScheme: "dark",
  });
  expect(dark.texts()).toContain("winui");
  expect(dark.texts()).toContain("dark");
  const darkSwatch = dark.viewStyle("id:theme-swatch")?.backgroundColor ?? "";

  expect(lightSwatch).not.toBe("");
  expect(lightSwatch).not.toBe(darkSwatch);
  expect(lightness(lightSwatch)).toBeGreaterThan(lightness(darkSwatch));
});
