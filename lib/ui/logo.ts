// The mark: OpenClaw's lobster claw, cut from the bounded real component of the
// elliptic curve y² = x(x − 1)(x − 2). The oval is sampled and rebuilt from its
// discrete Fourier series; truncation rounds its vertical tangents, and a wedge
// opens the claw. Claw Red on Space Dark is the upstream identity.

/** A point in the logo's 24-point box. */
export interface LogoPoint {
  x: number;
  y: number;
}

/** The logo's square, in points. */
export const LOGO_BOX = 24;

/** OpenClaw's Claw Red. */
export const LOGO_CLAW = "#f5654a";

/** OpenClaw's Space Dark, the badge the claw sits on. */
export const LOGO_INK = "#0a0a0c";

/** OpenClaw's Reef Teal, for a live mark beside the claw. */
export const LOGO_REEF = "#00e5cc";

/** How many harmonics survive: enough for the oval, few enough to stay smooth. */
const HARMONICS = 10;

/** Samples per turn before truncation, and the points drawn after it. */
const SAMPLES = 256;
const DRAWN = 128;

const TAU = Math.PI * 2;
const LEAN = 0;

/** Maps a point into the box and leans it with the oval. */
function lean(x: number, y: number): LogoPoint {
  const dx = x - 12;
  const dy = y - 12;
  return {
    x: 12 + dx * Math.cos(LEAN) - dy * Math.sin(LEAN),
    y: 12 + dx * Math.sin(LEAN) + dy * Math.cos(LEAN),
  };
}

/** A point on the curve's oval, mapped into the box and leaned a little. */
function oval(t: number): LogoPoint {
  const u = (1 - Math.cos(t)) / 2; // 0 → 1 → 0 around the loop
  const height = Math.sqrt(Math.max(0, u * (1 - u) * (2 - u)));
  return lean(12 + (u - 0.5) * 18, 12 + (Math.sin(t) >= 0 ? -height : height) * 9.6);
}

/** The outline's point closest to (x, y). */
function nearest(x: number, y: number): number {
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  LOGO_OUTLINE.forEach((point, index) => {
    const next = (point.x - x) ** 2 + (point.y - y) ** 2;
    if (next < distance) {
      distance = next;
      best = index;
    }
  });
  return best;
}

interface Harmonic {
  k: number;
  re: number;
  im: number;
}

/** The discrete Fourier coefficients of the oval, kept as a complex series. */
function coefficients(): Harmonic[] {
  const out: Harmonic[] = [];
  for (let k = -HARMONICS; k <= HARMONICS; k++) {
    let re = 0;
    let im = 0;
    for (let n = 0; n < SAMPLES; n++) {
      const point = oval((n / SAMPLES) * TAU);
      const angle = (TAU * k * n) / SAMPLES;
      // c_k = (1/N) Σ z_n e^(−i k θ_n)
      re += point.x * Math.cos(angle) + point.y * Math.sin(angle);
      im += point.y * Math.cos(angle) - point.x * Math.sin(angle);
    }
    out.push({ k, re: re / SAMPLES, im: im / SAMPLES });
  }
  return out;
}

const HARMONIC = coefficients();

/** The reconstructed shell outline, closed by the component that draws it. */
export const LOGO_OUTLINE: LogoPoint[] = Array.from({ length: DRAWN }, (_, i) => {
  const t = (i / DRAWN) * TAU;
  let x = 0;
  let y = 0;
  for (const { k, re, im } of HARMONIC) {
    const angle = k * t;
    // c_k e^(i k t)
    x += re * Math.cos(angle) - im * Math.sin(angle);
    y += re * Math.sin(angle) + im * Math.cos(angle);
  }
  return { x, y };
});

const UPPER_TIP = nearest(20.5, 9.4);
const LOWER_TIP = nearest(20.5, 14.6);

/** The claw's open mouth: the oval's right cap removed between its two tips. */
export const LOGO_MOUTH: readonly LogoPoint[] = [
  LOGO_OUTLINE[UPPER_TIP]!,
  LOGO_OUTLINE[LOWER_TIP]!,
  lean(12.6, 12),
];

/**
 * One closed outline with the mouth cut into it: from the lower tip, around the
 * back of the shell, to the upper tip, then in to the mouth's apex and back. A
 * single path needs no mask or even-odd rule, so the tray SVG is portable.
 */
export const LOGO_NOTCHED: LogoPoint[] = (() => {
  const out: LogoPoint[] = [];
  let index = LOWER_TIP;
  for (;;) {
    const point = LOGO_OUTLINE[index];
    if (point) out.push(point);
    if (index === UPPER_TIP) break;
    index = (index + 1) % LOGO_OUTLINE.length;
  }
  out.push(lean(12.6, 12));
  return out;
})();
