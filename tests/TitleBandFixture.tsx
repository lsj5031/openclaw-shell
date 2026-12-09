// Reads the title band's laid-out width beside the window's own width, for the band-width test.
// Both are in points: a band laid out at the window's pixel width would read twice as wide on a
// display at scale 2.

import { mount, signal, Text, View, windowSize } from "nsh";

import { TitleBar, WindowControls } from "../components/ui/title-bar";

const bandWidth = signal(0);

function TitleBandFixture() {
  return (
    <View style={{ flex: 1, flexDirection: "column" }}>
      <TitleBar onLayout={(e) => bandWidth.set(e.bounds.size.width)}>
        <Text>OpenClaw Shell</Text>
        <WindowControls variant="caption" />
      </TitleBar>
      <View style={{ flex: 1 }} />
      <Text>{`band=${bandWidth()} window=${windowSize().width}`}</Text>
    </View>
  );
}

mount(TitleBandFixture);
