// The main window: integrated header, sessions, native message timeline,
// composer. No WebView anywhere.

import {
  Clipboard,
  Easing,
  Image,
  Picker,
  Scroll,
  Text,
  View,
  cleanup,
  computed,
  createAnimatedValue,
  createMotion,
  effect,
  openUrl,
  platform,
  reduceMotion,
  signal,
  windowSize,
} from "nsh";
import { decodeChatPng } from "../lib/gateway/chat-protocol";
import { AlertDialog, Collapsible, ContextMenu, Input, MenuItem, TextView } from "nsh/base";
import { Dialog, DialogContent } from "../components/ui/dialog";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Progress } from "../components/ui/progress";
import { Sheet, SheetContent, SheetTitle } from "../components/ui/sheet";
import { Toast } from "../components/ui/toast";
import { Toolbar } from "../components/ui/toolbar";
import { windowState } from "nsh/desktop";
import type { Bounds, InputRef, PixelSize, ScrollEvent, ViewRef, ViewStyle } from "nsh";
import { ArrowDown, ArrowUp, Check, Copy, Download, FileArchive, FileCode, FileImage, FileText, Info, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings as SettingsIcon, SquarePen, Trash2, X } from "../lib/ui/lucide";
import { NodeSettings } from "./NodeSettings";
import { Setup } from "./Setup";
import { Button, IconButton } from "../components/ui/button";
import { MessageScroller, MessageScrollerViewport, MessageScrollerButton } from "../components/ui/message-scroller";

import { TitleBar, WindowControls, WindowResizeEdges } from "../components/ui/title-bar";
import { TooltipContent } from "../components/ui/tooltip";
import { Message, MessageAvatar, MessageContent } from "../components/ui/message";
import { Bubble, BubbleContent } from "../components/ui/bubble";
import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton, CodeBlockHeader, CodeBlockTitle } from "../components/ui/code-block";
import { Status } from "../components/ui/status";
import { Badge } from "../components/ui/badge";
import { Logo } from "../lib/ui/logo-mark";
import { LOGO_CLAW, LOGO_INK, LOGO_REEF } from "../lib/ui/logo";
import { Icon } from "../lib/ui/icons";
import { useCopied } from "../lib/ui/copied";
import { backdrop } from "../lib/ui/popup";
import { alpha, animate, colors, feedback, font, motion, stroke, surface, surfaceShadow, tints } from "../lib/ui/theme";
import { animateLayoutOn, enter } from "../lib/ui/enter";
import { fieldTextClass } from "../lib/ui/field-look";
import { pressSink, pressTransition } from "../lib/ui/motion";
import { isHistoryImageMime } from "../lib/model/history-image";
import { attentionReason, filterSessions, groupSessions, type SessionGroup } from "../lib/model/session-list";
import { type Block, type Message as ChatMessage, isInboundMediaReference, textOf } from "../lib/model/timeline";
import {
  acceptPlaintext,
  activeKey,
  abort,
  allowChatReplacement,
  banner,
  config,
  chatApprovals,
  canSubmitChat,
  captureComposerView,
  captureDraftImageIntake,
  chatControls,
  composerDraft,
  decideChatApproval,
  creatingSession,
  deleteSession,
  draftImageAvailability,
  editDraft,
  forgetGateway,
  hasOlderHistory,
  loadHistory,
  loadInboundImage,
  loadMoreSessions,
  moreSessions,
  newSession,
  loadingHistory,
  openSetup,
  openSession,
  operatorDetail,
  operatorState,
  patchConfig,
  profile,
  readDraftImages,
  removeDraftImage,
  requestSessionPreviews,
  openOrSaveArtifact,
  requestSessionFirstMessages,
  retainedChatInput,
  restoreChatDraft,
  sendErrors,
  sessions,
  sessionsLoaded,
  setDraftImageError,
  setupOpen,
  submitComposerDraft,
  timeline,
} from "../lib/state";

/** NSH passes text styles down from a view; its TS `ViewStyle` omits them. */
const rootFont = () => ({ fontFamily: font.sans }) as unknown as ViewStyle;

function emptyTitle(): string {
  if (operatorState() !== "ready") return "Waiting for the gateway…";
  if (activeKey()) return "Send your first message";
  if (!sessionsLoaded()) return "Loading chats…";
  return sessions().length ? "Choose a chat" : "No chats yet";
}
const showSettings = signal(false);
const sessionQuery = signal("");
const oldestFirst = signal(false);
const sidebarOpen = signal(true);
const sidebarControlHeight = 32;
const sidebarControlFontSize = 12;
const sidebarControlIconSize = 13;
const sidebarControlStyle = (): ViewStyle => ({
  height: sidebarControlHeight,
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  borderRadius: 8,
  borderWidth: stroke.hairline,
  borderColor: colors.line,
  backgroundColor: colors.card,
});
/** The two quiet groups start at five rows; each press adds five more. */
const PREVIEW_ROWS = 5;
const expandedGroups = signal<Record<string, number>>({});

function clock(ts: number): string {
  if (!ts) return "";
  const date = new Date(ts);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/** A day's identity, in the reader's own time zone. */
function dayKey(ts: number): string {
  if (!ts) return "";
  const date = new Date(ts);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Today, Yesterday, or a short date: the divider a long transcript needs. */
function dayLabel(ts: number): string {
  const date = new Date(ts);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(date, today)) return "Today";
  if (sameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

type SessionSummary = ReturnType<typeof sessions>[number];

const sessionApprovals = computed(() => new Set(chatApprovals().map((item) => item.key)));
const groupedSessions = computed(() => groupSessions(sessions(), sessionApprovals(), oldestFirst()));
const filteredGroups = computed(() => filterSessions(groupedSessions(), sessionQuery()));

/** The rows a group shows: attention/recent start at five; a search shows every match. */
function visibleRows(group: SessionGroup): SessionSummary[] {
  if (group.key !== "attention" && group.key !== "recent") return group.rows;
  if (sessionQuery().trim()) return group.rows;
  const limit = PREVIEW_ROWS + (expandedGroups()[group.key] ?? 0);
  const shown = group.rows.slice(0, limit);
  const selected = group.rows.find((session) => session.key === activeKey());
  if (selected && !shown.includes(selected)) shown.push(selected);
  return shown;
}

type SidebarEntry = { key: string } & (
  | { kind: "heading"; group: SessionGroup; shown: number }
  | { kind: "session"; session: SessionSummary; mode: "title" | "first" | "last" }
  | { kind: "more"; group: SessionGroup; hidden: number }
);

const sidebarEntries = computed(() => filteredGroups().flatMap((group): SidebarEntry[] => {
  const rows = visibleRows(group);
  const hidden = group.rows.length - rows.length;
  const mode = group.key === "attention" ? "last" : group.key === "recent" ? "first" : "title";
  const entries: SidebarEntry[] = [{ kind: "heading", key: `heading:${group.key}`, group, shown: rows.length }];
  for (const session of rows) entries.push({ kind: "session", key: `session:${session.key}`, session, mode });
  if (hidden > 0) entries.push({ kind: "more", key: `more:${group.key}`, group, hidden });
  return entries;
}));

/** The rows whose previews need fetching; the state batches them after the list paints. */
const previewCandidates = computed(() => {
  // A search must see every preview, not only the five already on screen.
  const groups = sessionQuery().trim() ? groupedSessions() : filteredGroups();
  return groups
    .filter((group) => group.key === "attention" || group.key === "recent")
    .flatMap((group) => visibleRows(group).map((session) => session.key));
});

/** Recent rows start from the first message; fetch those titles only for visible rows. */
const firstCandidates = computed(() => {
  const groups = sessionQuery().trim() ? groupedSessions() : filteredGroups();
  const recent = groups.find((group) => group.key === "recent");
  return recent ? visibleRows(recent).map((session) => session.key) : [];
});

/** A session's time: the clock today, the date before that. */
function sessionTime(ts: number): string {
  if (!ts) return "";
  const date = new Date(ts);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return clock(ts);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

type TimelineRow = { kind: "message"; key: string; message: ChatMessage; day?: string };
const rowsByMessage = new WeakMap<ChatMessage, TimelineRow>();
const showThinking = computed(() => config().showThinking);

function visibleBlock(block: Block): boolean {
  return block.kind !== "tool" && (block.kind !== "thinking" || showThinking());
}

/** Tool-only turns are internal: the transcript shows what OpenClaw said, not its steps. */
const timelineRows = computed((): TimelineRow[] => {
  const rows: TimelineRow[] = [];
  let lastDay = "";
  for (const message of timeline()) {
    const hidden =
      message.role === "assistant" &&
      !message.notice &&
      message.blocks.length > 0 &&
      !message.blocks.some(visibleBlock);
    if (hidden) continue;
    const key = dayKey(message.ts);
    const day = key && key !== lastDay ? dayLabel(message.ts) : undefined;
    if (key) lastDay = key;
    let row = rowsByMessage.get(message);
    if (!row || row.day !== day) {
      row = { kind: "message", key: `message-${message.id}`, message, day };
      rowsByMessage.set(message, row);
    }
    rows.push(row);
  }
  return rows;
});

function tone(state: string) {
  if (state === "ready") return "success" as const;
  if (state === "connecting" || state === "reconnecting" || state === "waiting-approval")
    return "warning" as const;
  return "destructive" as const;
}

function connectionLabel() {
  switch (operatorState()) {
    case "ready": return "Connected";
    case "connecting":
    case "reconnecting": return "Connecting";
    case "waiting-approval": return "Approval required";
    case "error": return "Connection failed";
    default: return "Offline";
  }
}

function hostOf(url?: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** One piece of a reply: prose, an artifact, or fenced code. */
type RichPart = { kind: "text"; text: string } | { kind: "artifact"; path: string };

const PREFIXED_ARTIFACT = /^\s*(?:MEDIA|ARTIFACT|ATTACHMENT):\s*(\S(?:.*\S)?)\s*$/i;
const ABSOLUTE_ARTIFACT = /^\s*((?:[A-Za-z]:[\\/]|\/)[^\n]*\.[A-Za-z0-9]{1,8})\s*$/;
const URL_ARTIFACT = /^\s*(https?:\/\/[^\s]+\.[A-Za-z0-9]{1,8}(?:\?[^\s]*)?)\s*$/;

/** The path an artifact line names, or null for prose. */
function artifactLine(line: string): string | null {
  const prefixed = line.match(PREFIXED_ARTIFACT);
  if (prefixed?.[1]) return prefixed[1].trim();
  const url = line.match(URL_ARTIFACT);
  if (url?.[1]) return url[1].trim();
  const absolute = line.match(ABSOLUTE_ARTIFACT);
  if (absolute?.[1]) return absolute[1].trim();
  return null;
}

/** Splits prose from the file paths an agent reports as artifacts. */
function splitArtifacts(text: string): RichPart[] {
  const out: RichPart[] = [];
  let prose: string[] = [];
  const flush = () => {
    if (prose.some((line) => line.trim())) out.push({ kind: "text", text: prose.join("\n") });
    prose = [];
  };
  for (const line of text.split("\n")) {
    const path = artifactLine(line);
    if (path) {
      flush();
      out.push({ kind: "artifact", path });
    } else {
      prose.push(line);
    }
  }
  flush();
  return out;
}

/** A file an agent produced: name, path, extension, and a copy/open action. */
type CardFile = Omit<Extract<Block, { kind: "file" }>, "kind">;

function attachmentName(file: CardFile): string {
  const source = file.name?.trim() || file.path;
  const ticketPath = /\/(?:api\/(?:artifacts\/download|chat\/media)|__openclaw__\/assistant-media)(?:[/?#]|$)/i;
  if (/^(?:data|blob):/i.test(source) || ticketPath.test(source)) return "Attachment";
  const remote = /^(?:https?|media):\/\//i.test(source);
  const path = remote ? source.split(/[?#]/, 1)[0] : source;
  const raw = path?.split(/[\\/]/).pop();
  if (!raw || (remote && !/\.\w{1,8}$/.test(raw))) return "Attachment";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function ArtifactCard(props: { file: () => CardFile; compact?: boolean }) {
  const copied = useCopied();
  const opening = signal(false);
  const savedPath = signal("");
  const sink = pressSink();
  const name = () => attachmentName(props.file());
  const extension = () => {
    const parts = name().split(".");
    if (parts.length > 1) return (parts.pop() || "file").toUpperCase();
    if (props.file().mimeType?.startsWith("audio/")) return "AUDIO";
    return props.file().mimeType === "application/pdf" ? "PDF" : "FILE";
  };
  const icon = () => {
    const ext = extension();
    if (["PNG", "JPG", "JPEG", "GIF", "WEBP", "SVG", "ICO"].includes(ext)) return FileImage;
    if (["ZIP", "GZ", "TAR", "7Z", "RAR"].includes(ext)) return FileArchive;
    if (["TS", "TSX", "JS", "JSX", "PY", "RS", "GO", "JSON", "CSS", "HTML", "SH", "PS1", "SQL", "YAML", "YML"].includes(ext)) return FileCode;
    return FileText;
  };
  const copy = () => {
    void Clipboard.writeText(savedPath() || props.file().path).then(copied.mark, () => {
      banner.set("Copy failed: this app needs clipboard permission.");
    });
  };
  const press = async (action: "open" | "save") => {
    if (opening()) return;
    opening.set(true);
    try {
      const result = await openOrSaveArtifact(props.file(), action);
      if (!result) {
        banner.set(`Could not retrieve ${name()}.`);
      } else if (result.savedPath) {
        savedPath.set(result.savedPath);
        banner.set(action === "open" ? `Could not open a PDF viewer. Saved to ${result.savedPath}` : `Saved PDF to ${result.savedPath}`);
      }
    } catch (error) {
      banner.set(error instanceof Error ? error.message : String(error));
    } finally {
      opening.set(false);
    }
  };
  return (
    <View
      role={props.compact ? undefined : "button"}
      accessibilityLabel={props.compact ? undefined : `Open artifact ${name()}`}
      onPress={props.compact ? undefined : () => void press("open")}
      focusable={!props.compact}
      style={{
        width: "100%",
        maxWidth: props.compact ? 360 : 540,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: props.compact ? 0 : 10,
        paddingVertical: props.compact ? 0 : 6,
        borderRadius: 10,
        borderWidth: props.compact ? 0 : stroke.hairline,
        borderColor: colors.line,
        backgroundColor: props.compact ? "transparent" : colors.card,
        ...pressTransition("background-color, opacity"),
      }}
      hoverStyle={props.compact ? undefined : { backgroundColor: colors.accent }}
      activeStyle={props.compact ? undefined : [sink.activeStyle, { opacity: 0.82 }]}
      focusVisibleStyle={feedback.focusRing()}
    >
      <If when={!props.compact}>
        <View style={{ width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.accent }}>
          <Icon icon={icon()} size={15} tint={colors.mutedForeground} />
        </View>
      </If>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={{ fontSize: props.compact ? 12 : 13, fontWeight: font.weight("label"), color: props.compact ? colors.mutedForeground : colors.foreground, numberOfLines: 1 }}>
          {name()}
        </Text>
        <If when={!!savedPath()}>
          <Text style={{ fontSize: 10, color: colors.mutedForeground, numberOfLines: 1 }}>{savedPath()}</Text>
        </If>
      </View>
      <If when={opening() || (!props.compact && !name().includes(".") && extension() !== "FILE")}>
        <Text style={{ fontSize: 10, color: colors.mutedForeground }}>{opening() ? "Working…" : extension()}</Text>
      </If>
      <IconButton
        size="xs"
        variant="ghost"
        icon={Download}
        accessibilityLabel={`Download ${name()}`}
        onPress={() => void press("save")}
      />
      <IconButton
        size="xs"
        variant="ghost"
        icon={copied.copied() ? Check : Copy}
        accessibilityLabel="Copy artifact path"
        onPress={copy}
      />
    </View>
  );
}

/** Markdown with fenced code blocks and artifact cards. */
function RichText(props: { text: string; streaming?: boolean }) {
  return (
    <View style={{ flexDirection: "column", gap: 8 }}>
      <Each of={splitFences(props.text)} key="index">
        {(part) => (
          <If
            when={part().code !== null}
            else={
              <Each of={splitArtifacts(part().text)} key={(item, index) => item.kind === "artifact" ? `${index}:${item.path}` : index}>
                {(piece) => (
                  <If
                    when={piece().kind === "artifact"}
                    else={
                      <TextView
                        markdown={(piece() as { kind: "text"; text: string }).text}
                        options={{ streaming: props.streaming === true }}
                        selectable
                        onLinkPress={({ url }) => {
                          if (/^(https?|mailto):/i.test(url)) void openUrl(url).catch(() => {});
                        }}
                        styles={{
                          root: { fontFamily: font.sans, fontSize: font.size("body"), lineHeight: 22, color: colors.foreground },
                          paragraph: { marginBottom: 2 },
                          heading: { color: colors.foreground, fontWeight: font.weight("label") },
                          heading1: { fontSize: 20, lineHeight: 27 },
                          heading2: { fontSize: 17, lineHeight: 24 },
                          heading3: { fontSize: 15, lineHeight: 22 },
                          strong: { fontWeight: font.weight("label") },
                          emphasis: { fontStyle: "italic" },
                          strikethrough: { textDecorationLine: "line-through" },
                          blockquote: { borderLeftWidth: 2, borderColor: colors.line, paddingLeft: 10, color: colors.mutedForeground },
                          list: { marginVertical: 2 },
                          listItem: { marginBottom: 2 },
                          listMarker: { color: colors.mutedForeground },
                          code: { fontFamily: font.mono, fontSize: 13, color: colors.foreground, backgroundColor: colors.accent },
                          codeBlock: { borderWidth: stroke.hairline, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.card },
                          codeBlockCode: { fontFamily: font.mono, fontSize: 13, lineHeight: 20, color: colors.foreground },
                          link: { color: colors.brand },
                          table: { borderWidth: stroke.hairline, borderColor: colors.line, borderRadius: 8 },
                          tableRow: { borderBottomWidth: stroke.hairline, borderColor: colors.line },
                          tableCell: { paddingHorizontal: 8, paddingVertical: 6, fontSize: 13, lineHeight: 19 },
                          tableHeaderCell: { backgroundColor: colors.accent, fontWeight: font.weight("label") },
                          rule: { borderTopWidth: stroke.hairline, borderColor: colors.line, marginVertical: 8 },
                        }}
                      />
                    }
                  >
                    <ArtifactCard file={() => piece() as { path: string }} />
                  </If>
                )}
              </Each>
            }
          >
            <CodeBlock>
              <CodeBlockHeader>
                <CodeBlockTitle>{part().lang || "code"}</CodeBlockTitle>
                <CodeBlockActions>
                  <CodeBlockCopyButton value={part().code ?? ""} />
                </CodeBlockActions>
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
  const pattern = /(```+|~~~+)([^\n]*)\n([\s\S]*?)\1/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const before = source.slice(last, match.index).trim();
    if (before) parts.push({ text: before, code: null, lang: "" });
    const lang = match[2]?.trim().split(/\s+/)[0] ?? "";
    parts.push({ text: "", code: match[3].replace(/\n$/, ""), lang });
    last = match.index + match[0].length;
  }
  const tail = source.slice(last).trim();
  if (tail) parts.push({ text: tail, code: null, lang: "" });
  return parts.length ? parts : [{ text: source, code: null, lang: "" }];
}

function DayDivider(props: { label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 }}>
      <View style={{ flex: 1, height: stroke.hairline, backgroundColor: colors.line }} />
      <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{props.label}</Text>
      <View style={{ flex: 1, height: stroke.hairline, backgroundColor: colors.line }} />
    </View>
  );
}

function previewMime(file: CardFile) {
  return isHistoryImageMime(file.mimeType) &&
    (isInboundMediaReference(file.path) || (file.mimeType === "image/png" && !!file.data))
    ? file.mimeType : null;
}

type ImagePreview =
  | { stage: "decoding"; url: string }
  | { stage: "ready"; url: string; size: PixelSize; viewing: boolean };

function InlineImage(props: { file: () => CardFile }) {
  const preview = signal<ImagePreview | null>(null);
  const sources = computed(() => {
    const url = preview()?.url;
    return url ? [url] : [];
  });
  const ready = () => {
    const image = preview();
    return image?.stage === "ready" ? image : null;
  };
  const windowVisible = computed(() => {
    const window = windowState();
    return !window || (window.visible && !window.minimized);
  });
  let trigger: ViewRef | undefined;
  let closeButton: ViewRef | undefined;
  const name = () => attachmentName(props.file());
  const artifact = () => ({ ...props.file(), data: undefined });
  const ratio = () => {
    const size = ready()?.size;
    return size ? size.width / size.height : 1;
  };
  const fitWidth = () => Math.max(1, Math.min(windowSize().width - 48, (windowSize().height - 100) * ratio()));
  const viewImage = (viewing: boolean) => {
    const image = ready();
    if (image && image.viewing !== viewing) preview.set({ ...image, viewing });
  };
  const dismiss = () => viewImage(false);
  effect(() => {
    if (!windowVisible()) dismiss();
  });
  effect(() => {
    const file = props.file();
    const current = captureComposerView();
    preview.set(null);
    const mimeType = previewMime(file);
    if (!mimeType) return;
    const controller = new AbortController();
    let url = "";
    const show = (bytes: Uint8Array | null) => {
      if (!bytes || controller.signal.aborted || !current()) return;
      url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: mimeType }));
      preview.set({ stage: "decoding", url });
    };
    cleanup(() => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    });
    if (mimeType === "image/png" && file.data) {
      show(decodeChatPng(file.data));
      return;
    }
    const timer = setTimeout(() => controller.abort(), 15000);
    cleanup(() => clearTimeout(timer));
    void loadInboundImage(file.path, mimeType, controller.signal).then(show).catch(() => {}).finally(() => clearTimeout(timer));
  });
  const fail = (url: string) => {
    if (preview()?.url !== url) return;
    preview.set(null);
    URL.revokeObjectURL(url);
  };
  return (
    <View style={{ gap: 4, minWidth: 0 }}>
      <Each of={sources()} key={(url) => url}>
        {(image) => {
          const url = image();
          return (
            <View
              ref={(node) => { trigger = node; }}
              role="button"
              focusable={!!ready()}
              accessible={!!ready()}
              accessibilityLabel={ready() ? `Enlarge ${name()}` : undefined}
              onPress={ready() ? () => {
                trigger?.focus();
                viewImage(true);
              } : undefined}
              focusVisibleStyle={feedback.focusRing()}
              style={ready() ? {
                width: Math.min(360, 240 * ratio()), maxWidth: "100%", aspectRatio: ratio(),
                borderRadius: 8, overflow: "hidden", cursor: "zoom-in",
                borderWidth: stroke.hairline, borderColor: colors.line,
              } : { position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
            >
              <Image src={url} fadeDuration={0}
                onLoad={({ size }) => {
                  const image = preview();
                  if (image?.stage === "decoding" && image.url === url) {
                    preview.set({ stage: "ready", url, size, viewing: false });
                  }
                }}
                onError={() => fail(url)}
                style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", objectFit: "contain" }} />
            </View>
          );
        }}
      </Each>
      <ArtifactCard file={artifact} compact={!!ready()} />
      <If when={!!ready()}>
        <Dialog
          open={ready()?.viewing ?? false}
          onOpenChange={dismiss}
          onOpen={() => closeButton?.focus()}
          onClose={() => { if (windowVisible()) trigger?.focus(); }}
        >
          <DialogContent
            scroll={false}
            width={Math.max(200, fitWidth()) + 48}
            accessibilityLabel={`Image ${name()}`}
            backdropStyle={backdrop()}
            style={{ alignItems: "center", gap: 8, padding: 12 }}
          >
          <View style={{ width: Math.max(176, fitWidth()), flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ flex: 1, minWidth: 0, fontSize: 13, color: colors.foreground, numberOfLines: 1 }}>{name()}</Text>
            <IconButton ref={(node) => { closeButton = node; }} size="sm" variant="ghost" icon={X}
              accessibilityLabel="Close image viewer" onPress={dismiss} />
          </View>
          <Image src={ready()?.url ?? ""} fadeDuration={0} accessibilityLabel={name()}
            onError={() => { const image = ready(); if (image) fail(image.url); }}
            style={{ width: fitWidth(), height: fitWidth() / ratio(), objectFit: "contain" }} />
          </DialogContent>
        </Dialog>
      </If>
    </View>
  );
}

function MessageBlocks(props: { message: ChatMessage }) {
  return (
    <View style={{ flexDirection: "column" }}>
      <Each of={props.message.blocks.filter(visibleBlock)}
        key={(item, index) => item.kind === "file" ? `${index}:file:${item.artifactId ?? ""}:${item.path}` : `${index}:${item.kind}`}>
        {(block) =>
          block().kind === "thinking" ? (
            <View style={{ borderLeftWidth: 2, borderColor: colors.line, paddingLeft: 8, marginBottom: 4 }}>
              <Text style={{ fontSize: 10, color: colors.faint }}>Thinking</Text>
              <Text style={{ fontSize: 12, lineHeight: 18, color: colors.mutedForeground }}>
                {(block() as Extract<Block, {kind: "thinking"}>).text}
              </Text>
            </View>
          ) : block().kind === "file" ? (
            <View style={{ marginTop: 4 }}>
              <If when={!!previewMime(block() as CardFile)}
                else={<ArtifactCard file={() => block() as CardFile} />}>
                <InlineImage file={() => block() as CardFile} />
              </If>
            </View>
          ) : (
            <RichText text={(block() as Extract<Block, {kind: "text"}>).text} streaming={props.message.streaming === true} />
          )
        }
      </Each>
      <If when={!!props.message.notice}>
        <Text style={{ marginTop: 6, fontSize: 12, color: colors.mutedForeground }}>{props.message.notice}</Text>
      </If>
      <If when={props.message.streaming === true}>
        <Text style={{ fontSize: font.size("body"), color: colors.brand }}>▌</Text>
      </If>
    </View>
  );
}

function Turn(props: { message: ChatMessage; day?: string }) {
  const mine = () => props.message.role === "user";
  const over = signal(false);
  const focused = signal(false);
  const touched = signal(false);
  const copied = useCopied();
  const copyVisible = () => !platform.desktop || touched() || over() || focused() || copied.copied();
  const body = () => textOf(props.message);
  // Sending is a frequent, keyboard-first action: the user's own turn lands at once.
  // Incoming assistant turns get one restrained entrance.
  const entrance =
    !mine() &&
    !reduceMotion() &&
    (props.message.streaming === true || props.message.transient === true)
      ? createMotion({
          enter: {
            keyframes: { opacity: [0, 1], translateY: [8, 0] },
            duration: 180,
            easing: Easing.bezier(0.23, 1, 0.32, 1),
          },
        })
      : null;
  const copy = () => {
    if (!body()) return;
    void Clipboard.writeText(body()).then(copied.mark, () => {});
  };
  return (
    <View
      testID={`chat-turn-${props.message.id}`}
      style={[entrance?.style ?? null, { width: "100%", maxWidth: 860, alignSelf: "center", flexDirection: "column" }]}
      onMouseEnter={() => over.set(true)}
      onMouseMove={(event) => { if (event.pointerType === "mouse") touched.set(false); }}
      onMouseLeave={() => over.set(false)}
      onTouchStartCapture={() => touched.set(true)}
    >
      <If when={!!props.day}>
        <DayDivider label={props.day ?? ""} />
      </If>
      <Message align={mine() ? "end" : "start"} style={{ alignItems: "flex-start", gap: 10 }}>
        <If when={!mine()}>
          <MessageAvatar
            accessibilityLabel="OpenClaw"
            style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: LOGO_INK, alignSelf: "flex-start", marginTop: 1 }}
          >
            <Logo size={28} tint={LOGO_CLAW} />
          </MessageAvatar>
        </If>
        <MessageContent style={{ gap: 6 }}>
          <View
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: mine() ? "flex-end" : "space-between",
              gap: 6,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: font.weight("label"), color: colors.foreground }}>
                {mine() ? "You" : "OpenClaw"}
              </Text>
              <If when={!!props.message.ts}>
                <Text style={{ fontSize: 11, color: colors.mutedForeground, fontVariant: ["tabular-nums"] }}>
                  {clock(props.message.ts)}
                </Text>
              </If>
            </View>
            <If when={!!body()}>
              <View
                role="button"
                focusable
                accessibilityLabel={copied.copied() ? "Copied" : "Copy message"}
                onPress={copy}
                onFocus={() => focused.set(true)}
                onBlur={() => focused.set(false)}
                style={{
                  width: 24, height: 24, flexShrink: 0, alignItems: "center", justifyContent: "center",
                  borderRadius: 6,
                }}
                hoverStyle={{ backgroundColor: colors.accent }}
                focusVisibleStyle={feedback.focusRing()}
              >
                <View testID="copy-glyph" style={{ opacity: copyVisible() ? 1 : 0 }}>
                  <Icon icon={copied.copied() ? Check : Copy} size={13} tint={colors.mutedForeground} />
                </View>
              </View>
            </If>
          </View>
          <Bubble align={mine() ? "end" : "start"} variant={mine() ? "secondary" : "ghost"}>
            <BubbleContent
              style={
                mine()
                  ? { backgroundColor: colors.accent, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }
                  : undefined
              }
            >
              <MessageBlocks message={props.message} />
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>
    </View>
  );
}

function TimelineRowView(props: { row: TimelineRow }) {
  const row = props.row;
  // A hot reload can keep a list cell from the previous row shape for one frame.
  if (!row || row.kind !== "message" || !row.message) return <View />;
  return <Turn message={props.row.message} day={props.row.day} />;
}

/** A session row's line: one line, its space runs collapsed, and no more than 64 characters. */
function sessionLine(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const characters = Array.from(clean);
  return characters.length > 64 ? `${characters.slice(0, 63).join("")}…` : clean;
}

function SessionButton(props: { session: SessionSummary; mode: "title" | "first" | "last" }) {
  const selected = () => activeKey() === props.session.key;
  const reason = () => attentionReason(props.session, sessionApprovals());
  const sink = pressSink();
  let row: ViewRef | undefined;
  let focused = false;
  const reveal = () => row?.reveal({ vertical: "nearest", animated: false });
  const initial = () => props.session.name.trim().slice(0, 1).toUpperCase() || "?";
  // Needs attention is the latest line; Recent starts at the first message.
  const line = () => props.mode === "last"
    ? sessionLine(props.session.preview ?? props.session.name)
    : props.mode === "first"
      ? sessionLine(props.session.firstMessage ?? props.session.preview ?? props.session.name)
      : props.session.name;
  return (
    <View
      role="button"
      accessibilityLabel={`Open ${props.session.name}${reason() ? `, ${reason()}` : ""}`}
      accessibilityState={{ selected: selected() }}
      onPress={() => void openSession(props.session.key)}
      focusable
      ref={(ref) => { row = ref; }}
      onFocus={() => { focused = true; reveal(); }}
      onBlur={() => { focused = false; }}
      onLayout={() => { if (focused) reveal(); }}
      tooltip={
        <TooltipContent
          rich
          side="right"
          sideOffset={8}
          delay={450}
          style={{ maxWidth: 320 }}
          onOpen={() => requestSessionPreviews([props.session.key])}
        >
          <View style={{ width: 280, gap: 4 }}>
            <Text style={{ fontSize: 12, lineHeight: 17, fontWeight: font.weight("label"), color: surface("inverse").ink }}>
              {props.session.name}
            </Text>
            <Text style={{ fontSize: 11, lineHeight: 16, color: alpha(surface("inverse").ink, 0.72), numberOfLines: 6 }}>
              {props.session.preview ?? props.session.firstMessage ?? "No message preview yet."}
            </Text>
          </View>
        </TooltipContent>
      }
      style={{
        paddingHorizontal: 8,
        paddingVertical: 6,
        borderRadius: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: selected() ? colors.accent : "transparent",
        ...pressTransition("background-color, opacity"),
      }}
      // The accent fill means selected; a lighter wash marks the row under the pointer.
      hoverStyle={{ backgroundColor: alpha(colors.foreground, 0.035) }}
      activeStyle={[sink.activeStyle, { opacity: 0.82 }]}
      focusVisibleStyle={feedback.focusRing()}
    >
      {/* The selected row keeps WinUI's leading indicator: the accent fill alone is 1.2:1 on the
          card, below the 3:1 a selected state needs, and the 3-point accent bar clears it. */}
      <If when={selected()}>
        <View
          style={{
            position: "absolute",
            left: 2,
            top: 7,
            bottom: 7,
            width: 3,
            borderRadius: 1.5,
            backgroundColor: colors.brand,
          }}
        />
      </If>
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 8,
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: selected() ? LOGO_INK : colors.card,
          borderWidth: stroke.hairline,
          borderColor: selected() ? LOGO_INK : colors.line,
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: font.weight("label"), color: selected() ? LOGO_CLAW : colors.mutedForeground }}>
          {initial()}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 2 }}>
        <Text
          style={{
            fontSize: font.size("label"),
            color: colors.foreground,
            fontWeight: selected() ? font.weight("label") : font.weight("body"),
            numberOfLines: 1,
          }}
        >
          {line()}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ fontSize: 11, color: colors.mutedForeground, fontVariant: ["tabular-nums"] }}>
            {sessionTime(props.session.updatedAt)}
          </Text>
          {/* The unread badge already says "Unread"; only an approval needs words. */}
          <If when={!!reason() && reason() !== "Unread"}>
            <Text style={{ fontSize: 11, color: colors.warning, fontWeight: font.weight("label"), numberOfLines: 1 }}>
              {reason()}
            </Text>
          </If>
          <If when={props.session.hasActiveRun && !reason()}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: LOGO_REEF }} />
              <Text style={{ fontSize: 11, color: colors.mutedForeground }}>Running</Text>
            </View>
          </If>
        </View>
      </View>
      <If when={props.session.unread > 0}>
        <View
          style={{
            minWidth: 18,
            height: 18,
            paddingHorizontal: 5,
            borderRadius: 9,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: LOGO_CLAW,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: font.weight("label"), color: LOGO_INK, fontVariant: ["tabular-nums"] }}>
            {props.session.unread > 99 ? "99+" : props.session.unread}
          </Text>
        </View>
      </If>
    </View>
  );
}

/** The menu's surface: the floating card the settings panel uses, around one quiet item. */
function contextMenuStyle() {
  return {
    minWidth: 160,
    padding: 4,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: stroke.hairline,
    borderColor: colors.line,
    boxShadow: surfaceShadow("overlay"),
    ...rootFont(),
  };
}

/** Deleting is rare: the row's secondary click opens it, and the system asks once. */
async function requestForgetGateway(): Promise<void> {
  try {
    const result = await AlertDialog.show({
      title: "Forget this gateway?",
      description: "The saved address and token in state/gateway.json will be removed. The device key stays on this PC, and setup opens so you can connect again.",
      actions: [
        { id: "cancel", label: "Cancel", role: "cancel" },
        { id: "forget", label: "Forget gateway", role: "destructive" },
      ],
      closeOnEscape: true,
    });
    if (result.action === "forget") {
      showSettings.set(false);
      forgetGateway();
    }
  } catch (error) {
    banner.set(error instanceof Error ? error.message : String(error));
  }
}

async function requestDelete(session: SessionSummary): Promise<void> {
  try {
    const result = await AlertDialog.show({
      title: "Delete chat?",
      description: `“${session.name}” and its messages will be deleted.`,
      actions: [
        { id: "cancel", label: "Cancel", role: "cancel" },
        { id: "delete", label: "Delete", role: "destructive" },
      ],
      closeOnEscape: true,
    });
    if (result.action === "delete") await deleteSession(session.key);
  } catch (error) {
    banner.set(error instanceof Error ? error.message : String(error));
  }
}

function SessionRow(props: { session: SessionSummary; mode: "title" | "first" | "last" }) {
  const copy = (text: string) => {
    if (!text) return;
    void Clipboard.writeText(text).catch(() => banner.set("Copy failed: this app needs clipboard permission."));
  };
  return (
    <ContextMenu
      popupStyle={contextMenuStyle()}
      trigger={<SessionButton session={props.session} mode={props.mode} />}
    >
      <MenuItem
        style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 }}
        hoverStyle={{ backgroundColor: colors.accent }}
        onSelect={() => copy(props.session.key)}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon icon={Copy} size={13} tint={colors.mutedForeground} />
          <Text style={{ fontSize: 12, color: colors.foreground }}>Copy session ID</Text>
        </View>
      </MenuItem>
      <MenuItem
        style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 }}
        hoverStyle={{ backgroundColor: colors.accent }}
        onSelect={() => copy(props.session.name)}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon icon={Copy} size={13} tint={colors.mutedForeground} />
          <Text style={{ fontSize: 12, color: colors.foreground }}>Copy title</Text>
        </View>
      </MenuItem>
      <If when={!!props.session.preview}>
        <MenuItem
          style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 }}
          hoverStyle={{ backgroundColor: colors.accent }}
          onSelect={() => copy(props.session.preview ?? "")}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon icon={Copy} size={13} tint={colors.mutedForeground} />
            <Text style={{ fontSize: 12, color: colors.foreground }}>Copy latest message</Text>
          </View>
        </MenuItem>
      </If>
      <View style={{ height: stroke.hairline, marginHorizontal: 6, marginVertical: 4, backgroundColor: colors.line }} />
      <MenuItem
        style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 }}
        hoverStyle={{ backgroundColor: colors.accent }}
        onSelect={() => void requestDelete(props.session)}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon icon={Trash2} size={13} tint={colors.destructive} />
          <Text style={{ fontSize: 12, color: colors.destructive }}>Delete chat</Text>
        </View>
      </MenuItem>
    </ContextMenu>
  );
}

function SidebarEntryView(props: { entry: () => SidebarEntry }) {
  const heading = () => {
    const entry = props.entry();
    return entry.kind === "heading" ? entry : undefined;
  };
  const session = () => {
    const entry = props.entry();
    return entry.kind === "session" ? entry : undefined;
  };
  const more = () => {
    const entry = props.entry();
    return entry.kind === "more" ? entry : undefined;
  };
  return (
    <>
      <If when={heading()}>
        {(entry) => <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: 12, paddingBottom: 4 }}>
        <Text style={{ fontSize: 11, fontWeight: font.weight("label"), letterSpacing: 0.4, color: colors.mutedForeground }}>
          {entry().group.label.toUpperCase()}
        </Text>
        <If when={entry().group.key === "recent"}>
          <IconButton
            size="sm"
            variant="ghost"
            icon={oldestFirst() ? ArrowUp : ArrowDown}
            accessibilityLabel={`Sort recent chats, ${oldestFirst() ? "oldest first" : "newest first"}`}
            tooltip={
              <TooltipContent side="bottom" align="end">
                {oldestFirst() ? "Oldest first" : "Newest first"}
              </TooltipContent>
            }
            onPress={() => oldestFirst.update((value) => !value)}
          />
        </If>
        </View>}
      </If>
      <If when={session()}>
        {(entry) => <SessionRow session={entry().session} mode={entry().mode} />}
      </If>
      <If when={more()}>
        {(entry) => <View style={{ paddingHorizontal: 4, paddingTop: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel={`Show more ${entry().group.label} sessions`}
            onPress={() => expandedGroups.update((values) => ({
              ...values,
              [entry().group.key]: (values[entry().group.key] ?? 0) + PREVIEW_ROWS,
            }))}
          >
            {`Show ${Math.min(PREVIEW_ROWS, entry().hidden)} more`}
          </Button>
        </View>}
      </If>
    </>
  );
}

import { Switch } from "../components/ui/switch";

function SettingsPanel() {
  const thinkingHint = () => {
    if (showSettings() && config().showThinking && !loadingHistory()) {
      const messages = timeline();
      if (messages.length && !messages.some(message =>
        message.blocks.some(block => block.kind === "thinking" && block.text.trim()))) {
        return "No thinking text in the loaded messages.";
      }
    }
    return "Only thinking text supplied by the model is available.";
  };
  const switchRow: ViewStyle = {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
    minHeight: 36, paddingHorizontal: 4,
  };

  return (
    <Sheet open={showSettings()} onOpenChange={(open) => { if (!open) showSettings.set(false); }}>
      <SheetContent side="right" scroll={false} accessibilityLabel="Settings">
      <View style={{ width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <SheetTitle>Settings</SheetTitle>
        <IconButton
          size="sm"
          variant="ghost"
          icon={X}
          accessibilityLabel="Close settings"
          onPress={() => showSettings.set(false)}
        />
      </View>
      <Scroll testID={showSettings() ? "settings-content" : undefined} style={{ flexShrink: 1, minHeight: 0 }}>
        <View style={{ gap: 8, padding: 2 }}>
          <View style={{ gap: 2 }}>
            <View style={switchRow}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>Show thinking</Text>
                {/* The hint is about a control, not a paragraph of its own. */}
                <View
                  focusable
                  accessibilityLabel="About thinking text"
                  tooltip={<TooltipContent>{thinkingHint()}</TooltipContent>}
                  style={{ padding: 2 }}
                >
                  <Icon icon={Info} size={13} tint={colors.faint} />
                </View>
              </View>
              <Switch
                accessibilityLabel="Show thinking"
                checked={config().showThinking}
                onCheckedChange={(checked) => patchConfig({ showThinking: checked })}
              />
            </View>
          </View>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>Connection</Text>
            <Text style={{ fontSize: 12, color: colors.mutedForeground, numberOfLines: 1 }}>
              {profile()?.gatewayUrl ?? "Not connected"}
            </Text>
            <Toolbar style={{ flexDirection: "row", alignSelf: "flex-start", paddingTop: 4, gap: 8 }}>
              <Button size="sm" variant="secondary" onPress={() => { showSettings.set(false); openSetup(); }}>
                Change gateway
              </Button>
              <If when={!!profile()?.gatewayId.startsWith("shell-")}>
                <Button size="sm" variant="destructive" onPress={() => void requestForgetGateway()}>
                  Forget gateway
                </Button>
              </If>
            </Toolbar>
          </View>
          <NodeSettings open={showSettings()} />
          <View style={switchRow}>
            <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>Start hidden in tray</Text>
            <Switch
              accessibilityLabel="Start hidden in tray"
              checked={config().startHidden}
              onCheckedChange={(checked) => patchConfig({ startHidden: checked })}
            />
          </View>
        </View>
      </Scroll>
      </SheetContent>
    </Sheet>
  );
}

type ChatWindowProps = {
  onTimelineScroll?: (event: ScrollEvent) => void;
  onChatLayout?: (region: "timeline" | "composer", bounds: Bounds) => void;
};

export function ChatWindow(props: ChatWindowProps = {}) {
  return <If when={setupOpen() || !profile()} else={<ChatContent {...props} />}><Setup /></If>;
}

function ChatContent(props: ChatWindowProps) {
  animateLayoutOn(() => sidebarOpen());
  const rootEnter = enter("fadeIn");
  const endpoint = () => {
    const url = profile()?.gatewayUrl;
    if (!url) return "";
    try { return new URL(url).host; } catch { return ""; }
  };
  const compact = () => windowSize().width < 850;
  const draft = () => composerDraft().text;
  const pendingImages = () => composerDraft().images;
  const attachmentError = () => composerDraft().error;
  const reviewing = signal(false);
  const composing = signal(false);
  const controls = computed(chatControls);
  const connectionNotice = () =>
    operatorState() === "waiting-approval" || operatorState() === "error" ? operatorDetail() : "";
  const canSend = () => !composing() && canSubmitChat(draft(), pendingImages().length);
  let mounted = true;
  let editor: InputRef | undefined;
  let attachButton: ViewRef | undefined;
  const chipButtons = new Map<string, ViewRef>();
  cleanup(() => { mounted = false; });
  const captureAttachmentScope = () => {
    const current = captureComposerView();
    return () => mounted && current();
  };
  effect(() => {
    activeKey();
    profile();
    cleanup(() => {
      reviewing.set(false);
      composing.set(false);
    });
  });
  async function pickImages(): Promise<void> {
    const sameComposer = captureAttachmentScope();
    const isCurrent = captureDraftImageIntake(sameComposer);
    if (!isCurrent()) return;
    try {
      const picked = await Picker.pickImages({ multiple: true, maxDimension: 2048 });
      if (isCurrent()) await readDraftImages(picked.map((image) => image.file), isCurrent);
    } catch (error) {
      if (isCurrent()) setDraftImageError(error instanceof Error ? error.message : "Could not open the image picker.");
    } finally {
      if (sameComposer()) (isCurrent() ? attachButton : editor)?.focus();
    }
  }
  function removeImage(id: string): void {
    const images = pendingImages();
    const index = images.findIndex((image) => image.id === id);
    if (index < 0) return;
    const neighbor = images[index + 1] ?? images[index - 1];
    ((neighbor && chipButtons.get(neighbor.id)) ||
      (draftImageAvailability() === "available" ? attachButton : editor))?.focus();
    removeDraftImage(id);
  }
  function createChat(): void {
    void newSession(() => { if (mounted) editor?.focus(); });
  }
  function submit(): void {
    if (canSend() && submitComposerDraft()) reviewing.set(false);
  }
  function restoreInput(): void {
    if (restoreChatDraft()) {
      reviewing.set(false);
      editor?.focus();
    }
  }
  // The list paints without transcript reads; only the rows on screen ask for their preview.
  effect(() => {
    if (!sidebarOpen()) return;
    const keys = previewCandidates();
    if (keys.length) requestSessionPreviews(keys);
    const first = firstCandidates();
    if (first.length) requestSessionFirstMessages(first);
  });
  return (
    <View style={[rootEnter, { flex: 1, flexDirection: "column", alignItems: "stretch", backgroundColor: "transparent", ...rootFont() }]}>
      <TitleBar style={{ height: 48, gap: 10, paddingEnd: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
          <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: LOGO_INK, borderWidth: stroke.hairline, borderColor: colors.line, alignItems: "center", justifyContent: "center" }}>
            <Logo size={18} tint={LOGO_CLAW} />
          </View>
          <Text style={{ fontSize: font.size("body"), fontWeight: font.weight("label"), color: colors.foreground, flexShrink: 0 }}>
            OpenClaw Shell
          </Text>
          <IconButton
            size="lg"
            icon={sidebarOpen() ? PanelLeftClose : PanelLeftOpen}
            accessibilityLabel={sidebarOpen() ? "Collapse sidebar" : "Expand sidebar"}
            onPress={() => sidebarOpen.set(!sidebarOpen())}
            style={{ flexShrink: 0 }}
          />
          {/* The endpoint stays at hand in the status line's tooltip, not as a second label. */}
          <View style={{ flexShrink: 0 }} tooltip={<TooltipContent>{endpoint()}</TooltipContent>}>
            <Status label={connectionLabel()} tone={tone(operatorState())} />
          </View>
          <View style={{ flex: 1, minWidth: 24 }} />
        </View>
        <View
          // The buttons in the header take their own presses: without this the bar's drag region
          // covers them, and a press on Settings or a window button would start a window drag.
          desktop={{ windowDrag: false }}
          style={{ flexDirection: "row", alignItems: "center", alignSelf: "stretch", gap: 10, flexShrink: 0 }}
        >
          <IconButton
            variant="ghost"
            size="lg"
            icon={SettingsIcon}
            accessibilityLabel="Settings"
            tooltip={<TooltipContent side="bottom" align="end">Settings</TooltipContent>}
            selected={showSettings()}
            onPress={() => showSettings.set(!showSettings())}
          />
          <WindowControls variant="caption" style={{ borderLeftWidth: stroke.hairline, borderLeftColor: colors.line }} />
        </View>
      </TitleBar>

      <Collapsible
        open={!!connectionNotice() || banner() !== null || operatorDetail().includes("plaintext")}
        reveal
        content={
          <Toast
            style={{
              width: "100%",
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderRadius: 0,
              borderBottomWidth: stroke.hairline,
              borderBottomColor: colors.line,
            }}
          >
            <View
              style={{
                width: "100%",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
            <Text style={{ fontSize: 12, color: colors.foreground, flexShrink: 1 }}>
              {connectionNotice() || banner() || operatorDetail()}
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
          </Toast>
        }
      />

      <View style={{ flex: 1, width: "100%", flexDirection: "row", alignItems: "stretch", minHeight: 0 }}>
        <If when={sidebarOpen()}>
        <View
          style={{
            width: compact() ? 224 : 268,
            flexShrink: 0,
            flexDirection: "column",
            backgroundColor: "transparent",
            borderRightWidth: stroke.hairline,
            borderRightColor: colors.line,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 8 }}>
            <View
              style={{
                ...sidebarControlStyle(),
                flex: 1,
                minWidth: 0,
                paddingLeft: 9,
                paddingRight: 4,
              }}
              focusWithinStyle={feedback.focusRing()}
            >
              <Icon icon={Search} size={sidebarControlIconSize} tint={colors.faint} />
              <Input
                value={sessionQuery()}
                onChange={(event) => sessionQuery.set(event.value)}
                placeholder="Search sessions"
                accessibilityLabel="Search sessions"
                style={{
                  flex: 1, minWidth: 0, alignSelf: "stretch", fontSize: sidebarControlFontSize,
                  paddingHorizontal: 0, borderWidth: 0, backgroundColor: "transparent",
                }}
              />
              <If when={!!sessionQuery()}>
                <IconButton size="xs" variant="ghost" icon={X} accessibilityLabel="Clear search" onPress={() => sessionQuery.set("")} />
              </If>
            </View>
            <IconButton
              accessibilityLabel="New chat"
              icon={SquarePen}
              tooltip={<TooltipContent side="bottom" align="end">New chat</TooltipContent>}
              disabled={operatorState() !== "ready" || creatingSession()}
              onPress={createChat}
              style={{ width: sidebarControlHeight, flexShrink: 0 }}
            />
          </View>
          <Scroll testID="session-list" style={{ flex: 1, paddingHorizontal: 6 }}>
            <View style={{ flexDirection: "column", gap: 2 }}>
              <If when={filteredGroups().length === 0 && (!!sessionQuery().trim() || (sessionsLoaded() && timeline().length > 0))}>
                <View style={{ alignItems: "flex-start", paddingHorizontal: 10, paddingVertical: 8, gap: 4 }}>
                  <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
                    {sessionQuery().trim() ? "No matching chats" : "No chats yet"}
                  </Text>
                  <If when={!!sessionQuery().trim()}>
                    <Button size="sm" variant="ghost" onPress={() => sessionQuery.set("")}>Reset filter</Button>
                  </If>
                </View>
              </If>
              <Each of={sidebarEntries()} key={(entry) => entry.key}>
                {(entry) => <SidebarEntryView entry={entry} />}
              </Each>
              <If when={moreSessions()}>
                <View style={{ paddingHorizontal: 4, paddingVertical: 6 }}>
                  <Button size="sm" variant="ghost" onPress={loadMoreSessions}>More sessions</Button>
                </View>
              </If>
            </View>
          </Scroll>
        </View>
        </If>

        <View style={{ flex: 1, flexDirection: "column", minWidth: 0, backgroundColor: colors.background }}>
          <If when={loadingHistory() && timeline().length === 0}>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
              <Progress style={{ width: 160 }} />
              <Text style={{ fontSize: 13, color: colors.mutedForeground }}>Loading messages…</Text>
            </View>
          </If>
          <If when={!loadingHistory() && timeline().length === 0}>
            <Empty style={{ flex: 1, justifyContent: "center", padding: 24 }}>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Logo size={29} tint={LOGO_CLAW} />
                </EmptyMedia>
                <EmptyTitle>{emptyTitle()}</EmptyTitle>
              </EmptyHeader>
              <If when={operatorState() === "ready" && !activeKey()}>
                <EmptyContent>
                  <Button icon={Plus} disabled={creatingSession()} onPress={createChat}>
                    New chat
                  </Button>
                </EmptyContent>
              </If>
            </Empty>
          </If>
          <If when={timeline().length > 0}>
            <MessageScroller
              style={{ flex: 1, minHeight: 0 }}
              onLayout={props.onChatLayout ? ({ bounds }) => props.onChatLayout?.("timeline", bounds) : undefined}
            >
              <MessageScrollerViewport
                testID="chat-timeline"
                each={timelineRows()}
                keyExtractor={(row) => row.key}
                onScroll={props.onTimelineScroll}
                contentStyle={{ padding: 16, gap: 28 }}
                onLoadMoreAtStart={() => {
                  if (hasOlderHistory() && !loadingHistory()) void loadHistory(true);
                }}
                loadMoreAtStartThreshold={2}
              >
                {(row) => <TimelineRowView row={row()} />}
              </MessageScrollerViewport>
              <MessageScrollerButton direction="start" />
              <MessageScrollerButton />
            </MessageScroller>
          </If>
          <Each of={chatApprovals().filter((item) => item.key === activeKey())} key={(item) => item.id}>
            {(item) => (
              <View style={{ gap: 8, marginHorizontal: 12, marginBottom: 6, padding: 12, borderRadius: 8, backgroundColor: tints.warning, borderWidth: stroke.hairline, borderColor: alpha(colors.warning, 0.32) }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: font.weight("label"), color: colors.foreground }}>Gateway execution approval</Text>
                  <Badge tone="warning" variant="outline" size="sm">action needed</Badge>
                </View>
                <Scroll style={{ maxHeight: 120 }}><Text style={{ fontSize: 11, color: colors.mutedForeground }}>{item().details}</Text></Scroll>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button size="sm" variant="secondary" disabled={operatorState() !== "ready"} onPress={() => void decideChatApproval(item().id, "deny")}>Deny</Button>
                  <Button size="sm" disabled={!item().allowOnce || operatorState() !== "ready"} onPress={() => void decideChatApproval(item().id, "allow-once")}>Allow once</Button>
                </View>
              </View>
            )}
          </Each>
          <If when={!!sendErrors()[activeKey()]}>
            <Text style={{ paddingHorizontal: 14, paddingBottom: 8, fontSize: 12, color: colors.destructive }}>
              {sendErrors()[activeKey()]}
            </Text>
          </If>

      {/* The composer sits in the chat column, below the messages. */}
      <View
        onLayout={props.onChatLayout ? ({ bounds }) => props.onChatLayout?.("composer", bounds) : undefined}
        style={{
          width: "100%",
          flexDirection: "column",
          flexShrink: 0,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderTopWidth: stroke.hairline,
          borderTopColor: colors.line,
        }}
      >
          <If when={!!controls().status || controls().unavailable || controls().expired ||
            (pendingImages().length > 0 && !controls().imageAvailable && operatorState() === "ready")}>
            <View style={{ gap: 4, paddingBottom: 6 }}>
              <If when={!!controls().status}>
                <Text android={{ accessibilityLiveRegion: "polite" }} style={{ fontSize: 12, color: colors.mutedForeground }}>
                  {controls().status}
                </Text>
              </If>
              <If when={controls().unavailable}>
                <Text style={{ fontSize: 12, color: colors.mutedForeground }}>Sending is unavailable on this gateway.</Text>
              </If>
              <If when={controls().expired}>
                <Text style={{ fontSize: 12, color: colors.mutedForeground }}>The retained message is no longer available.</Text>
              </If>
              <If when={pendingImages().length > 0 && !controls().imageAvailable && operatorState() === "ready"}>
                <Text style={{ fontSize: 12, color: colors.mutedForeground }}>Image delivery is unavailable. Remove the images to send text.</Text>
              </If>
              <If when={!!controls().review}>
                <View style={{ alignItems: "flex-start", gap: 4 }}>
                  <Button size="sm" variant="secondary" onPress={() => reviewing.set(!reviewing())}>Review message</Button>
                  <If when={reviewing()}>
                    <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
                      {retainedChatInput()?.params.message}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
                      {retainedChatInput()?.params.attachments?.map((image) => image.fileName).join(", ")}
                    </Text>
                    <If when={controls().review !== "notSent"}>
                      <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
                        The gateway may already have received this message. Sending a replacement can create a duplicate turn.
                      </Text>
                    </If>
                    <Button size="sm" variant="secondary" disabled={!!draft() || pendingImages().length > 0} onPress={restoreInput}>
                      Restore to empty composer
                    </Button>
                    <If when={controls().review === "uncertain"}>
                      <Button size="sm" variant="secondary" onPress={() => { allowChatReplacement(); reviewing.set(false); }}>
                        Allow replacement
                      </Button>
                    </If>
                  </If>
                </View>
              </If>
            </View>
          </If>
          <If when={pendingImages().length > 0 || !!attachmentError()}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingBottom: 8 }}>
              <Each of={pendingImages()} key={(image) => image.id}>
                {(image) => {
                  const id = image().id;
                  cleanup(() => chipButtons.delete(id));
                  return (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        maxWidth: 260,
                        height: 26,
                        paddingLeft: 8,
                        paddingRight: 2,
                        borderRadius: 6,
                        backgroundColor: colors.accent,
                        borderWidth: stroke.hairline,
                        borderColor: colors.line,
                      }}
                    >
                      <Icon icon={FileImage} size={12} tint={colors.mutedForeground} />
                      <Text style={{ flexShrink: 1, fontSize: 11, color: colors.foreground, numberOfLines: 1 }}>
                        {image().fileName}
                      </Text>
                      <IconButton
                        size="xs"
                        variant="ghost"
                        icon={X}
                        accessibilityLabel={`Remove ${image().fileName}`}
                        ref={(ref) => chipButtons.set(id, ref)}
                        onPress={() => removeImage(id)}
                      />
                    </View>
                  );
                }}
              </Each>
              <If when={!!attachmentError()}>
                <Text style={{ fontSize: 11, color: colors.destructive }}>{attachmentError()}</Text>
              </If>
            </View>
          </If>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {/* The field carries its own image button: one control, one border. */}
            <View
              style={{
                flex: 1,
                minWidth: 0,
                flexDirection: "row",
                alignItems: "center",
                gap: 2,
                paddingLeft: 3,
                paddingRight: 4,
                backgroundColor: colors.surface,
                borderWidth: stroke.control,
                borderColor: colors.input,
                borderRadius: 4,
              }}
              focusWithinStyle={feedback.focusRing()}
            >
              <IconButton
                size="xs"
                variant="ghost"
                icon={Plus}
                accessibilityLabel="Attach images"
                disabled={draftImageAvailability() !== "available"}
                tooltip={<TooltipContent>{
                  draftImageAvailability() === "available" ? "Attach up to four PNG images"
                    : draftImageAvailability() === "offline" ? "Connect to attach images"
                    : "This gateway does not support PNG attachments"
                }</TooltipContent>}
                ref={(ref) => { attachButton = ref; }}
                onPress={() => void pickImages()}
              />
              <Input
                ref={(ref) => { editor = ref; }}
                value={draft()}
                onChange={(event) => editDraft(event.value)}
                onCompositionChange={(event) => composing.set(event.composing)}
                onSubmit={(event) => {
                  if (composing()) return;
                  editDraft(event.text);
                  submit();
                }}
                onPaste={(event) => {
                  if (event.files.length > 0) void readDraftImages(event.files, captureAttachmentScope());
                }}
                // The empty pane above already asks for the first message.
                placeholder={operatorState() !== "ready" && timeline().length > 0 ? "Waiting for the gateway…" : ""}
                accessibilityLabel="Message OpenClaw"
                accessibilityHint="Enter to send. Shift+Enter for a new line."
                multiline
                submitBehavior="submit"
                // The typed text, its placeholder and the caret come from the tokens the transcript
                // uses (`fieldTextClass` is the field's ink, as on every other field).
                class={fieldTextClass({ multiline: true })}
                style={{
                  flex: 1,
                  minWidth: 0,
                  maxHeight: 140,
                  paddingHorizontal: 6,
                  paddingVertical: 6,
                  borderWidth: 0,
                  backgroundColor: "transparent",
                  placeholderColor: colors.mutedForeground,
                  caretColor: colors.brand,
                  selectionColor: colors.brand,
                }}
              />
            </View>
            <If
              when={!!controls().target || !!controls().stopping}
              else={
                <Button
                  disabled={!canSend()}
                  accessibilityLabel="Send"
                  onPress={submit}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: 8,
                    backgroundColor: colors.primary,
                    opacity: canSend() ? 1 : 0.4,
                    transitionProperty: "opacity",
                    transitionDuration: 100,
                  }}
                >
                  Send
                </Button>
              }
            >
              <Button
                accessibilityLabel="Stop"
                variant="secondary"
                onPress={() => void abort()}
                disabled={!controls().target}
              >
                Stop
              </Button>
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
