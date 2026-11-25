// The main window: integrated header, sessions, native message timeline,
// composer. No WebView anywhere.

import { Scroll, Text, View, createAnimatedValue, effect, reduceMotion, signal } from "nsh";
import { Input } from "nsh/base";
import { NodeSettings } from "./NodeSettings";
import { Button } from "../components/ui/button";
import { MessageScroller, MessageScrollerViewport, MessageScrollerButton } from "../components/ui/message-scroller";

import { TitleBar, WindowControls, WindowResizeEdges } from "../components/ui/title-bar";
import { Message, MessageContent, MessageHeader } from "../components/ui/message";
import { Bubble, BubbleContent } from "../components/ui/bubble";
import { Trace, TraceDescription, TraceLine, TraceTitle } from "../components/ui/trace";
import { CodeBlock, CodeBlockContent, CodeBlockHeader, CodeBlockTitle } from "../components/ui/code-block";
import { Status } from "../components/ui/status";
import { Badge } from "../components/ui/badge";
import { animate, colors, finish, font, motion, stroke } from "../lib/ui/theme";
import { pressSink, pressTransition } from "../lib/ui/press";
import type { Block, Message as ChatMessage } from "../lib/model/timeline";
import {
  acceptPlaintext,
  activeKey,
  abort,
  banner,
  config,
  chatApprovals,
  decideChatApproval,
  creatingSession,
  deleteSession,
  drafts,
  editDraft,
  hasOlderHistory,
  loadHistory,
  loadMoreSessions,
  moreSessions,
  newSession,
  loadingHistory,
  nodeDetail,
  nodeState,
  openSession,
  operatorDetail,
  operatorState,
  patchConfig,
  profile,
  send,
  sendErrors,
  sending,
  sessions,
  timeline,
} from "../lib/state";

const draft = () => drafts()[activeKey()] ?? "";
const canSend = () => !!activeKey() && operatorState() === "ready" && !sending()[activeKey()] && !!draft().trim();
const confirmDelete = signal("");
const showSettings = signal(false);

function clock(ts: number): string {
  if (!ts) return "";
  const date = new Date(ts);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function tone(state: string) {
  if (state === "ready") return "up" as const;
  if (state === "connecting" || state === "reconnecting" || state === "waiting-approval")
    return "warn" as const;
  return "destructive" as const;
}

function hostOf(url?: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** Text with fenced code blocks; enough markdown for an agent transcript. */
function RichText(props: { text: string }) {
  return (
    <View style={{ flexDirection: "column", gap: 8 }}>
      <Each of={splitFences(props.text)} key="index">
        {(part) => (
          <If when={part().code !== null} else={<Text style={{ fontSize: font.size("body"), color: colors.foreground }}>{part().text}</Text>}>
            <CodeBlock>
              <CodeBlockHeader>
                <CodeBlockTitle>{part().lang || "code"}</CodeBlockTitle>
              </CodeBlockHeader>
              <CodeBlockContent>{part().code ?? ""}</CodeBlockContent>
            </CodeBlock>
          </If>
        )}
      </Each>
    </View>
  );
}

interface Part {
  text: string;
  code: string | null;
  lang: string;
}

function splitFences(source: string): Part[] {
  const parts: Part[] = [];
  const pattern = /```(\w*)\n?([\s\S]*?)```/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const before = source.slice(last, match.index).trim();
    if (before) parts.push({ text: before, code: null, lang: "" });
    parts.push({ text: "", code: match[2].replace(/\n$/, ""), lang: match[1] });
    last = match.index + match[0].length;
  }
  const tail = source.slice(last).trim();
  if (tail) parts.push({ text: tail, code: null, lang: "" });
  return parts.length ? parts : [{ text: source, code: null, lang: "" }];
}

function ToolRun(props: { block: Extract<Block, { kind: "tool" }> }) {
  return (
    <View style={{ flexDirection: "column", gap: 4, marginBottom: 6 }}>
      <Trace>
        <TraceLine status={props.block.status === "running" ? "running" : props.block.status === "error" ? "error" : undefined}>
          <TraceTitle>{props.block.name}</TraceTitle>
          <TraceDescription>{props.block.status}</TraceDescription>
        </TraceLine>
      </Trace>
      <If when={config().showTools && !!props.block.result}>
        <CodeBlock size="sm" style={{ maxHeight: 180 }}>
          <CodeBlockContent wrap>{props.block.result ?? ""}</CodeBlockContent>
        </CodeBlock>
      </If>
    </View>
  );
}

function Turn(props: { message: ChatMessage }) {
  const mine = () => props.message.role === "user";
  return (
    <Message align={mine() ? "end" : "start"}>
      <MessageContent>
        <MessageHeader>
          {mine() ? "You" : "OpenClaw"} · {clock(props.message.ts)}
        </MessageHeader>
        <Bubble align={mine() ? "end" : "start"} variant={mine() ? "secondary" : "ghost"}>
          <BubbleContent>
            <View style={{ flexDirection: "column" }}>
              <Each of={props.message.blocks} key="index">
                {(block) => (
                  <If when={block().kind === "tool"} else={<RichText text={(block() as {text: string}).text ?? ""} />}>
                    <ToolRun block={block() as Extract<Block, {kind: "tool"}>} />
                  </If>
                )}
              </Each>
              <If when={!!props.message.notice}><Text>{props.message.notice}</Text></If>
              <If when={props.message.streaming === true}>
                <Text style={{ fontSize: font.size("body"), color: colors.mutedForeground }}>▌</Text>
              </If>
            </View>
          </BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  );
}

function SessionRow(props: { session: ReturnType<typeof sessions>[number] }) {
  const selected = () => activeKey() === props.session.key;
  const sink = pressSink();
  return (
    <View
      role="button"
      accessibilityLabel={`Open ${props.session.name}`}
      onPress={() => { confirmDelete.set(""); void openSession(props.session.key); }}
      style={{
        position: "relative",
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 8,
        flexDirection: "column",
        gap: 3,
        backgroundColor: selected() ? colors.sidebarAccent : "transparent",
        ...pressTransition("background-color"),
      }}
      hoverStyle={{ backgroundColor: colors.sidebarAccent }}
      activeStyle={sink.activeStyle}
    >
      <If when={selected()}>
        <View style={{ position: "absolute", left: 2, top: 8, bottom: 8, width: 2, borderRadius: 1, backgroundColor: colors.foreground }} />
      </If>
      <Text
        style={{
          fontSize: font.size("body"),
          color: colors.foreground,
          fontWeight: selected() ? font.weight("label") : font.weight("body"),
          numberOfLines: 1,
        }}
      >
        {props.session.name}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{clock(props.session.updatedAt)}</Text>
        <If when={props.session.hasActiveRun}>
          <Badge tone="accent" size="sm">
            running
          </Badge>
        </If>
        <If when={props.session.unread > 0}>
          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{props.session.unread} new</Text>
        </If>
      </View>
    </View>
  );
}

function SettingsPanel() {
  const panel = createAnimatedValue(0);
  effect(() => {
    const open = showSettings();
    if (reduceMotion()) {
      panel.set(open ? 1 : 0);
      return;
    }
    void animate(panel, open ? 1 : 0, motion.fast);
  });
  const closeSink = pressSink();
  const row = (label: string, value: boolean, onPress: () => void, hint: string) => {
    const sink = pressSink();
    return (
      <View
        role="button"
        accessibilityLabel={`${label}: ${value ? "on" : "off"}`}
        onPress={onPress}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 10,
          paddingHorizontal: 6,
          marginHorizontal: -6,
          borderRadius: 6,
          borderBottomWidth: stroke.hairline,
          borderBottomColor: colors.line,
          gap: 12,
          ...pressTransition("background-color"),
        }}
        hoverStyle={{ backgroundColor: colors.sidebarAccent }}
        activeStyle={sink.activeStyle}
      >
        <View style={{ flexDirection: "column", gap: 2 }}>
          <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>{label}</Text>
          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{hint}</Text>
        </View>
        <Badge tone={value ? "accent" : "neutral"} variant="outline" size="sm">
          {value ? "on" : "off"}
        </Badge>
      </View>
    );
  };

  return (
    <View
      style={{
        position: "absolute",
        top: 44,
        right: 0,
        bottom: 0,
        width: 330,
        padding: 16,
        gap: 4,
        backgroundColor: colors.background,
        borderLeftWidth: stroke.hairline,
        borderLeftColor: colors.line,
        boxShadow: finish.overlay.boxShadow,
        opacity: panel,
        transform: [{ translateX: panel.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
        pointerEvents: showSettings() ? "auto" : "none",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 20, fontWeight: font.weight("label"), color: colors.foreground }}>
          Settings
        </Text>
        <View
          role="button"
          accessibilityLabel="Close settings"
          onPress={() => showSettings.set(false)}
          style={{ padding: 6, borderRadius: 6, ...pressTransition("background-color") }}
          hoverStyle={{ backgroundColor: colors.sidebarAccent }}
          activeStyle={closeSink.activeStyle}
        >
          <Text style={{ fontSize: 16, color: colors.mutedForeground }}>✕</Text>
        </View>
      </View>
      <Scroll testID="settings-content" style={{ flex: 1, minHeight: 0 }}>
        <View style={{ flexDirection: "column", gap: 4 }}>
          <Text style={{ fontSize: 11, color: colors.mutedForeground, marginBottom: 6 }}>
            {profile()?.gatewayUrl ?? ""} · device {profile()?.deviceId.slice(0, 10) ?? ""}…
          </Text>
          {row("Show thinking", config().showThinking, () => patchConfig({ showThinking: !config().showThinking }), "Render the model's thinking blocks")}
          {row("Show tool output", config().showTools, () => patchConfig({ showTools: !config().showTools }), "Expand trace rows with their result")}
          <NodeSettings />
          {row("Start hidden in tray", config().startHidden, () => patchConfig({ startHidden: !config().startHidden }), "Launch without the chat window")}
          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
            operator: {operatorState()} {operatorDetail() ? `· ${operatorDetail()}` : ""}
          </Text>
          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
            node: {nodeState()} {nodeDetail() ? `· ${nodeDetail()}` : ""}
          </Text>
          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
            active session: {activeKey() || "none"}
          </Text>
        </View>
      </Scroll>
    </View>
  );
}

export function ChatWindow() {
  return (
    <View style={{ flex: 1, flexDirection: "column", alignItems: "stretch", backgroundColor: colors.background }}>
      <TitleBar>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 20, height: 20, borderRadius: 5, backgroundColor: colors.foreground, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 12, color: colors.background, fontWeight: font.weight("label") }}>O</Text>
          </View>
          <Text style={{ fontSize: font.size("body"), fontWeight: font.weight("label"), color: colors.foreground }}>
            OpenClaw
          </Text>
          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
            {profile()?.friendlyName ?? hostOf(profile()?.gatewayUrl)}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Status label={`operator ${operatorState()}`} tone={tone(operatorState())} />
          <Status label={`node ${nodeState()}`} tone={tone(nodeState())} />
          <Button variant="ghost" size="sm" accessibilityLabel="Settings" onPress={() => showSettings.set(!showSettings())}>
            Settings
          </Button>
          <WindowControls variant="caption" />
        </View>
      </TitleBar>

      <If when={banner() !== null || operatorDetail().includes("plaintext")}>
        <View
          style={{
            width: "100%",
            paddingHorizontal: 14,
            paddingVertical: 9,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "nowrap",
            gap: 10,
            backgroundColor: colors.sidebarAccent,
            borderBottomWidth: stroke.hairline,
            borderBottomColor: colors.line,
          }}
        >
          <Text style={{ fontSize: 12, color: colors.foreground, flexShrink: 1 }}>
            {banner() ?? operatorDetail()}
          </Text>
          <If when={operatorDetail().includes("plaintext") || (banner() ?? "").includes("plaintext")}>
            <Button
              size="sm"
              variant="secondary"
              accessibilityLabel="Allow plaintext for this gateway"
              onPress={() => {
                const host = hostOf(profile()?.gatewayUrl);
                if (host) acceptPlaintext(host);
              }}
            >
              Allow this host
            </Button>
          </If>
        </View>
      </If>

      <View style={{ flex: 1, width: "100%", flexDirection: "row", alignItems: "stretch", minHeight: 0 }}>
        <View
          style={{
            width: 236,
            flexDirection: "column",
            backgroundColor: colors.sidebar,
            borderRightWidth: stroke.hairline,
            borderRightColor: colors.sidebarBorder,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 }}>
            <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
              SESSIONS · {sessions().length}
            </Text>
            <Button size="sm" variant="ghost" disabled={operatorState() !== "ready" || creatingSession()} onPress={() => void newSession()}>
              New chat
            </Button>
          </View>
          <Scroll style={{ flex: 1, paddingHorizontal: 6 }}>
            <View style={{ flexDirection: "column", gap: 2 }}>
              <Each of={sessions()} key={(session) => session.key}>
                {(session) => <SessionRow session={session()} />}
              </Each>
              <If when={moreSessions()}><Button onPress={loadMoreSessions}>More sessions</Button></If>
            </View>
          </Scroll>
          <If when={!!activeKey() && operatorState() === "ready"}>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 6, paddingHorizontal: 8, paddingVertical: 8, borderTopWidth: stroke.hairline, borderTopColor: colors.line }}>
              <If when={confirmDelete() === activeKey()} else={<Button size="sm" variant="ghost" onPress={() => confirmDelete.set(activeKey())}>Delete chat…</Button>}>
                <Button size="sm" variant="ghost" onPress={() => confirmDelete.set("")}>Cancel</Button>
                <Button size="sm" variant="destructive" onPress={() => { const key = confirmDelete(); confirmDelete.set(""); void deleteSession(key); }}>Delete</Button>
              </If>
            </View>
          </If>
        </View>

        <View style={{ flex: 1, flexDirection: "column", minWidth: 0 }}>
          <If when={hasOlderHistory()}>
            <View style={{ alignItems: "center", paddingTop: 8 }}>
              <Button size="sm" variant="ghost" disabled={loadingHistory()} onPress={() => void loadHistory(true)}>
                Load older messages
              </Button>
            </View>
          </If>
              <If when={loadingHistory()}>
                <Text style={{ fontSize: 12, color: colors.mutedForeground }}>Loading history…</Text>
              </If>
              <If when={!loadingHistory() && timeline().length === 0}>
                <View style={{ flexDirection: "column", gap: 6, paddingVertical: 40, alignItems: "center" }}>
                  <Text style={{ fontSize: 20, color: colors.foreground }}>No messages yet</Text>
                  <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
                    {operatorState() !== "ready" ? "Waiting for the gateway…" : activeKey() ? "Send the first message." : "Choose New chat to start a conversation."}
                  </Text>
                </View>
              </If>
          <MessageScroller style={{ flex: 1, minHeight: 0 }}>
            <MessageScrollerViewport each={timeline()} keyExtractor={(message) => message.id} contentStyle={{ padding: 18 }}>
              {(message) => <Turn message={message()} />}
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
          <Each of={chatApprovals().filter((item) => item.key === activeKey())} key={(item) => item.id}>
            {(item) => (
              <View style={{ gap: 8, marginHorizontal: 12, marginBottom: 6, padding: 12, borderRadius: 8, backgroundColor: colors.sidebarAccent, borderWidth: stroke.hairline, borderColor: colors.line }}>
                <Text style={{ fontSize: 12, fontWeight: font.weight("label"), color: colors.foreground }}>Gateway execution approval</Text>
                <Scroll style={{ maxHeight: 120 }}><Text style={{ fontSize: 11, color: colors.mutedForeground }}>{item().details}</Text></Scroll>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button size="sm" variant="ghost" disabled={operatorState() !== "ready"} onPress={() => void decideChatApproval(item().id, "deny")}>Deny</Button>
                  <Button size="sm" disabled={!item().allowOnce || operatorState() !== "ready"} onPress={() => void decideChatApproval(item().id, "allow-once")}>Allow once</Button>
                </View>
              </View>
            )}
          </Each>
          <If when={!!sendErrors()[activeKey()]}>
            <Text style={{ paddingHorizontal: 14, paddingBottom: 8, fontSize: 12, color: colors.destructive }}>
              Send failed · {sendErrors()[activeKey()]} · Submit again to retry.
            </Text>
          </If>

          <View
            style={{
              width: "100%",
              padding: 12,
              borderTopWidth: stroke.hairline,
              borderTopColor: colors.line,
              flexDirection: "row",
              alignItems: "flex-end",
            }}
          >
            <View style={{ flex: 1 }}>
              <View style={{ paddingRight: 84 }}>
                <Input
                  value={draft()}
                  onChange={(event) => editDraft(event.value)}
                  onSubmit={(event) => {
                    editDraft(event.text);
                    if (canSend()) void send(event.text);
                  }}
                  placeholder={
                    operatorState() === "ready" ? "Message OpenClaw…  (Enter to send, Shift+Enter for a line)" : "Waiting for the gateway…"
                  }
                  multiline
                  submitBehavior="submit"
                  style={{ maxHeight: 140 }}
                />
              </View>
              <If
                when={timeline().some((message) => message.streaming)}
                else={
                  <Button
                    disabled={!canSend()}
                    accessibilityLabel="Send"
                    onPress={() => {
                      if (canSend()) void send(draft());
                    }}
                    style={{ position: "absolute", right: 0, bottom: 0, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8, backgroundColor: colors.foreground }}
                  >
                    {sending()[activeKey()] ? "Sending…" : "Send"}
                  </Button>
                }
              >
                <View
                  role="button"
                  accessibilityLabel="Stop"
                  onPress={() => void abort()}
                  style={{ position: "absolute", right: 0, bottom: 0, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8, backgroundColor: colors.sidebarAccent }}
                >
                  <Text style={{ fontSize: 12, color: colors.foreground }}>Stop</Text>
                </View>
              </If>
            </View>
          </View>
        </View>
      </View>

      <SettingsPanel />
      <WindowResizeEdges />
    </View>
  );
}
