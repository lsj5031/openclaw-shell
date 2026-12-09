// A marker: one line in a conversation that is not a message — a status, a note, a row with a
// rule under it, or a label between two rules.

import type { JSX, TextProps, TextStyle, ViewProps, ViewStyle } from "nsh";
import { announce, context, effect, platform, split, Text, View } from "nsh";

import { colors, controlHeight, metrics, stroke, terminal } from "../../lib/ui/theme";
import { Icon, type IconSource } from "../../lib/ui/icons";
import { density } from "../../lib/ui/sizes";
import { AsText, joinClass, lookClasses } from "../../lib/ui/utils";

/** A marker's layout: `default`, an inline line; `border`, the same line with a rule under it
 * (a row boundary); `separator`, the label between two rules (a date, a section break). */
export type MarkerVariant = "default" | "border" | "separator";

/**
 * A marker's props. Every `nsh` view prop passes through (`role`, `onPress`), and `style` goes
 * over the look's.
 */
export type MarkerProps = ViewProps & {
  /** Default `default`. See `MarkerVariant`.
   * @default "default"
   */
  variant?: MarkerVariant;
};

/** An icon's box beside the line. `icon` is drawn in the muted ink at 16 points; anything else
 * (`children`) is drawn as given. */
export type MarkerIconProps = Omit<ViewProps, "children"> & {
  /** The icon: a lucide `IconNode` (for example `Search`), or an image source, such as a set's
   * SVG `data:` URI. */
  icon?: IconSource;
  /** Drawn instead of `icon`, as given. */
  children?: JSX.Element;
};

/** A marker's line. A string is drawn in the look's type; anything else is drawn as given. */
export type MarkerContentProps = Omit<TextProps, "children"> & {
  /** The line: a word, a sentence, a link's label. */
  children?: string | JSX.Element;
  /** The line's words, announced to screen readers as they change (default: the line is not
   * announced). Use it instead of `children` for a status: the line it starts with was there
   * already and is not announced; every change after it is.
   */
  announce?: string | (() => string);
};

/**
 * A marker, after shadcn/ui's: a status, a system note or a step of a run, as one muted line an
 * icon can lead. `variant="border"` closes the line with a hairline under it (a row boundary);
 * `variant="separator"` puts a hairline either side of it (a date, a compaction, a section).
 * Build it from `MarkerIcon` and `MarkerContent`, in either order. `MarkerContent`'s `announce`
 * is a line read out as it changes; give the marker `onPress` (with `role="button"`) for one that
 * acts, where shadcn/ui's `asChild` would take a link or a button.
 */
export function Marker(props: MarkerProps) {
  const variant = () => props.variant ?? "default";
  const interactive = () => props.onPress !== undefined;
  const [, rest] = split(props, ["variant", "children", "class", "classList", "style"]);
  const root = () => lookClasses(markerLook.root(variant()));
  const rule = () => lookClasses(markerLook.rule);
  const content = () => lookClasses(markerLook.content(variant()));
  return (
    <MarkerContext.Provider value={{ variant, interactive }}>
      <View
        {...rest}
        class={joinClass(root().class, props.class)}
        classList={props.classList}
        style={[
          root().rest,
          markerLook.root(variant()),
          interactive() ? markerLook.pressable : null,
          props.style ?? null,
        ]}
      >
        <If when={variant() === "separator"}>
          <View class={rule().class} style={rule().rest} />
        </If>
        {/* Read once, where the children go: what they build sees the marker's variant only
            inside its provider. */}
        <AsText class={content().class} style={content().rest}>
          {props.children}
        </AsText>
        <If when={variant() === "separator"}>
          <View class={rule().class} style={rule().rest} />
        </If>
      </View>
    </MarkerContext.Provider>
  );
}

/** An icon beside a marker's line. Decorative: what screen readers get is `MarkerContent`. */
export function MarkerIcon(props: MarkerIconProps) {
  const [, rest] = split(props, ["icon", "children", "class", "classList", "style"]);
  return (
    <View
      {...rest}
      class={props.class}
      classList={props.classList}
      style={[markerLook.icon, props.style ?? null]}
    >
      {props.icon ? <Icon icon={props.icon} {...markerLook.glyph} /> : props.children}
    </View>
  );
}

/** The line of a marker. */
export function MarkerContent(props: MarkerContentProps) {
  // Outside a `Marker` the line stands alone: the default layout, and no underline.
  const inherited = MarkerContext();
  const variant = (): MarkerVariant => (inherited ? inherited.variant() : "default");
  const interactive = () => (inherited ? inherited.interactive() : false);
  // The line it starts with was there already: only the changes after it are announced.
  let spoke = false;
  let last = "";
  effect(() => {
    const source = props.announce;
    if (source === undefined) return;
    const next = typeof source === "function" ? source() : source;
    if (!spoke) {
      spoke = true;
      last = next;
      return;
    }
    if (next === last) return;
    last = next;
    announce(next);
  });
  const [, rest] = split(props, ["children", "announce", "class", "classList", "style"]);
  const content = () => lookClasses(markerLook.content(variant()));
  return (
    <Text
      {...rest}
      class={joinClass(content().class, props.class)}
      classList={props.classList}
      style={[
        content().rest,
        interactive() ? { textDecorationLine: "underline" } : null,
        props.style ?? null,
      ]}
    >
      {props.announce !== undefined ? props.announce : props.children}
    </Text>
  );
}

// Private helpers & looks

/** A marker's icon box: 16 points, a step below the line's type (shadcn/ui's `size-4`). */
const iconSide = 16;

/** What a `MarkerContent` under a `Marker` wears: the layout, and whether the marker acts (its
 * line underlined, as shadcn/ui's link marker is). */
const MarkerContext = context<{
  variant: () => MarkerVariant;
  interactive: () => boolean;
} | null>(null);

/** A marker's parts as the styles they wear: spread each one onto the part that matches its name. */
interface MarkerLook {
  /** The root (`Marker`): a row of its parts, at least one line tall, as wide as its column. A
   * `border` marker keeps 8 points under the line and closes it with a hairline; a `separator`
   * one has the rule on each side of what it holds. */
  root(variant: MarkerVariant): ViewStyle;
  /** A separator's rule: a hairline that takes the room left on its side, in the border's color. */
  readonly rule: ViewStyle;
  /** The icon's box (`MarkerIcon`): a square that centers its icon, never shrunk by a tight row. */
  readonly icon: ViewStyle;
  /** The content's type (`MarkerContent`): the muted ink, the body's size. A separator's label
   * takes its own width and is centered instead of filling the row. */
  content(variant: MarkerVariant): TextStyle;
  /** A marker that acts (`onPress`): the pointer over it is a hand. */
  readonly pressable: ViewStyle;
  /** What a marker's icon is drawn with: 16 points, in the muted ink. */
  readonly glyph: { size: number; tint: string };
}

/**
 * A marker's look, after shadcn/ui's: a row 8 points apart, at least 16 points tall, in the
 * muted ink at the body's size, its icon 16 points. `border` adds 8 points under the line and a
 * hairline across it; `separator` puts a hairline either side of the label, each taking the room
 * left. The terminal keeps the line's type and draws the rules as hairlines too.
 */
const markerLook: MarkerLook = {
  root: (variant: MarkerVariant): ViewStyle => ({
    flexDirection: "row",
    alignItems: "center",
    gap: markerGap(),
    width: "100%",
    minWidth: 0,
    minHeight: markerMinHeight(),
    ...(variant === "border"
      ? {
          paddingBottom: markerBorderPad(),
          borderBottomWidth: stroke.hairline,
          borderBottomColor: colors.line,
        }
      : {}),
  }),
  get rule(): ViewStyle {
    return {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minWidth: 0,
      height: stroke.hairline,
      backgroundColor: colors.line,
    };
  },
  get icon(): ViewStyle {
    return {
      width: iconSide,
      height: iconSide,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    };
  },
  content: (variant: MarkerVariant): TextStyle => ({
    fontSize: density.body,
    color: colors.mutedForeground,
    flexShrink: variant === "separator" ? 0 : 1,
    minWidth: 0,
    ...(variant === "separator" ? { textAlign: "center" } : {}),
  }),
  get pressable(): ViewStyle {
    return { cursor: platform.desktop ? "pointer" : undefined };
  },
  get glyph() {
    return { size: iconSide, tint: colors.mutedForeground };
  },
};

// Terminal

/** The gap between a marker's parts: 8 points, half a Cell in a terminal. */
function markerGap(): number {
  return terminal ? metrics.control.gap / 2 : 8;
}

/** The room a bordered marker keeps under its line, above the rule. */
function markerBorderPad(): number {
  return terminal ? 0 : 8;
}

/** A marker's least height: the icon's side, or one row in the terminal. */
function markerMinHeight(): number {
  return terminal ? controlHeight.md : iconSide;
}
