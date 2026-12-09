// A desktop window's title bar and the window controls it holds: the bar that drags a window whose
// title bar is hidden, the window buttons of a frameless window, and the edges that resize it.

import type { StyleProp, ViewProps, ViewStyle } from "nsh";
import { computed, reduceMotion, split, View } from "nsh";
import { TitleBar as BaseTitleBar, type TitleBarProps as BaseTitleBarProps } from "nsh/base";
import {
  currentWindow,
  isAvailable,
  type ResizeEdge,
  type WindowControl,
  type WindowRef,
} from "nsh/desktop";
import { t } from "nsh/i18n";

import { alpha, colors, motion, stroke, surface, tints, windowChrome } from "../../lib/ui/theme";
import { Icon, Plus, X } from "../../lib/ui/icons";
import { cssMotion } from "../../lib/ui/motion";
import { joinClass, lookClasses } from "../../lib/ui/utils";

/** How tall a title bar is when the window reports no height of its own. */
export const TITLE_BAR_HEIGHT = 40;

/** The side of a traffic light: the window controls' own geometry, private to this bar. */
const TRAFFIC_LIGHT = 12;

/** How wide a caption button is: the bar's height, a little wider; private to this bar. */
const CAPTION_BUTTON = 46;

/** A window's controls as the platform draws them: `traffic-lights`, macOS's three discs at the
 * leading end of the bar; `caption`, Windows' and Linux's cells at its trailing end. */
export type WindowControlsVariant = "traffic-lights" | "caption";

/** A title bar's props: every `nsh/base` `TitleBar` prop passes through; `style` goes over the outer bar, and `contentStyle` styles the inner content row. `class` and `contentClass` come after the look's classes. */
export type TitleBarProps = BaseTitleBarProps & {
  /** Style applied to the inner content row (use this for horizontal padding so the outer bar keeps `nsh/base`'s automatic window-control inset).
   * @default undefined
   */
  contentStyle?: StyleProp<ViewStyle>;
  /** Classes on the inner content row, after the look's.
   * @default undefined
   */
  contentClass?: string;
};

/**
 * A desktop window's title bar built on `nsh/base`'s `TitleBar`: the row that drags the window
 * while its title bar is hidden, zooming or maximizing on double click, and at least
 * `TITLE_BAR_HEIGHT` tall while automatically clearing the current window's system buttons
 * (including across split views and full-screen transitions). Its children are the app's — a logo,
 * the document's name, a search field, a button — and the views inside that take presses stay
 * clickable. Use `contentStyle` for extra padding inside the bar rather than `style` padding, which
 * would replace the system inset.
 *
 * It draws nothing where there is no window of the app's own (the web, phones): a browser's page
 * has the browser's window, and a phone has no title bar to hide.
 */
export function TitleBar(props: TitleBarProps) {
  // No window, no bar: this is chrome for a window the app draws itself.
  if (!isAvailable) return null;
  const [, rest] = split(props, ["style", "contentStyle", "contentClass", "class", "children"]);
  const look = titleBarLook;
  const root = computed(() => lookClasses(look.root()));
  const content = computed(() => lookClasses(look.content()));
  return (
    <BaseTitleBar
      {...rest}
      class={joinClass(root().class, props.class)}
      style={[root().rest, props.style ?? null]}
    >
      <View
        class={joinClass(content().class, props.contentClass)}
        style={[content().rest, props.contentStyle ?? null]}
      >
        {props.children}
      </View>
    </BaseTitleBar>
  );
}

/** A window's controls' props: every `nsh` view prop passes through; `style` goes over the
 * look's. */
export type WindowControlsProps = ViewProps & {
  /** Default `traffic-lights`.
   * @default "traffic-lights"
   */
  variant?: WindowControlsVariant;
};

/**
 * The window buttons of a frameless window (`frame: "none"`), which the app draws itself:
 * `traffic-lights`, macOS's close, minimize and zoom discs at the leading end of the bar — their
 * glyphs shown while the pointer is over them, grey while the window is in the background — or
 * `caption`, Windows' and Linux's minimize, maximize and close cells filling the bar's height at
 * its trailing end, the close cell washing the danger tint while the pointer is on it.
 *
 * Each button is the system's button, not a picture of one: the platform hit-tests it as that
 * button (Windows 11's snap layouts over maximize) and carries out the press, and assistive
 * technologies see a button with its name. The window it acts on is the one the bar renders in.
 */
export function WindowControls(props: WindowControlsProps) {
  const [, rest] = split(props, ["variant", "style", "class"]);
  if ((props.variant ?? "traffic-lights") === "caption") {
    const caption = computed(() => lookClasses(titleBarLook.controls("caption")));
    return (
      <View
        {...rest}
        class={joinClass(caption().class, props.class)}
        style={[caption().rest, props.style ?? null]}
      >
        <Cell control="minimize" />
        <Cell control="maximize" />
        <Cell control="close" />
      </View>
    );
  }
  const lights = computed(() => lookClasses(titleBarLook.controls("traffic-lights")));
  return (
    <View
      {...rest}
      // The glyphs show while the pointer is over the lights, as the system's do: the row is the
      // hover group, so moving along it keeps all three in.
      class={joinClass("group", joinClass(lights().class, props.class))}
      style={[lights().rest, props.style ?? null]}
    >
      <Light control="close" />
      <Light control="minimize" />
      <Light control="maximize" />
    </View>
  );
}

/**
 * The edges and corners of a frameless window, which resize it: eight strips over the window's
 * border, the four corners 12 points square and the edges 5 thick between them. Draw it as the
 * last child of the window's root, which is the box the strips sit at the edges of.
 */
export function WindowResizeEdges() {
  return (
    <>
      <Each of={edges}>
        {(edge) => <View desktop={{ windowResize: edge() }} style={titleBarLook.resize(edge())} />}
      </Each>
    </>
  );
}

// Private helpers & looks

/** The gap between two traffic lights. */
const lightGap = 8;

/** The room a title bar keeps between its content and the system's window buttons. */
const barPad = 12;

/** A resize strip's thickness, and the corner its own strip takes. */
const resizeEdge = 5;
const resizeCorner = 12;

/**
 * The boxes the resize strips take in a window: the four edges between the corners, and the four
 * corners.
 *
 * physical: a window's edges are the platform's, not the text direction's — the left edge stays
 * left in a right-to-left interface, and so does the strip that resizes it.
 */
const resizeBoxes: Record<ResizeEdge, ViewStyle> = {
  top: { top: 0, left: resizeCorner, right: resizeCorner, height: resizeEdge },
  bottom: { bottom: 0, left: resizeCorner, right: resizeCorner, height: resizeEdge },
  left: { left: 0, top: resizeCorner, bottom: resizeCorner, width: resizeEdge },
  right: { right: 0, top: resizeCorner, bottom: resizeCorner, width: resizeEdge },
  topLeft: { top: 0, left: 0, width: resizeCorner, height: resizeCorner },
  topRight: { top: 0, right: 0, width: resizeCorner, height: resizeCorner },
  bottomLeft: { bottom: 0, left: 0, width: resizeCorner, height: resizeCorner },
  bottomRight: { bottom: 0, right: 0, width: resizeCorner, height: resizeCorner },
};

/** The words assistive technologies read for a traffic light: macOS's names, `Zoom` for the
 * green one. Read where the light draws it, so a language change lands. */
function lightLabel(control: WindowControl): string {
  switch (control) {
    case "close":
      return t("ui.titleBar.close");
    case "minimize":
      return t("ui.titleBar.minimize");
    case "maximize":
      return t("ui.titleBar.zoom");
  }
}

/** The words assistive technologies read for a caption button: Windows' and Linux's names,
 * `Maximize` for the one macOS calls `Zoom`. */
function cellLabel(control: WindowControl): string {
  switch (control) {
    case "close":
      return t("ui.titleBar.close");
    case "minimize":
      return t("ui.titleBar.minimize");
    case "maximize":
      return t("ui.titleBar.maximize");
  }
}

/**
 * The traffic lights' hues: macOS's own, fixed whatever the theme (they say which system the window
 * is on, not which theme the app wears). They are the theme package's `windowChrome`, a platform
 * constant rather than a role: the glyph's ink is half-black over them, their hairline edge an
 * eighth of it, and an inactive window's discs a light wash of the theme's ink.
 */
const lightTone = (control: WindowControl): string =>
  ({
    close: windowChrome.close,
    minimize: windowChrome.minimize,
    maximize: windowChrome.zoom,
  })[control];

/** A title bar's parts as the styles they wear: spread each one. */
interface TitleBarLook {
  /** The outer bar (`BaseTitleBar`): at least `TITLE_BAR_HEIGHT` tall, on the inset fill with a hairline under it. */
  root(): ViewStyle;
  /** The inner content row: fills the remaining bar after `BaseTitleBar`'s automatic button inset. */
  content(): ViewStyle;
  /** The window buttons' row: the traffic lights' group, or the caption buttons' cells. */
  controls(variant: WindowControlsVariant): ViewStyle;
  /** A traffic light: a disc in its tone, grey while the window is in the background. */
  light(control: WindowControl, active: boolean): ViewStyle;
  /** The box a traffic light's glyph is drawn in; `glyphClass` shows it while the pointer is over the lights. */
  glyph(): ViewStyle;
  /** A caption button's cell, which fills the bar's height. */
  cell(): ViewStyle;
  /** A resize strip, at the edge or corner of the window it is in. */
  resize(edge: ResizeEdge): ViewStyle;
}

/** Read the enclosing window handle synchronously during component setup, or `null` outside one. */
function activeWindow(): WindowRef | null {
  if (!isAvailable) return null;
  try {
    return currentWindow();
  } catch {
    return null;
  }
}

/**
 * A title bar's look, from the platform: macOS's traffic lights in the system's hues on the bar of
 * an inset fill, or Windows' and Linux's caption cells at the trailing end, the glyphs' ink over
 * them and the close cell washing the danger tint while the pointer is on it. The inner row keeps
 * `barPad` (12 points) around its children while `BaseTitleBar` pads the outer bar clear of the
 * system's window controls.
 */
const titleBarLook: TitleBarLook = {
  root: (): ViewStyle => ({
    minHeight: TITLE_BAR_HEIGHT,
    flexShrink: 0,
    alignItems: "stretch",
    backgroundColor: surface("inset").style.backgroundColor,
    borderBottomWidth: stroke.hairline,
    borderBottomColor: colors.line,
  }),
  content: (): ViewStyle => ({
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: barPad,
  }),
  controls: (variant: WindowControlsVariant): ViewStyle =>
    variant === "caption"
      ? { flexDirection: "row", alignSelf: "stretch" }
      : { flexDirection: "row", alignItems: "center", gap: lightGap },
  light: (control: WindowControl, active: boolean): ViewStyle => ({
    width: TRAFFIC_LIGHT,
    height: TRAFFIC_LIGHT,
    borderRadius: TRAFFIC_LIGHT / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: active ? lightTone(control) : alpha(colors.foreground, 0.14),
    borderWidth: stroke.hairline,
    borderColor: windowChrome.edge,
    transitionProperty: reduceMotion() ? "none" : "background-color, border-color",
    ...cssMotion(motion.state),
  }),
  glyph: (): ViewStyle => ({
    alignItems: "center",
    justifyContent: "center",
    transitionProperty: reduceMotion() ? "none" : "opacity",
    ...cssMotion(motion.state),
  }),
  cell: (): ViewStyle => ({
    width: CAPTION_BUTTON,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    transitionProperty: reduceMotion() ? "none" : "background-color",
    ...cssMotion(motion.state),
  }),
  resize: (edge: ResizeEdge): ViewStyle => ({ position: "absolute", ...resizeBoxes[edge] }),
};

/** The eight edges and corners, in the order they are drawn. */
const edges: ResizeEdge[] = [
  "top",
  "bottom",
  "left",
  "right",
  "topLeft",
  "topRight",
  "bottomLeft",
  "bottomRight",
];

/** A traffic light's glyph: hidden until the pointer is over the lights' row (its hover group). */
const glyphClass = "opacity-0 group-hover:opacity-100";

/** A traffic light: its disc, the window's own button, and the glyph shown while the pointer is
 * over the lights. */
function Light(props: { control: WindowControl }) {
  const look = titleBarLook;
  const win = activeWindow();
  const light = () => look.light(props.control, win ? (win.state()?.focused ?? true) : true);
  const disc = computed(() => lookClasses(light()));
  return (
    <View
      desktop={{ windowControl: props.control }}
      role="button"
      accessibilityLabel={lightLabel(props.control)}
      class={disc().class}
      style={disc().rest}
    >
      <View class={glyphClass} style={look.glyph()}>
        {lightGlyph(props.control)}
      </View>
    </View>
  );
}

/** A caption button: its cell, the window's own button, and its glyph in the bar's ink. */
function Cell(props: { control: WindowControl }) {
  const look = titleBarLook;
  const cell = computed(() => lookClasses(look.cell()));
  // The close cell turns red under the pointer; the others take a light wash.
  const hover = (): ViewStyle => ({
    backgroundColor: props.control === "close" ? tints.destructive : alpha(colors.foreground, 0.06),
  });
  return (
    <View
      desktop={{ windowControl: props.control }}
      role="button"
      accessibilityLabel={cellLabel(props.control)}
      class={joinClass(cell().class, lookClasses(hover(), "hover").class)}
      style={[cell().rest]}
    >
      {captionGlyph(props.control)}
    </View>
  );
}

/** A traffic light's glyph, in the system's ink: close's cross, minimize's bar and zoom's plus. */
function lightGlyph(control: WindowControl) {
  const ink = windowChrome.ink;
  switch (control) {
    case "close":
      return <Icon icon={X} size={8} tint={ink} weight={2} />;
    case "minimize":
      return <View style={{ width: 6, height: 1.5, borderRadius: 1, backgroundColor: ink }} />;
    case "maximize":
      return <Icon icon={Plus} size={8} tint={ink} weight={2} />;
  }
}

/** A caption button's glyph, in the bar's ink: minimize's bar, maximize's box and close's cross. */
function captionGlyph(control: WindowControl) {
  switch (control) {
    case "close":
      return <Icon icon={X} size={12} tint={colors.foreground} weight={1.25} />;
    case "minimize":
      return <View style={{ width: 10, height: 1, backgroundColor: colors.foreground }} />;
    case "maximize":
      return (
        <View
          style={{
            width: 10,
            height: 10,
            borderRadius: 1.5,
            borderWidth: stroke.hairline,
            borderColor: colors.foreground,
          }}
        />
      );
  }
}
