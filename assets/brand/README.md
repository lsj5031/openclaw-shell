# OpenClaw Shell brand assets — K. Lobster Glee

The official OpenClaw Shell mark: a cute anime-style lobster head with curled
antennae and two claws held up beside its face, a thick dark outline and a
coral-orange gradient on a deep-blue rounded tile.

## Files

| File | Use |
| --- | --- |
| `mark.png` | The official mark, 1024 × 1024 RGBA with transparent corners. |
| `mark-mono.svg` | One-colour silhouette; every shape uses `fill="currentColor"` (default `#0C0E15`). |
| `lockup-horizontal.svg` | Mark + wordmark, deep-navy wordmark: light backgrounds. |
| `lockup-horizontal-dark.svg` | Mark + wordmark, off-white wordmark: dark backgrounds. |
| `lockup-stacked.svg` | Mark above the wordmark, deep-navy wordmark: light backgrounds. |
| `lockup-stacked-dark.svg` | Mark above the wordmark, off-white wordmark: dark backgrounds. |
| `wordmark.svg` / `wordmark-dark.svg` | The wordmark alone, deep navy / off-white. |
| `lockup-*.png` | Raster copies of the four lockups for the app's own screens. |
| `preview.png` | Preview sheet with every variant, the app icon sizes and the palette. |
| `INTER-OFL.txt` | The SIL Open Font License 1.1 for Inter, the wordmark's source typeface. |

The app uses `lockup-horizontal.png` on a light colour scheme and
`lockup-horizontal-dark.png` on a dark colour scheme (`lib/ui/brand.tsx`,
`BrandLockup`). The stacked lockup is used in the empty chat state.

## Mark format

`mark.png` is the official mark. The artwork is AI-generated raster with soft
gradients, eye highlights and blush detail; automatic tracing loses that charm,
so no traced vector mark is shipped. The lockup SVGs embed a 512 px copy of
`mark.png` beside the outlined wordmark, so they stay self-contained and crisp
at normal lockup sizes.

## Palette

| Role | Value |
| --- | --- |
| Tile gradient | `#222634` → `#0C0E15` |
| Claw orange | `#FFC15E` → `#FF6A3D` |
| Off-white | `#F2F4FA` |

## Type

The wordmark is outlined paths, not live text: Inter SemiBold, optical size 28,
weight 620, tracking −2%. Inter is © The Inter Project Authors, licensed under
the SIL Open Font License 1.1 (see `INTER-OFL.txt`).

## App icons

`assets/brand/mark.png` is the source for every raster size. From the repo root:

    python tools/make-icon.py

writes `assets/icons/icon-{1024,512,256,128,64,48,32,24,16}.png`,
`assets/icon.png` (1024) and `assets/icon.ico` (16/24/32/48/64/128/256). The 16
and 24 pixel renders use a simplified master (bigger face, bright claws, no
lashes or blush) so the mark stays readable. `node tools/package.ts` runs
`tools/embed-icon.py` to put the full size set into the packaged exe and copies
`assets/icon.ico` into `nsh\icon.ico` before rebuilding the portable zip.

## Usage notes

- Use the light lockup on light backgrounds and the dark lockup on dark
  backgrounds; never recolour the full-colour mark.
- Keep clear space around the mark equal to at least one quarter of its height.
- Minimum sizes: mark 24 px (16 px only for the app icon), horizontal lockup
  120 px wide, stacked lockup 96 px wide.
- Do not stretch, rotate, crop or add effects to the mark. Use `mark-mono.svg`
  only where one colour is required, such as a tray glyph or single-colour print.
