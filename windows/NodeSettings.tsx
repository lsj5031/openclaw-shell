import { Text, View, effect, signal } from "nsh";
import { Switch } from "../components/ui/switch";
import { config, patchConfig, reloadConfig } from "../lib/state";
import { colors, font, stroke } from "../lib/ui/theme";

const switchRow = {
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  minHeight: 36,
  paddingHorizontal: 4,
} as const;

/** What the node lets a paired gateway do on this PC. */
export function NodeSettings(props: { open: boolean }) {
  const error = signal("");
  // Re-read the file when the panel opens, so a key set by hand shows its value.
  effect(() => {
    if (props.open) reloadConfig();
  });
  return (
    <View style={{ gap: 2 }}>
      <View style={switchRow}>
        <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>Remote commands</Text>
        <Switch
          accessibilityLabel="Remote commands"
          checked={config().allowAllCommands}
          onCheckedChange={(checked) => {
            const saved = patchConfig(
              checked
                ? { allowAllCommands: true }
                : { allowAllCommands: false, allowShellInterpreters: false },
            );
            error.set(saved ? "" : "Could not save the remote commands setting.");
          }}
        />
      </View>
      <View
        style={{
          ...switchRow,
          marginLeft: 10,
          paddingLeft: 12,
          borderLeftWidth: stroke.hairline,
          borderLeftColor: colors.line,
        }}
      >
        <Text
          style={{
            fontSize: font.size("body"),
            color: config().allowAllCommands ? colors.foreground : colors.mutedForeground,
          }}
        >
          Run shell commands
        </Text>
        <Switch
          accessibilityLabel="Run shell commands"
          checked={config().allowAllCommands && config().allowShellInterpreters}
          disabled={!config().allowAllCommands}
          onCheckedChange={(checked) => {
            const saved = patchConfig({ allowShellInterpreters: checked });
            error.set(saved ? "" : "Could not save the shell commands setting.");
          }}
        />
      </View>
      <If when={!!error()}>
        <Text style={{ fontSize: 11, color: colors.destructive }}>{error()}</Text>
      </If>
    </View>
  );
}
