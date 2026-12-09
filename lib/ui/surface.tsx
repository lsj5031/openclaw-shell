// What a section's surface looks like: the flat section finish, a themed surface and the one
// renderer of its shader, the backdrop blur band, and the inset track a toolbar sits in.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge); modified. See NOTICE.

import type { JSX, StyleProp, ViewProps, ViewStyle } from "nsh";
import { computed, Shader, ShaderEffect, shadersAvailable, split, untracked, View } from "nsh";

import {
  CAPSULE_CORNER,
  CAPSULE_RADIUS,
  colors,
  control,
  frameUniforms,
  resolveFrameCorners,
  rounded,
  shape,
  stroke,
  surface,
  surfaceBorderWidth,
  terminal,
  TERMINAL_COLUMN,
  TERMINAL_GAP,
  TERMINAL_ROW,
  type DecorativeMaterialId,
  type DynamicSurfaceUniforms,
  type ResolvedSurface,
  type SurfaceRole,
} from "./theme";
import { density } from "./sizes";

/** Options of `sectionSurface`. */
export interface SectionSurfaceOptions {
  /** Padded as a `Card`'s content (`density.pad`: 14 with a pointer, 16 on
   * a touch screen): rows (`listRow`) need it, their hover fill reaching
   * into it. Space other content with a `gap` (`density.gap`). */
  padded?: boolean;
}

/**
 * The flat surface a section's content sits on (a card's): the
 * card finish, one hairline edge, the container corners (`shape.container`). In the terminal a border whose
 * row and column on each side the padding fills out, so the content starts
 * one Cell inside it. Spread it into a view's `style`, then add the layout
 * (`overflow: "hidden"` for content that reaches its edges).
 */
export function sectionSurface(o?: SectionSurfaceOptions): ViewStyle {
  if (terminal) {
    return {
      borderWidth: stroke.hairline,
      borderColor: colors.border,
      paddingVertical: TERMINAL_ROW - 1,
      paddingHorizontal: 2 * TERMINAL_COLUMN - 1,
    };
  }
  const card = surface("card");
  return {
    backgroundColor: card.style.backgroundColor,
    ...rounded(shape.container),
    borderWidth: surfaceBorderWidth(card.style.borderColor as string | undefined),
    borderColor: card.style.borderColor,
    boxShadow: card.style.boxShadow,
    ...(o?.padded ? { padding: density.pad } : {}),
  };
}

/** The Tailwind radius steps a bare `rounded-*` names, in points. */
const RADIUS_STEP: Record<string, number> = {
  none: 0,
  xs: 2,
  sm: 4,
  md: 6,
  lg: 8,
  xl: 12,
  "2xl": 16,
  "3xl": 24,
};

/** NSH's rem, in points: `rounded-[0.5rem]` is 8. */
const REM_POINTS = 16;

/**
 * The corners a `rounded-*` side prefix names, in `resolveFrameCorners` order. The logical sides
 * (`s`, `e`, `ss`, `se`, `ee`, `es`) are read as left to right does, as the shader reads physical
 * corners only: start is the left, end the right.
 */
const RADIUS_SIDES: Record<string, readonly number[]> = {
  t: [0, 1],
  r: [1, 2],
  b: [2, 3],
  l: [0, 3],
  tl: [0],
  tr: [1],
  br: [2],
  bl: [3],
  s: [0, 3],
  e: [1, 2],
  ss: [0],
  se: [1],
  ee: [2],
  es: [3],
};

/** The radius a `rounded-*` value names, or `undefined` for one this library does not read. */
function classRadius(value: string): number | undefined {
  if (value === "full") return CAPSULE_RADIUS;
  if (value === "(--radius)" || value === "(--radius-md)") return shape.control;
  if (value === "(--radius-lg)") return shape.container;
  if (value === "(--radius-xl)") return shape.modal;
  if (value.startsWith("[") && value.endsWith("]")) {
    const raw = value.slice(1, -1);
    const rem = raw.endsWith("rem");
    const points = Number(raw.replace(/(?:px|rem)$/, "")) * (rem ? REM_POINTS : 1);
    return raw !== "" && Number.isFinite(points) ? points : undefined;
  }
  return RADIUS_STEP[value];
}

/**
 * The corner radii a frame's Tailwind `class` and `classList` draw, as the style a shader reads
 * (`resolveFrameCorners`, which `frameUniforms` runs). A later class wins and a variant
 * (`hover:rounded-*`) states no resting corner. `style` still wins over these: a frame lays this
 * before its own style.
 */
export function classCornerStyle(
  className?: string | null,
  classList?: Record<string, boolean | null | undefined>,
): ViewStyle | undefined {
  const corners: (number | undefined)[] = [undefined, undefined, undefined, undefined];
  let stated = false;
  const read = (name: string) => {
    // A variant states the corner only in that state; a bare `rounded` is the theme's base step.
    if (name.includes(":")) return;
    if (name === "rounded") {
      // Tailwind's bare step is the theme's `--radius`, which this library states as the control tier.
      for (let i = 0; i < corners.length; i++) corners[i] = shape.control;
      stated = true;
      return;
    }
    const match = /^rounded(?:-(tl|tr|br|bl|ss|se|ee|es|t|r|b|l|s|e))?-(.+)$/.exec(name);
    if (!match) return;
    const radius = classRadius(match[2]!);
    if (radius === undefined) return;
    const sides = match[1] ? RADIUS_SIDES[match[1]] : [0, 1, 2, 3];
    if (!sides) return;
    for (const side of sides) corners[side] = radius;
    stated = true;
  };
  for (const name of className?.split(/\s+/) ?? []) if (name) read(name);
  for (const [name, on] of Object.entries(classList ?? {})) if (on) read(name);
  if (!stated) return undefined;
  const style: ViewStyle = {};
  if (corners[0] !== undefined) style.borderTopLeftRadius = corners[0];
  if (corners[1] !== undefined) style.borderTopRightRadius = corners[1];
  if (corners[2] !== undefined) style.borderBottomRightRadius = corners[2];
  if (corners[3] !== undefined) style.borderBottomLeftRadius = corners[3];
  return style;
}

/**
 * The layer a surface's exact backdrop blur is drawn on (`ResolvedSurface.backdrop`), or `null`
 * when it has none. The blur and its mask live apart from the surface's own view because a mask
 * clips everything that view draws, its outer shadow too. The layer takes the corners `corner`
 * draws (the same read `frameUniforms` makes, a capsule as `CAPSULE_RADIUS`), so the blur is
 * clipped to the shape of the frame.
 */
export function backdropLayerStyle(
  look: ResolvedSurface | null | undefined,
  corner: StyleProp<ViewStyle>,
): ViewStyle | null {
  if (!look?.backdrop || terminal) return null;
  const [topLeft, topRight, bottomRight, bottomLeft] = resolveFrameCorners(corner).map((radius) =>
    radius === CAPSULE_CORNER ? CAPSULE_RADIUS : radius,
  );
  return {
    // physical: the corners are read in `resolveFrameCorners` order (top-left first), as the shader reads them.
    ...look.backdrop,
    borderTopLeftRadius: topLeft,
    borderTopRightRadius: topRight,
    borderBottomRightRadius: bottomRight,
    borderBottomLeftRadius: bottomLeft,
  };
}

/** Props of `SurfaceFrame`: every view prop, plus the surface to paint. */
export interface SurfaceFrameProps extends Omit<ViewProps, "children"> {
  /** The resolved surface to paint (`surface(role)`). */
  readonly look: ResolvedSurface;
  /** Uniforms laid over the effect's own, such as an animated `pressLight` or `clearMix`. */
  readonly uniforms?: DynamicSurfaceUniforms;
  /** Content drawn in the surface. Read once. */
  readonly children?: JSX.Element;
}

/**
 * The one renderer of a resolved surface's GPU effect. An effect that reads its children draws
 * them through `ShaderEffect`; one that reads what is behind the view, or neither, draws as a layer
 * under them. An effect that reads the frame's corner (`liquid-glass`) gets the radii the frame's
 * `style` draws, so its rim follows the drawn corner. Without an effect, in the terminal or
 * wherever shaders are unavailable, the same props paint a plain `View`. Every other view prop
 * lands on the outer node.
 *
 * A material with an exact blur keeps its fill, edge and outer shadow on the frame and draws its
 * blur on `look.backdrop`, a layer of its own (`backdropLayerStyle`): the first child, under the
 * effect and the content, so the mask that makes the blur exact does not clip the shadow. In the
 * `sample: "content"` branch the layer is the first child of the `ShaderEffect` as well, so the
 * children keep one parent; the effect then samples the content together with the blur layer.
 *
 * The outer node and the children's parent stay put when the theme or GPU changes: only the
 * effect layer and the backdrop layer, reactive children like the effect's, are redrawn. (Moving a layer-only child between two live parents aborts nsh 0.8.1
 * on macOS, `view.rs` `compact_leaves`.) Whether the children draw through the effect is chosen
 * when the frame is made.
 */
export function SurfaceFrame(props: SurfaceFrameProps) {
  const [, rest] = split(props, ["look", "uniforms", "children"]);
  // Read once in the body (`check:ui`).
  const kids = props.children;
  const effect = () => {
    const e = props.look.effect;
    return e && shadersAvailable() && !terminal ? e : null;
  };
  // The shader reads the corner the frame draws; a class states its corner too, and `style` wins.
  const uniforms = (e: NonNullable<ResolvedSurface["effect"]>) =>
    frameUniforms(
      e,
      [classCornerStyle(props.class, props.classList) ?? null, props.style ?? null],
      props.uniforms,
    );
  // The exact blur, under everything else the frame draws.
  const backdropLayer = () => {
    const style = backdropLayerStyle(props.look, [
      classCornerStyle(props.class, props.classList) ?? null,
      props.style ?? null,
    ]);
    return style ? <View style={style} /> : null;
  };
  const initial = untracked(effect);
  if (initial?.sample === "content") {
    // Drawn through the effect for the frame's life: the children keep this parent.
    return (
      <ShaderEffect
        source={(effect() ?? initial).source}
        uniforms={uniforms(effect() ?? initial)}
        maxSampleOffset={(effect() ?? initial).maxSampleOffset}
        ios={props.look.platformProps.ios}
        macos={props.look.platformProps.macos}
        windows={props.look.platformProps.windows}
        android={props.look.platformProps.android}
        {...rest}
      >
        {backdropLayer}
        {kids}
      </ShaderEffect>
    );
  }
  return (
    <View
      ios={props.look.platformProps.ios}
      macos={props.look.platformProps.macos}
      windows={props.look.platformProps.windows}
      android={props.look.platformProps.android}
      {...rest}
    >
      {backdropLayer}
      {() => {
        const e = effect();
        if (!e) return null;
        const fill: ViewStyle = {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          pointerEvents: "none",
        };
        return e.sample === "backdrop" ? (
          <ShaderEffect
            source={e.source}
            uniforms={uniforms(e)}
            maxSampleOffset={e.maxSampleOffset}
            style={fill}
          />
        ) : (
          <Shader source={e.source} uniforms={uniforms(e)} style={fill} />
        );
      }}
      {kids}
    </View>
  );
}

/** Props of `MaterialLayer`. */
export interface MaterialLayerProps {
  /** The surface whose effect is drawn, or a reactive reader; `null` or no effect draws nothing. */
  readonly look: ResolvedSurface | null | undefined | (() => ResolvedSurface | null | undefined);
  /** The host's style (or reader), of which the layer takes the corners. */
  readonly corner: ViewStyle | (() => ViewStyle);
  /** Animated uniforms; only those the effect declares are passed on. */
  readonly uniforms?: DynamicSurfaceUniforms;
}

/**
 * A surface's GPU effect and exact backdrop blur as a layer filling a host that keeps its own native
 * frame (a button, a sheet's panel): put it first among the host's children. The host's style
 * carries the fill, edge and shadow only; the blur is drawn here (`ResolvedSurface.backdrop`), so
 * its mask cannot clip the host's shadow. It takes no presses and is no node at all without an
 * effect or a backdrop layer, in the terminal or wherever shaders are unavailable.
 */
export function MaterialLayer(props: MaterialLayerProps) {
  return (
    <>
      {() => {
        const look = typeof props.look === "function" ? props.look() : props.look;
        const effect = look?.effect && shadersAvailable() ? look.effect : null;
        // The frame draws the backdrop layer too, so a surface with only a blur still gets one.
        if (!look || (!effect && !look.backdrop) || terminal) return null;
        const corner = typeof props.corner === "function" ? props.corner() : props.corner;
        const corners = Object.fromEntries(
          Object.entries(corner).filter(([key]) => /Radius$|^cornerCurve$/.test(key)),
        ) as ViewStyle;
        const declared = Object.fromEntries(
          Object.entries(props.uniforms ?? {}).filter(([key]) => key in (effect?.uniforms ?? {})),
        ) as DynamicSurfaceUniforms;
        return (
          <SurfaceFrame
            look={look}
            uniforms={declared}
            style={[
              {
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                pointerEvents: "none",
              },
              corners,
            ]}
          />
        );
      }}
    </>
  );
}

/** Props of `BackdropLayer`. */
export interface BackdropLayerProps {
  /** The surface whose exact blur is drawn, or a reactive reader; `null` or no blur draws nothing. */
  readonly look: ResolvedSurface | null | undefined | (() => ResolvedSurface | null | undefined);
  /** The host's style (or reader), of which the layer takes the corners. */
  readonly corner: ViewStyle | (() => ViewStyle);
}

/**
 * Only the exact blur of a surface (`ResolvedSurface.backdrop`) as a layer filling a host that
 * draws its own fill and shadow: put it first among the host's children. `MaterialLayer` draws it
 * with the effect; this is for a host that wants the blur and nothing else.
 */
export function BackdropLayer(props: BackdropLayerProps) {
  return (
    <>
      {() => {
        const look = typeof props.look === "function" ? props.look() : props.look;
        const corner = typeof props.corner === "function" ? props.corner() : props.corner;
        const style = backdropLayerStyle(look, corner);
        return style ? <View style={style} /> : null;
      }}
    </>
  );
}

/**
 * The blur of a surface as a plain `backdropFilter` on a host's own style, for a host that cannot
 * hold a layer (a base popup or an indicator whose children are not its own). It is the system's
 * blur of that radius rather than the exact one, and with no mask nothing clips the host's shadow.
 * Empty for a surface with no exact blur, whose `style` already carries its filter.
 */
export function hostBackdrop(look: ResolvedSurface | null | undefined): ViewStyle {
  const backdropFilter = look?.backdrop?.backdropFilter;
  return backdropFilter === undefined ? {} : { backdropFilter };
}

/**
 * The material a quiet button or toggle wears: the theme's face of its `secondary` or `outline`
 * variant, or of its selected state. `null` for the filled and destructive variants, a bare one at
 * rest, a disabled one, and a face with no surface of its own.
 */
export function buttonMaterial(
  variant: string,
  selected: boolean,
  disabled: boolean,
): ResolvedSurface | null {
  if (disabled || variant === "default" || variant === "destructive") return null;
  const button = control("button");
  if (selected) return button.selected.face?.surface ?? null;
  if (variant === "outline") return button.outline.resolvedFace?.surface ?? null;
  if (variant === "secondary") return button.secondary.face?.surface ?? null;
  return null;
}

/** Props of `ThemedSurface`. */
export interface ThemedSurfaceProps {
  /** Semantic surface the view paints (`surface(role)`). */
  readonly role: SurfaceRole;
  /**
   * A decorative material laid over the role (`"frosted"`, `"smoked"`, `"chrome-metal"`, ...): its
   * fill, edge, sheen and blur replace the role's material; the role keeps its corner, shadow and
   * elevation. A fixed-ink preset's text colour is `surface(role, { material }).ink`. Library components use roles only; this is for an app's own surfaces.
   */
  readonly material?: DecorativeMaterialId;
  /** Extra classes on the view. */
  readonly class?: string;
  /** Tailwind classes toggled on the view. */
  readonly classList?: Record<string, boolean | null | undefined>;
  /** Style laid over the surface's own style. */
  readonly style?: StyleProp<ViewStyle>;
  /** The view's test id. */
  readonly testID?: string;
  /** Content drawn in the surface. Read once and passed to whichever view paints it. */
  readonly children?: JSX.Element;
}

/**
 * A view painted with one semantic surface (`SurfaceFrame`). When that surface asks for a GPU
 * effect and this device can draw shaders, the effect samples what its `sample` says; otherwise
 * the same props paint a plain view, including in the terminal and wherever shaders are
 * unavailable.
 */
export function ThemedSurface(props: ThemedSurfaceProps) {
  // Read once in the body (`check:ui`); the frame follows `surface(role)` across theme switches. The
  // computed reads it once for the frame's look and its style both.
  const kids = props.children;
  const look = computed(() => surface(props.role, { material: props.material }));
  return (
    <SurfaceFrame
      look={look()}
      testID={props.testID}
      class={props.class}
      classList={props.classList}
      style={[look().style, props.style ?? null]}
    >
      {kids}
    </SurfaceFrame>
  );
}

/** Options of `ProgressiveBlur`. */
export interface ProgressiveBlurOptions {
  /** Which edge stays sharp. Default `top`. */
  readonly edge?: "top" | "bottom";
  /** Backdrop blur radius in points. Default 20. */
  readonly blur?: number;
  /** Where the mask reaches transparent, as a fraction of the bar. Default 0.68. */
  readonly fadeStop?: number;
}

/**
 * A backdrop blur that fades off one edge: NSH `backdropFilter: blur()` masked by a linear
 * gradient. The mask is opaque at the edge and clear by `fadeStop`, so content under the far
 * side stays sharp. Colors in the gradient are mask coverage, not paint.
 *
 * Private: the band below is the one caller; a section that wants the blur alone gets a
 * `ProgressiveBlur`.
 */
function progressiveBlurStyle(options?: ProgressiveBlurOptions): ViewStyle {
  const edge = options?.edge ?? "top";
  const blur = options?.blur ?? 20;
  const fadeStop = Math.round((options?.fadeStop ?? 0.68) * 100);
  const mask =
    edge === "bottom"
      ? `linear-gradient(to top, black 0%, transparent ${fadeStop}%)`
      : `linear-gradient(to bottom, black 0%, transparent ${fadeStop}%)`;
  return {
    backdropFilter: `blur(${blur}px)`,
    maskImage: mask,
  };
}

/** Props of `ProgressiveBlur`. */
export interface ProgressiveBlurProps extends ProgressiveBlurOptions {
  readonly class?: string;
  readonly style?: StyleProp<ViewStyle>;
  /** The band's test id. */
  readonly testID?: string;
}

/**
 * A non-interactive band of `progressiveBlurStyle` along the top (or bottom) of the nearest
 * positioned ancestor. The terminal draws nothing: a blur there has no backdrop to sample.
 * `style` covers the default band (64 points, pinned to `start` and `end`).
 */
export function ProgressiveBlur(props: ProgressiveBlurProps) {
  if (terminal) return null;
  return (
    <View
      class={props.class}
      testID={props.testID}
      style={[
        {
          pointerEvents: "none",
          position: "absolute",
          start: 0,
          end: 0,
          height: 64,
          ...(props.edge === "bottom" ? { bottom: 0 } : { top: 0 }),
          ...progressiveBlurStyle({ edge: props.edge, blur: props.blur, fadeStop: props.fadeStop }),
        },
        props.style ?? null,
      ]}
    />
  );
}

/** Options of `toolbarTrack`. */
export interface ToolbarTrackOptions {
  /** A column of tools (a `Toolbar`'s `axis="vertical"`). */
  vertical?: boolean;
}

/**
 * The inset track a toolbar or a `ToggleGroup` sits in: its tools in a row
 * (a column when `vertical`) 2 points apart, 3 points inside its edge, on
 * the inset with a hairline edge. A terminal sets each tool as its label
 * two columns apart and wraps a row too narrow for them.
 */
export function toolbarTrack(o?: ToolbarTrackOptions): ViewStyle {
  return {
    flexDirection: o?.vertical ? "column" : "row",
    alignItems: o?.vertical && terminal ? "flex-start" : "center",
    gap: terminal ? TERMINAL_GAP : 2,
    flexWrap: terminal && !o?.vertical ? "wrap" : undefined,
    padding: 3,
    ...rounded(control("toolbar").track.corner),
    ...control("toolbar").track.style,
  };
}
