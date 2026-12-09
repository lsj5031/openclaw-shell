import type { ViewStyle } from "nsh";
// between rows, whose hover fill bleeds past the content.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.
import { Text, View } from "nsh";

import {
  colors,
  feedback,
  font,
  rounded,
  shape,
  stroke,
  terminal,
  TERMINAL_COLUMN,
  TERMINAL_GAP,
} from "./theme";
// What a list's rows look like: a row that is a control, its label and detail, and the hairline
import { disabledStyle } from "./feedback";
import { controlSize } from "./sizes";
import { inkClass, type Live, lookClasses, pointer, read } from "./utils";

/** How far a row's hover fill reaches past its content on each side, and its
 * corners: none in the terminal, where a negative margin rounds away but
 * the padding stays a column, pushing the label in. */
const ROW_BLEED = terminal ? 0 : 8;

/** Options of `listRow`. */
export interface ListRowOptions {
  /** The first row of its list: no `RowDivider` above it, so no room for one. */
  first?: boolean;
  /** More room before the content (a child row under a "Select all"). */
  start?: number;
  /** No hover; dimmed to 50% (`disabledStyle`). Pass the same value to the control's `disabled`. */
  disabled?: Live<boolean | undefined>;
  /** More style (`flexDirection: "row-reverse"` for a switch at the trailing edge, `alignItems`), over the row's. */
  style?: Live<ViewStyle | undefined>;
}

/** The props `listRow` gives a pressable row. */
export interface ListRowLook {
  readonly style: ViewStyle;
  readonly hoverStyle: ViewStyle | undefined;
  readonly activeStyle: ViewStyle;
  readonly focusVisibleStyle: ViewStyle;
  readonly disabledStyle: ViewStyle;
}

/**
 * A row that is a control (a `Switch`, `Checkbox`, `RadioGroupItem` or an accordion's
 * trigger, its label included): spread it (`<Checkbox {...listRow()}>`).
 * At least `controlSize.row` high (the theme's tallest height: 32 with a pointer, 48 on a touch
 * screen in NSH Gallery),
 * its items on one line. Under the pointer the theme's `accent` fills it,
 * reaching `ROW_BLEED` (8) past the content on both sides with rounded
 * corners, so the content stays where the section's padding puts it: put
 * rows on a padded surface (`sectionSurface({ padded: true })`). Pressed it
 * dims to 70%, natively; keyboard focus is `feedback.focusRing()`; disabled, 50% and
 * no hover. The hairline above a row that is not the first is a
 * `RowDivider` among its children; the point it takes stays in the padding,
 * so nothing moves.
 */
export function listRow(o?: ListRowOptions): ListRowLook {
  return {
    get style(): ViewStyle {
      return {
        minHeight: controlSize.row,
        flexDirection: "row",
        alignItems: "center",
        gap: controlSize.gap,
        paddingVertical: controlSize.padding,
        paddingTop: controlSize.padding + (o?.first || terminal ? 0 : 1),
        marginHorizontal: -ROW_BLEED,
        paddingStart: ROW_BLEED + (o?.start ?? 0),
        paddingEnd: ROW_BLEED,
        ...rounded(shape.control),
        ...(read(o?.style) ?? {}),
      };
    },
    get hoverStyle(): ViewStyle | undefined {
      return read(o?.disabled) ? undefined : { backgroundColor: colors.accent };
    },
    get activeStyle(): ViewStyle {
      return { opacity: feedback.passive.pressedOpacity };
    },
    get focusVisibleStyle(): ViewStyle {
      return feedback.focusRing();
    },
    get disabledStyle(): ViewStyle {
      return disabledStyle();
    },
  };
}

/**
 * The hairline above a `listRow` that is not the first, among its children:
 * as long as the row's content, inset `ROW_BLEED` from the hover fill's
 * edge on both sides (none in the terminal, whose rows are one row each).
 */
export function RowDivider(props: { show: boolean }) {
  return (
    <If when={props.show && !terminal}>
      <View
        class={lookClasses({ backgroundColor: colors.line }).class}
        style={{
          pointerEvents: "none",
          position: "absolute",
          top: 0,
          left: ROW_BLEED,
          right: ROW_BLEED,
          height: stroke.hairline,
        }}
      />
    </If>
  );
}

/** The terminal's labels' column, so the details after them line up. */
const LABEL_WIDTH = 16 * TERMINAL_COLUMN;

/**
 * The least a label keeps, with a pointer, beside a wide control (a
 * combobox, a select), which gives way first in a narrow window. A touch
 * screen's controls take their content's width, so the label takes the rest.
 */
const LABEL_MIN = 96;

/** The least a terminal's detail keeps beside its label: narrower, it wraps under it. */
const DETAIL_WIDTH = 24 * TERMINAL_COLUMN;

/**
 * A row's label and a quieter line under it (after it in the terminal):
 * `controlSize.label` in the text color, regular weight (`strong`: 600, the
 * row that leads others, as a "Select all"), the detail 12 points with a
 * pointer, 13 on a touch screen, muted, wrapping rather than cut short
 * beside a control.
 */
export function RowLabel(props: { label: string; detail?: string; strong?: boolean }) {
  return (
    // A terminal's gap is in the label's column: a row's gaps give first
    // when its detail wraps, which would move the details off their column.
    <View
      style={
        terminal
          ? { flex: 1, flexDirection: "row", flexWrap: "wrap" }
          : { flex: 1, minWidth: pointer ? LABEL_MIN : undefined, gap: 2 }
      }
    >
      <Text
        class={inkClass(colors.foreground)}
        style={{
          minWidth: terminal ? LABEL_WIDTH + TERMINAL_GAP : undefined,
          // The gap is the label's own end padding, so a label longer than its column still keeps
          // it before the detail.
          paddingEnd: terminal ? TERMINAL_GAP : undefined,
          flexShrink: 0,
          fontSize: controlSize.label,
          fontWeight: props.strong ? font.weight("title") : font.weight("body"),
        }}
      >
        {props.label}
      </Text>
      <If when={props.detail}>
        {/* It wraps rather than lose its end to `…`. Beside the label in a terminal:
            with less than DETAIL_WIDTH beside it, it goes under the label, as elsewhere. */}
        <Text
          class={inkClass(colors.mutedForeground)}
          style={{
            flexShrink: 1,
            ...(terminal ? { flexGrow: 1, flexBasis: DETAIL_WIDTH } : {}),
            fontSize: controlSize.detail,
          }}
        >
          {props.detail}
        </Text>
      </If>
    </View>
  );
}
