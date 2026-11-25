// Writes the claw mark used outside the app's canvas: the transparent tray SVG
// and the dark rounded app-icon SVG. `assets/icon.png` is a Chromium render of
// the latter (see the README).
//
//   node tools/logo-icon.mjs
import fs from "node:fs";
import path from "node:path";

import { LOGO_CLAW, LOGO_INK, LOGO_NOTCHED } from "../lib/ui/logo.ts";

const root = path.resolve(import.meta.dirname, "..");
const assets = path.join(root, "assets");
fs.mkdirSync(assets, { recursive: true });

const points = (list) => list.map((point, index) =>
  `${index === 0 ? "M" : "L"}${point.x.toFixed(3)} ${point.y.toFixed(3)}`).join(" ") + " Z";
const shell = points(LOGO_NOTCHED);
const head = 'xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"';
const bigHead = 'xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 24 24"';
// One notched path: the mouth is part of the outline, so no mask or even-odd
// rule is needed by a simpler SVG renderer.
const claw = `<svg ${head}><path d="${shell}" fill="${LOGO_CLAW}"/></svg>\n`;
const badge = `<svg ${bigHead}><rect width="24" height="24" rx="5" fill="${LOGO_INK}"/><path d="${shell}" fill="${LOGO_CLAW}"/></svg>\n`;

fs.writeFileSync(path.join(assets, "claw.svg"), claw);
fs.writeFileSync(path.join(assets, "icon.svg"), badge);
console.log(`wrote ${path.relative(root, path.join(assets, "claw.svg"))} and icon.svg`);
