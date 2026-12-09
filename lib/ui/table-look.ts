// The class map of a table's parts: `dataTableClasses`, worn by `DataTable` and by the `Table`
// composition, which is `nsh/base` Table in the same card.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import type { DataTableClasses } from "nsh/base";

import { feedback, terminal } from "./theme";
import { motionClass } from "./motion";

/** The chosen column's arrow: both directions print it at the same strength, so only the arrow's turn says which. */
const sortChosen = "text-muted-foreground opacity-60 selected:text-foreground selected:opacity-100";

/** The shared table look. nsh/base owns its structure and interaction. */
export const dataTableClasses: DataTableClasses = {
  // On the card, so the stripes and the header (muted) stand off it in light as in dark.
  root: "rounded-(--radius-lg) border border-border bg-card text-foreground",
  header: "border-b border-border bg-muted/70 text-muted-foreground",
  headerCell: "ps-2 pe-1",
  headerContent: "gap-1",
  headerCellSelected: "bg-primary/10",
  headerCellDragging: "opacity-50",
  groupCell: "border-b border-e border-border px-2",
  get sortIndicator(): string {
    return `rounded-(--radius-md) text-muted-foreground ${motionClass("colors")} ${feedback.hoverClass} active:bg-foreground/15`;
  },
  sortAscending: sortChosen,
  sortDescending: sortChosen,
  // A terminal's columns stand apart by their spaces: the handle shows,
  // faint, only while the pointer is on it.
  resizeHandle: terminal
    ? "group-hover:bg-muted-foreground/40 group-active:bg-primary"
    : "bg-border group-hover:bg-primary group-active:bg-primary",
  moveIndicator: "bg-primary",
  row: "border-b border-border/60",
  rowOdd: "bg-muted/60",
  rowHover: "bg-muted",
  rowSelected: "bg-primary/12",
  rowActive: "bg-muted",
  cell: "px-2",
  cellSelected: "border border-primary",
  cellColumnSelected: "bg-primary/8",
  cellActive: "border border-primary/50",
  rowHeader: "text-muted-foreground",
  fixedEdge: "bg-border",
};
