import assert from "node:assert/strict";
import test from "node:test";
import { trayPanelPosition, trayPanelSize } from "../windows/tray-placement.ts";

const rect = (x, y, width, height) => ({ origin: { x, y }, size: { width, height } });
const icon = (x, y) => rect(x, y, 24, 24);
const primary = { bounds: rect(0, 0, 1920, 1080), visibleBounds: rect(0, 0, 1920, 1040) };

test("the bottom tray opens above its icon on either monitor", () => {
  const left = { bounds: rect(-1920, 0, 1920, 1080), visibleBounds: rect(-1920, 0, 1920, 1040) };
  const bottom = 1040 - trayPanelSize.height;
  assert.deepEqual(trayPanelPosition(icon(1864, 1048), [primary, left]), { x: 1888 - trayPanelSize.width, y: bottom });
  assert.deepEqual(trayPanelPosition(icon(-40, 1048), [primary, left]), { x: -16 - trayPanelSize.width, y: bottom });
});

test("the top tray opens below its icon on a monitor above the primary", () => {
  const upper = { bounds: rect(0, -1080, 1920, 1080), visibleBounds: rect(0, -1040, 1920, 1040) };
  assert.deepEqual(trayPanelPosition(icon(1864, -1072), [primary, upper]), { x: 1888 - trayPanelSize.width, y: -1040 });
});

test("a side taskbar stays outside the popup", () => {
  const leftBar = { ...primary, visibleBounds: rect(48, 0, 1872, 1080) };
  assert.deepEqual(trayPanelPosition(icon(8, 500), [leftBar]), { x: 48, y: 492 - trayPanelSize.height });
});

test("an unknown icon position or a removed display uses native placement", () => {
  assert.equal(trayPanelPosition(null, [primary]), undefined);
  assert.equal(trayPanelPosition(icon(-40, 1048), [primary]), undefined);
});
