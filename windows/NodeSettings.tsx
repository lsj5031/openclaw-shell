import { Text, View, signal } from "nsh";
import { Switch } from "../components/ui/switch";
import { config, patchConfig } from "../lib/state";
import { colors, focusRing, font } from "../lib/ui/theme";

/** One switch: whether the node lets the gateway run commands on this PC. */
export function NodeSettings() {
  const error = signal("");
  return (
    <View style={{ gap: 4 }}>
      <Switch
        accessibilityLabel="Remote commands"
        checked={config().allowAllCommands}
        onChange={({ checked }) => {
          const saved = patchConfig({ allowAllCommands: checked });
          error.set(saved ? "" : "Couldn’t save the remote commands setting.");
        }}
        style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", minHeight: 36, paddingHorizontal: 4, borderRadius: 6 }}
        focusVisibleStyle={focusRing()}
      >
        <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>Remote commands</Text>
      </Switch>
      <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
        Any paired gateway can run commands as your Windows user. Enable only for gateways you trust.
      </Text>
      <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
        {config().tierB ? "When off, your saved executable allowlist applies." : "When off, only device info, status, and notifications are available."}
      </Text>
      <If when={!!error()}>
        <Text style={{ fontSize: 11, color: colors.destructive }}>{error()}</Text>
      </If>
    </View>
  );
}
