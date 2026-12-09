// A table: `nsh/base`'s parts in the card look a data table wears (`lib/table-look`).

import type { JSX, TextStyle } from "nsh";
import { split } from "nsh";
import {
  Table as BaseTable,
  TableBody as BaseTableBody,
  TableCaption as BaseTableCaption,
  TableCell as BaseTableCell,
  TableFooter as BaseTableFooter,
  TableHead as BaseTableHead,
  TableHeader as BaseTableHeader,
  TableRow as BaseTableRow,
  type TableBodyProps as BaseTableBodyProps,
  type TableCaptionProps as BaseTableCaptionProps,
  type TableCellProps as BaseTableCellProps,
  type TableFooterProps as BaseTableFooterProps,
  type TableHeadProps as BaseTableHeadProps,
  type TableHeaderProps as BaseTableHeaderProps,
  type TableProps as BaseTableProps,
  type TableRowProps as BaseTableRowProps,
} from "nsh/base";

import { motionClass } from "../../lib/ui/motion";
import { dataTableClasses } from "../../lib/ui/table-look";
import { AsText, joinClass, selectionClass } from "../../lib/ui/utils";

/** Theme layer on `nsh/base` Table: a bordered card. Sorting and selection belong to `DataTable`. */
export type TableProps = BaseTableProps;

/** The header band. */
export type TableHeaderProps = BaseTableHeaderProps;

/** The body group. */
export type TableBodyProps = BaseTableBodyProps;

/** The footer band. */
export type TableFooterProps = BaseTableFooterProps;

/** A row. `selected` is this wrapper's (base has no selected flag): the look's `rowSelected`. */
export type TableRowProps = BaseTableRowProps & {
  /** Selected row fill. */
  selected?: boolean;
};

/** A column header. A string is drawn in the quiet header text. */
export type TableHeadProps = Omit<BaseTableHeadProps, "children"> & {
  children?: string | JSX.Element;
};

/** A cell. A string is drawn in the body text. */
export type TableCellProps = Omit<BaseTableCellProps, "children"> & {
  children?: string | JSX.Element;
};

/** The caption under the table. A string is drawn muted. */
export type TableCaptionProps = Omit<BaseTableCaptionProps, "children"> & {
  children?: string | JSX.Element;
};

/**
 * A table of the app's rows: a bordered card. Screen readers hear the base roles.
 *
 * A cell's text selects on its own (`userSelect: "text"`), so a drag over one cell or a double
 * click in a figure copies just that, and the table's card carries the highlight the rest of the
 * library gives a selection (`selectionClass`).
 */
export function Table(props: TableProps) {
  const [, rest] = split(props, ["class", "classList", "style"]);
  return (
    <BaseTable
      {...rest}
      class={joinClass(`${dataTableClasses.root} ${selectionClass}`, props.class)}
      classList={props.classList}
      style={props.style}
    />
  );
}

/** The header band. */
export function TableHeader(props: TableHeaderProps) {
  const [, rest] = split(props, ["class", "classList", "style"]);
  return (
    <BaseTableHeader
      {...rest}
      class={joinClass(dataTableClasses.header, props.class)}
      classList={props.classList}
      style={props.style}
    />
  );
}

/** The body group. */
export function TableBody(props: TableBodyProps) {
  const [, rest] = split(props, ["class", "classList", "style"]);
  return (
    <BaseTableBody
      {...rest}
      class={joinClass(undefined, props.class)}
      classList={props.classList}
      style={props.style}
    />
  );
}

/** The footer band. */
export function TableFooter(props: TableFooterProps) {
  const [, rest] = split(props, ["class", "classList", "style"]);
  return (
    <BaseTableFooter
      {...rest}
      class={joinClass(`${dataTableClasses.header} border-line border-t`, props.class)}
      classList={props.classList}
      style={props.style}
    />
  );
}

/** A row: a hairline and an optional selected fill. */
export function TableRow(props: TableRowProps) {
  const [, rest] = split(props, ["class", "classList", "style", "selected"]);
  const rowClass = joinClass(
    `${motionClass("colors")} ${dataTableClasses.row}`,
    props.selected ? dataTableClasses.rowSelected : undefined,
  );
  return (
    <BaseTableRow
      {...rest}
      class={joinClass(rowClass, props.class)}
      classList={props.classList}
      style={props.style}
    />
  );
}

/** A column's header cell. */
export function TableHead(props: TableHeadProps) {
  const [, rest] = split(props, ["class", "classList", "style", "children"]);
  return (
    <BaseTableHead
      {...rest}
      class={joinClass(`${cellClass} ${textClass.head}`, props.class)}
      classList={props.classList}
      style={props.style}
    >
      <AsText style={cellText} class={textSize.head}>
        {props.children}
      </AsText>
    </BaseTableHead>
  );
}

/** A body or footer cell. */
export function TableCell(props: TableCellProps) {
  const [, rest] = split(props, ["class", "classList", "style", "children"]);
  return (
    // No width of its own: a column's width is the app's, set on its head and its cells
    // alike (`w-24`, `flex-1`), so the two rows line up.
    <BaseTableCell
      {...rest}
      class={joinClass(`${cellClass} ${textClass.cell}`, props.class)}
      classList={props.classList}
      style={props.style}
    >
      <AsText style={cellText} class={textSize.cell}>
        {props.children}
      </AsText>
    </BaseTableCell>
  );
}

/** The caption under the rows. */
export function TableCaption(props: TableCaptionProps) {
  const [, rest] = split(props, ["class", "classList", "style", "children"]);
  return (
    <BaseTableCaption
      {...rest}
      class={joinClass(`px-2 py-2 ${textClass.caption}`, props.class)}
      classList={props.classList}
      style={props.style}
    >
      <AsText style={cellText} class={textSize.caption}>
        {props.children}
      </AsText>
    </BaseTableCaption>
  );
}

// Private helpers

/** A cell's text takes part in selection on its own: a table's data is read and copied cell by
 * cell, and a whole-table selection would have to be a frame `nsh/base`'s Table does not offer. */
const cellText: TextStyle = { userSelect: "text" };

/** The ink a part wears on its own view, so an app's `class` on that part (after it) restyles the
 * text it draws by inheritance; `style` stays strongest. */
const textClass = {
  head: "text-muted-foreground",
  cell: "text-foreground",
  caption: "text-muted-foreground",
} as const;

/** The text's type, on the `Text` itself (a size, not a look). */
const textSize = {
  head: "text-sm font-medium",
  cell: "text-sm",
  caption: "text-xs",
} as const;

/** A head and a cell share it: the look's cell padding, and the same vertical padding so a column's two rows line up. */
const cellClass = `${dataTableClasses.cell} py-2`;
