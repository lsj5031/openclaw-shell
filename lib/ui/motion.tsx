// Shared motion: a control shakes when a value is rejected, and a theme's motion role becomes the
// transition a state's transform rides.

import { isTiming, type Spring, type Timing } from "./theme";
import type { MotionName, ViewStyle } from "nsh";
import { createMotion, effect, LayoutAnimation, reduceMotion, signal, untracked } from "nsh";

/**
 * A theme's motion role as a CSS transition: the two properties a `transitionProperty` needs, for
 * the feedback the CSS states own — a knob's `scale` under `hover:` and `active:` — because an
 * animated value and a CSS transition cannot both drive one view's transform.
 *
 * A spring times itself, so a spring role gives no duration; a timing role gives its own duration
 * and its curve as `cubic-bezier`. A named curve (`Easing.out(Easing.cubic)`) has no CSS spelling,
 * so it falls back to `ease-out`: every theme names a spring or a bezier.
 */
export function cssMotion(m: Spring | Timing): {
  transitionDuration?: number;
  transitionTimingFunction: ViewStyle["transitionTimingFunction"];
} {
  if (!isTiming(m)) return { transitionTimingFunction: `spring(${m.stiffness}, ${m.damping})` };
  const curve = m.timingFunction;
  return {
    transitionDuration: m.duration,
    transitionTimingFunction: Array.isArray(curve)
      ? `cubic-bezier(${curve.join(", ")})`
      : "ease-out",
  };
}

/**
 * A view's entrance on mount: the preset's first frame is applied and it plays
 * once. Call it in a component body and spread the result into that view's
 * `style`; calling it inside a binding that re-runs would replay it.
 */
export function enter(preset: MotionName = "fadeInUp", delay = 0): ViewStyle {
  return untracked(() => createMotion({ enter: preset, delay }).style);
}

/**
 * Glide the layout when `step` changes (a sidebar opening, a panel replacing
 * another): what moves or resizes animates, what appears or disappears fades.
 * A window being dragged does not call it, so resizing still follows the pointer.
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

/**
 * A shake that plays when `tick` changes to a new number (a second submit, a second wrong code).
 * The first value does not play, and a return to `undefined` does not either, so a field that
 * becomes valid stays still. `play("shake")` already does nothing when the user asks for less
 * motion.
 *
 * The shake is `nsh`'s own preset: how hard and how long a rejected field shakes is the platform's
 * feedback, not a theme's.
 *
 * It returns the style to call where the field draws it (`style={shake.style()}`): a component's
 * body runs once, so only the style an expression builds is read again when the shake starts and
 * ends. At rest it is `null`, so a quiet field has no transform at all. `playing()` says whether
 * it is under way, for a control that holds its press until the field has answered.
 */
export function createRejectShake(tick: () => number | undefined): {
  style: () => ViewStyle | null;
  playing: () => boolean;
} {
  const motion = createMotion();
  const shaking = signal(false);
  let seen: number | undefined;
  let ready = false;
  effect(() => {
    const next = tick();
    if (!ready) {
      ready = true;
      seen = next;
      return;
    }
    if (next === undefined || next === seen) {
      seen = next;
      return;
    }
    seen = next;
    if (reduceMotion()) return;
    shaking.set(true);
    void Promise.resolve(motion.play("shake")).then(() => shaking.set(false));
  });
  return {
    style: () => (shaking() ? { transform: motion.transform } : null),
    playing: () => shaking(),
  };
}
