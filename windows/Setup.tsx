// First run, or a gateway change: one card that stores this shell's own
// identity and gateway, then connects. The companion app is not required.

import { Scroll, Text, View, announce, cleanup, effect, signal, type InputRef, type TextStyle, type ViewStyle } from "nsh";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Switch } from "../components/ui/switch";
import { TitleBar, WindowControls, WindowResizeEdges } from "../components/ui/title-bar";
import { gatewayHost, needsPlaintextConsent } from "../lib/gateway/setup";
import { LOGO_CLAW, LOGO_INK } from "../lib/ui/logo";
import { Logo } from "../lib/ui/logo-mark";
import { enter } from "../lib/ui/enter";
import { banner, cancelConnect, connectGateway, profile, retryProfile, setupBusy, setupDetail } from "../lib/state";
import { colors, control, feedback, font, rounded, shape, stroke, tints } from "../lib/ui/theme";
import { fieldCorners, fieldDrawn } from "../lib/ui/field-edge";

const rootFont = () => ({ fontFamily: font.sans }) as unknown as ViewStyle;

function cardStyle(): ViewStyle {
  return {
    width: 480,
    maxWidth: "100%",
    gap: 16,
    padding: 24,
    ...rounded(shape.modal),
    backgroundColor: colors.card,
    borderWidth: stroke.hairline,
    borderColor: colors.line,
  };
}

const field: ViewStyle = { gap: 4 };

function labelStyle(): TextStyle {
  return { fontSize: 12, fontWeight: font.weight("label"), color: colors.foreground };
}

export function Setup() {
  const url = signal("");
  const token = signal("");
  const name = signal(profile()?.friendlyName ?? "");
  const plaintextOverrides = signal(new Map<string, boolean>());
  const error = signal("");
  let addressField: InputRef | undefined;
  let tokenField: InputRef | undefined;
  const rootEnter = enter("fadeIn");
  const cardEnter = enter("fadeInUp", 40);
  const plaintextHost = () => needsPlaintextConsent(url()) ? gatewayHost(url()) : null;
  // Plaintext is opt-in for each attempt: saved consent never turns the switch on by itself.
  const allowsPlaintext = () => {
    const host = plaintextHost();
    return host !== null && (plaintextOverrides().get(host) ?? false);
  };
  let attempt = 0;
  cleanup(() => { attempt++; });
  // Start where the user has to type: the first empty required field, never the optional name.
  let focusedFirst = false;
  effect(() => {
    if (focusedFirst) return;
    focusedFirst = true;
    (url().trim() ? (!token().trim() ? tokenField : undefined) : addressField)?.focus();
  });
  const connect = async () => {
    if (setupBusy()) return;
    error.set("");
    if (!token().trim()) {
      error.set("Enter the gateway token.");
      tokenField?.focus();
      return;
    }
    const current = ++attempt;
    const problem = await connectGateway({
      url: url(),
      token: token(),
      friendlyName: name(),
      allowPlaintext: allowsPlaintext(),
    });
    if (current === attempt && problem) error.set(problem);
  };
  const retry = () => {
    attempt++;
    error.set("");
    retryProfile();
  };
  const cancel = () => {
    attempt++;
    error.set("");
    cancelConnect();
  };
  const tokenError = () => error() === "Enter the gateway token." && !token().trim() ? error() : "";
  // The button already says "Connecting…"; the banner only shows a more specific busy detail.
  const status = () =>
    setupBusy()
      ? setupDetail() && setupDetail() !== "Connecting to the gateway…" ? setupDetail() : ""
      : error() === "Enter the gateway token." ? "" : error() || banner() || "";
  effect(() => {
    const message = setupBusy() ? setupDetail() || "Connecting to the gateway…" : status();
    if (message) announce(message);
  });
  return (
    <View testID="app-root" style={[rootEnter, { flex: 1, backgroundColor: colors.background, ...rootFont() }]}>
      <TitleBar style={{ height: 48 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 24, height: 24, ...rounded(shape.control), backgroundColor: LOGO_INK, borderWidth: stroke.hairline, borderColor: colors.line, alignItems: "center", justifyContent: "center" }}>
            <Logo size={18} tint={LOGO_CLAW} />
          </View>
          <Text style={{ fontSize: font.size("body"), fontWeight: font.weight("title"), color: colors.foreground }}>
            OpenClaw Shell
          </Text>
        </View>
        {/* The window buttons sit where Windows puts them, as in the chat header: at the bar's end. */}
        <View style={{ flex: 1, minWidth: 8 }} />
        {/* The bar drags the window; the buttons in it take their own presses. */}
        <View desktop={{ windowDrag: false }}>
          <WindowControls variant="caption" />
        </View>
      </TitleBar>

      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <View style={[cardStyle(), cardEnter]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 38, height: 38, ...rounded(shape.container), backgroundColor: LOGO_INK, alignItems: "center", justifyContent: "center" }}>
              <Logo size={29} tint={LOGO_CLAW} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ fontSize: 20, fontWeight: font.weight("title"), color: colors.foreground }}>
                Connect to your gateway
              </Text>
              <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
                {profile() ? "Enter a new address and token, or use the saved gateway." : "Enter the address and token once."}
              </Text>
            </View>
          </View>

          <View style={field}>
            <Text style={labelStyle()}>Gateway address</Text>
            <Input
              ref={(ref) => { addressField = ref; }}
              value={url()}
              onChange={(event) => { url.set(event.value); if (error()) error.set(""); }}
              onSubmit={() => void connect()}
              placeholder="wss://gateway.example.com:18789"
              accessibilityLabel="Gateway address"
              disabled={setupBusy()}
              style={{ width: "100%" }}
            />
          </View>

          <View style={field}>
            <Text style={labelStyle()}>Gateway token</Text>
            <Input
              ref={(ref) => { tokenField = ref; }}
              value={token()}
              onChange={(event) => { token.set(event.value); if (error()) error.set(""); }}
              onSubmit={() => void connect()}
              placeholder="Paste your gateway token"
              accessibilityLabel="Gateway token"
              invalid={error() === "Enter the gateway token." && !token().trim()}
              masked
              autoComplete="off"
              disabled={setupBusy()}
              style={{ width: "100%" }}
            />
            <If when={!!tokenError()} else={
              <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
                Found in the gateway's setup output.
              </Text>
            }>
              <Text style={{ fontSize: 11, color: colors.destructive }}>{tokenError()}</Text>
            </If>
          </View>

          <View style={field}>
            <Text style={labelStyle()}>Name (optional)</Text>
            <Input
              value={name()}
              onChange={(event) => { name.set(event.value); if (error()) error.set(""); }}
              onSubmit={() => void connect()}
              placeholder="Home gateway"
              accessibilityLabel="Gateway name"
              disabled={setupBusy()}
              style={{ width: "100%" }}
            />
          </View>

          <If when={!!plaintextHost()}>
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 34, paddingHorizontal: 4 }}>
                <Text style={{ flexShrink: 1, fontSize: 12, color: colors.foreground }}>
                  Allow unencrypted ws:// for {plaintextHost()}
                </Text>
                <Switch
                  accessibilityLabel={`Allow unencrypted ws:// for ${plaintextHost()}`}
                  checked={allowsPlaintext()}
                  disabled={setupBusy()}
                  onCheckedChange={(checked) => {
                    const host = plaintextHost();
                    if (host) plaintextOverrides.update((current) => new Map(current).set(host, checked));
                  }}
                />
              </View>
              <If when={allowsPlaintext()}>
                <Text style={{ paddingHorizontal: 4, fontSize: 11, lineHeight: 16, color: colors.mutedForeground }}>
                  The token and messages travel unencrypted on this network.
                </Text>
              </If>
            </View>
          </If>

          <If when={!!status()}>
            {/* The tinted notice takes the field's own corners, so it lines up with the fields above. */}
            <View style={{ padding: 10, ...fieldCorners(fieldDrawn(control("field"))), backgroundColor: setupBusy() ? tints.info : tints.destructive }}>
              <Text style={{ fontSize: 13, lineHeight: 18, color: setupBusy() ? colors.foreground : colors.destructive }}>
                {status()}
              </Text>
            </View>
          </If>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8, paddingTop: 2 }}>
            <If when={!!profile() || setupBusy()}>
              <Button variant="secondary" onPress={setupBusy() ? cancel : retry}>
                Cancel
              </Button>
            </If>
            <If when={!!profile()}>
              <Button variant="secondary" onPress={retry}>
                Use saved gateway
              </Button>
            </If>
            <Button onPress={() => void connect()} disabled={setupBusy()}>
              {setupBusy() ? "Connecting…" : "Connect"}
            </Button>
          </View>

          <Text style={{ fontSize: 11, lineHeight: 16, color: colors.mutedForeground }}>
            After connecting, approve "OpenClaw Shell" in the gateway's device pairing view.
          </Text>
        </View>
      </Scroll>

      <WindowResizeEdges />
    </View>
  );
}
