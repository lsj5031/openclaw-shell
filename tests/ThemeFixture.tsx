import { Text, View, mount } from "nsh";

import "../lib/ui/appearance";
import { colors, currentTheme, isDark } from "../lib/ui/theme";

function ThemeFixture() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View testID="theme-swatch" style={{ width: 24, height: 24, backgroundColor: colors.background }} />
      <Text testID="theme-name">{currentTheme() ?? "none"}</Text>
      <Text testID="theme-mode">{isDark() ? "dark" : "light"}</Text>
    </View>
  );
}

mount(ThemeFixture);
