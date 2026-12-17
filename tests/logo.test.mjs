import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const brand = path.join(root, "assets", "brand");
const icons = path.join(root, "assets", "icons");

function pngSize(file) {
  const bytes = readFileSync(file);
  assert.equal(bytes.toString("ascii", 1, 4), "PNG", `${file} is a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test("the brand assets and app icon set are complete", () => {
  const mark = path.join(brand, "mark.png");
  assert.ok(existsSync(mark), "the official mark PNG exists");
  assert.deepEqual(pngSize(mark), { width: 1024, height: 1024 });

  for (const name of [
    "mark-mono.svg",
    "wordmark.svg",
    "wordmark-dark.svg",
    "lockup-horizontal.svg",
    "lockup-horizontal-dark.svg",
    "lockup-stacked.svg",
    "lockup-stacked-dark.svg",
    "lockup-horizontal.png",
    "lockup-horizontal-dark.png",
    "lockup-stacked.png",
    "lockup-stacked-dark.png",
    "preview.png",
    "README.md",
    "INTER-OFL.txt",
  ]) {
    assert.ok(existsSync(path.join(brand, name)), `assets/brand/${name} exists`);
  }

  const mono = readFileSync(path.join(brand, "mark-mono.svg"), "utf8");
  assert.match(mono, /fill="currentColor"/);
  assert.match(mono, /aria-label="OpenClaw Shell"/);
  const light = readFileSync(path.join(brand, "lockup-horizontal.svg"), "utf8");
  const dark = readFileSync(path.join(brand, "lockup-horizontal-dark.svg"), "utf8");
  assert.match(light, /fill="#222634"/);
  assert.match(dark, /fill="#F2F4FA"/);

  for (const size of [1024, 512, 256, 128, 64, 48, 32, 24, 16]) {
    const file = path.join(icons, `icon-${size}.png`);
    assert.ok(existsSync(file), `assets/icons/icon-${size}.png exists`);
    assert.deepEqual(pngSize(file), { width: size, height: size });
  }
  assert.deepEqual(pngSize(path.join(root, "assets", "icon.png")), { width: 1024, height: 1024 });

  const ico = readFileSync(path.join(root, "assets", "icon.ico"));
  assert.equal(ico.readUInt16LE(2), 1, "the .ico is an icon file");
  const count = ico.readUInt16LE(4);
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16;
    const width = ico[entry] === 0 ? 256 : ico[entry];
    sizes.push(width);
  }
  assert.deepEqual(sizes.sort((a, b) => a - b), [16, 24, 32, 48, 64, 128, 256]);
});
