// OpenClaw Shell's official brand assets: the K. Lobster Glee mark and its lockups.
// The light lockups carry the deep-navy wordmark, the dark lockups the off-white one.

import { Image, Text, View } from "nsh";

import lockupDark from "../../assets/brand/lockup-horizontal-dark.png";
import lockupLight from "../../assets/brand/lockup-horizontal.png";
import stackedDark from "../../assets/brand/lockup-stacked-dark.png";
import stackedLight from "../../assets/brand/lockup-stacked.png";
import mark from "../../assets/brand/mark.png";
import { isDark } from "./theme";

/** Brand palette values used by the app's own chrome. */
export const BRAND_TILE = "#222634";
export const BRAND_TILE_DEEP = "#0C0E15";
export const BRAND_CLAW = "#FF6A3D";
export const BRAND_CLAW_LIGHT = "#FFC15E";
export const BRAND_OFF_WHITE = "#F2F4FA";

/** Lockup aspect ratios, from the SVG viewBoxes in `assets/brand/`. */
const HORIZONTAL_RATIO = 1703.0044250541832 / 256;
const STACKED_RATIO = 1395.0044250541832 / 496.5850667953491;

/** The horizontal or stacked lockup, picked for the active colour scheme. */
export function BrandLockup(props: { variant?: "horizontal" | "stacked"; height?: number; testID?: string }) {
  const height = props.height ?? 24;
  const stacked = props.variant === "stacked";
  const width = Math.round(height * (stacked ? STACKED_RATIO : HORIZONTAL_RATIO) * 100) / 100;
  const src = stacked ? (isDark() ? stackedDark : stackedLight) : (isDark() ? lockupDark : lockupLight);
  return (
    <View testID={props.testID ?? "brand-lockup"} style={{ width, height, justifyContent: "center" }}>
      <Image accessibilityLabel="OpenClaw Shell" src={src} style={{ width, height }} />
      {/* The horizontal lockup is the window's title: keep the app name as text for readers and tests. */}
      <If when={!stacked}>
        <Text
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width,
            height,
            opacity: 0,
            fontSize: 1,
            color: "transparent",
          }}
        >
          OpenClaw Shell
        </Text>
      </If>
    </View>
  );
}

/** The mark alone, for avatars and compact places. */
export function BrandMark(props: { size?: number; testID?: string }) {
  const size = props.size ?? 28;
  return (
    <Image
      testID={props.testID ?? "brand-mark"}
      accessibilityLabel="OpenClaw"
      src={mark}
      style={{ width: size, height: size }}
    />
  );
}
