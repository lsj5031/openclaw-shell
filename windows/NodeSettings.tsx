import { Text, View, effect, signal } from "nsh";
import { Switch } from "../components/ui/switch";
import { config, patchConfig, reloadConfig } from "../lib/state";
import { colors, focusRing, font } from "../lib/ui/theme";

const switchRow = {
  flexDirection: "row-reverse",
  alignItems: "center",
  justifyContent: "space-between",
  minHeight: 36,
  paddingHorizontal: 4,
  borderRadius: 6,
} as const;

/** What the node lets a paired gateway do on this PC. */
export function NodeSettings(props: { open: boolean }) {
  const error = signal("");
  // Re-read the file when the panel opens, so a key set by hand shows its value.
  effect(() => {
    if (props.open) reloadConfig();
  });
  return (
    <View style={{ gap: 4 }}>
      <Switch
        accessibilityLabel="Remote commands"
        checked={config().allowAllCommands}
        onChange={({ checked }) => {
          const saved = patchConfig({ allowAllCommands: checked });
          error.set(saved ? "" : "Couldn’t save the remote commands setting.");
        }}
        style={switchRow}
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
      <Switch
        accessibilityLabel="Run shell commands"
        checked={config().allowShellInterpreters}
        onChange={({ checked }) => {
          const saved = patchConfig({ allowShellInterpreters: checked });
          error.set(saved ? "" : "Couldn’t save the shell commands setting.");
        }}
        style={{ ...switchRow, marginTop: 8 }}
        focusVisibleStyle={focusRing()}
      >
        <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>Run shell commands</Text>
      </Switch>
      <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
        On, a paired gateway can run cmd.exe, PowerShell or WSL commands as your Windows user. This applies to the next command; a running one is not stopped.
      </Text>
      <If when={!!error()}>
        <Text style={{ fontSize: 11, color: colors.destructive }}>{error()}</Text>
      </If>
    </View>
  );
}
