// The popup families' shared spacing, the mark of a checkable menu item and the scrim behind what
// is modal.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import {
  type ItemSpacing,
  reactive,
  style,
  terminal,
  TERMINAL_COLUMN,
  tier,
} from "./theme";
import type { ViewStyle } from "nsh";
import { token, View } from "nsh";

import { CheckMark } from "./icons";

/**
 * The scrim behind what is modal (a sheet, a dialog, a menu's sheet on a
 * touch screen): the theme's `scrim`, one dimming for every overlay. Pass
 * it as the overlay's `backdropStyle`.
 */
export function backdrop(): ViewStyle {
  return { backgroundColor: token("scrim") };
}

/** The side of its trigger a popup is on. */
export type PopupSide = "top" | "bottom" | "left" | "right";

/** The dot of a choice in a menu, and the corners that make it round: 6 points across. */
const DOT = 6;

/**
 * The spacing of a list's rows in a popup or a palette, from the theme in use
 * (`dimension.size.item`): `inset` from the container's edge to a row's fill,
 * `pad` from the fill's edge to its text. A terminal's rows span the frame,
 * their text one Cell in. A trigger whose chosen row lies over it (a select's)
 * sets its text `inset + pad` in, so title lies on title.
 */
export const itemSpacing = reactive<ItemSpacing>(["inset", "pad"], () =>
  terminal ? { inset: 0, pad: TERMINAL_COLUMN } : style().dimension.size.item[tier],
);

/** The least room a popup keeps around its rows: 4 points, which is also the least room a row
 * keeps above and below its own content (`rowVerticalPad`). */
export const POPUP_PAD = 4;

/**
 * The room above and below a row's content, so a row can hold a line under its title
 * (`detail`) without touching the row after it: the theme's `inset` between rows — the same
 * room the list keeps at its edges — and `POPUP_PAD` for a theme that draws its rows
 * full-bleed (Material). A one-line row does not grow by it: the row's least height is the
 * taller of the two.
 */
export function rowVerticalPad(): number {
  return Math.max(itemSpacing.inset, POPUP_PAD);
}

/** The indicator part a `MenuMark` goes in: a `group` whose `group-checked:` classes the mark's
 * follow (give the item `indicatorClass={menuIndicator}`). */
export const menuIndicator = "group";

/**
 * The mark of a checkable menu item, its `indicator`: a check (a setting)
 * or a dot (one choice of a group) in a box before the label, so the labels
 * of a menu stay in line. It shows the value through the indicator part
 * around it, which takes the item's state: give the item
 * `indicatorClass={menuIndicator}` (`group`), and the mark's `group-checked:`
 * classes follow the item. It fades and grows in from 75 % in
 * 150 ms as the item is checked and goes the same way, so moving a group's
 * choice crosses over from one item to the next. Reduced motion shows it at
 * once.
 */
export function MenuMark(props: { kind?: "check" | "dot"; tint: string; size?: number }) {
  const size = () => props.size ?? 16;
  return (
    <View
      class="scale-75 items-center justify-center opacity-0 transition duration-150 ease-out group-checked:scale-100 group-checked:opacity-100 motion-reduce:transition-none"
      style={{ width: size(), height: size() }}
    >
      {props.kind === "dot" ? (
        <View
          style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: props.tint }}
        />
      ) : (
        <CheckMark size={size() - 2} weight={2.7} tint={props.tint} />
      )}
    </View>
  );
}
