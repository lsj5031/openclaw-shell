// A switch: the look (`switchLook`) and the `Switch` that wears it.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import type { JSX, ViewStyle } from "nsh";
import { platform, reduceMotion, signal, split } from "nsh";
import { Switch as BaseSwitch, type SwitchProps as BaseSwitchProps } from "nsh/base";

import {
  alpha,
  colors,
  control,
  feedback,
  hitTarget,
  motion,
  surface,
  surfaceShadow,
  terminal,
  TERMINAL_COLUMN,
  TERMINAL_ROW,
  stroke,
} from "../../lib/ui/theme";
import { choiceInvalidFocus } from "../../lib/ui/choice";
import { disabledFade } from "../../lib/ui/feedback";
import { joinFieldState, useFieldControl } from "../../lib/ui/field-state";
import { selectionHaptic } from "../../lib/ui/haptics";
import { cssMotion } from "../../lib/ui/motion";
import { baseChange, type ChangeDetails } from "../../lib/ui/state";
import { AsText, inkClass, joinClass, lookClasses, read, type Live } from "../../lib/ui/utils";

/**
 * A switch's size: `default` draws the theme's standard knob and track, `sm` draws the compact
 * ones in `switch.small.*` (desktop vs touch scales come from the active input `tier`).
 */
export type SwitchSize = "sm" | "default";

/**
 * `nsh/base`'s Switch in the look of `switchLook`. Every base prop passes through; `trackClass`,
 * `trackStyle` and `thumbStyle` go over the look's. A string child is the label.
 */
export type SwitchProps = Omit<BaseSwitchProps, "children" | "onChange"> & {
  /** The id a `Label htmlFor` or a `FieldLabel` uses to activate this switch. */
  id?: string;
  /** Compact (`sm`) or standard (`default`) geometry across both pointer and touch tiers.
   * @default "default"
   */
  size?: SwitchSize;
  /** A string is the label; anything else is drawn as given. */
  children?: string | JSX.Element;
  /**
   * Runs when the switch wants to change: a press, a form reset or a controller. `details.reason`
   * is `"press"` for the label's own press, and `"none"` when only `nsh/base` reported it.
   */
  onCheckedChange?: (checked: boolean, details: ChangeDetails) => void;
  /** Rejected by the app, or by a wrapping `Field`: the track's edge and focus ring take the danger tone.
   * @default false
   */
  invalid?: boolean;
};

/**
 * A switch. Alone (no children) it takes `switchHitSlop`, so a finger gets 44 points; with
 * children it is a row with its label, and the row is the target. The children are read where the
 * switch is drawn, so a label that arrives or leaves after mount moves the switch between the two.
 */
export function Switch(props: SwitchProps) {
  const [, rest] = split(props, [
    "id",
    "class",
    "size",
    "invalid",
    "checked",
    "children",
    "trackClass",
    "trackStyle",
    "thumbClass",
    "thumbStyle",
    "hitSlop",
    "focusVisibleStyle",
    "disabledStyle",
    "accessibilityLabel",
  ]);
  const size = () => props.size ?? "default";
  const field = joinFieldState({
    invalid: () => !!props.invalid,
    disabled: () => !!props.disabled,
  });
  // The shell owns the value as well, so an uncontrolled `<Switch />` flips like a controlled one.
  const own = signal(false);
  const checked = () => props.checked ?? own();
  const report = (next: boolean, details: ChangeDetails) => {
    if (!field.disabled() && checked() !== next) selectionHaptic();
    if (props.checked == null) own.set(next);
    props.onCheckedChange?.(next, details);
  };
  const change: NonNullable<BaseSwitchProps["onChange"]> = (event) => {
    report(event.checked, baseChange());
  };
  const control = useFieldControl(props, {
    press: () => {
      if (field.disabled()) return;
      report(!checked(), { reason: "press" });
    },
  });
  const look = switchLook(checked, {
    size: () => props.size,
    disabled: field.disabled,
    disabledSurface: props.disabledStyle == null,
    invalid: field.invalid,
  });
  return (
    <>
      {(() => {
        // Read once, here where the switch and its label are drawn (`button.tsx` reads in the same
        // shape): the read is what the row below is built from, so a label added or dropped after
        // mount rebuilds it — the hit slop and the ring follow, instead of being fixed at mount.
        const kids = props.children;
        const alone = kids == null;
        const ring = () =>
          choiceInvalidFocus(
            field.invalid(),
            alone ? switchFocusStyle(size()) : feedback.focusRing(),
          );
        return (
          <BaseSwitch
            {...rest}
            // The switch is the knob's `group`: the pointer over the label grows it as over the track.
            class={joinClass(
              [
                "group",
                inkClass(colors.foreground),
                lookClasses(ring(), "focus-visible").class,
                lookClasses(look.disabledStyle, "disabled").class,
              ]
                .filter(Boolean)
                .join(" "),
              props.class,
            )}
            checked={checked()}
            onChange={change}
            disabled={field.disabled()}
            accessibilityLabel={control.label()}
            accessibilityDescribedBy={control.describedBy()}
            hitSlop={props.hitSlop ?? (alone ? switchHitSlop(size()) : undefined)}
            focusVisibleStyle={[lookClasses(ring()).rest, props.focusVisibleStyle ?? null]}
            disabledStyle={props.disabledStyle ?? null}
            trackClass={joinClass(look.trackClass, props.trackClass)}
            trackStyle={[look.trackStyle, props.trackStyle ?? null]}
            thumbClass={joinClass(look.thumbClass, props.thumbClass)}
            thumbStyle={[look.thumbStyle, props.thumbStyle ?? null]}
          >
            {alone ? null : <AsText>{kids}</AsText>}
          </BaseSwitch>
        );
      })()}
    </>
  );
}

/** A switch's track and knob, in points. */
interface SwitchGeometry {
  /** The track's outer width. */
  width: number;
  /** The track's outer height. */
  height: number;
  /** The track's border, on every side. */
  border: number;
  /** The track's padding, between its border and the knob, on every side. */
  inset: number;
  /** The knob's diameter (or width when oval). */
  knob: number;
  /** The knob's height when oval (defaults to `knob` for a circular knob). */
  knobHeight?: number;
}

/** Distance from the track's inner border edge to the knob's leading and top edges. */
const knobOffset = (g: SwitchGeometry, border: number = g.border): number =>
  (g.height - (g.knobHeight ?? g.knob)) / 2 - border;

/**
 * How far the knob travels from off to on. Off, it rests at the start of the
 * track's content box, `border + inset` from the leading edge; on, it must
 * end the same `border + inset` from the trailing edge. So it travels the
 * width less the knob and that gap at both ends.
 */
const knobTravel = (g: SwitchGeometry): number => g.width - 2 * (g.border + g.inset) - g.knob;

/**
 * How far presses count past a switch whose track makes up its height, so a
 * finger gets `size.hit` points on each axis without the track looking
 * bigger.
 */
function switchSlop(
  g: SwitchGeometry,
  hit: number,
): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  const v = Math.max(0, (hit - g.height) / 2);
  const h = Math.max(0, (hit - g.width) / 2);
  return { top: v, bottom: v, left: h, right: h };
}

/** Options accepted by {@link switchLook}. */
interface SwitchLookOptions {
  /** Switch size (`default` or `sm`, reactive or static). */
  size?: Live<SwitchSize | undefined>;
  /** Whether the switch is disabled (either a boolean or reactive getter). */
  disabled?: Live<boolean>;
  /**
   * Whether the theme's disabled surface (`feedback.disabled`) replaces the track and knob when
   * disabled. Defaults to true; set false when an enclosing row (such as `listRow`) already dims the
   * whole row.
   */
  disabledSurface?: boolean;
  /** Rejected by the app: the track's edge takes the danger tone. */
  invalid?: Live<boolean>;
}

/** The props `switchLook` gives a `Switch`. */
interface SwitchLook {
  /** Mirrors the track right to left, so the knob rests at the start there. */
  readonly trackClass: string;
  readonly trackStyle: ViewStyle;
  readonly thumbClass: string;
  readonly thumbStyle: ViewStyle;
  /** Root disabled opacity when the theme dims rather than replacing the disabled surface
   * (`feedback.disabled`). */
  readonly disabledStyle: ViewStyle;
}

/** A switch's geometry with every number its states need, resolved for this tier. */
interface ResolvedSwitchGeometry extends SwitchGeometry {
  /** The knob's height, where a theme states one apart from its width. */
  readonly knobHeight: number;
  readonly onBorder: number;
  readonly onKnobWidth: number;
  readonly onKnobHeight: number;
  readonly knobPressedWidth: number;
  readonly knobPressedHeight: number;
  readonly knobHoverWidth: number;
  readonly knobHoverHeight: number;
  /** The knob's opacity while held (1: it stays opaque). */
  readonly knobPressedOpacity: number;
}

/**
 * The track and knob of a size: the theme's `switch` recipe at this tier, or the terminal's own —
 * a shell's switch is its grid's, whatever the theme says. A small switch scales the knob's press
 * by the knob's own shrink, so a theme whose small knob is its knob keeps its feedback.
 */
function geometry(size: SwitchSize): ResolvedSwitchGeometry {
  if (terminal) return terminalGeometry();
  const look = control("switch");
  const small = size === "sm";
  const knob = small ? look.knobSmallWidth : look.knobWidth;
  const knobHeight = small ? look.knobSmallHeight : look.knobHeight;
  const ratioW = knob / look.knobWidth;
  const ratioH = knobHeight / look.knobHeight;
  const border = look.edge.off;
  const height = small ? look.smallHeight : look.height;
  return {
    width: small ? look.smallWidth : look.width,
    height,
    border,
    inset: Math.max(0, (height - knobHeight) / 2 - border),
    knob,
    knobHeight,
    onBorder: look.edge.on,
    onKnobWidth: look.knobOnWidth * ratioW,
    onKnobHeight: look.knobOnHeight * ratioH,
    knobPressedWidth: look.knobPressedWidth * ratioW,
    knobPressedHeight: look.knobPressedHeight * ratioH,
    knobHoverWidth: look.knobHoverWidth * ratioW,
    knobHoverHeight: look.knobHoverHeight * ratioH,
    knobPressedOpacity: look.knobPressedOpacity,
  };
}

/**
 * A switch's knob: the `switch` recipe's knob style, the theme stating an open switch's background,
 * edge and gradient in its own words (a field it leaves out keeps the unchecked knob's).
 */
function knobLook(on: boolean): ViewStyle {
  const look = control("switch");
  const face = look.knobFace(on);
  const style = look.knobStyle(on);
  if (face?.kind !== "surface") return style;
  // A knob that wears a surface takes the whole of it, and a recipe without a gradient of its own
  // keeps the surface's.
  const gradient = style.backgroundImage === "none" ? face.style.backgroundImage : undefined;
  return { ...face.style, ...style, ...(gradient ? { backgroundImage: gradient } : {}) };
}

/**
 * The knob's feedback, as classes: the knob's box never takes a new size, so the open state, the
 * pointer over the switch and a press scale it about its centre — built from the geometry, so a
 * family that brings a recipe and the library's circle take the same path. A size the theme leaves
 * at rest writes no class. A held knob may also turn clear (`pressedOpacity`), the lift of a
 * Liquid Glass knob.
 * A press never moves the knob off its place: on a desktop the press's `active:` ends a frame or
 * more before the new value arrives, so a knob that reached toward the track's centre would spring
 * back before it travels — a stall. A grow about the centre leaves the travel one glide.
 */
function knobFeedbackClasses(g: ResolvedSwitchGeometry, disabled: boolean): string[] {
  /** A size as a scale of the knob's box, to four places (a whole number of points fits). */
  const of = (size: number) => Number((size / g.knob).toFixed(4));
  /** A height as a scale of the knob's box. */
  const ofH = (size: number) => Number((size / g.knobHeight).toFixed(4));
  /** Both axes together as `scale`, apart as `scale-x` and `scale-y`; none at rest. */
  const scale = (w: number, h: number): string[] =>
    of(w) === 1 && ofH(h) === 1
      ? []
      : of(w) === ofH(h)
        ? [`scale-[${of(w)}]`]
        : [`scale-x-[${of(w)}]`, `scale-y-[${ofH(h)}]`];
  const under = (variant: string, utilities: string[]): string[] =>
    utilities.map((utility) => `${variant}:${utility}`);
  const live = disabled
    ? []
    : [
        ...under("group-hover", scale(g.knobHoverWidth, g.knobHoverHeight)),
        ...under("active", scale(g.knobPressedWidth, g.knobPressedHeight)),
        ...(g.knobPressedOpacity === 1 ? [] : [`active:opacity-[${g.knobPressedOpacity}]`]),
      ];
  return [...under("checked", scale(g.onKnobWidth, g.onKnobHeight)), ...live];
}

/**
 * NSH Gallery's switch, as the props of `Switch`'s parts (spread them:
 * `<Switch {...switchLook(() => on())}>`): track, knob geometry, border, and
 * hover/press knob feedback come from the theme's `switch.*` slots (`geometry`). `on` is the
 * value the app owns: the knob follows it, from a press or from elsewhere.
 *
 * The knob's box stays one size; its travel and its hover/press growth are CSS classes, so a
 * timing role in the theme paces them and no layout property moves. NSH animates a
 * view's translate and scale as one transform, so one transition carries both: `motion.fast`.
 */
function switchLook(
  on: () => boolean,
  sizeOrOptions: SwitchSize | SwitchLookOptions = "default",
): SwitchLook {
  const options: SwitchLookOptions =
    typeof sizeOrOptions === "string" ? { size: sizeOrOptions } : sizeOrOptions;
  const resolveSize = (): SwitchSize => read(options.size) ?? "default";
  const isDisabled = () => !!read(options.disabled);
  const disabledSurface = options.disabledSurface ?? true;
  /** What this switch is now: its geometry, value, look and the states that carry no variant. */
  const face = () => {
    const g = geometry(resolveSize());
    const checked = on();
    const off = feedback.disabled;
    const offSurface = disabledSurface && isDisabled() && off.replaceFace;
    // A switch has no invalid variant: its edge turns while invalid, and an open one stays
    // destructive rather than taking its checked edge.
    const invalid = !!read(options.invalid) && !offSurface;
    return { g, checked, off, offSurface, invalid };
  };

  return {
    // The knob sits at the track's physical left (`left`, which keeps its
    // side) and travels right; right to left the whole track is mirrored, so
    // it rests at the start and springs toward the end in either direction.
    get trackClass(): string {
      const { g, off, offSurface, invalid } = face();
      const look = control("switch");
      const disabledEdge = off.style.borderColor;
      const classes = [
        "rtl:-scale-x-100",
        lookClasses({
          borderRadius: g.height / 2,
          backgroundColor: look.trackOffFace,
          borderWidth: g.border,
          borderColor: invalid ? colors.destructive : (look.edge.color ?? "transparent"),
        }).class,
      ];
      if (!offSurface && !invalid)
        classes.push(
          lookClasses(
            {
              backgroundColor: surface("accent").style.backgroundColor,
              borderWidth: g.onBorder,
              borderColor: surface("fill").style.borderColor,
            },
            "checked",
          ).class,
        );
      if (offSurface)
        classes.push(
          lookClasses(
            {
              backgroundColor: off.style.backgroundColor ?? colors.muted,
              borderWidth: g.border,
              borderColor: alpha(
                (typeof disabledEdge === "string" ? disabledEdge : undefined) ??
                  look.edge.color ??
                  colors.input,
                off.contentOpacity,
              ),
            },
            "disabled",
          ).class,
        );
      return classes.filter(Boolean).join(" ");
    },
    get trackStyle(): ViewStyle {
      const { g, checked, offSurface } = face();
      return {
        ...lookClasses({ width: g.width, height: g.height, padding: g.inset }).rest,
        boxShadow: offSurface ? "none" : checked ? surfaceShadow("fill") : surfaceShadow("inset"),
        transitionProperty: reduceMotion() ? "none" : "background-color, border-color, box-shadow",
        ...cssMotion(motion.fast),
      };
    },
    get thumbClass(): string {
      const { g, offSurface } = face();
      const travel = knobTravel(g);
      const classes = [
        `checked:translate-x-[${travel}px]`,
        ...knobFeedbackClasses(g, isDisabled()),
      ];
      const off = knobLook(false);
      classes.push(
        lookClasses({
          borderRadius: Math.min(g.knob, g.knobHeight) / 2,
          backgroundColor: off.backgroundColor,
          borderColor: offSurface ? "transparent" : off.borderColor,
          borderWidth: offSurface
            ? g.border
            : off.borderColor !== undefined && off.borderColor !== "transparent"
              ? stroke.control
              : 0,
        }).class,
      );
      if (!offSurface) {
        const on = knobLook(true);
        classes.push(
          lookClasses(
            {
              backgroundColor: on.backgroundColor,
              borderColor: on.borderColor,
              borderWidth:
                on.borderColor !== undefined && on.borderColor !== "transparent"
                  ? stroke.control
                  : 0,
            },
            "checked",
          ).class,
        );
      }
      if (offSurface)
        classes.push(
          lookClasses(
            { backgroundColor: feedback.disabled.ink, borderColor: "transparent" },
            "disabled",
          ).class,
        );
      return classes.filter(Boolean).join(" ");
    },
    get thumbStyle(): ViewStyle {
      const { g, checked, offSurface } = face();
      const border = offSurface ? g.border : checked ? g.onBorder : g.border;
      const pad = knobOffset(g, border);
      const knob = offSurface
        ? ({ boxShadow: "none", backgroundImage: "none" } as ViewStyle)
        : knobLook(checked);
      return {
        ...lookClasses({
          position: "absolute",
          left: pad,
          top: pad,
          width: g.knob,
          height: g.knobHeight,
        }).rest,
        backgroundImage: knob.backgroundImage,
        boxShadow: knob.boxShadow,
        transitionProperty: reduceMotion() ? "none" : "transform, opacity",
        ...cssMotion(motion.indicatorGlide.timing, motion.indicatorGlide.spring),
      };
    },
    get disabledStyle(): ViewStyle {
      return disabledFade();
    },
  };
}

/** Capsule focus ring matching the switch track (for a standalone switch). */
function switchFocusStyle(size: SwitchSize = "default"): ViewStyle {
  return { borderRadius: geometry(size).height / 2, ...feedback.focusRing() };
}

/**
 * The hit slop of a switch that stands alone (its track is all of it), so
 * a finger gets 44 points without the track looking bigger: none with a
 * pointer or in the terminal. Leave it off a switch that is a row with its
 * label: the row is the target, and a slop would reach into the rows next
 * to it, which take presses before it where they overlap.
 */
function switchHitSlop(
  size: SwitchSize = "default",
): { top: number; bottom: number; left: number; right: number } | undefined {
  const hit = Math.max(hitTarget(), platform.desktop ? 32 : 0);
  return terminal || hit <= 0 ? undefined : switchSlop(geometry(size), hit);
}

// Terminal

/** A shell's switch is the character grid's: five columns by one row, whatever the theme says. */
function terminalGeometry(): ResolvedSwitchGeometry {
  return {
    width: 5 * TERMINAL_COLUMN,
    height: TERMINAL_ROW,
    border: 1,
    inset: 0,
    knob: TERMINAL_ROW,
    knobHeight: TERMINAL_ROW,
    onBorder: 1,
    onKnobWidth: TERMINAL_ROW,
    onKnobHeight: TERMINAL_ROW,
    knobPressedWidth: TERMINAL_ROW,
    knobPressedHeight: TERMINAL_ROW,
    knobHoverWidth: TERMINAL_ROW,
    knobHoverHeight: TERMINAL_ROW,
    knobPressedOpacity: 1,
  };
}
