// The chat column shared by transcript turns, the approval card and the composer: one maximum width
// and one side inset inside the chat pane, so every block lines up at both window sizes.
import type { ViewStyle } from "nsh";

/** The widest the chat column gets, in points. */
export const CHAT_COLUMN_MAX_WIDTH = 860;

/** The side inset from the chat pane's edges, in points. */
export const CHAT_COLUMN_INSET = 16;

/** The column in a pane or padded viewport: full width up to the limit, centered. */
export const chatColumn: ViewStyle = {
  width: "100%",
  maxWidth: CHAT_COLUMN_MAX_WIDTH,
  alignSelf: "center",
};

/** The pane frame around a chat column: keeps the same side inset as the transcript viewport. */
export const chatColumnFrame: ViewStyle = {
  width: "100%",
  paddingHorizontal: CHAT_COLUMN_INSET,
};
