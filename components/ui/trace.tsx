// A trace: the steps an agent took, one line each — a reasoning, a tool call, a source — and a line
// that opens onto what it did.

import type { JSX, StyleProp, TextProps, TextStyle, ViewProps, ViewStyle } from "nsh";
import { context, effect, reduceMotion, signal, split, Text, View } from "nsh";
import {
  Collapsible as BaseCollapsible,
  type CollapsibleProps as BaseCollapsibleProps,
} from "nsh/base";

import {
  colors,
  controlHeight,
  feedback,
  font,
  iconSize,
  motion,
  rounded,
  shape,
  terminal,
} from "../../lib/ui/theme";
import type { DisclosureOpenChangeReason, DisclosureProps } from "../../lib/ui/disclosure";
import { disabledStyle } from "../../lib/ui/feedback";
import { ChevronRight, Icon } from "../../lib/ui/icons";
import { cssMotion, motionClass } from "../../lib/ui/motion";
import { createOpenState, createSlot, type OpenState, type Slot } from "../../lib/ui/state";
import { AsText, joinClass, lookClasses } from "../../lib/ui/utils";
import { Spinner } from "./spinner";

/** A line's state: `running` spins its icon and pulses its title, `pending` is dimmed, `error` takes the destructive role. */
export type TraceStatus = "running" | "pending" | "error";

/** The column the steps stand in. */
export type TraceProps = ViewProps;

/** One step of a trace. */
export type TraceLineProps = ViewProps & {
  /** `running` spins the icon and pulses the title, `pending` dims the line, `error` takes the destructive role. Default none: a step that is done.
   * @default "none"
   */
  status?: TraceStatus;
  /** A line that is not a `TraceCollapsibleTrigger` becomes a pressable with this. */
  onPress?: () => void;
  hoverStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string | null;
};

/** The icon slot of a line. */
export type TraceIconProps = ViewProps;

/** What a line says it is doing or did. */
export type TraceTitleProps = TextProps;

/** A quieter note after the title: a duration, a count. */
export type TraceDescriptionProps = TextProps;

/** The column of a line that opens onto its content. */
export type TraceCollapsibleProps = DisclosureProps;

/** The row that opens a collapsible line. */
export type TraceCollapsibleTriggerProps = {
  /** A `TraceLine`; the trigger adds the chevron after it. */
  children?: JSX.Element;
  disabled?: boolean;
  /** Tailwind classes on the row, after the line's look. */
  class?: string | null;
  /** Tailwind classes toggled on the row. */
  classList?: Record<string, boolean | null | undefined>;
  style?: StyleProp<ViewStyle>;
  hoverStyle?: StyleProp<ViewStyle>;
  activeStyle?: StyleProp<ViewStyle>;
  /** The focus ring: a shadow, which no class can say, so it stays a style. */
  focusVisibleStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string | null;
};

/** What a line opened onto. */
export type TraceCollapsibleContentProps = Omit<
  BaseCollapsibleProps,
  "open" | "content" | "children"
> & {
  /** A string is drawn as muted text; anything else as given. */
  children?: string | JSX.Element;
};

/**
 * A trace, after shadcn/ui's: a column of lines — `TraceLine`s, or `TraceCollapsible`s for the
 * ones that open onto what they did. Lines are as wide as their content.
 */
export function Trace(props: TraceProps) {
  const [, rest] = split(props, ["class", "classList", "style"]);
  return (
    <View
      {...rest}
      class={props.class}
      classList={props.classList}
      style={[traceLook.root, props.style ?? null]}
    >
      {props.children}
    </View>
  );
}

/**
 * One step: a `TraceIcon`, a `TraceTitle` and a `TraceDescription`, in a row. Inside a
 * `TraceCollapsibleTrigger` the trigger presses; with `onPress` the line itself does, and takes
 * the text color under the pointer.
 */
export function TraceLine(props: TraceLineProps) {
  const [, rest] = split(props, [
    "status",
    "onPress",
    "class",
    "classList",
    "style",
    "focusVisibleStyle",
    "accessibilityLabel",
  ]);
  const collapsible = TraceCollapsibleContext();
  // The trigger's chevron follows the line's state, wherever it changes.
  effect(() => collapsible?.status.set(props.status));
  const state: TraceLineState = {
    get status() {
      return props.status;
    },
  };
  const press = () => props.onPress;
  return (
    <TraceLineContext.Provider value={state}>
      <View
        {...rest}
        accessible={props.onPress ? true : undefined}
        role={props.onPress ? "button" : undefined}
        accessibilityLabel={props.accessibilityLabel ?? undefined}
        accessibilityState={props.status === "running" ? { busy: true } : undefined}
        class={joinClass(
          joinClass(traceLook.lineClass, traceLook.pendingClass(props.status)),
          props.class,
        )}
        classList={props.classList}
        onPress={press()}
        style={[traceLook.line, props.style ?? null]}
        focusVisibleStyle={[
          props.onPress ? traceLook.focusVisible : null,
          props.focusVisibleStyle ?? null,
        ]}
      >
        {props.children}
      </View>
    </TraceLineContext.Provider>
  );
}

/**
 * The icon slot of a line: its children, the theme's middle icon square — an `Icon` tinted in the
 * muted ink (`destructive` for an `error` line). While the line is `running` it shows a `Spinner`
 * instead.
 */
export function TraceIcon(props: TraceIconProps) {
  const [, rest] = split(props, ["class", "classList", "style"]);
  const line = TraceLineContext();
  return (
    <View
      {...rest}
      class={props.class}
      classList={props.classList}
      style={[traceLook.icon, props.style ?? null]}
    >
      {line.status === "running" ? (
        <Spinner diameter={spinnerSide()} tint={colors.mutedForeground} />
      ) : (
        props.children
      )}
    </View>
  );
}

/** What a line says it is doing or did: one line, cut with an ellipsis; it pulses while the line is `running`. */
export function TraceTitle(props: TraceTitleProps) {
  const [, rest] = split(props, ["class", "classList", "style"]);
  const line = TraceLineContext();
  return (
    <Text
      {...rest}
      class={joinClass(traceLook.titleClass(line.status), props.class)}
      classList={props.classList}
      style={[traceLook.title, props.style ?? null]}
    >
      {props.children}
    </Text>
  );
}

/** A quieter note after the title (`3 s`, `4 results`): it keeps its width, and its digits do not jump as they count. */
export function TraceDescription(props: TraceDescriptionProps) {
  const [, rest] = split(props, ["class", "classList", "style"]);
  return (
    <Text
      {...rest}
      class={joinClass(traceLook.descriptionClass, props.class)}
      classList={props.classList}
      style={[traceLook.description, props.style ?? null]}
    >
      {props.children}
    </Text>
  );
}

/**
 * A line and the content it opens onto: owns whether it is open (`open` with `onOpenChange`, or
 * `defaultOpen`). Put a `TraceCollapsibleTrigger` with the `TraceLine` first and a
 * `TraceCollapsibleContent` after it. The same contract as [`Collapsible`](./collapsible), on a
 * trigger of a line's look.
 */
export function TraceCollapsible(props: TraceCollapsibleProps) {
  const state = createOpenState<DisclosureOpenChangeReason>({
    get open() {
      return props.open;
    },
    defaultOpen: props.defaultOpen,
    onOpenChange: props.onOpenChange,
  });
  const status = signal<TraceStatus | undefined>(undefined);
  const value: TraceCollapsibleState = {
    ...state,
    trigger: createSlot<JSX.Element>(),
    status: Object.assign(() => status(), {
      set: (next: TraceStatus | undefined) => status.set(next),
    }),
  };
  return (
    <TraceCollapsibleContext.Provider value={value}>
      <View style={traceLook.collapsible}>{props.children}</View>
    </TraceCollapsibleContext.Provider>
  );
}

/** Opens and closes the content: a pressable row of its line and a trailing chevron that turns as it opens. */
export function TraceCollapsibleTrigger(props: TraceCollapsibleTriggerProps) {
  const [, rest] = split(props, [
    "children",
    "disabled",
    "class",
    "classList",
    "style",
    "hoverStyle",
    "activeStyle",
    "focusVisibleStyle",
    "accessibilityLabel",
  ]);
  const ctx = TraceCollapsibleContext();
  if (!ctx) throw new Error("TraceCollapsibleTrigger must be used within <TraceCollapsible>");
  // The marker takes the line's status, in a terminal as on a canvas: a failed step's is destructive.
  const chevronInk = () => (ctx.status() === "error" ? colors.destructive : colors.mutedForeground);
  // Built once and handed to the content, which places it (as `CollapsibleTrigger` does).
  ctx.trigger.set(
    <View
      {...rest}
      accessible
      role="button"
      disabled={Boolean(props.disabled)}
      accessibilityLabel={props.accessibilityLabel ?? undefined}
      accessibilityState={{ expanded: ctx.open(), disabled: Boolean(props.disabled) }}
      class={joinClass(
        joinClass(traceLook.lineClass, lookClasses(disabledStyle(), "disabled").class),
        joinClass(traceLook.triggerClass, props.class),
      )}
      classList={props.classList}
      onPress={props.disabled ? undefined : () => ctx.setOpen(!ctx.open())}
      style={[traceLook.trigger, props.style ?? null]}
      hoverStyle={props.hoverStyle}
      activeStyle={props.activeStyle}
      focusVisibleStyle={[traceLook.focusVisible, props.focusVisibleStyle ?? null]}
    >
      {props.children}
      <View style={[traceLook.icon, traceLook.chevron(ctx.open())]}>
        {terminal ? (
          <Text style={{ color: chevronInk() }}>›</Text>
        ) : (
          <Icon icon={ChevronRight} size={iconSide()} tint={chevronInk()} />
        )}
      </View>
    </View>,
  );
  return null;
}

/** The panel under the line: it grows open and shut with the line. A string child is muted text. */
export function TraceCollapsibleContent(props: TraceCollapsibleContentProps) {
  const ctx = TraceCollapsibleContext();
  if (!ctx) throw new Error("TraceCollapsibleContent must be used within <TraceCollapsible>");
  const [, rest] = split(props, ["class", "classList", "style", "children", "reveal"]);
  return (
    <BaseCollapsible
      {...rest}
      class={props.class}
      classList={props.classList}
      open={ctx.open()}
      reveal={props.reveal ?? true}
      style={[{ alignItems: "stretch" }, props.style ?? null]}
      content={
        <View style={traceLook.content}>
          <AsText class={traceLook.contentTextClass} style={traceLook.contentText}>
            {props.children}
          </AsText>
        </View>
      }
    >
      {ctx.trigger.get() ?? <View />}
    </BaseCollapsible>
  );
}

// Private helpers & looks

/** The side of the icon slot: the theme's middle icon (shadcn's `size-4`). */
const iconSide = () => iconSize.md;

/** The side of the spinner in the icon slot: the icon step under it, so it clears the box. */
const spinnerSide = () => iconSize.sm;

/** A trace's parts as the styles and classes they wear: spread each one onto the part that matches its name. */
interface TraceLook {
  /** The column (`Trace`). */
  readonly root: ViewStyle;
  /** A line (`TraceLine`): a row as wide as its content, dimmed while `pending`. */
  readonly line: ViewStyle;
  /** A line's class: the `group` its text follows when the pointer is on a pressable line, and the dimming of a queued one. */
  readonly lineClass: string;
  /** The dimming of a line that is queued (`pending`). */
  pendingClass(status: TraceStatus | undefined): string;
  /** A pressable line's hover and keyboard focus. */
  readonly focusVisible: ViewStyle;
  /** The icon's box (`TraceIcon`). */
  readonly icon: ViewStyle;
  /** A title's type (`TraceTitle`). */
  readonly title: TextStyle;
  /** A title's color classes: muted, the text color under the pointer, destructive when it failed, pulsing while it runs. */
  titleClass(status: TraceStatus | undefined): string;
  /** A description's type (`TraceDescription`): numbers do not jump as they count. */
  readonly description: TextStyle;
  /** A description's ink. */
  readonly descriptionClass: string;
  /** The column of a collapsible line and its content (`TraceCollapsible`). */
  readonly collapsible: ViewStyle;
  /** The pressable row of a collapsible line (`TraceCollapsibleTrigger`): its line, then a chevron. */
  readonly trigger: ViewStyle;
  /** The trigger's corner. */
  readonly triggerClass: string;
  /** The chevron's turn: along the row, a quarter turn as it opens. */
  chevron(open: boolean): ViewStyle;
  /** The panel (`TraceCollapsibleContent`): under the line, muted. */
  readonly content: ViewStyle;
  /** The type of a string child of the panel. */
  readonly contentText: TextStyle;
  /** The panel's ink. */
  readonly contentTextClass: string;
}

/**
 * A trace's look, after shadcn/ui's: lines of the theme's `body` type in the muted ink, a gap of
 * 8 points between icon, title and description; a pressable line takes the text color under the
 * pointer and the theme's focus ring with the keyboard on it; `error` is destructive, `pending`
 * at 60 % opacity.
 */
const traceLook: TraceLook = {
  get root(): ViewStyle {
    return { flexDirection: "column", alignItems: "stretch", minWidth: 0, width: "100%" };
  },
  get line(): ViewStyle {
    return {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      columnGap: 8,
      minWidth: 0,
      maxWidth: "100%",
      minHeight: controlHeight.md,
    };
  },
  get lineClass(): string {
    return `group ${motionClass("colors")}`;
  },
  pendingClass: (status) => (status === "pending" ? "opacity-60" : ""),
  get focusVisible(): ViewStyle {
    return feedback.focusRing({ offset: 2 });
  },
  get icon(): ViewStyle {
    return {
      width: terminal ? undefined : iconSide(),
      height: terminal ? undefined : iconSide(),
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      pointerEvents: "none",
    };
  },
  get title(): TextStyle {
    return {
      flexShrink: 1,
      minWidth: 0,
      fontSize: font.size("body"),
      lineHeight: font.lineHeight("body"),
      fontWeight: font.weight("body"),
      numberOfLines: 1,
    };
  },
  titleClass: (status) =>
    [
      status === "error" ? "text-destructive" : "text-muted-foreground group-hover:text-foreground",
      motionClass("colors"),
      status === "running" ? "animate-pulse motion-reduce:animate-none" : "",
    ]
      .filter(Boolean)
      .join(" "),
  get description(): TextStyle {
    return {
      flexShrink: 0,
      fontSize: font.size("body"),
      lineHeight: font.lineHeight("body"),
      fontWeight: font.weight("body"),
      fontVariant: ["tabular-nums"],
    };
  },
  get descriptionClass(): string {
    return "text-faint";
  },
  get collapsible(): ViewStyle {
    return { flexDirection: "column", alignItems: "stretch", minWidth: 0, width: "100%" };
  },
  get trigger(): ViewStyle {
    return {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      columnGap: 8,
      minWidth: 0,
      maxWidth: "100%",
    };
  },
  get triggerClass(): string {
    return lookClasses({ ...rounded(shape.control) }).class;
  },
  chevron: (open) => ({
    transform: [{ rotate: open ? "90deg" : "0deg" }],
    transitionProperty: reduceMotion() ? "none" : "transform",
    ...cssMotion(motion.state),
  }),
  get content(): ViewStyle {
    return { flexDirection: "column", alignItems: "stretch", minWidth: 0, paddingTop: 4 };
  },
  get contentText(): TextStyle {
    return {
      userSelect: "text",
      fontSize: font.size("body"),
      lineHeight: font.lineHeight("body"),
      fontWeight: font.weight("body"),
    };
  },
  get contentTextClass(): string {
    return "text-muted-foreground";
  },
};

/** What the parts of a line read from it. */
interface TraceLineState {
  readonly status: TraceStatus | undefined;
}

const TraceLineContext = context<TraceLineState>({ status: undefined });

/** What a collapsible line's parts share: the open state, the trigger's slot, and the status its line reports. */
type TraceCollapsibleState = OpenState<DisclosureOpenChangeReason> & {
  trigger: Slot<JSX.Element>;
  status: { (): TraceStatus | undefined; set(next: TraceStatus | undefined): void };
};

const TraceCollapsibleContext = context<TraceCollapsibleState | null>(null);
