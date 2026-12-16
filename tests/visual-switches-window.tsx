// A dedicated window for one picture: two switches on and two off in one row.
import { effect, mount, setColorScheme, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { Switch } from "../components/ui/switch";
import { colors, font, stroke } from "../lib/ui/theme";
import { applyWindowChrome } from "../lib/ui/window-chrome";
import "../lib/ui/appearance";

export function startSwitchWindow(scheme: "light" | "dark"): void {
  setColorScheme(scheme);
  const first = signal(true);
  const second = signal(false);
  const third = signal(true);
  const fourth = signal(false);

  function FixtureWindow() {
    effect(() => {
      const timer = setTimeout(() => {
        applyWindowChrome();
        const main = Window.get("main");
        main?.show();
        main?.focus();
        console.log("[visual] window ready");
      }, 250);
      return () => clearTimeout(timer);
    });
    return (
      <View
        testID="app-root"
        style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}
      >
        <View
          style={{
            gap: 16,
            paddingHorizontal: 28,
            paddingVertical: 24,
            backgroundColor: colors.card,
            borderWidth: stroke.hairline,
            borderColor: colors.line,
            borderRadius: 8,
            alignItems: "center",
          }}
        >
          <Text style={{ fontSize: font.size("label"), fontWeight: font.weight("title"), color: colors.foreground }}>
            OpenClaw Shell
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 28 }}>
            <Switch accessibilityLabel="Switch one" checked={first()} onCheckedChange={(checked) => first.set(checked)} />
            <Switch accessibilityLabel="Switch two" checked={second()} onCheckedChange={(checked) => second.set(checked)} />
            <Switch accessibilityLabel="Switch three" checked={third()} onCheckedChange={(checked) => third.set(checked)} />
            <Switch accessibilityLabel="Switch four" checked={fourth()} onCheckedChange={(checked) => fourth.set(checked)} />
          </View>
        </View>
      </View>
    );
  }

  mount(FixtureWindow);
}
