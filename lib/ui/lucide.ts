// Lucide's icons as `IconNode`s: the path data of Lucide 1.43.0, drawn by `drawIcon` in
// `icon-drawing.ts`. Vendored as data so the app needs no package: each entry is Lucide's own
// element list, one to one. Lucide: ISC License.

/** One element of an icon: its SVG tag and its attributes. */
export type IconNode = [string, Record<string, string | number>][];

/** Lucide [`arrow-down`](https://lucide.dev/icons/arrow-down). */
export const ArrowDown: IconNode = [
  ["path", { d: "M12 5v14" }],
  ["path", { d: "m19 12-7 7-7-7" }],
];

/** Lucide [`arrow-left`](https://lucide.dev/icons/arrow-left). */
export const ArrowLeft: IconNode = [
  ["path", { d: "m12 19-7-7 7-7" }],
  ["path", { d: "M19 12H5" }],
];

/** Lucide [`arrow-right`](https://lucide.dev/icons/arrow-right). */
export const ArrowRight: IconNode = [
  ["path", { d: "M5 12h14" }],
  ["path", { d: "m12 5 7 7-7 7" }],
];

/** Lucide [`arrow-up`](https://lucide.dev/icons/arrow-up). */
export const ArrowUp: IconNode = [
  ["path", { d: "m5 12 7-7 7 7" }],
  ["path", { d: "M12 19V5" }],
];

/** Lucide [`check`](https://lucide.dev/icons/check). */
export const Check: IconNode = [
  ["path", { d: "M20 6 9 17l-5-5" }],
];

/** Lucide [`chevron-down`](https://lucide.dev/icons/chevron-down). */
export const ChevronDown: IconNode = [
  ["path", { d: "m6 9 6 6 6-6" }],
];

/** Lucide [`chevron-left`](https://lucide.dev/icons/chevron-left). */
export const ChevronLeft: IconNode = [
  ["path", { d: "m15 18-6-6 6-6" }],
];

/** Lucide [`chevron-right`](https://lucide.dev/icons/chevron-right). */
export const ChevronRight: IconNode = [
  ["path", { d: "m9 18 6-6-6-6" }],
];

/** Lucide [`circle-check`](https://lucide.dev/icons/circle-check). */
export const CircleCheck: IconNode = [
  ["circle", { cx: "12", cy: "12", r: "10" }],
  ["path", { d: "m16 9-5.5 5.5L8 12" }],
];

/** Lucide [`circle-x`](https://lucide.dev/icons/circle-x). */
export const CircleX: IconNode = [
  ["circle", { cx: "12", cy: "12", r: "10" }],
  ["path", { d: "m15 9-6 6" }],
  ["path", { d: "m9 9 6 6" }],
];

/** Lucide [`copy`](https://lucide.dev/icons/copy). */
export const Copy: IconNode = [
  ["rect", { width: "14", height: "14", x: "8", y: "8", rx: "2", ry: "2" }],
  ["path", { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" }],
];

/** Lucide [`download`](https://lucide.dev/icons/download). */
export const Download: IconNode = [
  ["path", { d: "M12 15V3" }],
  ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }],
  ["path", { d: "m7 10 5 5 5-5" }],
];

/** Lucide [`file-archive`](https://lucide.dev/icons/file-archive). */
export const FileArchive: IconNode = [
  ["path", { d: "M13.659 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v11.5" }],
  ["path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }],
  ["path", { d: "M8 12v-1" }],
  ["path", { d: "M8 18v-2" }],
  ["path", { d: "M8 7V6" }],
  ["circle", { cx: "8", cy: "20", r: "2" }],
];

/** Lucide [`file-code`](https://lucide.dev/icons/file-code). */
export const FileCode: IconNode = [
  ["path", { d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }],
  ["path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }],
  ["path", { d: "M10 12.5 8 15l2 2.5" }],
  ["path", { d: "m14 12.5 2 2.5-2 2.5" }],
];

/** Lucide [`file-image`](https://lucide.dev/icons/file-image). */
export const FileImage: IconNode = [
  ["path", { d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }],
  ["path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }],
  ["circle", { cx: "10", cy: "12", r: "2" }],
  ["path", { d: "m20 17-1.296-1.296a2.41 2.41 0 0 0-3.408 0L9 22" }],
];

/** Lucide [`file-text`](https://lucide.dev/icons/file-text). */
export const FileText: IconNode = [
  ["path", { d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }],
  ["path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }],
  ["path", { d: "M10 9H8" }],
  ["path", { d: "M16 13H8" }],
  ["path", { d: "M16 17H8" }],
];

/** Lucide [`info`](https://lucide.dev/icons/info). */
export const Info: IconNode = [
  ["circle", { cx: "12", cy: "12", r: "10" }],
  ["path", { d: "M12 16v-4" }],
  ["path", { d: "M12 8h.01" }],
];

/** Lucide [`panel-left`](https://lucide.dev/icons/panel-left). */
export const PanelLeft: IconNode = [
  ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
  ["path", { d: "M9 3v18" }],
];

/** Lucide [`panel-left-close`](https://lucide.dev/icons/panel-left-close). */
export const PanelLeftClose: IconNode = [
  ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
  ["path", { d: "M9 3v18" }],
  ["path", { d: "m16 15-3-3 3-3" }],
];

/** Lucide [`panel-left-open`](https://lucide.dev/icons/panel-left-open). */
export const PanelLeftOpen: IconNode = [
  ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
  ["path", { d: "M9 3v18" }],
  ["path", { d: "m14 9 3 3-3 3" }],
];

/** Lucide [`paperclip`](https://lucide.dev/icons/paperclip). */
export const Paperclip: IconNode = [
  ["path", { d: "m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" }],
];

/** Lucide [`plus`](https://lucide.dev/icons/plus). */
export const Plus: IconNode = [
  ["path", { d: "M5 12h14" }],
  ["path", { d: "M12 5v14" }],
];

/** Lucide [`search`](https://lucide.dev/icons/search). */
export const Search: IconNode = [
  ["path", { d: "m21 21-4.34-4.34" }],
  ["circle", { cx: "11", cy: "11", r: "8" }],
];

/** Lucide [`settings`](https://lucide.dev/icons/settings). */
export const SearchX: IconNode = [
  ["path", { d: "m13.5 8.5-5 5" }],
  ["path", { d: "m8.5 8.5 5 5" }],
  ["circle", { cx: "11", cy: "11", r: "8" }],
  ["path", { d: "m21 21-4.3-4.3" }],
];

export const Settings: IconNode = [
  ["path", { d: "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" }],
  ["circle", { cx: "12", cy: "12", r: "3" }],
];

/** Lucide [`square-pen`](https://lucide.dev/icons/square-pen). */
export const SquarePen: IconNode = [
  ["path", { d: "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" }],
  ["path", { d: "M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" }],
];

/** Lucide [`trash-2`](https://lucide.dev/icons/trash-2). */
export const Trash2: IconNode = [
  ["path", { d: "M10 11v6" }],
  ["path", { d: "M14 11v6" }],
  ["path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }],
  ["path", { d: "M3 6h18" }],
  ["path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }],
];

/** Lucide [`triangle-alert`](https://lucide.dev/icons/triangle-alert). */
export const TriangleAlert: IconNode = [
  ["path", { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" }],
  ["path", { d: "M12 9v4" }],
  ["path", { d: "M12 17h.01" }],
];

/** Lucide [`x`](https://lucide.dev/icons/x). */
export const X: IconNode = [
  ["path", { d: "M18 6 6 18" }],
  ["path", { d: "m6 6 12 12" }],
];
