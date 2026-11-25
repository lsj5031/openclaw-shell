// The tray popover: what the app is doing, and the two actions worth having
// one click from the notification area.

import { Text, View } from "nsh";
import { Application, Window, currentWindow } from "nsh/desktop";

import { Status } from "../components/ui/status";
import { Badge } from "../components/ui/badge";
import { Logo } from "../lib/ui/logo-mark";
import { LOGO_CLAW, LOGO_INK } from "../lib/ui/logo";
import type { ViewStyle } from "nsh";

import { colors, focusRing, font, fontFamily, stroke } from "../lib/ui/theme";
import { pressSink, pressTransition } from "../lib/ui/press";
import { config, nodeDetail, nodeState, operatorDetail, operatorState, profile, restartNode } from "../lib/state";

function tone(state: string) {
  if (state === "ready") return "up" as const;
  if (state === "connecting" || state === "reconnecting" || state === "waiting-approval")
    return "warn" as const;
  return "destructive" as const;
}

function showMain() {
  const main = Window.get("main");
  main?.show();
  main?.focus();
}

function Row(props: { label: string; value: string; state: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{props.label}</Text>
      <Status label={props.state} tone={tone(props.state)} />
    </View>
  );
}

function Action(props: { label: string; hint: string; onPress: () => void; primary?: boolean }) {
  const sink = pressSink();
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      focusable
      style={{
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 8,
        gap: 2,
        backgroundColor: props.primary ? colors.foreground : colors.sidebarAccent,
        ...pressTransition("background-color, opacity"),
      }}
      hoverStyle={{ opacity: 0.9 }}
      activeStyle={[sink.activeStyle, { opacity: 0.78 }]}
      focusVisibleStyle={focusRing()}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: font.weight("label"),
          color: props.primary ? colors.background : colors.foreground,
        }}
      >
        {props.label}
      </Text>
      <Text style={{ fontSize: 10, color: props.primary ? colors.background : colors.mutedForeground }}>
        {props.hint}
      </Text>
    </View>
  );
}

const rootFont = { fontFamily } as unknown as ViewStyle;

export function TrayPanel() {
  const win = currentWindow();
  const close = () => {
    try {
      win?.close();
    } catch {
      /* already closing */
    }
  };
  return (
    <View
      style={{
        flex: 1,
        padding: 14,
        gap: 10,
        backgroundColor: colors.background,
        ...rootFont,
        borderWidth: stroke.hairline,
        borderColor: colors.line,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: LOGO_INK, alignItems: "center", justifyContent: "center" }}>
          <Logo size={18} tint={LOGO_CLAW} />
        </View>
        <Text style={{ fontSize: 13, fontWeight: font.weight("label"), color: colors.foreground, flexShrink: 1 }}>
          OpenClaw Shell
        </Text>
        <Badge tone="neutral" variant="outline" size="sm">
          node client
        </Badge>
      </View>

      <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
        {profile()?.friendlyName ?? ""} {profile()?.gatewayUrl ?? ""}
      </Text>

      <View style={{ height: stroke.hairline, backgroundColor: colors.line }} />

      <Row label="Operator (chat)" value={operatorDetail()} state={operatorState()} />
      <Row label="Node" value={nodeDetail()} state={nodeState()} />
      <If when={!!operatorDetail() || !!nodeDetail()}>
        <Text style={{ fontSize: 10, color: colors.mutedForeground, numberOfLines: 3 }}>
          {nodeDetail() || operatorDetail()}
        </Text>
      </If>

      <View style={{ position: "absolute", left: 14, right: 14, bottom: 14, gap: 10 }}>
      <Action
        label="Open chat"
        hint={config().startHidden ? "Starts hidden in the tray" : "Full timeline and composer"}
        primary
        onPress={() => {
          showMain();
          close();
        }}
      />
      <Action
        label={
          !config().nodeEnabled ? "Turn node on" : nodeState() === "ready" ? "Restart node" : "Retry node"
        }
        hint="Reconnect or enable the local node socket"
        onPress={() => {
          restartNode();
          close();
        }}
      />
      <View
        role="button"
        accessibilityLabel="Quit OpenClaw Shell"
        onPress={() => Application.quit()}
        focusable
        style={{ paddingVertical: 6, alignItems: "center", borderRadius: 6, ...pressTransition("background-color, opacity") }}
        hoverStyle={{ backgroundColor: colors.sidebarAccent }}
        activeStyle={{ opacity: 0.7 }}
        focusVisibleStyle={focusRing()}
      >
        <Text style={{ fontSize: 11, color: colors.mutedForeground }}>Quit</Text>
      </View>
      </View>
    </View>
  );
}
