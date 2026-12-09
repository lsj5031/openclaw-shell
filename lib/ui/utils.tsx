// Shared pure component utilities: class merging (`mergeClasses`, `joinClass`), reactive props
// (`Live`, `read`), and string-to-Text child wrapping (`AsText`).
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import type { ImageStyle, JSX, TextProps, TextStyle, ViewStyle } from "nsh";
import { platform, split, Text } from "nsh";

/** Whether the screen has a pointer (a desktop): a look reads it for what only a pointer has, a hover, a
 * footer at the trailing edge, a narrower card than a touch screen's. */
export const pointer = platform.desktop;

/**
 * A selection's highlight as a class on the view around the text (`selection:bg-*`): the brand at
 * 25%, the tint `editorClasses.selection` gives a chosen passage and the one every field hands its
 * text (`fieldText`'s `selectionColor`). A view wears it whether or not it is `selectable`: the
 * texts inside a selectable view, and the ones that select on their own (`userSelect: "text"`),
 * take the nearest view's color.
 */
export const selectionClass = "selection:bg-brand/25";

/** A part's classes by name (`RichEditorClasses`'s `nodes`, `marks`): a node type's, a mark's. The
 * map an app writes to restyle one node or mark and keep the look's others, through
 * `mergeClasses`. */
export type PartMap = { [name: string]: string | null | undefined };

/** A part's classes: the classes themselves, or a map of them by name, as a rich document has. */
type PartClasses = string | PartMap | null | undefined;

/**
 * `consumer` over `base`, part by part: a string goes after ours, `null` drops ours, and a part it
 * leaves out (or `undefined`) keeps ours. A part that is a map (`RichEditorClasses`'s `nodes`,
 * `marks`) merges name by name the same way, so the app overrides one node or mark and keeps the
 * look's others.
 */
export function mergeClasses<C extends { [K in keyof C]?: PartClasses }>(
  base: C,
  consumer?: C | null,
): C {
  if (consumer == null) return base;
  const merged: C = { ...base };
  for (const key of Object.keys(consumer) as (keyof C)[]) {
    const next = consumer[key];
    if (next === undefined) continue;
    if (next === null) {
      delete merged[key];
      continue;
    }
    const prior = merged[key];
    merged[key] = (
      typeof next === "string"
        ? (joinClass(typeof prior === "string" ? prior : "", next) ?? "")
        : mergePartMap(typeof prior === "object" && prior !== null ? prior : undefined, next)
    ) as C[keyof C];
  }
  return merged;
}

/** `consumer`'s classes over `base`'s, name by name, as `mergeClasses` merges the parts themselves. */
function mergePartMap(base: PartMap | undefined, consumer: PartMap): PartMap {
  const merged: PartMap = { ...base };
  for (const [name, classes] of Object.entries(consumer)) {
    if (classes === undefined) continue;
    if (classes === null) {
      delete merged[name];
      continue;
    }
    const prior = merged[name];
    merged[name] = joinClass(prior, classes) ?? "";
  }
  return merged;
}

/**
 * The test id of a part a component draws itself, derived from the one the app gave the component:
 * `<testID>-<part>`, and none when the app gave none. A component never names a part on its own.
 */
export function partTestID(testID: string | undefined, part: string): string | undefined {
  return testID ? `${testID}-${part}` : undefined;
}

/**
 * `base`'s classes with `extra`'s after them: no `extra` keeps `base` as it is, and a `base` that
 * is absent leaves `extra` alone (a part with no default class of its own). An empty string is
 * absent too, so a look that says it has no class never drops the one it is joined with.
 */
export function joinClass(base: string, extra?: string | null): string;
export function joinClass(
  base: string | null | undefined,
  extra?: string | null,
): string | undefined;
export function joinClass(
  base: string | null | undefined,
  extra?: string | null,
): string | undefined {
  const prior = base || undefined;
  const next = extra || undefined;
  if (prior && next) return `${prior} ${next}`;
  return next ?? prior;
}

/**
 * A value, or a function reading it where the look is applied (a signal): read at draw time, a
 * signal's value stays live.
 */
export type Live<T> = T | (() => T);

/** `v`, read where it is applied: the value itself, or what its accessor returns then. */
export const read = <T,>(v: Live<T> | undefined): T | undefined =>
  typeof v === "function" ? (v as () => T)() : v;

/**
 * What `AsText` takes: the text props, which a string or number child's `Text` wears, and any
 * child to draw. An element child is drawn as it is, so the props of the text do not reach it.
 */
export type AsTextProps = Omit<TextProps, "children"> & {
  children?: string | number | JSX.Element;
};

/**
 * One child, drawn as its control's text: a string or number is a `Text`; an array draws its
 * items this way (each string or number a `Text` of its own, an icon as it is); a getter (a child
 * that changes, `{label()}` among other children) is followed the same way where it is drawn;
 * anything else (an element) is drawn as given.
 */
function draw(
  kids: JSX.Element,
  text: AsTextProps,
  extra?: Partial<Omit<TextProps, "children" | "class" | "classList" | "style">>,
): JSX.Element {
  if (typeof kids === "string" || typeof kids === "number") {
    // The text's own inputs are read here, on the node that wears them: a class or style that
    // changes redraws the `Text`, not the children around it.
    return (
      <Text {...extra} class={text.class} classList={text.classList} style={text.style}>
        {kids}
      </Text>
    );
  }
  if (Array.isArray(kids)) {
    return kids.map((kid) => draw(kid, text, extra));
  }
  if (typeof kids === "function") {
    const getter = kids as () => JSX.Element;
    return () => draw(getter(), text, extra);
  }
  return kids;
}

/**
 * A control's children, drawn as its text: each string or number among them is a `Text` in
 * the control's label style, and everything else is drawn as it is — an element the control
 * lays out itself, or a child that changes, which arrives as a getter the renderer follows. A
 * component, so its props are getters, read where they are applied: place it where the children
 * are drawn, `<AsText style={look()}>{props.children}</AsText>`, and the one read of
 * `props.children` is the child position — a look in `style` is re-read on every style the
 * `Text` applies, and a child that reads a signal updates where it is drawn
 * (`references/nsh/website/docs/jsx-and-components.md`, "read it once, in the place where the
 * children go"). A control hands screen readers its name through `accessibilityLabel`; a view
 * with none is read as the texts inside it, which is what the children drawn here say.
 */
export function AsText(props: AsTextProps) {
  // Everything but the text's own inputs goes on the `Text` as given. Read in place in the render
  // below, as the children and the look are, so a prop that changes re-reads where it is applied.
  const [, extra] = split(props, ["children", "class", "classList", "style"]);
  return (
    <>
      {(() => {
        // Read once, here where the children are drawn: each string or number becomes text,
        // anything else stays as it is. The text's class and style are read on the `Text` itself,
        // so they follow where they are applied without rebuilding the children.
        return draw(props.children, props, extra);
      })()}
    </>
  );
}

/**
 * A state a look's classes can carry: NSH's own state variants, which follow the view's
 * `accessibilityState` and pointer. A class under one applies only in that state.
 */
export type LookState =
  | "aria-busy"
  | "aria-invalid"
  | "hover"
  | "active"
  | "focus"
  | "focus-visible"
  | "focus-within"
  | "disabled"
  | "selected"
  | "checked"
  | "indeterminate"
  | "aria-pressed"
  | "aria-expanded";

/** A look's style keys an app restyles with `class`, and the class each becomes. */
const CLASS_KEYS = {
  // physical: a map from the style keys a look writes to their classes, which keep the same side
  backgroundColor: "bg",
  borderColor: "border",
  borderTopColor: "border-t",
  borderRightColor: "border-r",
  borderBottomColor: "border-b",
  borderLeftColor: "border-l",
  borderStartColor: "border-s",
  borderEndColor: "border-e",
  borderWidth: "border",
  borderTopWidth: "border-t",
  borderRightWidth: "border-r",
  borderBottomWidth: "border-b",
  borderLeftWidth: "border-l",
  borderStartWidth: "border-s",
  borderEndWidth: "border-e",
  borderRadius: "rounded",
  borderTopLeftRadius: "rounded-tl",
  borderTopRightRadius: "rounded-tr",
  borderBottomRightRadius: "rounded-br",
  borderBottomLeftRadius: "rounded-bl",
  borderTopStartRadius: "rounded-ss",
  borderTopEndRadius: "rounded-se",
  borderBottomStartRadius: "rounded-es",
  borderBottomEndRadius: "rounded-ee",
  color: "text",
  tintColor: "tint",
  opacity: "opacity",
} as const;

/** The style keys a look can write as a class. */
type ClassKey = keyof typeof CLASS_KEYS;

/**
 * The `tint-*` classes in `classes` (any state variant of them too): an app's class on a control
 * that holds an icon, cut down to what recolours the icon. A tint is not inherited, so it must sit
 * on the icon itself; a control hands this much of its class to its icon and keeps the rest.
 */
export function tintClass(classes?: string | null): string | undefined {
  const names = (classes ?? "")
    .split(/\s+/)
    .filter((name) => name.slice(name.lastIndexOf(":") + 1).startsWith("tint-"));
  return names.length ? names.join(" ") : undefined;
}

/** Keys whose number is a length (`px`); `opacity` is a plain number. */
const UNITLESS = new Set<ClassKey>(["opacity"]);

/**
 * The class a text or icon colour becomes, under `state` when given: `lookClasses({ color }, state)`
 * for the call sites that have nothing else to split.
 */
export function inkClass(color: TextStyle["color"], state?: LookState): string {
  return lookClasses({ color }, state).class;
}

/**
 * A look's style split in two: the fill, edge, corner, ink and opacity as classes (under `state`,
 * when given), and what is left over as `rest`. A caller applies BOTH: `class` on the view and
 * `rest` as its style, or the part of the look a class could not say (shadows, transforms,
 * materials, layout) is lost. For a state call, `rest` is that state's remainder: the keys of
 * `style` that did not become a class under the state, to be applied as that state's own style.
 * An app's `class` comes after a component's classes and wins over them, as a later class does;
 * `rest` as style would win over every class, so a look keeps in it only what a class cannot say.
 */
export function lookClasses<T extends ViewStyle | TextStyle | ImageStyle>(
  style: T | null | undefined,
  state?: LookState,
): { class: string; rest: T | undefined } {
  if (!style) return { class: "", rest: undefined };
  const names: string[] = [];
  const rest: Record<string, unknown> = {};
  let restCount = 0;
  for (const [key, value] of Object.entries(style)) {
    // `hasOwn`, so a style key such as `constructor` is never read off the object's prototype.
    const prefix = Object.hasOwn(CLASS_KEYS, key) ? CLASS_KEYS[key as ClassKey] : undefined;
    if (prefix === undefined || value === undefined || value === null) {
      if (value !== undefined) {
        rest[key] = value;
        restCount++;
      }
      continue;
    }
    if (typeof value === "number") {
      names.push(`${prefix}-[${value}${UNITLESS.has(key as ClassKey) ? "" : "px"}]`);
    } else if (typeof value === "string") {
      names.push(`${prefix}-[${value.trim().replace(/\s+/g, "_")}]`);
    } else {
      rest[key] = value;
      restCount++;
    }
  }
  const at = state ? `${state}:` : "";
  return {
    class: names.map((name) => at + name).join(" "),
    rest: restCount ? (rest as T) : undefined,
  };
}
