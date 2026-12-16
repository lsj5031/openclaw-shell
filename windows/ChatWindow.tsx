// The main window: integrated header, sessions, native message timeline,
// composer. No WebView anywhere.

import {
  Clipboard,
  Easing,
  Image,
  Overlay,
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
import { AlertDialog, Collapsible, ContextMenu, MenuItem, TextView } from "nsh/base";
import { Dialog, DialogContent } from "../components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Progress } from "../components/ui/progress";
import { Sheet, SheetContent, SheetTitle } from "../components/ui/sheet";
import { Toast } from "../components/ui/toast";
import { Toolbar } from "../components/ui/toolbar";
import { windowState } from "nsh/desktop";
import type { Bounds, InputRef, PixelSize, ScrollEvent, ViewRef, ViewStyle } from "nsh";
import { ArrowDown, ArrowUp, Check, ChevronDown, Copy, Download, FileArchive, FileCode, FileImage, FileText, Info, PanelLeftClose, PanelLeftOpen, Plus, Search, SearchX, Settings as SettingsIcon, SquarePen, Trash2, X } from "../lib/ui/lucide";
import { NodeSettings } from "./NodeSettings";
import { Setup } from "./Setup";
import { Button, IconButton } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { MessageScroller, MessageScrollerViewport, MessageScrollerButton } from "../components/ui/message-scroller";

import { TitleBar, WindowControls, WindowResizeEdges } from "../components/ui/title-bar";
import { TooltipContent } from "../components/ui/tooltip";
import { Message, MessageAvatar, MessageContent } from "../components/ui/message";
import { Bubble, BubbleContent } from "../components/ui/bubble";
import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton, CodeBlockHeader, CodeBlockTitle } from "../components/ui/code-block";
import { Status } from "../components/ui/status";
import { Logo } from "../lib/ui/logo-mark";
import { LOGO_CLAW, LOGO_INK } from "../lib/ui/logo";
import { Icon } from "../lib/ui/icons";
import { useCopied } from "../lib/ui/copied";
import { backdrop } from "../lib/ui/popup";
import { CAPSULE_RADIUS, alpha, animate, colors, feedback, font, motion, rounded, shape, stroke, surfaceShadow } from "../lib/ui/theme";
import { CHAT_COLUMN_INSET, chatColumn, chatColumnFrame } from "../lib/ui/column";
import { animateLayoutOn, enter } from "../lib/ui/enter";
import { fieldTextClass } from "../lib/ui/field-look";
import { fieldFocusRing } from "../lib/ui/field-edge";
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
  ...rounded(shape.control),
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
  | { kind: "session"; session: SessionSummary }
  | { kind: "more"; group: SessionGroup; hidden: number; expanded: boolean }
);

const sidebarEntries = computed(() => {
  if (sessionQuery().trim()) {
    const rows = filteredGroups().flatMap((group) => visibleRows(group));
    if (!rows.length) return [];
    const group: SessionGroup = { key: "results", label: "Results", rows };
    const entries: SidebarEntry[] = [{ kind: "heading", key: "heading:results", group, shown: rows.length }];
    for (const session of rows) entries.push({ kind: "session", key: `session:${session.key}`, session });
    return entries;
  }
  return filteredGroups().flatMap((group): SidebarEntry[] => {
    const rows = visibleRows(group);
    const hidden = group.rows.length - rows.length;
    const expanded = (expandedGroups()[group.key] ?? 0) > 0;
    const entries: SidebarEntry[] = [{ kind: "heading", key: `heading:${group.key}`, group, shown: rows.length }];
    for (const session of rows) entries.push({ kind: "session", key: `session:${session.key}`, session });
    if (hidden > 0) entries.push({ kind: "more", key: `more:${group.key}`, group, hidden, expanded: false });
    else if (expanded && group.rows.length > PREVIEW_ROWS)
      entries.push({ kind: "more", key: `more:${group.key}`, group, hidden: 0, expanded: true });
    return entries;
  });
});

/** The rows whose previews need fetching; the state batches them after the list paints. */
const previewCandidates = computed(() => {
  // A search must see every preview, not only the five already on screen.
  const groups = sessionQuery().trim() ? groupedSessions() : filteredGroups();
  return groups
    .filter((group) => group.key === "attention" || group.key === "recent")
    .flatMap((group) => visibleRows(group).map((session) => session.key));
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
        ...rounded(shape.container),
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
        <View style={{ width: 36, height: 36, ...rounded(shape.container), alignItems: "center", justifyContent: "center", backgroundColor: colors.accent }}>
          <Icon icon={icon()} size={18} tint={colors.mutedForeground} />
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
      <Button
        size="sm"
        variant="secondary"
        icon={Download}
        accessibilityLabel={`Download ${name()}`}
        onPress={() => void press("save")}
      >
        Download
      </Button>
      <Button
        size="sm"
        variant="secondary"
        icon={copied.copied() ? Check : Copy}
        accessibilityLabel="Copy artifact path"
        onPress={copy}
      >
        {copied.copied() ? "Copied" : "Copy"}
      </Button>
    </View>
  );
}

/** Markdown with fenced code blocks and artifact cards. */
function RichText(props: { text: string; streaming?: boolean }) {
  // The streaming caret stays inline at the end of the last text block, in the same ink in both themes.
  const source = () => (props.streaming === true ? `${props.text}▌` : props.text);
  return (
    <View style={{ flexDirection: "column", gap: 8 }}>
      <Each of={splitFences(source())} key="index">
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
                          codeBlock: { borderWidth: stroke.hairline, borderColor: colors.line, ...rounded(shape.container), backgroundColor: colors.card },
                          codeBlockCode: { fontFamily: font.mono, fontSize: 13, lineHeight: 20, color: colors.foreground },
                          link: { color: colors.brand },
                          table: { borderWidth: stroke.hairline, borderColor: colors.line, ...rounded(shape.container) },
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
  // The dialog caps its card at 90% of the window; the picture fits inside the header and mat.
  const fitWidth = () => {
    const window = windowSize();
    return Math.max(1, Math.min(window.width * 0.9 - 48, (window.height * 0.9 - 96) * ratio()));
  };
  const viewImage = (viewing: boolean) => {
    const image = ready();
    if (image && image.viewing !== viewing) preview.set({ ...image, viewing });
  };
  const dismiss = () => {
    viewImage(false);
    if (windowVisible()) trigger?.focus();
  };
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
                ...rounded(shape.container), overflow: "hidden", cursor: "zoom-in",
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
      <If when={ready()?.viewing === true}>
        {/* Overlay moves the viewer to the root layer, so its one scrim covers the whole window. */}
        <Overlay style={{ left: 0, top: 0, right: 0, bottom: 0 }}>
          <Dialog
            open={ready()?.viewing ?? false}
            onOpenChange={dismiss}
            onOpen={() => closeButton?.focus()}
          >
            <DialogContent
              scroll={false}
              width={Math.max(220, fitWidth() + 48)}
              accessibilityLabel={`Image ${name()}`}
              backdropStyle={backdrop()}
              style={{ alignItems: "stretch", gap: 0, padding: 0, backgroundColor: colors.card }}
            >
            <View style={{ height: 40, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 16, paddingRight: 6, backgroundColor: colors.muted, borderBottomWidth: stroke.hairline, borderBottomColor: colors.line }}>
              <Text style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: font.weight("label"), color: colors.foreground, numberOfLines: 1 }}>{name()}</Text>
              <IconButton ref={(node) => { closeButton = node; }} size="default" hitSlop={4} variant="ghost" icon={X}
                accessibilityLabel="Close image viewer" onPress={dismiss} />
            </View>
            <View style={{ alignSelf: "center", padding: 16, alignItems: "center" }}>
              <View style={{ padding: 8, backgroundColor: colors.muted, borderWidth: stroke.hairline, borderColor: colors.line, ...rounded(shape.container) }}>
                <View style={{ overflow: "hidden", backgroundColor: colors.card, borderWidth: stroke.hairline, borderColor: colors.line, ...rounded(shape.control) }}>
                  <Image src={ready()?.url ?? ""} fadeDuration={0} accessibilityLabel={name()}
                    onError={() => { const image = ready(); if (image) fail(image.url); }}
                    style={{ width: fitWidth(), height: fitWidth() / ratio(), objectFit: "contain" }} />
                </View>
              </View>
            </View>
            </DialogContent>
          </Dialog>
        </Overlay>
      </If>
    </View>
  );
}

function MessageBlocks(props: { message: ChatMessage }) {
  const blocks = () => props.message.blocks.filter(visibleBlock);
  return (
    <View style={{ flexDirection: "column" }}>
      <Each of={blocks()}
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
            <RichText
              text={(block() as Extract<Block, {kind: "text"}>).text}
              streaming={props.message.streaming === true && block() === blocks().slice(-1)[0]}
            />
          )
        }
      </Each>
      <If when={!!props.message.notice}>
        <Text style={{ marginTop: 6, fontSize: 12, color: colors.mutedForeground }}>{props.message.notice}</Text>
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
      style={[entrance?.style ?? null, chatColumn, { flexDirection: "column" }]}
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
            style={{ width: 28, height: 28, ...rounded(shape.container), backgroundColor: LOGO_INK, alignSelf: "flex-start", marginTop: 1 }}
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
              justifyContent: mine() ? "flex-end" : "flex-start",
              gap: 6,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: font.weight("title"), color: colors.foreground }}>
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
                hitSlop={4}
                onPress={copy}
                onFocus={() => focused.set(true)}
                onBlur={() => focused.set(false)}
                style={{
                  width: 24, height: 24, flexShrink: 0, alignItems: "center", justifyContent: "center",
                  ...rounded(shape.control),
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
                  ? { backgroundColor: colors.accent, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 10, ...rounded(shape.container) }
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

/** Row fills: the selected row is stronger than the hover wash, in both schemes. */
const selectedRowFill = () => alpha(colors.foreground, 0.075);
const rowHoverFill = () => alpha(colors.foreground, 0.05);

function SessionButton(props: { session: SessionSummary }) {
  const selected = () => activeKey() === props.session.key;
  const reason = () => attentionReason(props.session, sessionApprovals());
  const sink = pressSink();
  let row: ViewRef | undefined;
  let focused = false;
  const tipAbove = signal(false);
  const reveal = () => row?.reveal({ vertical: "nearest", animated: false });
  const initial = () => props.session.name.trim().slice(0, 1).toUpperCase() || "?";
  // Every row names its chat; the preview stays in the tooltip.
  const line = () => props.session.name;
  // The preview tooltip opens beside the row; near the bottom it flips above so it never covers the composer.
  const placeTooltip = () => {
    const node = row;
    if (!node) return;
    void node.measure().then((box) => {
      if (!box) return;
      const bottom = box.pagePosition.y + box.bounds.size.height;
      tipAbove.set(bottom + 150 > windowSize().height);
    }).catch(() => {});
  };
  // The matched part of the name keeps the search term visible in the filtered list.
  const nameParts = () => {
    const text = line();
    const query = sessionQuery().trim();
    if (!query) return [{ text, match: false }];
    const lower = text.toLowerCase();
    const needle = query.toLowerCase();
    const parts: { text: string; match: boolean }[] = [];
    let from = 0;
    for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, from + needle.length)) {
      if (at > from) parts.push({ text: text.slice(from, at), match: false });
      parts.push({ text: text.slice(at, at + needle.length), match: true });
      from = at + needle.length;
    }
    if (from < text.length) parts.push({ text: text.slice(from), match: false });
    return parts.length ? parts : [{ text, match: false }];
  };
  return (
    <View
      role="button"
      accessibilityLabel={`Open ${props.session.name}${reason() ? `, ${reason()}` : ""}`}
      accessibilityState={{ selected: selected() }}
      onPress={() => void openSession(props.session.key)}
      focusable
      ref={(ref) => { row = ref; }}
      onFocus={() => { focused = true; reveal(); placeTooltip(); }}
      onBlur={() => { focused = false; }}
      onMouseEnter={placeTooltip}
      onLayout={() => { if (focused) reveal(); placeTooltip(); }}
      tooltip={
        <TooltipContent
          rich
          side={tipAbove() ? "top" : "right"}
          align="start"
          sideOffset={8}
          collisionPadding={8}
          delay={450}
          style={{ maxWidth: 320 }}
          onOpen={() => requestSessionPreviews([props.session.key])}
        >
          <View style={{ maxWidth: 280 }}>
            <Text style={{ fontSize: 12, lineHeight: 17, color: colors.background, numberOfLines: 6 }}>
              {props.session.preview ?? props.session.firstMessage ?? "No message preview yet."}
            </Text>
          </View>
        </TooltipContent>
      }
      style={{
        paddingHorizontal: 8,
        paddingVertical: 6,
        ...rounded(shape.container),
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: selected() ? selectedRowFill() : "transparent",
        ...pressTransition("background-color, opacity"),
      }}
      // The stronger fill means selected (with the brand bar); a lighter wash marks the row under the pointer.
      hoverStyle={selected() ? undefined : { backgroundColor: rowHoverFill() }}
      activeStyle={[sink.activeStyle, { opacity: 0.82 }]}
      focusVisibleStyle={feedback.focusRing({ offset: -4 })}
    >
      {/* The selected row keeps WinUI's leading indicator: the fill alone is below the 3:1 a
          selected state needs, and the 3-point brand bar clears it. */}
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
          ...rounded(shape.container),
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
            fontWeight: selected() ? font.weight("title") : font.weight("body"),
            numberOfLines: 1,
          }}
        >
          <Each of={nameParts()} key="index">
            {(part) => (
              <Text
                style={part().match
                  ? { color: colors.brand, fontWeight: font.weight("title") }
                  : { color: colors.foreground, fontWeight: selected() ? font.weight("title") : font.weight("body") }}
              >
                {part().text}
              </Text>
            )}
          </Each>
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
    ...rounded(shape.container),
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
      description: `"${session.name}" and its messages will be deleted.`,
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

function SessionRow(props: { session: SessionSummary }) {
  const copy = (text: string) => {
    if (!text) return;
    void Clipboard.writeText(text).catch(() => banner.set("Copy failed: this app needs clipboard permission."));
  };
  return (
    <ContextMenu
      popupStyle={contextMenuStyle()}
      trigger={<SessionButton session={props.session} />}
    >
      <MenuItem
        style={{ paddingHorizontal: 10, paddingVertical: 7, ...rounded(shape.control) }}
        hoverStyle={{ backgroundColor: colors.accent }}
        onSelect={() => copy(props.session.key)}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon icon={Copy} size={13} tint={colors.mutedForeground} />
          <Text style={{ fontSize: 12, color: colors.foreground }}>Copy session ID</Text>
        </View>
      </MenuItem>
      <MenuItem
        style={{ paddingHorizontal: 10, paddingVertical: 7, ...rounded(shape.control) }}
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
          style={{ paddingHorizontal: 10, paddingVertical: 7, ...rounded(shape.control) }}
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
        style={{ paddingHorizontal: 10, paddingVertical: 7, ...rounded(shape.control) }}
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

/** A quiet link below the session rows, sized to its label. */
function SidebarAction(props: { children: string; accessibilityLabel?: string; onPress: () => void }) {
  return (
    <View
      role="button"
      focusable
      accessibilityLabel={props.accessibilityLabel ?? props.children}
      onPress={props.onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        ...rounded(shape.control),
        ...pressTransition("opacity"),
      }}
      hoverStyle={{ opacity: 0.78 }}
      activeStyle={{ opacity: 0.64 }}
      focusVisibleStyle={feedback.focusRing({ offset: 0 })}
    >
      <Text style={{ fontSize: font.size("label"), fontWeight: font.weight("label"), color: colors.brand, numberOfLines: 1 }}>
        {props.children}
      </Text>
      <View style={{ transform: props.children === "Show less" ? [{ rotate: "180deg" }] : undefined }}>
        <Icon icon={ChevronDown} size={12} tint={colors.brand} />
      </View>
    </View>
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
        <Text style={{ fontSize: 11, fontWeight: font.weight("title"), letterSpacing: 0.4, color: colors.mutedForeground }}>
          {entry().group.label.toUpperCase()}
        </Text>
        <If when={entry().group.key === "recent"}>
          <View
            role="button"
            focusable
            accessibilityLabel={`Sort recent chats, ${oldestFirst() ? "oldest first" : "newest first"}`}
            onPress={() => oldestFirst.update((value) => !value)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              paddingHorizontal: 2,
              paddingVertical: 2,
              ...rounded(shape.control),
              ...pressTransition("opacity"),
            }}
            hoverStyle={{ opacity: 0.72 }}
            activeStyle={{ opacity: 0.58 }}
            focusVisibleStyle={feedback.focusRing({ offset: 0 })}
          >
            <Icon icon={oldestFirst() ? ArrowUp : ArrowDown} size={11} tint={colors.mutedForeground} />
            <Text style={{ fontSize: 11, fontWeight: font.weight("label"), color: colors.mutedForeground }}>
              {oldestFirst() ? "Oldest" : "Newest"}
            </Text>
          </View>
        </If>
        </View>}
      </If>
      <If when={session()}>
        {(entry) => <SessionRow session={entry().session} />}
      </If>
      <If when={more()}>
        {(entry) => <SidebarAction
          accessibilityLabel={entry().hidden > 0
            ? `Show more ${entry().group.label} sessions`
            : `Show fewer ${entry().group.label} sessions`}
          onPress={() => expandedGroups.update((values) => ({
            ...values,
            [entry().group.key]: entry().hidden > 0 ? (values[entry().group.key] ?? 0) + PREVIEW_ROWS : 0,
          }))}
        >
          {entry().hidden > 0 ? `Show ${Math.min(PREVIEW_ROWS, entry().hidden)} more` : "Show less"}
        </SidebarAction>}
      </If>
    </>
  );
}

import { Switch } from "../components/ui/switch";

type ApprovalItem = ReturnType<typeof chatApprovals>[number];

/** The one approval block: neutral card, one label, and the keyboard path lands on Deny first. */
function ApprovalCard(props: { item: () => ApprovalItem }) {
  let denyButton: ViewRef | undefined;
  let focusedId = "";
  effect(() => {
    const item = props.item();
    if (operatorState() !== "ready" || focusedId === item.id) return;
    focusedId = item.id;
    denyButton?.focus();
  });
  return (
    <View style={[chatColumnFrame, { marginBottom: 6 }]}>
      <View
        testID="approval-card"
        style={[chatColumn, {
          gap: 8, padding: 12,
          ...rounded(shape.container), backgroundColor: colors.card,
          borderWidth: stroke.hairline, borderColor: colors.line,
          boxShadow: surfaceShadow("card") ?? "none",
        }]}
      >
        <Text style={{ fontSize: 12, fontWeight: font.weight("label"), color: colors.mutedForeground }}>
          Gateway execution approval
        </Text>
        <Scroll style={{ maxHeight: 120 }}>
          <Text style={{ fontSize: 12, lineHeight: 17, fontFamily: font.mono, color: colors.foreground }}>
            {props.item().details}
          </Text>
        </Scroll>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            ref={(node) => { denyButton = node; }}
            size="sm"
            variant="secondary"
            disabled={operatorState() !== "ready"}
            focusStyle={feedback.focusRing({ offset: 2 })}
            focusVisibleStyle={feedback.focusRing({ offset: 2 })}
            onPress={() => void decideChatApproval(props.item().id, "deny")}
          >
            Deny
          </Button>
          <Button
            size="sm"
            disabled={!props.item().allowOnce || operatorState() !== "ready"}
            onPress={() => void decideChatApproval(props.item().id, "allow-once")}
          >
            Allow once
          </Button>
        </View>
      </View>
    </View>
  );
}

function SettingsPanel() {
  const thinkingHint = () => {
    if (showSettings() && config().showThinking && !loadingHistory()) {
      const messages = timeline();
      if (messages.length && !messages.some(message =>
        message.blocks.some(block => block.kind === "thinking" && block.text.trim()))) {
        return "No thinking text in the loaded messages.";
      }
    }
    return "Thinking text from the model.";
  };
  const switchRow: ViewStyle = {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
    minHeight: 36, paddingHorizontal: 4,
  };

  return (
    <Sheet open={showSettings()} onOpenChange={(open) => { if (!open) showSettings.set(false); }}>
      <SheetContent side="right" scroll={false} topInset={48} accessibilityLabel="Settings">
      <View style={{ width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <SheetTitle>Settings</SheetTitle>
        <IconButton
          size="default"
          hitSlop={4}
          variant="ghost"
          icon={X}
          accessibilityLabel="Close settings"
          onPress={() => showSettings.set(false)}
        />
      </View>
      <Scroll
        testID={showSettings() ? "settings-content" : undefined}
        scrollbar={{ mode: "always", vertical: { thumbStyle: { backgroundColor: colors.faint } } }}
        style={{ flexGrow: 1, flexShrink: 1, minHeight: 0 }}
      >
        <View style={{ gap: 8, padding: 2 }}>
          <View style={{ gap: 2 }}>
            <View style={switchRow}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ fontSize: font.size("body"), color: colors.foreground }}>Show thinking</Text>
                {/* The hint is about a control, not a paragraph of its own. */}
                <View
                  focusable
                  hitSlop={4}
                  accessibilityLabel="About thinking text"
                  tooltip={<TooltipContent side="top" align="start" sideOffset={4} arrow collisionPadding={12}>{thinkingHint()}</TooltipContent>}
                  style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center", ...rounded(shape.container) }}
                  focusVisibleStyle={feedback.focusRing()}
                >
                  <Icon icon={Info} size={13} tint={colors.mutedForeground} />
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
  const controlStatus = () => {
    const status = controls().status;
    return status === "Responding" || status === "Starting" ? "" : status;
  };
  const activeName = () => sessions().find((session) => session.key === activeKey())?.name ?? "";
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
  });
  return (
    <View testID="app-root" style={[rootEnter, { flex: 1, flexDirection: "column", alignItems: "stretch", backgroundColor: colors.background, ...rootFont() }]}>
      <TitleBar style={{ height: 48, gap: 10, paddingEnd: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
          <View style={{ width: 24, height: 24, ...rounded(shape.control), backgroundColor: LOGO_INK, borderWidth: stroke.hairline, borderColor: colors.line, alignItems: "center", justifyContent: "center" }}>
            <Logo size={18} tint={LOGO_CLAW} />
          </View>
          <Text style={{ fontSize: font.size("body"), fontWeight: font.weight("title"), color: colors.foreground, flexShrink: 0 }}>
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
          <View
            testID="connection-status"
            focusable
            desktop={{ windowDrag: false }}
            style={{ flexShrink: 0, backgroundColor: "transparent", ...rounded(CAPSULE_RADIUS) }}
            hoverStyle={{ backgroundColor: "transparent" }}
            focusVisibleStyle={feedback.focusRing()}
            tooltip={<TooltipContent side="right" align="center" collisionPadding={8}>{endpoint()}</TooltipContent>}
          >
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

      <View style={{ flex: 1, width: "100%", flexDirection: "row", alignItems: "stretch", minHeight: 0, paddingRight: showSettings() ? Math.min(360, windowSize().width - 48) : 0 }}>
        <If when={sidebarOpen() && !(showSettings() && compact())}>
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
              focusWithinStyle={fieldFocusRing()}
            >
              <Icon icon={Search} size={sidebarControlIconSize} tint={colors.faint} />
              <Input
                variant="embedded"
                value={sessionQuery()}
                onChange={(event) => sessionQuery.set(event.value)}
                placeholder="Search sessions"
                accessibilityLabel="Search sessions"
                style={{
                  flex: 1, minWidth: 0, alignSelf: "stretch", fontSize: sidebarControlFontSize,
                  paddingHorizontal: 0,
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
          <View style={{ flex: 1, minHeight: 0, position: "relative" }}>
          <Scroll
            testID="session-list"
            scrollbar={{ mode: "always", vertical: { thumbStyle: { backgroundColor: colors.faint } } }}
            style={{ flex: 1, paddingHorizontal: 6 }}
          >
            <View style={{ flexDirection: "column", gap: 2 }}>
              <If when={filteredGroups().length === 0 && (!!sessionQuery().trim() || (sessionsLoaded() && timeline().length > 0))}>
                <Empty selectable={false} style={{ flexGrow: 0, paddingVertical: 28, paddingHorizontal: 12, gap: 14 }}>
                  <EmptyHeader style={{ gap: 6 }}>
                    <EmptyMedia variant="icon">
                      <Icon icon={SearchX} size={24} tint={colors.mutedForeground} />
                    </EmptyMedia>
                    <EmptyTitle style={{ fontSize: 13 }}>
                      {sessionQuery().trim() ? "No matching chats" : "No chats yet"}
                    </EmptyTitle>
                    <EmptyDescription style={{ fontSize: 12, lineHeight: 17 }}>
                      {sessionQuery().trim() ? "Try a different name or clear the filter." : "New chats will appear here."}
                    </EmptyDescription>
                  </EmptyHeader>
                  <If when={!!sessionQuery().trim()}>
                    <EmptyContent>
                      <Button size="sm" variant="secondary" onPress={() => sessionQuery.set("")}>Reset filter</Button>
                    </EmptyContent>
                  </If>
                </Empty>
              </If>
              <Each of={sidebarEntries()} key={(entry) => entry.key}>
                {(entry) => <SidebarEntryView entry={entry} />}
              </Each>
              <If when={moreSessions()}>
                <SidebarAction onPress={loadMoreSessions}>More sessions</SidebarAction>
              </If>
            </View>
          </Scroll>
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 24, pointerEvents: "none", backgroundImage: `linear-gradient(180deg, transparent 0%, ${colors.background} 100%)` }} />
          </View>
        </View>
        </If>

        <View style={{ flex: 1, flexDirection: "column", minWidth: 0, backgroundColor: colors.background }}>
          <If when={!!activeKey()}>
            <View style={{ height: 40, flexShrink: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, borderBottomWidth: stroke.hairline, borderBottomColor: colors.line }}>
              <Text style={{ flex: 1, minWidth: 0, fontSize: font.size("label"), fontWeight: font.weight("title"), color: colors.foreground, numberOfLines: 1 }}>
                {activeName() || "Chat"}
              </Text>
            </View>
          </If>
          <If when={loadingHistory() && timeline().length === 0}>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
              <Progress style={{ width: 160 }} />
              <Text style={{ fontSize: 13, color: colors.mutedForeground }}>Loading messages…</Text>
            </View>
          </If>
          {/* The empty state keeps the message column's height while it has nothing to say. */}
          <If when={!loadingHistory() && timeline().length === 0}>
            <Empty style={{ flex: 1, justifyContent: "center", padding: 24 }}>
              <If when={!draft().trim() && pendingImages().length === 0}>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Logo size={29} tint={LOGO_CLAW} />
                  </EmptyMedia>
                  <EmptyTitle>{emptyTitle()}</EmptyTitle>
                </EmptyHeader>
              </If>
              <If when={draft().trim().length > 0 || pendingImages().length > 0}>
                <EmptyHeader>
                  <EmptyDescription>Enter sends · Shift+Enter adds a line.</EmptyDescription>
                </EmptyHeader>
              </If>
              <If when={operatorState() === "ready" && !activeKey() && !draft().trim() && pendingImages().length === 0}>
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
                contentStyle={{ padding: CHAT_COLUMN_INSET, gap: 28 }}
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
            {(item) => <ApprovalCard item={() => item()} />}
          </Each>
          <If when={!!sendErrors()[activeKey()]}>
            <Text style={{ paddingHorizontal: 14, paddingBottom: 8, fontSize: 12, color: colors.destructive }}>
              {sendErrors()[activeKey()]}
            </Text>
          </If>

      {/* The composer sits in the chat column, below the messages. */}
      <View
        onLayout={props.onChatLayout ? ({ bounds }) => props.onChatLayout?.("composer", bounds) : undefined}
        style={[
          chatColumnFrame,
          {
            flexDirection: "column",
            flexShrink: 0,
            paddingVertical: 8,
            borderTopWidth: stroke.hairline,
            borderTopColor: colors.line,
          },
        ]}
      >
        <View testID="composer-column" style={[chatColumn, { flexDirection: "column" }]}>
          <If when={!!controlStatus() || controls().unavailable || controls().expired ||
            (pendingImages().length > 0 && !controls().imageAvailable && operatorState() === "ready")}>
            <View style={{ gap: 4, paddingBottom: 6 }}>
              <If when={!!controlStatus()}>
                <Text android={{ accessibilityLiveRegion: "polite" }} style={{ fontSize: 12, color: colors.mutedForeground }}>
                  {controlStatus()}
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
                        ...rounded(shape.control),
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
                ...rounded(shape.control),
              }}
              focusWithinStyle={fieldFocusRing()}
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
                variant="embedded"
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
                placeholder="Message"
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
                  placeholderColor: colors.faint,
                  caretColor: colors.brand,
                  selectionColor: colors.brand,
                }}
              />
            </View>
            <If
              when={!!controls().target || !!controls().stopping}
              else={
                <Button disabled={!canSend()} accessibilityLabel="Send" onPress={submit}>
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
      </View>

      <SettingsPanel />
      <WindowResizeEdges />
    </View>
  );
}
