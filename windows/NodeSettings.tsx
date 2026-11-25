import { Text, View, signal } from "nsh";
import { Switch } from "../components/ui/switch";
import { config, patchConfig } from "../lib/state";
import { colors, font } from "../lib/ui/theme";

/** One switch: whether the node lets the gateway run commands on this PC. */
export function NodeSettings() {
  const error = signal("");
  return (
    <View style={{ flexDirection: "column", gap: 6, paddingVertical: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>Remote commands</Text>
        <Switch
          accessibilityLabel="Remote commands"
          checked={config().allowAllCommands}
          onChange={(event) => {
            const saved = patchConfig({ allowAllCommands: event.checked });
            error.set(saved ? "" : "Could not save the remote-commands setting.");
          }}
        />
      </View>
      <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
        Any gateway paired with this device can run commands on this PC as your Windows user.
        Keep this on only for a gateway you trust.
      </Text>
      <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
        {config().tierB ? "Turning this off restores your saved executable allowlist." : "With this off, only device info, status, and notifications are available."}
      </Text>
      <If when={!!error()}>
        <Text style={{ fontSize: 11, color: colors.destructive }}>{error()}</Text>
      </If>
    </View>
  );
}
