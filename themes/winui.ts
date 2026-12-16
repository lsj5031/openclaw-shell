/**
 * Windows 11 WinUI 3 as a sparse Theme v6 override over `base` (`docs/theme.md`).
 */
import { defineTheme, type MaterialSpec } from "../lib/ui/schema";
import { base } from "../lib/ui/base";

/** In-app Fluent Acrylic. Specular is the top highlight, so each appearance carries its own recipe. */
function winuiAcrylic(
  variant: "thin" | "regular",
  blur: number,
  saturate: number,
  fallbackOpacity: number,
  noise: number,
  mode: "light" | "dark",
): MaterialSpec {
  return {
    preset: `fluent-acrylic/${variant}`,
    backdrop: { blur, saturate },
    fallbackOpacity,
    grain: { amount: noise },
    sheen: [
      { y: 1, blur: 0, color: mode === "light" ? "oklch(1 0 0 / 0.6)" : "oklch(1 0 0 / 0.09)" },
    ],
  };
}

/** WinUI's `ControlFillColorDefault`: the translucent face a standard control rests on. */
const controlFill = { light: "oklch(1 0 0 / 0.702)", dark: "oklch(1 0 0 / 0.059)" } as const;
/**
 * SubtleFillColorSecondary (`Common_themeresources_any.xaml`): light `#09000000`
 * (9/255 ≈ 0.035), dark `#0FFFFFFF` (15/255, the same 0.059 rounding as the flyout stroke).
 */
const subtleFill = {
  light: "oklch(0 0 0 / 0.035)",
  dark: "oklch(1 0 0 / 0.059)",
} as const;

export const winui = defineTheme({
  id: "winui",
  label: "WinUI 3",
  extends: base,
  tokens: {
    radius: { control: 4, container: 8, modal: 8, curve: "circular" },
    fixed: { scrim: "oklch(0 0 0 / 0.45)" },
    light: {
      background: "oklch(0.96415 0 0)",
      card: "oklch(0.98809 0 0)",
      popover: "oklch(0.98809 0 0)",
      muted: "oklch(0.94912 0 0)",
      surface: "oklch(0.98809 0 0)",
      foreground: "oklch(0.21779 0 0)",
      "muted-foreground": "oklch(0.47478 0 0)",
      // WCAG: the 10-point "Thinking" label is normal text, so the faint grey reads 4.5:1 on the
      // page (4.96) and still sits above `muted-foreground` on the scale.
      faint: "oklch(0.52 0 0)",
      primary: "oklch(0.80403 0.12199 230.822)",
      "primary-foreground": "oklch(0 0 0)",
      secondary: "oklch(0.98809 0 0)",
      accent: "oklch(0.93705 0 0)",
      brand: "oklch(0.38687 0.14996 259)",
      border: "oklch(0.92191 0 0)",
      line: "oklch(0.89 0 0)",
      input: "oklch(0.62006 0 0)",
      ring: "oklch(0.21779 0 0)",
      // Info stays a darker cyan so its text keeps 4.5:1 on the light page.
      info: "oklch(0.48 0.115 230)",
      success: "oklch(0.50725 0.16489 142.658)",
      // WCAG: the status word is 12-point text on the inset header, and the approval
      // reason sits on a selected row's accent fill (4.93:1; it was 4.53).
      warning: "oklch(0.51 0.12069 65.216)",
      destructive: "oklch(0.53615 0.19119 30.071)",
    },
    dark: {
      background: "oklch(0.24353 0 0)",
      card: "oklch(0.28908 0 0)",
      popover: "oklch(0.28908 0 0)",
      muted: "oklch(0.22645 0 0)",
      surface: "oklch(0.28908 0 0)",
      foreground: "oklch(1 0 0)",
      "muted-foreground": "oklch(0.84522 0 0)",
      faint: "oklch(0.67312 0 0)",
      primary: "oklch(0.80403 0.12199 230.822)",
      "primary-foreground": "oklch(0 0 0)",
      secondary: "oklch(0.28908 0 0)",
      accent: "oklch(0.31714 0 0)",
      brand: "oklch(0.8943 0.08425 214.859)",
      border: "oklch(0.30919 0 0)",
      line: "oklch(0.36 0 0)",
      input: "oklch(0.68622 0 0)",
      ring: "oklch(1 0 0)",
      info: "var(--primary)",
      success: "oklch(0.75934 0.17155 141.348)",
      warning: "oklch(0.90397 0.18827 100.526)",
      destructive: "oklch(0.79111 0.12251 13.299)",
    },
    tints: {
      light: {
        brand: "oklch(0.91469 0.01564 247.999)",
        info: "oklch(0.9521 0.01859 242.967)",
        warning: "oklch(0.96621 0.05066 93.747)",
        destructive: "oklch(0.9462 0.02418 11.286)",
        success: "oklch(0.94958 0.04104 143.026)",
      },
      dark: {
        brand: "oklch(0.30508 0.01746 227.257)",
        info: "oklch(0.30996 0.04454 249.438)",
        warning: "oklch(0.33731 0.04713 83.238)",
        destructive: "oklch(0.30954 0.04407 22.054)",
        success: "oklch(0.34726 0.05298 114.732)",
      },
    },
    chart: {
      light: ["primary", "success", "warning", "destructive", "input"],
      dark: ["primary", "success", "warning", "destructive", "input"],
    },
  },
  metrics: {
    height: {
      pointer: { md: 32, lg: 40 },
    },
    density: { pointer: { gap: 8 }, touch: { pad: 16 } },
    item: { pointer: { pad: 11 }, touch: { pad: 12 } },
    control: { pointer: { padding: 6 }, touch: { gap: 12 } },
    typography: {
      label: { fontWeight: 400 },
    },
  },
  elevation: {
    light: {
      sm: null,
      md: "0 0 2px oklch(0 0 0 / 0.12), 0 4px 8px oklch(0 0 0 / 0.14)",
      lg: "0 0 8px oklch(0 0 0 / 0.12), 0 16px 32px oklch(0 0 0 / 0.14)",
      xl: "0 0 8px oklch(0 0 0 / 0.12), 0 64px 128px oklch(0 0 0 / 0.14)",
      inset: null,
      edgeSurface: null,
      edgeAccent: null,
    },
    dark: {
      sm: null,
      md: "0 0 2px oklch(0 0 0 / 0.24), 0 4px 8px oklch(0 0 0 / 0.28)",
      lg: "0 0 8px oklch(0 0 0 / 0.4), 0 16px 32px oklch(0 0 0 / 0.48)",
      xl: "0 0 8px oklch(0 0 0 / 0.4), 0 64px 128px oklch(0 0 0 / 0.48)",
      inset: null,
      edgeSurface: null,
      edgeAccent: null,
    },
  },
  surfaces: {
    card: {
      shadow: null,
      light: { border: "oklch(0 0 0 / 0.059)" },
      dark: { border: "oklch(0 0 0 / 0.102)" },
    },
    chrome: {
      light: {
        background: "oklch(0.93911 0 0)",
        border: "line",
        material: { preset: "fluent-mica/base", fallbackOpacity: 0.94 },
      },
      dark: {
        background: "oklch(0.2178 0 0)",
        border: "line",
        material: { preset: "fluent-mica/base", fallbackOpacity: 0.95 },
      },
    },
    inset: {
      shadow: null,
      light: {
        background: "oklch(0.94611 0 0)",
        border: "oklch(0 0 0 / 0.059)",
        borderBottom: "oklch(0 0 0 / 0.447)",
      },
      dark: {
        background: "oklch(0.23075 0 0)",
        border: "oklch(1 0 0 / 0.071)",
        borderBottom: "oklch(1 0 0 / 0.545)",
      },
    },
    raised: {
      shadow: null,
      light: {
        border: "oklch(0 0 0 / 0.059)",
        borderBottom: "oklch(0 0 0 / 0.161)",
      },
      dark: {
        border: "oklch(1 0 0 / 0.071)",
        borderTop: "oklch(1 0 0 / 0.094)",
      },
    },
    plate: {
      shadow: null,
      light: { border: "transparent" },
      dark: { background: "card", border: "transparent" },
    },
    overlay: {
      light: {
        background: { color: "popover", alpha: 0.85 },
        material: winuiAcrylic("regular", 30, 1.25, 0.85, 0.04, "light"),
        border: "oklch(0 0 0 / 0.059)",
      },
      dark: {
        background: { color: "popover", alpha: 0.9 },
        material: winuiAcrylic("regular", 30, 1.25, 0.85, 0.04, "dark"),
        border: "oklch(0 0 0 / 0.2)",
      },
    },
    modal: {
      border: "oklch(0.5624 0 0 / 0.4)",
      light: {
        background: { color: "background", alpha: 0.94 },
        material: winuiAcrylic("regular", 24, 1.15, 0.9, 0.025, "light"),
      },
      dark: {
        background: { color: "background", alpha: 0.94 },
        material: winuiAcrylic("regular", 24, 1.15, 0.9, 0.025, "dark"),
      },
    },
    inverse: {
      border: "line",
      shadow: "md",
      light: {
        background: { color: "popover", alpha: 0.88 },
        material: winuiAcrylic("regular", 24, 1.2, 0.85, 0.03, "light"),
      },
      dark: {
        background: { color: "popover", alpha: 0.92 },
        material: winuiAcrylic("regular", 24, 1.2, 0.85, 0.03, "dark"),
      },
    },
    glass: {
      border: "line",
      shadow: null,
      // Clears the base `blur(20px)` so this layer's material writes `blur(32px) saturate(130%)`.
      backdropFilter: null,
      light: {
        material: winuiAcrylic("thin", 32, 1.3, 0.78, 0.045, "light"),
      },
      dark: {
        background: { color: "popover", alpha: 0.86 },
        material: winuiAcrylic("thin", 32, 1.3, 0.78, 0.045, "dark"),
      },
    },
    accent: {
      shadow: null,
      light: {
        background: "primary",
        border: "oklch(0.81732 0.11439 230)",
        borderBottom: "oklch(0.7208 0.10826 230.667)",
      },
      dark: {
        background: "primary",
        border: "oklch(0.81732 0.11439 230)",
        borderBottom: "oklch(0.7208 0.10826 230.667)",
      },
    },
    fill: {
      shadow: null,
      light: {
        background: "primary",
        gradient: null,
        border: "oklch(0.81732 0.11439 230)",
      },
      dark: {
        background: "primary",
        gradient: null,
        border: "oklch(0.81732 0.11439 230)",
      },
    },
  },
  feedback: {
    hover: {
      // WCAG: a filled primary control steps visibly on hover (16% away from its rest face).
      faceOpacity: 0.72,
      fill: { light: "oklch(0.97315 0 0)", dark: "oklch(0.31714 0 0)" },
      surface: {
        shadow: null,
        light: {
          // WCAG: the raised hover face steps clearly away from the white rest face (254 -> 238).
          background: "oklch(0.945 0 0 / 0.95)",
          border: "oklch(0 0 0 / 0.059)",
          borderBottom: "oklch(0 0 0 / 0.161)",
        },
        dark: {
          background: "oklch(1 0 0 / 0.13)",
          border: "oklch(1 0 0 / 0.071)",
          borderTop: "oklch(1 0 0 / 0.094)",
        },
      },
    },
    press: {
      scale: 1,
      surface: {
        foreground: "muted-foreground",
        shadow: null,
        light: {
          background: "oklch(0.98211 0 0 / 0.302)",
          border: "oklch(0 0 0 / 0.059)",
        },
        dark: {
          background: "oklch(1 0 0 / 0.031)",
          border: "oklch(1 0 0 / 0.071)",
        },
      },
      accent: {
        opacity: 1,
        // WCAG: the label keeps the accent's own white (light) or black (dark) at 4.5:1 while pressed;
        // WinUI's secondary on-tertiary pair read 2.95 and 3.10.
        background: {
          light: "oklch(0.70029 0.10192 230.522)",
          dark: "oklch(0.70029 0.10192 230.522)",
        },
        foreground: {
          light: "oklch(0 0 0)",
          dark: "oklch(0 0 0)",
        },
      },
    },
    focus: {
      // One focus ring everywhere: a single 2px brand outline inset inside the control.
      style: "outline",
      width: 2,
      offset: -2,
      innerColor: { light: "oklch(1 0 0)", dark: "oklch(0.14479 0 0)" },
    },
    disabled: {
      contentOpacity: 0.36,
      replaceFace: true,
      surface: {
        shadow: null,
        light: {
          background: "oklch(0.90 0 0)",
          foreground: "oklch(0.44 0 0)",
          border: "oklch(0.82 0 0)",
        },
        dark: {
          background: "oklch(0.36 0 0)",
          foreground: "oklch(0.78 0 0)",
          border: "oklch(0.43 0 0)",
        },
      },
    },
    passive: { pressedOpacity: 1 },
  },
  motion: {
    state: { duration: 83, easing: "decelerate" },
    fast: { duration: 167, easing: "point-to-point" },
    default: { duration: 250, easing: "decelerate" },
    // zeta = damping / (2 * sqrt(stiffness * mass)) stays at or above 1: no overshoot.
    spring: { stiffness: 500, damping: 46 },
    springs: {
      snappy: { stiffness: 650, damping: 52 },
      smooth: { stiffness: 420, damping: 42 },
      bouncy: { stiffness: 360, damping: 40 },
    },
    presets: {
      // A leaving surface is gone faster than it arrived.
      popoverEnter: { fromScale: 0.98, fromY: -6, spring: "smooth", exitTiming: "fast" },
      dialogEnter: { fromScale: 1.05, spring: "bouncy", exitTiming: "fast" },
      indicatorGlide: { spring: "snappy" },
      reveal: { spring: "smooth" },
      themeSwitch: { duration: 167 },
    },
  },
  controls: {
    button: {
      secondary: { face: controlFill, edge: { color: "input" } },
      outline: { face: controlFill, edge: { color: "input" } },
      destructive: { edge: "none" },
    },
    field: {
      trigger: "button",
      // TextBox: ControlFillColorDefault, Secondary under the pointer, InputActive with the keys.
      ground: controlFill,
      // TextBox draws no inner shadow.
      shade: "none",
      hover: { ground: { light: "oklch(0.98211 0 0 / 0.502)", dark: "oklch(1 0 0 / 0.082)" } },
      // WCAG: a field's edge is a boundary a user finds the field by, so it takes `input` (3.5:1
      // light, 5.0:1 dark on the card) rather than the 1.3:1 hairline `line`.
      edge: { color: "input" },
      focus: {
        line: false,
        width: 2,
        ground: { light: "oklch(1 0 0)", dark: "oklch(0.235 0 0 / 0.702)" },
      },
    },
    choice: {
      size: { pointer: 20, touch: 24 },
      box: { pointer: 20, touch: 24 },
      corner: { pointer: 4, touch: 6 },
      cell: "full",
      face: { surface: "inset" },
      shade: "none",
      edge: { color: "input", disabled: "input" },
      checked: { face: "primary" },
      radioChecked: { face: "primary" },
    },
    // RadioButton_themeresources.xaml: a 20 / 24 ring leaves its CheckGlyph 12 / 14 / 10 inside a
    // 4 / 3 / 5 ring (5 / 4 / 6 on a touch screen); the Slider thumb's 20 / 26 disc leaves the same
    // ring round a 12 / 14 / 10 dot (16 / 18 / 14 on a touch screen). CircleElevationBorderBrush
    // strokes the dot 1px inside one color all round, the ControlStrokeColorDefault the slider's
    // knob edge takes.
    indicator: {
      inset: { pointer: 4, touch: 5 },
      hover: { pointer: 3, touch: 4 },
      pressed: { pointer: 5, touch: 6 },
      edge: {
        width: 1,
        color: { light: "oklch(0 0 0 / 0.059)", dark: "oklch(1 0 0 / 0.071)" },
      },
      color: "primary",
    },
    switch: {
      track: { pointer: [40, 20], touch: [44, 22] },
      trackOffFace: { light: "oklch(0.72 0 0)", dark: "oklch(0.56 0 0)" },
      small: {
        track: { pointer: [32, 16], touch: [36, 18] },
        knob: { pointer: 10, touch: 12 },
      },
      edge: { off: 0, on: 0, color: "input" },
      knob: {
        size: { pointer: 12, touch: 14 },
        // `ToggleSwitch_themeresources.xaml`: the knob is 12, 14 under the pointer, 17 × 14 pressed.
        hover: { pointer: 14, touch: 16 },
        pressed: { pointer: [17, 14], touch: [20, 16] },
        // One knob colour in both states: the fill's own ink reads on grey and on the accent.
        background: "primary-foreground",
        gradient: null,
        border: "transparent",
        shadow: null,
        checkedBackground: "primary-foreground",
        checkedBorder: "transparent",
        checkedGradient: null,
      },
    },
    rail: {
      face: "input",
      shade: "none",
      edge: { color: "none" },
    },
    slider: {
      rail: { pointer: 4, touch: 6 },
      band: { pointer: 32, touch: 36 },
      knob: {
        // `Slider_themeresources.xaml`: the thumb's slot is 18, but its Border has Margin -2, so the
        // disc drawn is 22 with its 1px edge inside. Ours is 20 with the 1-point edge outside it:
        // 22 all told, a 1 + 4 ring around the 12 dot as WinUI's. It stays put while pointer-over
        // and pressed change the inner dot (12 / 14 / 10).
        size: { pointer: 20, touch: 26 },
        pressed: "same",
        // ControlSolidFillColorDefault: light #FFFFFF, dark #454545.
        background: { dark: "oklch(0.39042 0 0)" },
        gradient: null,
        // The raised control's bevel, the same edge a WinUI button uses for ControlElevationBorder.
        border: { light: "oklch(0 0 0 / 0.059)", dark: "oklch(1 0 0 / 0.071)" },
        shadow: null,
      },
    },
    progress: {
      height: 3,
    },
    spinner: { trackOpacity: 0 },
    list: { item: { highlight: subtleFill, hover: subtleFill, edge: "none" } },
    tabs: {
      track: {
        edge: "line",
        corner: "control",
      },
    },
  },
  meta: {
    overview:
      "Windows 11 WinUI 3: crisp 4px control corners, bevel elevation strokes, layered Fluent 2 Acrylic (overlay, glass, inverse, modal) with backdrop blur, specular rim and acrylic noise grain, one 2px brand focus outline, and critically damped motion (83/167/250 ms, zeta >= 1, no press spring).",
    elevationNote:
      "WinUI 3 soft ambient elevation (`md`, `lg`, `xl`) and beveled 1px strokes on raised controls. `fluent-acrylic` layers: `overlay` regular blur 30 saturate 1.25 fallbackOpacity 0.85 (noise 0.04), `glass` thin blur 32 saturate 1.3 fallbackOpacity 0.78 (noise 0.045), `inverse` regular blur 24 saturate 1.2 fallbackOpacity 0.85 (noise 0.03), `modal` regular blur 24 saturate 1.15 fallbackOpacity 0.9 (noise 0.025). Each fallback opacity keeps reading text legible without the GPU. Motion uses critically damped snappy, smooth, and bouncy springs; press stays a color change.",
    dos: [
      'Use one `focus.style: "outline"` (2px brand ring inset in every control) and WinUI decelerate motion.',
    ],
    donts: ["Do not substitute continuous squircle corners for WinUI 3's circular corners."],
    // No pair is waived: the field edge takes `input` and the pressed accent its own accent ink, so
    // both clear the WCAG target instead of relying on an exception.
    contrastWaivers: [],
    scaleCitations: {
      "metrics.control.pointer.padding":
        "WinUI 3 button padding 6px (`Button_themeresources.xaml`)",
      "metrics.item.pointer.pad": "WinUI 3 menu row padding 11px (`MenuFlyoutItemThemePadding`)",
    },
  },
});

export default winui;
