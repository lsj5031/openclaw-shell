// An accordion: the parts. The disclosure row and panel it shares with a collapsible live in
// `lib/disclosure`.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import type { JSX } from "nsh";
import { split, View } from "nsh";
import {
  Accordion as BaseAccordion,
  AccordionHeader as BaseAccordionHeader,
  AccordionItem as BaseAccordionItem,
  AccordionPanel as BaseAccordionPanel,
  AccordionTrigger as BaseAccordionTrigger,
  type AccordionHeaderProps as BaseAccordionHeaderProps,
  type AccordionItemProps as BaseAccordionItemProps,
  type AccordionPanelProps as BaseAccordionPanelProps,
  type AccordionProps as BaseAccordionProps,
  type AccordionTriggerProps as BaseAccordionTriggerProps,
} from "nsh/base";

import { motion } from "../../lib/ui/theme";
import { DisclosureChevron, disclosurePanel, disclosureTriggerLook } from "../../lib/ui/disclosure";
import { disabledStyle } from "../../lib/ui/feedback";
import { RowLabel } from "../../lib/ui/rows";
import { controlSize } from "../../lib/ui/sizes";
import { baseChange, type ChangeDetails } from "../../lib/ui/state";
import { joinClass } from "../../lib/ui/utils";

/** `nsh/base`'s Accordion. Every base prop passes through. */
export type AccordionProps = Omit<BaseAccordionProps, "onChange"> & {
  /** The open items' `value`s changed: the values now, and `details` (`reason: "none"`:
   * `nsh/base` carries no reason for a disclosure). */
  onValueChange?: (value: string[], details: ChangeDetails) => void;
};

/** One section. */
export type AccordionItemProps = BaseAccordionItemProps;

/** The heading around `AccordionTrigger`. */
export type AccordionHeaderProps = BaseAccordionHeaderProps;

/**
 * Expands the item. String children are the title; a trailing chevron is always drawn, and
 * children of the app's own (an icon, a title and a summary, a badge) sit before it in one row.
 * Row options (`first`, `start`) feed the disclosure row.
 */
export type AccordionTriggerProps = Omit<BaseAccordionTriggerProps, "children"> & {
  /**
   * The row, in order, before the chevron: a string is the title's text (a `RowLabel`, taking the
   * room left), anything else is drawn as given. More than one child is laid out beside it — a
   * leading icon, the title and a badge share the row.
   */
  children?: string | JSX.Element | (string | JSX.Element)[];
  /** The first row of its surface: no divider above it. */
  first?: boolean;
  /** More room before the title (a child row under a section's title). */
  start?: number;
  /**
   * This trigger takes no presses and dims, without disabling its item (its panel's own controls
   * keep working). A disabled trigger is drawn as a row of its own rather than the item's button,
   * so screen readers hear a disabled button without the item's expanded state.
   */
  disabled?: boolean;
};

/**
 * The open section. `reveal` defaults on; panel padding is on an inner view.
 */
export type AccordionPanelProps = BaseAccordionPanelProps & {
  /** Lines up with content past a leading icon in the trigger. */
  start?: number;
  /** Room after the content (`disclosurePanel`'s `end`). */
  end?: number;
};

/** The stack of items. */
export function Accordion(props: AccordionProps) {
  return (
    <BaseAccordion
      {...props}
      onChange={(event) => props.onValueChange?.(event.value, baseChange())}
    />
  );
}

/** One section. */
export function AccordionItem(props: AccordionItemProps) {
  const [, rest] = split(props, ["style", "children"]);
  return (
    <BaseAccordionItem {...rest} style={[{ alignSelf: "stretch" }, props.style ?? null]}>
      {props.children}
    </BaseAccordionItem>
  );
}

/** The heading around the trigger. */
export function AccordionHeader(props: AccordionHeaderProps) {
  return <BaseAccordionHeader {...props} />;
}

/** Title row with a chevron that turns as the item opens. */
export function AccordionTrigger(props: AccordionTriggerProps) {
  const [, rest] = split(props, [
    "children",
    "first",
    "start",
    "disabled",
    "class",
    "classList",
    "style",
    "hoverStyle",
    "activeStyle",
    "focusVisibleStyle",
    "disabledStyle",
  ]);
  const look = disclosureTriggerLook({
    first: props.first,
    start: props.start,
    disabled: () => Boolean(props.disabled),
  });
  // Read once, here in the body: a string is a `RowLabel` (it takes the room left), anything else
  // keeps its own width. Each branch below builds its own row from these parts.
  const kids = props.children;
  const parts = Array.isArray(kids) ? kids : [kids];
  const row = () => (
    <View style={{ flexDirection: "row", alignItems: "center", flexGrow: 1, gap: controlSize.gap }}>
      <Each of={parts} key="index">
        {(part) => {
          const child = part();
          return typeof child === "string" ? (
            <RowLabel label={child} strong />
          ) : (
            <If when={child != null}>{child}</If>
          );
        }}
      </Each>
      <DisclosureChevron accordion />
    </View>
  );
  // The look's states are read here, where the row is drawn, not gathered in the body: its row
  // height is the theme's (`listRow`), so the row follows a theme chosen after it was mounted.

  // A trigger of its own disabled is a row, not the item's button: `nsh/base` stops the presses of
  // a disabled item, and takes nothing from a trigger that only dims. The branch follows the prop.
  // The row is a plain view, which has no `disabled` state, so its fade is a style here rather than
  // a `disabled:` class: the fill and the ink are still classes the app's `class` restyles.
  return (
    <If
      when={!props.disabled}
      else={
        <View
          {...rest}
          accessible
          role="button"
          accessibilityLabel={props.accessibilityLabel ?? undefined}
          accessibilityState={{ disabled: true }}
          class={joinClass(look.class, props.class)}
          classList={props.classList}
          style={[look.style, disabledStyle(), props.style ?? null]}
          hoverStyle={[look.hoverStyle ?? null, props.hoverStyle ?? null]}
          activeStyle={[look.activeStyle, props.activeStyle ?? null]}
          focusVisibleStyle={[look.focusVisibleStyle, props.focusVisibleStyle ?? null]}
        >
          {row()}
        </View>
      }
    >
      <BaseAccordionTrigger
        {...rest}
        class={joinClass(look.class, props.class)}
        classList={props.classList}
        style={[look.style, props.style ?? null]}
        hoverStyle={[look.hoverStyle ?? null, props.hoverStyle ?? null]}
        activeStyle={[look.activeStyle, props.activeStyle ?? null]}
        focusVisibleStyle={[look.focusVisibleStyle, props.focusVisibleStyle ?? null]}
        disabledStyle={[look.disabledStyle, props.disabledStyle ?? null]}
      >
        {row()}
      </BaseAccordionTrigger>
    </If>
  );
}

/** Revealed content with `disclosurePanel` padding inside. */
export function AccordionPanel(props: AccordionPanelProps) {
  const [, rest] = split(props, ["style", "children", "reveal", "revealSpring", "start", "end"]);
  return (
    <BaseAccordionPanel
      {...rest}
      reveal={props.reveal ?? true}
      revealSpring={props.revealSpring ?? motion.revealSpring}
      style={props.style}
    >
      <View style={disclosurePanel({ start: props.start, end: props.end })}>{props.children}</View>
    </BaseAccordionPanel>
  );
}
