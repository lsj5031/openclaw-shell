// The disclosure row and panel an accordion and a collapsible share: one list row that turns a
// chevron, and the room under it.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import type { JSX, ViewStyle } from "nsh";
import { View } from "nsh";
import type { OpenChangeReason } from "nsh/base";

import { colors } from "./theme";
import { ChevronDown, ChevronRight, Icon } from "./icons";
import { motionClass } from "./motion";
import { listRow, type ListRowOptions } from "./rows";
import { controlSize } from "./sizes";
import { type ChangeDetails } from "./state";
import { inkClass, lookClasses } from "./utils";

/** Why a disclosure opened or closed: `nsh/base`'s `OpenChangeReason`, under the shared name. */
export type DisclosureOpenChangeReason = OpenChangeReason;

/** The controlled contract of a disclosure root: a collapsible and a trace line share it. */
export type DisclosureProps = {
  /** Controlled; leave it out and the root keeps the state (`defaultOpen`). */
  open?: boolean | null;
  defaultOpen?: boolean;
  children?: JSX.Element;
  /** Told whenever it opens or closes, and why. */
  onOpenChange?: (open: boolean, details: ChangeDetails<DisclosureOpenChangeReason>) => void;
};

/** Options of `disclosureTriggerLook`: a row's (`listRow`). */
export type DisclosureTriggerOptions = ListRowOptions;

/**
 * A trigger's props (spread them on an `AccordionTrigger`, or on the row
 * that flips a `Collapsible`): the list's row (`listRow`: its height, the
 * `accent` hover fill reaching past the content, pressed, focus and disabled
 * states; a `RowDivider` among its children above all but the first), with
 * the `group` class, so an accordion's `DisclosureChevron` turns with
 * `group-aria-expanded:`.
 *
 * Its fill, edge and corner are the row look's as classes, so the app's
 * `class` restyles them (`disabled:` follows the trigger's `disabled` state);
 * its ink is a `text-` class on the row, which the app's own follows. The
 * hover and pressed fills are `hover:` and `active:` classes too; the
 * style props (`hoverStyle`, `activeStyle`) keep what no class says.
 */
export function disclosureTriggerLook(o?: DisclosureTriggerOptions) {
  const row = listRow(o);
  return {
    get class(): string {
      // Built where it is applied, so a theme switch redraws the row's fill, its ink and its
      // disabled fade.
      return [
        "group",
        lookClasses(row.style).class,
        lookClasses(row.hoverStyle, "hover").class,
        lookClasses(row.activeStyle, "active").class,
        inkClass(colors.foreground),
        lookClasses(row.disabledStyle, "disabled").class,
      ]
        .filter(Boolean)
        .join(" ");
    },
    get style(): ViewStyle {
      return lookClasses(row.style).rest ?? {};
    },
    get hoverStyle(): ViewStyle | undefined {
      return lookClasses(row.hoverStyle).rest;
    },
    get activeStyle(): ViewStyle | undefined {
      return lookClasses(row.activeStyle).rest;
    },
    get focusVisibleStyle(): ViewStyle {
      return row.focusVisibleStyle;
    },
    get disabledStyle(): ViewStyle {
      return lookClasses(row.disabledStyle, "disabled").rest ?? {};
    },
  };
}

/** Options of `disclosurePanel`. */
export interface DisclosurePanelOptions {
  /** Room before the content: to line it up with the title, past a leading icon. */
  start?: number;
  /** Room after the content: as much as `start` keeps a row's hover fill (`listRow`) off both
   * edges of the revealed region, which clips what reaches past it. */
  end?: number;
  /** The gap between its lines, default 6. */
  gap?: number;
}

/**
 * A panel's content under its trigger (a view inside an `AccordionPanel`, or
 * a `Collapsible`'s `content`): padded at the bottom, 12 points with a
 * pointer, 14 on a touch screen. The padding is the content's, not the
 * panel's: a revealed panel is zero high while closed.
 */
export function disclosurePanel(o?: DisclosurePanelOptions): ViewStyle {
  return {
    paddingStart: o?.start ?? 0,
    paddingEnd: o?.end ?? 0,
    paddingBottom: controlSize.padding + 6,
    gap: o?.gap ?? 6,
  };
}

/** The chevron's options. */
type DisclosureChevronProps = {
  /** Its own chevron points along the row and turns down as it opens (a collapsible's). */
  open?: boolean;
  /** Follow the trigger's `aria-expanded` instead (an accordion's). */
  accordion?: boolean;
};

/**
 * A chevron's classes: it turns over the theme's `motion.state`, at once
 * with reduced motion. An accordion's follows its trigger's `aria-expanded`
 * (`group-aria-expanded:`, the trigger's `group` class); a collapsible's
 * turns by its own `open` (`rotate` in the style).
 */
function disclosureChevronClass(accordion = false): string {
  const turn = motionClass("transform");
  return accordion ? `${turn} group-aria-expanded:rotate-180` : turn;
}

/**
 * The chevron at a trigger's trailing edge, muted, the size of a row's
 * icons (`controlSize.check`). A collapsible's (default) points along the
 * row and turns down as it opens (`open`), in a lane as wide as its stroke
 * (half its box), so it ends where the values below it end. An accordion's
 * (`accordion`) points down and turns up with its trigger's `aria-expanded`
 * (the trigger's `group` class), in its whole box. Both turn over the theme's
 * `motion.state`, at once with reduced motion.
 */
export function DisclosureChevron(props: DisclosureChevronProps) {
  const icon = () => controlSize.check;
  return props.accordion ? (
    <View
      class={disclosureChevronClass(true)}
      style={{ width: icon(), height: icon(), alignItems: "center", justifyContent: "center" }}
    >
      <Icon icon={ChevronDown} size={icon()} tint={colors.mutedForeground} />
    </View>
  ) : (
    <View
      class={disclosureChevronClass()}
      style={{ width: icon() / 2, alignItems: "center", rotate: props.open ? "90deg" : "0deg" }}
    >
      <Icon icon={ChevronRight} size={icon()} tint={colors.mutedForeground} />
    </View>
  );
}
