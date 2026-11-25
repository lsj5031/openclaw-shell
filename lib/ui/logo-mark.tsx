// OpenClaw's claw, drawn from `logo.ts` on a canvas so it stays sharp at any size.

import { Canvas } from "nsh";

import { LOGO_BOX, LOGO_CLAW, LOGO_NOTCHED } from "./logo";

/** The logo's props: its side and claw color. */
export type LogoProps = {
  /** The side of its square, in points (16 by default). */
  size?: number;
  /** The claw's color. */
  tint: string;
};

/** The Fourier shell, opened into a pincer by the mouth wedge. */
export function Logo(props: LogoProps) {
  const size = props.size ?? 16;
  return (
    <Canvas
      style={{ pointerEvents: "none", width: size, height: size }}
      draw={(cx, { width }) => {
        const scale = width / LOGO_BOX;
        cx.scale(scale, scale);
        cx.fillStyle = props.tint;

        const first = LOGO_NOTCHED[0];
        if (!first) return;
        cx.beginPath();
        cx.moveTo(first.x, first.y);
        for (let i = 1; i < LOGO_NOTCHED.length; i++) {
          const point = LOGO_NOTCHED[i];
          if (point) cx.lineTo(point.x, point.y);
        }
        cx.closePath();
        cx.fill();
      }}
    />
  );
}
