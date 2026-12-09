// The tray popover: what the app is doing, and the two actions worth having
// one click from the notification area.

import { Scroll, Text, View } from "nsh";
import { Application, Window, currentWindow } from "nsh/desktop";

import { Status } from "../components/ui/status";
import { Logo } from "../lib/ui/logo-mark";
import { LOGO_CLAW, LOGO_INK } from "../lib/ui/logo";
import type { ViewStyle } from "nsh";

import { Button } from "../components/ui/button";
import { colors, font, stroke } from "../lib/ui/theme";
import { enter } from "../lib/ui/enter";
import { config, nodeDetail, nodeState, operatorDetail, operatorState, profile, restartNode } from "../lib/state";

function tone(state: string) {
  if (state === "idle" || state === "off") return "neutral" as const;
  if (state === "ready") return "success" as const;
  if (state === "connecting" || state === "reconnecting" || state === "waiting-approval")
    return "warning" as const;
  return "destructive" as const;
}

function showMain() {
  const main = Window.get("main");
  main?.show();
  main?.focus();
}

function Row(props: { label: string; detail: string; state: string }) {
  return (
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ fontSize: 12, color: colors.foreground }}>{props.label}</Text>
        <Status label={props.state === "waiting-approval" ? "Awaiting approval" : props.state} tone={tone(props.state)} />
      </View>
      <If when={!!props.detail && props.state !== "ready" && props.state !== "off"}>
        <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{props.detail}</Text>
      </If>
    </View>
  );
}

function Action(props: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Button variant={props.primary ? "default" : "secondary"} onPress={props.onPress}>
      {props.label}
    </Button>
  );
}

const rootFont = () => ({ fontFamily: font.sans }) as unknown as ViewStyle;

export function TrayPanel() {
  const win = currentWindow();
  const close = () => {
    try {
      win?.close();
    } catch {
      /* already closing */
    }
  };
  const entrance = enter("fadeInUp");
  return (
    <View
      style={[
        {
          flex: 1,
          padding: 14,
          gap: 10,
          backgroundColor: colors.background,
          ...rootFont(),
          borderWidth: stroke.hairline,
          borderColor: colors.line,
        },
        entrance,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: LOGO_INK, alignItems: "center", justifyContent: "center" }}>
          <Logo size={18} tint={LOGO_CLAW} />
        </View>
        <Text style={{ fontSize: 13, fontWeight: font.weight("label"), color: colors.foreground, flexShrink: 1 }}>
          OpenClaw Shell
        </Text>
      </View>
      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ gap: 8 }}>
          <If when={!!profile()?.gatewayUrl}>
            <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{profile()?.gatewayUrl}</Text>
          </If>
          <Row label="Chat" detail={operatorDetail()} state={operatorState()} />
          <Row label="Node" detail={nodeDetail()} state={config().nodeEnabled ? nodeState() : "off"} />
        </View>
      </Scroll>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <Action label="Open chat" primary onPress={() => { showMain(); close(); }} />
        <Action
          label={!config().nodeEnabled ? "Turn node on" : nodeState() === "ready" ? "Restart node" : "Retry node"}
          onPress={() => { restartNode(); close(); }}
        />
        <Button size="sm" variant="ghost" accessibilityLabel="Quit OpenClaw Shell" onPress={() => Application.quit()}>
          Quit
        </Button>
      </View>
    </View>
  );
}
