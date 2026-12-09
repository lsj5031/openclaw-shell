// The app's own motion helpers: an entrance on mount and a layout glide. The theme supplies the
// timing; these only decide when a view plays one.

import type { MotionName, ViewStyle } from "nsh";
import { createMotion, effect, LayoutAnimation, reduceMotion } from "nsh";

/** A view's entrance on mount: the preset's first frame is applied and it plays once. */
export function enter(preset: MotionName = "fadeInUp", delay = 0): ViewStyle {
  return createMotion({ enter: preset, delay }).style;
}

/**
 * Glide the layout when `step` changes (a sidebar opening, a panel replacing another): what moves
 * or resizes animates, what appears or disappears fades.
 */
export function animateLayoutOn(
  step: () => string | number | boolean,
  duration = 180,
): void {
  let last: string | number | boolean | null = null;
  effect(() => {
    const now = step();
    if (last !== null && now !== last && !reduceMotion()) {
      const curve = { type: "easeInEaseOut" as const };
      LayoutAnimation.configureNext({
        duration,
        update: curve,
        create: { ...curve, property: "opacity" },
        delete: { ...curve, property: "opacity" },
      });
    }
    last = now;
  });
}
