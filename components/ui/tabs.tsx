// Tabs: a pill track or underlined strip of tabs, its traveling indicator, panels and the
// `TabTitle` a tab's label is drawn with.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import type { JSX, StyleProp, ViewStyle } from "nsh";
import { computed, context, signal, split, Text, View } from "nsh";
import {
  Tab as BaseTab,
  Tabs as BaseTabs,
  type TabProps as BaseTabProps,
  type TabsProps as BaseTabsProps,
} from "nsh/base";

import {
  CAPSULE_RADIUS,
  colors,
  control,
  controlHeight,
  feedback,
  follow,
  font,
  motion,
  rounded,
  shape,
  stroke,
  surface,
  terminal,
} from "../../lib/ui/theme";
import { disabledStyle } from "../../lib/ui/feedback";
import { selectionHaptic } from "../../lib/ui/haptics";
import { Icon, type IconSource } from "../../lib/ui/icons";
import { motionClass } from "../../lib/ui/motion";
import { controlSize } from "../../lib/ui/sizes";
import type { ChangeDetails } from "../../lib/ui/state";
import { hostBackdrop } from "../../lib/ui/surface";
import {
  inkClass,
  joinClass,
  type Live,
  lookClasses,
  partTestID,
  pointer,
  read,
  tintClass,
} from "../../lib/ui/utils";

/** Pill track (`default`) or underlined (`line`) tab list. */
export type TabsListVariant = "default" | "line";

/** A tab strip's size: the theme's small control height for `sm`, `controlSize.tabs` by default. */
export type TabsSize = "sm" | "default";

/**
 * Composition root: the selected tab value, then lists and panels. `nsh/base`
 * has no value-holding root — the list is {@link TabsList}.
 */
export type TabsProps = {
  /** The selected tab (controlled). Leave it out and the root keeps the state. */
  value?: string;
  /** The tab selected at first, while `value` is not set. */
  defaultValue?: string;
  /** The user selected a tab: its `value`. The root sets it when `value` is not set.
   * `details.reason` is `"item-press"` when a tab was pressed. */
  onValueChange?: (value: string, details: ChangeDetails) => void;
  /** The direction the list runs: `horizontal` or `vertical`.
   * @default "horizontal"
   */
  orientation?: "horizontal" | "vertical";
  children?: JSX.Element;
  /** Tailwind classes on the root, after its direction. */
  class?: string | null;
  /** Tailwind classes toggled on the root. They pass through with the other view props. */
  classList?: Record<string, boolean | null | undefined>;
  style?: StyleProp<ViewStyle>;
};

/** `nsh/base`'s Tabs (the tablist). Base props pass through. */
export type TabsListProps = BaseTabsProps & {
  variant?: TabsListVariant;
  /**
   * Height of the `default` track: `default` is `controlSize.tabs`, `sm` the theme's small control
   * height with a smaller label. The `line` variant ignores it.
   * @default "default"
   */
  size?: TabsSize;
  /** Span the row, the tabs sharing its width (a touch screen always does). */
  fill?: Live<boolean>;
  /** Tailwind classes on the hairline under a `line` list, after its look's. */
  ruleClass?: string | null;
};

/** A tab in the list. String children become the label. */
export type TabsTriggerProps = Omit<BaseTabProps, "selected" | "children"> & {
  value: string;
  /** A count drawn in a capsule after the label. */
  count?: number;
  /** Tailwind classes on the count capsule, after its look's (a string label's). */
  countClass?: string | null;
  children?: string | JSX.Element;
};

/** Panel for one `value`. Hidden while another value is selected. */
export type TabsContentProps = {
  value: string;
  children?: JSX.Element;
  /** Tailwind classes on the panel, after its visibility. */
  class?: string | null;
  /** Tailwind classes toggled on the panel. */
  classList?: Record<string, boolean | null | undefined>;
  style?: StyleProp<ViewStyle>;
};

/** Composition root: selected value, then list and content. */
export function Tabs(props: TabsProps) {
  const [, rest] = split(props, [
    "value",
    "defaultValue",
    "onValueChange",
    "orientation",
    "children",
    "class",
    "classList",
    "style",
  ]);
  const uncontrolled = signal(props.value ?? props.defaultValue ?? "");
  const value = () => (props.value != null ? props.value : uncontrolled());
  const orientation = () => props.orientation ?? "horizontal";

  return (
    <TabsContext.Provider
      value={{
        value,
        orientation,
        change: (next, details) => {
          if (props.value == null) uncontrolled.set(next);
          props.onValueChange?.(next, details);
        },
      }}
    >
      <View
        {...rest}
        class={joinClass(undefined, props.class)}
        classList={props.classList}
        style={[
          {
            // The list, then the panel, a gap apart — a row of the two when the list is vertical.
            flexDirection: orientation() === "vertical" ? "row" : "column",
            alignItems: "stretch",
            gap: 8,
          },
          props.style ?? null,
        ]}
      >
        {props.children}
      </View>
    </TabsContext.Provider>
  );
}

/** The tab list: a pill track or an underline, with the traveling indicator. */
export function TabsList(props: TabsListProps) {
  const ctx = useTabs();
  const [, rest] = split(props, [
    "variant",
    "size",
    "fill",
    "class",
    "classList",
    "style",
    "indicatorClass",
    "indicatorStyle",
    "ruleClass",
    "children",
  ]);
  const variant = () => props.variant ?? "default";
  // An underlined strip has one size.
  const size = (): TabsSize => (variant() === "line" ? "default" : (props.size ?? "default"));
  const orientation = (): "horizontal" | "vertical" => ctx?.orientation() ?? "horizontal";
  const look = computed(() => listLook(variant(), size(), () => !!props.fill, orientation));
  // The underline's hairline is a view of its own: its own class and style, read where it is drawn.
  const underline = computed(() => underlineTabsLook({ orientation }));

  const list = (
    <ListVariantContext.Provider value={variant}>
      <SizeContext.Provider value={size}>
        <FillContext.Provider value={() => !!props.fill}>
          <BaseTabs
            {...rest}
            orientation={props.orientation ?? orientation()}
            testID={props.testID}
            class={joinClass(look().class, props.class)}
            classList={props.classList}
            indicatorClass={joinClass(look().indicatorClass, props.indicatorClass)}
            indicatorStyle={[look().indicatorStyle, props.indicatorStyle ?? null]}
            style={[look().style, props.style ?? null]}
          >
            {props.children}
          </BaseTabs>
        </FillContext.Provider>
      </SizeContext.Provider>
    </ListVariantContext.Provider>
  );

  // The rule is drawn beside the list only while the variant is `line`, and which variant that
  // is stays a question of the moment: `If` asks it again when the list's variant changes, so a
  // list that switches to `line` after mount gets its rule, and one that switches away loses it.
  return (
    <If when={variant() === "line"} else={list}>
      <View style={{ alignSelf: "stretch" }}>
        <View
          testID={partTestID(props.testID, "rule")}
          class={joinClass(underline().ruleClass, props.ruleClass)}
          style={underline().ruleStyle}
        />
        {list}
      </View>
    </If>
  );
}

/** A tab in the list. Selection follows the root {@link Tabs} value. */
export function TabsTrigger(props: TabsTriggerProps) {
  const ctx = useTabs();
  const variant = ListVariantContext();
  const size = SizeContext();
  const fill = FillContext();
  // One read, here in the component body: the label is the drawn tab's child.
  const kids = props.children;
  const [, rest] = split(props, [
    "value",
    "count",
    "countClass",
    "children",
    "class",
    "classList",
    "style",
    "hoverStyle",
    "activeStyle",
    "focusVisibleStyle",
    "disabledStyle",
    "selectedStyle",
    "hitSlop",
    "onPress",
  ]);
  const orientation = (): "horizontal" | "vertical" => ctx?.orientation() ?? "horizontal";
  const look = computed(() => listLook(variant(), size(), fill, orientation));
  const selected = () => (ctx ? ctx.value() === props.value : false);
  const tab = computed(() =>
    look().tab({
      selected: () => selected(),
      disabled: () => !!props.disabled,
    }),
  );

  const drawn = (
    <BaseTab
      {...rest}
      selected={selected()}
      onPress={() => {
        // A press on the already selected tab is not a change: it does not tick.
        if (!props.disabled && !selected()) selectionHaptic();
        ctx?.change(props.value, { reason: "item-press" });
        props.onPress?.();
      }}
      class={joinClass(tab().class, props.class)}
      classList={props.classList}
      style={[tab().style, props.style ?? null]}
      hoverStyle={[tab().hoverStyle ?? null, props.hoverStyle ?? null]}
      activeStyle={[tab().activeStyle ?? null, props.activeStyle ?? null]}
      focusVisibleStyle={[tab().focusVisibleStyle, props.focusVisibleStyle ?? null]}
      // The tab's own disabled and selected looks are classes (over the app's `class` above); the
      // app's `*Style` props are the app's, and still win over them.
      disabledStyle={props.disabledStyle}
      selectedStyle={props.selectedStyle}
      hitSlop={props.hitSlop ?? tab().hitSlop}
    >
      {typeof kids === "string" ? (
        <TabTitle
          name={kids}
          count={props.count}
          countClass={props.countClass}
          selected={selected()}
        />
      ) : (
        kids
      )}
    </BaseTab>
  );

  return drawn;
}

/** Content for one value. Hidden, not unmounted, while another value is selected. */
export function TabsContent(props: TabsContentProps) {
  const ctx = useTabs();
  const [, rest] = split(props, ["value", "children", "class", "classList", "style"]);
  const shown = () => (ctx ? ctx.value() === props.value : false);
  return (
    <View
      {...rest}
      class={joinClass(undefined, props.class)}
      classList={props.classList}
      style={[{ display: shown() ? "flex" : "none" }, props.style ?? null]}
    >
      {props.children}
    </View>
  );
}

/** A tab title's icon: 14 points square. */
const TAB_ICON = 14;

/** The room a tab title's icon takes: the icon and the gap after it. */
export const TAB_ICON_ROOM = TAB_ICON + 6;

/**
 * A tab's label (and icon, and a count in a capsule): the icon's two tints
 * crossing over as the indicator arrives (`motion.default`). Its ink is the
 * tab's (`TabsTrigger` puts the resting and `selected:` ink on the tab as
 * classes), inherited here, so an app's `class` on the tab restyles the label;
 * the count capsule keeps the quieter ink as its own class. It keeps its
 * natural width (never truncated) and reports it without the icon (`onWidth`):
 * the same whether the icon shows or not, so a row deciding on its icons by it
 * never flips back. `underline`: a terminal marks the selected tab of an
 * underlined strip by underlining its label, where the strip's indicator,
 * thinner than a Cell, does not show.
 */
export function TabTitle(props: {
  name: string;
  selected: boolean;
  count?: number;
  /** The icon before the name, in the muted color: a lucide `IconNode`, or an image source, such as
   * a set's SVG `data:` URI. */
  icon?: IconSource;
  underline?: boolean;
  onWidth?: (bare: number) => void;
  /** Tailwind classes on the label row, after its look's. */
  class?: string;
  /** Tailwind classes toggled on the label row. */
  classList?: Record<string, boolean | null | undefined>;
  /** Tailwind classes on the count capsule, after its look's. */
  countClass?: string | null;
  /** Over the label row. */
  style?: StyleProp<ViewStyle>;
}) {
  const on = follow(() => (props.selected ? 1 : 0), motion.default);
  const size = SizeContext();
  // An underlined strip's label takes the accent, a filled one the page's ink.
  const listVariant = ListVariantContext();
  const chosenInk = () =>
    listVariant() === "line" || props.underline ? colors.brand : colors.foreground;
  const away = on.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  // The count's capsule: its fill, edge, corner and ink as classes (an app restyles them with
  // `countClass`), its size and the row's layout as style. Read here, where it is drawn.
  const countLook = () => {
    const face: ViewStyle = {
      ...rounded(shape.control),
      backgroundColor: surface("inset").style.backgroundColor,
      borderWidth: stroke.control,
      borderColor: colors.line,
    };
    return {
      get class(): string {
        return joinClass(
          [lookClasses(face).class, inkClass(colors.mutedForeground)].filter(Boolean).join(" "),
          props.countClass,
        );
      },
      get style(): ViewStyle {
        return {
          minWidth: 18,
          height: 16,
          paddingHorizontal: 5,
          alignItems: "center",
          justifyContent: "center",
          ...lookClasses(face).rest,
        };
      },
    };
  };
  return (
    <View
      class={props.class}
      classList={props.classList}
      onLayout={({ bounds }) =>
        props.onWidth?.(bounds.size.width - (props.icon ? TAB_ICON_ROOM : 0))
      }
      style={[
        { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 },
        props.style ?? null,
      ]}
    >
      <If when={props.icon}>
        <View style={{ width: TAB_ICON, height: TAB_ICON }}>
          <View style={{ position: "absolute", opacity: away }}>
            <Icon
              icon={props.icon!}
              size={TAB_ICON}
              tint={colors.mutedForeground}
              class={tintClass(props.class)}
            />
          </View>
          <View style={{ position: "absolute", opacity: on }}>
            <Icon
              icon={props.icon!}
              size={TAB_ICON}
              tint={chosenInk()}
              class={tintClass(props.class)}
            />
          </View>
        </View>
      </If>
      <Text
        // The ink is the tab's, as a class: this text sets none, so it inherits the tab's and an
        // app's `class` on the tab reaches it. Its own `transition-colors` eases that inherited
        // ink between the resting and the chosen one (the tab's transition does not reach a text).
        class={motionClass("colors")}
        // The tab strip is a fixed height: the text follows the system size, but only so far.
        maxFontSizeMultiplier={1.2}
        style={{
          numberOfLines: 1,
          // No type role has this size: a tab's label is 13 in both tiers (`label` is 14 / 15), 12 on
          // a small strip.
          fontSize: size() === "sm" ? 12 : 13,
          // A theme may set the selected label heavier (iOS's semibold segment title).
          fontWeight: (props.selected && control("tabs").selectedWeight) || font.weight("label"),
          textDecorationLine: terminal && props.underline && props.selected ? "underline" : "none",
        }}
      >
        {props.name}
      </Text>
      <If when={props.count !== undefined}>
        <View class={countLook().class} style={countLook().style}>
          <Text
            maxFontSizeMultiplier={1.2}
            style={{
              // No type role has this size: a tab's count is 10.
              fontSize: 10,
              fontWeight: font.weight("title"),
              fontVariant: ["tabular-nums"],
            }}
          >
            {props.count}
          </Text>
        </View>
      </If>
    </View>
  );
}

// Private looks

/** The state of one tab, read where the look is applied. */
interface TabState {
  selected: Live<boolean | undefined>;
  disabled?: Live<boolean | undefined>;
}

/** The props a tab's look gives it. */
interface TabLook {
  /** The tab's paint (its corner, its edge, its resting and `selected:` ink) as classes. */
  readonly class: string;
  readonly style: ViewStyle;
  readonly hoverStyle: ViewStyle | undefined;
  readonly activeStyle?: ViewStyle;
  readonly focusVisibleStyle: ViewStyle;
  readonly hitSlop?: { top: number; bottom: number };
}

/** Options of `tabsLook`. */
interface TabsLookOptions {
  /**
   * `default`: `controlSize.tabs` (the theme's medium control height); `sm`: `controlHeight.sm`.
   * Read where it is drawn.
   */
  size?: Live<TabsSize>;
  /** Span the strip, the tabs sharing its width (always on a touch screen). */
  fill?: Live<boolean>;
  /** The direction the tabs run: a row (`horizontal`, the default) or a column (`vertical`),
   * where the plate spans the selected tab's width. Read where it is drawn. */
  orientation?: Live<"horizontal" | "vertical">;
}

/**
 * A tab strip's look: a sunken track with a plate for the selected tab, and the tab's own box as
 * that plate — the pointer's hover lands exactly where the mark does. A `default` track is
 * `controlSize.tabs` high, its corners concentric with the mark; `sm` is `controlHeight.sm` high
 * with a smaller label. The track is as wide as its tabs with a pointer (`fill` spans the row, as
 * a touch screen always does). A `vertical` strip lays the tabs in a column and the plate across
 * the selected tab. The track's and the plate's paint are classes (the app's `class` and
 * `indicatorClass` come after them); where the plate sits and its exact blur stay style.
 * `tab(state)`: a tab's props (its paint as classes, hover on the others, the focus ring, dimmed
 * while disabled). Pair each tab with a `TabTitle`.
 */
function tabsLook(o?: TabsLookOptions) {
  const small = () => read(o?.size) === "sm";
  const spread = () => !pointer || !!read(o?.fill);
  const vertical = () => read(o?.orientation) === "vertical";
  // The track's padding, and the room the plate keeps inside it: the same step, so a tab's own
  // box is the plate's box — the one the pointer's hover paints.
  const inset = () => (small() ? 2 : 3);
  // The track's corner, and the plate's one step inside it — concentric: `tabs.track.corner`
  // (`full` snaps to half the strip's height), with the curve the theme states for corners.
  const height = () => (small() ? controlHeight.sm : controlSize.tabs);
  const pill = () => control("tabs").track.corner === CAPSULE_RADIUS;
  const plateHeight = () => height() - inset() * 2;
  const radius = () => {
    const c = control("tabs").track.corner;
    return c === CAPSULE_RADIUS ? height() / 2 : c;
  };
  const corners = (step = 0) => rounded(radius(), step);
  const plate = () => surface("plate").style;
  const plateBorderWidth = () => {
    const edge = plate().borderColor;
    return edge === undefined || edge === "transparent" ? 0 : stroke.control;
  };
  // The track's paint: the theme's corner, face and edge, as the class an app's `class` restyles.
  const trackFace = (): ViewStyle => ({ ...corners(), ...control("tabs").track.style });
  // The plate's paint, as the class an app's `indicatorClass` restyles. The indicator is the base's
  // own view, with no room for the exact blur's layer, so its blur is a style.
  const plateFace = (): ViewStyle => ({
    ...corners(inset()),
    borderWidth: plateBorderWidth(),
    borderColor: "transparent",
    ...plate(),
  });
  return {
    get class(): string {
      return lookClasses(trackFace()).class;
    },
    get style(): ViewStyle {
      const column = vertical();
      return {
        // A column is as tall as its tabs; a row is one control high.
        ...(column ? {} : { height: height() }),
        flexDirection: column ? "column" : "row",
        alignSelf: spread() ? "stretch" : "flex-start",
        gap: 2,
        padding: inset(),
        ...lookClasses(trackFace()).rest,
      };
    },
    get indicatorClass(): string {
      return lookClasses(plateFace()).class;
    },
    get indicatorStyle(): ViewStyle {
      // Across the list the plate fills the track: the top and bottom in a row, the start and end
      // in a column, a step in either way.
      return {
        ...(vertical() ? { start: inset(), end: inset() } : { top: inset(), bottom: inset() }),
        ...lookClasses(plateFace()).rest,
        ...hostBackdrop(surface("plate")),
      };
    },
    tab(state: TabState): TabLook {
      // The tab's box: its corner and its (transparent) edge, and the ink of the label it holds —
      // the resting one and the `selected:` one, so an app's `class` on the tab restyles the label.
      const face = (): ViewStyle => ({
        ...corners(inset()),
        borderWidth: plateBorderWidth(),
        borderColor: "transparent",
      });
      return {
        get class(): string {
          return [
            lookClasses(face()).class,
            inkClass(colors.mutedForeground),
            inkClass(colors.foreground, "selected"),
            lookClasses(hoverOf(state), "hover").class,
            lookClasses(disabledStyle(), "disabled").class,
          ]
            .filter(Boolean)
            .join(" ");
        },
        get style(): ViewStyle {
          return {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: vertical() ? "flex-start" : "center",
            gap: 5,
            // A column's tabs keep the control's height and span its width; a row's share its width.
            ...(vertical()
              ? { alignSelf: "stretch", flexShrink: 0, height: height(), paddingHorizontal: 8 }
              : {
                  ...(spread() ? { flex: 1 } : { flexShrink: 0 }),
                  // Concentric with a capsule track: a segment's plate is never narrower than it is
                  // tall, so a short label ("10", "1") stays a round or horizontal capsule instead
                  // of standing on end against the track's semicircle.
                  ...(pill() ? { minWidth: plateHeight() } : {}),
                  paddingHorizontal: pill() ? (small() ? 10 : 12) : spread() ? 8 : 10,
                }),
            ...lookClasses(face()).rest,
          };
        },
        get hitSlop() {
          if (vertical()) return undefined;
          const slop = feedback.touchSlop(height());
          return slop === undefined ? undefined : { top: slop, bottom: slop };
        },
        get hoverStyle() {
          return lookClasses(hoverOf(state)).rest;
        },
        get focusVisibleStyle() {
          return feedback.focusRing();
        },
      };
    },
  };
}

/**
 * An underlined tab strip's look: tabs as wide as their labels
 * (`controlSize.tabs` high), a 2-point accent line (`indicatorClass`, its place in
 * `indicatorStyle`) at the strip's bottom that travels and stretches to the selected tab, over a
 * hairline (`rule`, a view under the strip: outside a scroll view holding it, so its clipping
 * never cuts the line). A `vertical` strip stacks its tabs and puts the line and the hairline at
 * the start. The line, the hairline and the tabs' paint are classes (the app's `class`,
 * `indicatorClass` and `ruleClass` come after them). `tab(state)`: a tab's props (its paint as
 * classes, hover on
 * the others, a press that dims, the focus ring, dimmed while disabled).
 */
function underlineTabsLook(o?: { orientation?: Live<"horizontal" | "vertical"> }) {
  const vertical = () => read(o?.orientation) === "vertical";
  // The accent line, and the hairline under the strip.
  const line = (): ViewStyle => ({ borderRadius: TAB_LINE / 2, backgroundColor: colors.brand });
  const rule = (): ViewStyle => ({ backgroundColor: colors.line });
  return {
    /** An underlined list has no track of its own: the app's `class` stands alone on it. */
    get class(): string {
      return "";
    },
    get style(): ViewStyle {
      return vertical()
        ? { flexDirection: "column", alignItems: "flex-start", gap: 2, paddingStart: 3 }
        : { flexDirection: "row", gap: 2, paddingTop: 3 };
    },
    get indicatorClass(): string {
      return lookClasses(line()).class;
    },
    get indicatorStyle(): ViewStyle {
      return vertical()
        ? { start: 0, width: TAB_LINE, ...lookClasses(line()).rest }
        : { bottom: 0, height: TAB_LINE, ...lookClasses(line()).rest };
    },
    get ruleClass(): string {
      return lookClasses(rule()).class;
    },
    get ruleStyle(): ViewStyle {
      return vertical()
        ? {
            pointerEvents: "none",
            position: "absolute",
            top: 0,
            bottom: 0,
            start: 0,
            width: stroke.hairline,
          }
        : {
            pointerEvents: "none",
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: stroke.hairline,
          };
    },
    tab(state: TabState): TabLook {
      // The tab's box: its corner and its (transparent) edge, and the label's ink — the resting one
      // and the `selected:` accent, so an app's `class` on the tab restyles the label.
      const face = (): ViewStyle => ({
        ...rounded(shape.control),
        borderWidth: stroke.control,
        borderColor: "transparent",
      });
      return {
        get class(): string {
          return [
            lookClasses(face()).class,
            inkClass(colors.mutedForeground),
            inkClass(colors.brand, "selected"),
            lookClasses(hoverOf(state), "hover").class,
            lookClasses(pressed(), "active").class,
            lookClasses(disabledStyle(), "disabled").class,
          ]
            .filter(Boolean)
            .join(" ");
        },
        get style(): ViewStyle {
          return {
            height: controlSize.tabs,
            paddingHorizontal: TAB_PAD,
            // The hairline sits past the tab: below it in a row, at its start in a column.
            ...(vertical() ? { marginStart: 4 } : { marginBottom: 4 }),
            justifyContent: "center",
            ...lookClasses(face()).rest,
          };
        },
        get hoverStyle() {
          return lookClasses(hoverOf(state)).rest;
        },
        get activeStyle(): ViewStyle | undefined {
          return lookClasses(pressed()).rest;
        },
        get focusVisibleStyle() {
          return feedback.focusRing();
        },
      };
    },
  };
}

// Private helpers

/** A pressed underlined tab dims. */
const pressed = (): ViewStyle => ({ opacity: feedback.passive.pressedOpacity });

/** Under the pointer, a tab that is neither selected nor disabled. */
const hoverOf = (state: TabState) =>
  read(state.selected) || read(state.disabled) ? undefined : feedback.hoverStyle();

/** The pad at an underlined tab's sides. */
const TAB_PAD = 8;

/** The line an underlined strip draws: 2 points, the accent, along the whole tab. */
const TAB_LINE = 2;

function listLook(
  variant: TabsListVariant,
  size: TabsSize,
  fill: Live<boolean> | undefined,
  orientation: Live<"horizontal" | "vertical">,
) {
  return variant === "line"
    ? underlineTabsLook({ orientation })
    : tabsLook({ size, fill, orientation });
}

type TabsContextValue = {
  value: () => string;
  change: (value: string, details: ChangeDetails) => void;
  orientation: () => "horizontal" | "vertical";
};

const TabsContext = context<TabsContextValue | null>(null);
const ListVariantContext = context<() => TabsListVariant>(() => "default");
const SizeContext = context<() => TabsSize>(() => "default");
const FillContext = context<() => boolean>(() => false);

function useTabs() {
  return TabsContext();
}
