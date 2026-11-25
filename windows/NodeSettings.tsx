import { Scroll, Text, View, signal } from "nsh";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Switch } from "../components/ui/switch";
import { config, patchConfig } from "../lib/state";
import { colors, font, stroke } from "../lib/ui/theme";

type Approval = { executable: string; args: string[] };

function isExecutablePath(path: string): boolean {
  if (!/^[a-z]:\\/i.test(path) || !/\.exe$/i.test(path)) return false;
  return path.slice(3).split("\\").every((part) =>
    part.length > 0 && !/[<>:"/|?*\x00-\x1f]/.test(part) && !/[. ]$/.test(part) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)
  );
}

function sameApproval(left: Approval, right: Approval): boolean {
  return left.executable.toLowerCase() === right.executable.toLowerCase() &&
    left.args.length === right.args.length &&
    left.args.every((arg, index) => arg === right.args[index]);
}

export function NodeSettings() {
  const path = signal("");
  const argv = signal("[]");
  const error = signal("");

  function approve() {
    const executable = path().trim();
    if (!isExecutablePath(executable)) {
      error.set("Enter a full drive path to an .exe, such as C:\\Tools\\report.exe.");
      return;
    }
    let args: unknown;
    try {
      args = JSON.parse(argv());
    } catch {
      args = null;
    }
    if (!Array.isArray(args) || !args.every((arg) => typeof arg === "string" && !arg.includes("\0"))) {
      error.set('Enter a JSON array of strings, such as ["--version"], or [] for no arguments.');
      return;
    }
    const entry: Approval = { executable, args };
    const entries = config().allowlist;
    if (entries.some((existing) => sameApproval(existing, entry))) {
      error.set("This executable and argument list are already approved.");
      return;
    }
    if (!patchConfig({ allowlist: [...entries, entry] })) {
      error.set("Could not save this approval. Your input is ready to retry.");
      return;
    }
    path.set("");
    argv.set("[]");
    error.set("");
  }

  function remove(entry: Approval) {
    const allowlist = config().allowlist.filter((existing) => !sameApproval(existing, entry));
    const saved = patchConfig({ allowlist });
    error.set(saved ? "" : "Could not save the removal to disk.");
  }

  const label = { fontSize: font.size("body"), color: colors.foreground };
  const hint = { fontSize: 11, color: colors.mutedForeground };
  return (
    <View style={{ flexDirection: "column", gap: 6, paddingVertical: 8 }}>
      <Switch
        accessibilityLabel="Enable Tier B commands"
        checked={config().tierB}
        onChange={(event) => {
          const saved = patchConfig({ tierB: event.checked });
          error.set(saved ? "" : config().allowlist.length ? "Could not save the Tier B setting." : "Add an approval first.");
        }}
      >
        <Text style={label}>Enable Tier B commands</Text>
      </Switch>
      <Text style={hint}>
        Tier B runs approved commands unsandboxed on this PC with your Windows account’s permissions.
        Approve only executables and arguments you trust.
      </Text>
      <Text style={label}>Executable path</Text>
      <Input
        accessibilityLabel="Executable path"
        placeholder={"C:\\Tools\\report.exe"}
        value={path()}
        onChange={(event) => { path.set(event.value); error.set(""); }}
      />
      <Text style={label}>Fixed arguments (JSON array)</Text>
      <Input
        accessibilityLabel="Fixed arguments as a JSON array"
        value={argv()}
        onChange={(event) => { argv.set(event.value); error.set(""); }}
        onSubmit={approve}
      />
      <If when={!!error()}>
        <Text style={{ ...hint, color: colors.destructive }}>{error()}</Text>
      </If>
      <Button size="sm" style={{ alignSelf: "flex-start" }} onPress={approve}>Approve command</Button>
      <Text style={label}>Approved commands</Text>
      <If when={config().allowlist.length > 0} else={<Text style={hint}>No commands approved.</Text>}>
        <Scroll style={{ maxHeight: 160 }}>
          <Each of={config().allowlist} key={(entry) => JSON.stringify([entry.executable, entry.args])}>
            {(entry) => (
              <View style={{ gap: 3, paddingVertical: 6, borderTopWidth: stroke.hairline, borderTopColor: colors.line }}>
                <Text style={label}>{entry().executable}</Text>
                <Text style={hint}>{JSON.stringify(entry().args)}</Text>
                <Button
                  size="sm"
                  variant="secondary"
                  accessibilityLabel={`Remove ${entry().executable} ${JSON.stringify(entry().args)}`}
                  onPress={() => remove(entry())}
                >Remove</Button>
              </View>
            )}
          </Each>
        </Scroll>
      </If>
    </View>
  );
}
