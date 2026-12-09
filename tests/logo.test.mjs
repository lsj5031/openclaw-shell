import assert from "node:assert/strict";
import test from "node:test";

import { LOGO_BOX, LOGO_OUTLINE } from "../lib/ui/logo.ts";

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
