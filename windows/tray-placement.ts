import type { Bounds, Point } from "nsh";
import type { Display } from "nsh/desktop";

export const trayPanelSize = { width: 340, height: 372 };

export function trayPanelPosition(icon: Bounds | null, screens: readonly Pick<Display, "bounds" | "visibleBounds">[]): Point | undefined {
  if (!icon) return;
  const centerX = icon.origin.x + icon.size.width / 2;
  const centerY = icon.origin.y + icon.size.height / 2;
  const screen = screens.find(({ bounds: { origin, size } }) =>
    centerX >= origin.x && centerX < origin.x + size.width &&
    centerY >= origin.y && centerY < origin.y + size.height);
  if (!screen) return;

  const { origin, size } = screen.visibleBounds;
  const { width, height } = trayPanelSize;
  const right = origin.x + size.width;
  const bottom = origin.y + size.height;
  const gap = 8;
  const above = icon.origin.y - gap - height;
  const below = icon.origin.y + icon.size.height + gap;
  const left = icon.origin.x + icon.size.width - width;
  return {
    x: Math.max(origin.x, Math.min(left, right - width)),
    y: Math.max(origin.y, Math.min(above >= origin.y || below + height > bottom ? above : below, bottom - height)),
  };
}
