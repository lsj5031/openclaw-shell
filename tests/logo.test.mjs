import assert from "node:assert/strict";
import test from "node:test";

import { LOGO_BOX, LOGO_CLAW, LOGO_INK, LOGO_MOUTH, LOGO_OUTLINE, LOGO_REEF } from "../lib/ui/logo.ts";

test("the Fourier elliptic-curve mark stays inside its box and closes", () => {
  assert.ok(LOGO_OUTLINE.length >= 64, "the outline should be smoothly sampled");
  for (const point of LOGO_OUTLINE) {
    assert.ok(point.x >= 0 && point.x <= LOGO_BOX, `x ${point.x} is outside the box`);
    assert.ok(point.y >= 0 && point.y <= LOGO_BOX, `y ${point.y} is outside the box`);
  }
  const first = LOGO_OUTLINE[0];
  const last = LOGO_OUTLINE[LOGO_OUTLINE.length - 1];
  assert.ok(first && last);
  assert.ok(Math.hypot(first.x - last.x, first.y - last.y) < 1.2, "the outline should close");
});

test("the claw's mouth cuts inward from the right, leaving two pincer tips", () => {
  assert.equal(LOGO_MOUTH.length, 3);
  const [top, bottom, apex] = LOGO_MOUTH;
  assert.ok(top && bottom && apex);
  assert.ok(apex.x < top.x && apex.x < bottom.x, "the mouth should open to the right");
  assert.ok(top.y < apex.y && bottom.y > apex.y, "the mouth should straddle the shell");
  const area = Math.abs((top.x * (bottom.y - apex.y) + bottom.x * (apex.y - top.y) + apex.x * (top.y - bottom.y)) / 2);
  assert.ok(area > 8, `the wedge is too small to read at ${area}`);
});

test("the mark uses OpenClaw's brand colors", () => {
  assert.equal(LOGO_CLAW, "#f5654a");
  assert.equal(LOGO_INK, "#0a0a0c");
  assert.equal(LOGO_REEF, "#00e5cc");
});
