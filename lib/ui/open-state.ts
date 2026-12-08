// The state a composition root keeps and hands to its parts: the open flag it controls or owns,
// the slot a Trigger fills before Content reads it, and the items the `…Item` parts register.

import { signal } from "nsh";

/** Controlled/uncontrolled open flag shared by composition roots. */
export type OpenState = {
  open: () => boolean;
  setOpen: (next: boolean, reason?: string) => void;
};

/** What a root's `onOpenChange` gets. */
export type OpenChangeEvent<Reason extends string = string> = {
  open: boolean;
  reason: Reason;
};

/** The open flag of a composition root: the app's `open` when it gives one, else its own. */
export function createOpenState<Reason extends string = string>(options: {
  open?: boolean | null;
  defaultOpen?: boolean;
  onOpenChange?: (event: OpenChangeEvent<Reason>) => void;
}): OpenState {
  const uncontrolled = signal(options.defaultOpen ?? false);
  return {
    open: () => (options.open != null ? Boolean(options.open) : uncontrolled()),
    setOpen: (next, reason = "triggerPress") => {
      if (options.open == null) uncontrolled.set(next);
      options.onOpenChange?.({ open: next, reason: reason as Reason });
    },
  };
}

/**
 * A part another part reads when it lays out: filled by the first, read by the second. `T` is what
 * the reading part calls it with — the element a Trigger part built once for the base component to
 * place, or a function a part hands back that rebuilds what it draws (a multiple combobox's chips,
 * which follow the chosen values).
 */
export type Slot<T = unknown> = {
  get: () => T | undefined;
  set: (value: T) => void;
};

/** A mutable slot: one part fills it, another reads it when it lays out. */
export function createSlot<T = unknown>(): Slot<T> {
  let value: T | undefined;
  return {
    get: () => value,
    set: (next) => {
      value = next;
    },
  };
}
