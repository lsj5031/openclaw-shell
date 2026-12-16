// A quiet state mark (dot + word).
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import type { TextStyle, ViewProps, ViewStyle } from "nsh";
import { reduceMotion, split, Text, View } from "nsh";

import { colors, font, motion, terminal, toneColor, type Tone } from "../../lib/ui/theme";
import { cssMotion } from "../../lib/ui/motion";
import { type Live, joinClass, lookClasses, read } from "../../lib/ui/utils";

/** A state mark: its word and the dot's tone, plus every view prop. `class` restyles the word (its
 * ink and type); `dotClass` the dot. */
export type StatusProps = Omit<ViewProps, "children"> & {
  label: string;
  /** The dot's and the word's tone: the text's quiet colors by default; a function is read where they are drawn. */
  tone?: Live<Tone>;
  /** The dot's own classes, after the look's (its fill, which a `tone` sets). */
  dotClass?: string;
  /** The word's own classes, after the look's. */
  labelClass?: string;
};

/** A state in a list row or a header, quieter than a `Badge`: a round dot
 * and a word, tinted only for a tone that matters (an active window); the
 * dot's color crosses over as the state changes. The word alone in the
 * terminal. The word's ink and the dot's fill are classes, so an app's
 * `class` (or `labelClass`) restyles them. */
export function Status(props: StatusProps) {
  const [, rest] = split(props, [
    "label",
    "tone",
    "dotClass",
    "labelClass",
    "class",
    "classList",
    "style",
  ]);
  // Read where the dot and the word are drawn, so a function follows a value the app changes.
  // Only a tone that matters tints them: the neutral one stays quiet.
  const tint = (): string | undefined => {
    const tone = read(props.tone);
    return tone != null && tone !== "neutral" ? toneColor(tone) : undefined;
  };
  // The word's ink rides the row, so an app's `text-*` wins over the look's.
  const ink = () => lookClasses({ color: tint() ?? colors.mutedForeground });
  const dot = () => lookClasses(statusDot(tint()));
  return (
    <View
      {...rest}
      class={joinClass(ink().class, props.class)}
      classList={props.classList}
      style={[statusRow(), props.style ?? null]}
    >
      <If when={statusShowsDot()}>
        <View class={joinClass(dot().class, props.dotClass)} style={dot().rest} />
      </If>
      <Text class={props.labelClass} style={statusLabel(tint())}>
        {props.label}
      </Text>
    </View>
  );
}

// Private helpers & looks

/** The dot's diameter; half of it is its corner, a full circle. */
const dotSide = 7;

/** The row: a dot and its word, 6 points apart, with padding so an inset focus ring around a focusable status clears the word. */
function statusRow(): ViewStyle {
  return { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, paddingVertical: 4 };
}

/** The dot, in the tone when one matters, else the faint ink. */
function statusDot(tint: string | undefined): ViewStyle {
  return {
    width: dotSide,
    height: dotSide,
    borderRadius: dotSide / 2,
    backgroundColor: tint ?? colors.faint,
    transitionProperty: reduceMotion() ? "none" : "background-color",
    ...cssMotion(motion.state),
  };
}

/** The word: 12 points, medium when a tone tints it, else the body's weight. The ink is the row's
 * class. */
function statusLabel(tint: string | undefined): TextStyle {
  return {
    // No type role has this size: a status's 12 in both tiers.
    fontSize: 12,
    fontWeight: tint ? font.weight("label") : font.weight("body"),
    numberOfLines: 1,
  };
}

// Terminal

/** The terminal draws the word alone: no dot. */
function statusShowsDot(): boolean {
  return !terminal;
}
