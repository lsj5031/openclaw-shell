// The only place that knows gateway message shapes. History and live events
// both reduce to one flat timeline, pure and testable.

export type Block =
  | { kind: "text"; text: string }
  | { kind: "thinking"; text: string }
  | { kind: "file"; path: string; name?: string; artifactId?: string; mimeType?: string; data?: string }
  | {
      kind: "tool";
      id: string;
      name: string;
      args: string;
      status: "running" | "unknown" | "ok" | "error";
      result?: string;
    };

export interface Message {
  id: string;
  canonicalId?: string;
  role: "user" | "assistant" | "system";
  blocks: Block[];
  ts: number;
  streaming?: boolean;
  runId?: string;
  seq?: number;
  assistantTranscriptKey?: string;
  transient?: boolean;
  notice?: string;
}

export interface ReduceOptions {
  showThinking: boolean;
  /** History pages hold finished runs; a call without its result is settled, not live. */
  historical?: boolean;
}

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => (typeof part === "string" ? part : asText((part as any)?.text ?? "")))
      .filter(Boolean)
      .join("\n");
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.text === "string") return record.text;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return "";
}

function partsOf(content: any): any[] {
  return Array.isArray(content) ? content : typeof content === "string" ? [content] : [];
}

/** A path or URL a tool result names, cleaned of quotes and media prefixes, or null. */
function filePath(value: string): string | null {
  let text = value.trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    text = text.slice(1, -1).trim();
  }
  text = text.replace(/^(?:MEDIA|ATTACHMENT|ARTIFACT):\s*/i, "");
  if (!text || text.length > 2048 || /[\r\n]/.test(text) || text.startsWith("data:")) return null;
  return /^(?:https?|file):\/\//i.test(text) || /\.[a-z0-9]{1,8}(?:[?#].*)?$/i.test(text) ? text : null;
}

/** Paths under a media/file-shaped object, without reading prose fields such as `code`. */
function addFiles(value: unknown, out: string[], depth = 0): void {
  if (depth > 3) return;
  if (typeof value === "string") {
    const path = filePath(value);
    if (path) out.push(path);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) addFiles(item, out, depth + 1);
    return;
  }
  if (!value || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  for (const key of ["path", "filePath", "media", "mediaUrl", "url", "contentUrl", "href"]) {
    if (record[key] !== undefined) addFiles(record[key], out, depth + 1);
  }
}

/** Files a message or content part names (attachments, media, file paths). */
function filesOf(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const out: string[] = [];
  for (const key of ["media", "mediaUrl", "mediaPath", "file", "filePath", "path", "paths", "files",
    "attachments", "documents", "url", "contentUrl", "href"]) {
    if (record[key] !== undefined) addFiles(record[key], out);
  }
  if (["file", "document"].includes(String(record.type))) addFiles(record.source, out);
  return [...new Set(out)];
}

/** A tool call's structured arguments: `message`'s media, not an `exec` code block. */
function filesOfToolCall(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  let args = (value as Record<string, unknown>).arguments;
  if (typeof args === "string") {
    try { args = JSON.parse(args); } catch { return []; }
  }
  return filesOf(args);
}

function toolResults(messages: any[]): Map<string, { text: string; isError: boolean }> {
  const results = new Map<string, { text: string; isError: boolean }>();
  for (const message of messages) {
    const parts = partsOf(message?.content);
    if (message?.role === "toolResult" && message.toolCallId) {
      results.set(message.toolCallId, { text: asText(message.content).slice(0, 4000), isError: message.isError === true });
    }
    for (const block of parts) {
      if (block?.type !== "toolResult") continue;
      const id = block.toolCallId ?? block.id;
      if (typeof id !== "string") continue;
      results.set(id, {
        text: asText(block.content).slice(0, 4000),
        isError: block.isError === true,
      });
    }
  }
  return results;
}

function attachmentBlock(part: any): Extract<Block, { kind: "file" }> | null {
  const attachment = part?.attachment ?? part;
  if (!attachment || typeof attachment !== "object") return null;
  const field = (...values: unknown[]) => values.find((value): value is string =>
    typeof value === "string" && !!value.trim());
  const name = field(attachment.label, attachment.name, attachment.filename, attachment.fileName, attachment.title);
  const artifactId = field(attachment.artifactId, part.artifactId);
  const url = field(attachment.url, attachment.source?.url);
  const payload = field(attachment.data, attachment.source?.data, attachment.content, url?.startsWith("data:") ? url : undefined);
  const dataUrl = payload?.match(/^data:([^;,]+);base64,/i);
  const mimeType = field(attachment.mimeType, attachment.contentType, attachment.media_type, attachment.source?.media_type, dataUrl?.[1]);
  const data = payload && (mimeType === "image/png" || mimeType === "application/pdf" || /\.pdf$/i.test(name ?? ""))
    ? payload.slice(dataUrl?.[0].length ?? 0) : undefined;
  const path = field(attachment.path, url?.startsWith("data:") ? undefined : url, name, artifactId,
    data ? mimeType === "image/png" ? "image.png" : "document.pdf" : undefined);
  if (!path) return null;
  return { kind: "file", path, ...(name && { name }), ...(artifactId && { artifactId }), ...(mimeType && { mimeType }), ...(data && { data }) };
}

function blockOf(part: any, results: Map<string, { text: string; isError: boolean }>, opts: ReduceOptions): Block | null {
  if (typeof part === "string") return part.trim() ? { kind: "text", text: part } : null;
  if (!part || typeof part !== "object") return null;
  switch (part.type) {
    case "text":
      return typeof part.text === "string" && part.text.trim()
        ? { kind: "text", text: part.text }
        : null;
    case "thinking":
      return opts.showThinking && typeof part.thinking === "string" && part.thinking.trim()
        ? { kind: "thinking", text: part.thinking }
        : null;
    case "attachment":
    case "document":
    case "file":
      return attachmentBlock(part);
    case "image":
      return part.mimeType === "image/png" || part.source?.media_type === "image/png" ? attachmentBlock(part) : null;
    case "toolCall": {
      const id = String(part.id ?? part.toolCallId ?? crypto.randomUUID());
      const result = results.get(id);
      return {
        kind: "tool",
        id,
        name: String(part.name ?? "tool"),
        args: asText(part.arguments).slice(0, 1200),
        status: result ? (result.isError ? "error" : "ok") : opts.historical ? "unknown" : "running",
        result: result?.text,
      };
    }
    default:
      return null;
  }
}

type PdfScope = { session: string; run: string; seq: number };

export function isInboundMediaReference(source: string): boolean {
  const match = /^media:\/\/inbound\/([^/?#]+)$/i.exec(source);
  if (!match) return false;
  try {
    const id = decodeURIComponent(match[1]);
    return id !== "." && id !== ".." && !/[\/\\\x00-\x1f\x7f]/.test(id);
  } catch {
    return false;
  }
}

type PdfListing = PdfScope & { paths: string[] };
type PdfReference = PdfScope & { original: string; matches: Set<string> };
const pdfListings = new WeakMap<Message[], PdfListing[]>();
const pdfReferences = new WeakMap<Block, PdfReference>();

function pdfScope(page: any, raw: any): PdfScope | null {
  const run = raw.runId ?? raw.__openclaw?.runId;
  const seq = raw.__openclaw?.seq;
  return typeof page.sessionKey === "string" && page.sessionKey && typeof run === "string" && run && Number.isSafeInteger(seq)
    ? { session: JSON.stringify([page.sessionKey, page.sessionId ?? null]), run, seq } : null;
}

function listingDirectory(command: unknown): string | null {
  if (typeof command !== "string") return null;
  const bindings = [...command.matchAll(/\b([A-Za-z_]\w*)\s*=\s*Path\((['"])(\/[^'"\r\n]+)\2\)/g)];
  const globs = [...command.matchAll(/\b([A-Za-z_]\w*)\.glob\((['"])\*(?:\.pdf)?\2\)/g)];
  const shell = command.trim().match(/^ls(?:\s+-[1aA]+)*\s+(?:'([^']+)'|"([^"]+)"|(\/[^\s]+))$/);
  const dir = shell ? shell[1] ?? shell[2] ?? shell[3]
    : bindings.length === 1 && globs.length === 1 && bindings[0][1] === globs[0][1] ? bindings[0][3] : null;
  if (!dir || !/^\/[\p{L}\p{N}._ /-]+$/u.test(dir)) return null;
  const cleaned = dir.replace(/\/$/, "");
  return cleaned.slice(1).split("/").every(part => part && part !== "." && part !== "..") ? cleaned : null;
}

function nestedPdfListing(raw: any, scope: PdfScope): PdfListing | null {
  const parts = partsOf(raw.content);
  const paths = new Set<string>();
  for (const call of parts) {
    if (call?.type !== "toolCall" || call.name !== "exec" || typeof call.id !== "string") continue;
    const dir = listingDirectory(call.arguments?.command);
    if (!dir) continue;
    const result = parts.find(part => part?.type === "toolResult" && part.toolCallId === call.id && !part.isError);
    for (const part of partsOf(result?.content)) {
      if (part?.type !== "text" || typeof part.text !== "string") continue;
      for (const match of part.text.matchAll(/[[,(]\s*(['"])([\p{L}\p{N}_-][\p{L}\p{N} ._-]*\.pdf)\1(?=\s*[,)\]])|^([\p{L}\p{N}_-][\p{L}\p{N} ._-]*\.pdf)\r?$/gimu)) {
        paths.add(`${dir}/${match[2] ?? match[3]}`);
      }
    }
  }
  return paths.size ? { ...scope, paths: [...paths] } : null;
}

function recoverPdfBlocks(message: Message, listings: PdfListing[]): Message {
  let changed = false;
  const blocks = message.blocks.map(block => {
    const ref = pdfReferences.get(block);
    if (!ref || block.kind !== "file") return block;
    const [prefix, suffix] = ref.original.split("…");
    const matches = new Set(ref.matches);
    for (const listing of listings) {
      const distance = ref.seq - listing.seq;
      if (ref.session !== listing.session || ref.run !== listing.run || distance < 0 || distance > 16) continue;
      for (const path of listing.paths) {
        if (path.length > prefix.length + suffix.length && path.startsWith(prefix) && path.endsWith(suffix)) matches.add(path);
      }
    }
    if (matches.size === ref.matches.size) return block;
    const next = { ...block, path: matches.size === 1 ? [...matches][0] : ref.original };
    pdfReferences.set(next, { ...ref, matches });
    changed = true;
    return next;
  });
  return changed ? { ...message, blocks } : message;
}

export function prependHistoryPage(earlier: Message[], existing: Message[]): Message[] {
  const listings = pdfListings.get(earlier) ?? [];
  const transcriptKeys = new Set<string>();
  const merged = existing.reduce((list, message) => {
    if (message.transient && message.assistantTranscriptKey) transcriptKeys.add(message.assistantTranscriptKey);
    const runId = message.runId;
    const candidates = message.transient && !message.canonicalId && !message.assistantTranscriptKey && runId &&
      !existing.some(other => other !== message && sameAssistantRun(other, runId))
      ? earlier.filter(other => sameAssistantRun(other, runId))
      : [];
    const allowRunMatch = candidates.length === 1 && !!candidates[0].canonicalId;
    return upsert(list, recoverPdfBlocks(message, listings), allowRunMatch);
  }, earlier);
  return [...transcriptKeys].reduce(reconcileAssistantTranscript, merged);
}

export function chatMessageId(raw: any): string | undefined {
  const id = raw?.__openclaw?.id ?? raw?.id;
  return typeof id === "string" && id ? id : undefined;
}

function assistantTranscriptKey(raw: any): string | undefined {
  if (raw?.role !== "assistant") return undefined;
  const key = raw.__openclaw?.idempotencyKey ?? raw.idempotencyKey;
  return typeof key === "string" && key.trim() ? key : undefined;
}

export function historyMessages(payload: unknown, opts: ReduceOptions): Message[] {
  const messages = (payload as any)?.messages;
  if (!Array.isArray(messages)) return [];
  const results = toolResults(messages);
  const out: Message[] = [];
  const canonicalRows = new Map<string, number>();
  const listings: PdfListing[] = [];
  messages.forEach((raw: any, index: number) => {
    let scope: PdfScope | null = null;
    if (raw?.role === "custom" && raw.customType === "openclaw.nested-tool.v1" && raw.display === true) {
      scope = opts.historical ? pdfScope(payload, raw) : null;
      const listing = scope && nestedPdfListing(raw, scope);
      if (listing) listings.push(listing);
      const attachments = partsOf(raw.content)
        .filter(part => part?.type === "toolCall" && part.name === "message" && part.arguments?.action === "send")
        .flatMap(part => filesOf({ media: part.arguments.media }));
      raw = { role: "assistant", attachments, timestamp: raw.timestamp, id: raw.id ?? raw.idempotencyKey,
        __openclaw: raw.__openclaw };
    }
    const role = raw?.role;
    if (role !== "user" && role !== "assistant") return;
    const blocks: Block[] = [];
    const files = new Set<string>();
    const addFile = (path: string) => {
      if (files.has(path)) return;
      files.add(path);
      const file: Block = { kind: "file", path };
      if (scope && /^\/[^…\r\n]+…[^…\r\n]*\.pdf$/i.test(path)) {
        pdfReferences.set(file, { ...scope, original: path, matches: new Set() });
      }
      blocks.push(file);
    };
    const addAttachment = (file: Extract<Block, { kind: "file" }>) => {
      if (files.has(file.path)) {
        const index = blocks.findIndex(block => block.kind === "file" && block.path === file.path &&
          (!block.artifactId || !file.artifactId || block.artifactId === file.artifactId));
        const existing = blocks[index];
        if (existing?.kind === "file" && !(existing.data && file.data && existing.data !== file.data)) {
          blocks[index] = { ...existing, ...file };
          return;
        }
      }
      files.add(file.path);
      blocks.push(file);
    };
    for (const part of partsOf(raw?.content)) {
      const block = blockOf(part, results, opts);
      if (block?.kind === "file") addAttachment(block);
      else if (block) blocks.push(block);
      for (const path of filesOf(part)) addFile(path);
      if (part && typeof part === "object" && part.type === "toolCall") {
        for (const path of filesOfToolCall(part)) addFile(path);
      }
    }
    // Channel voice notes and inbound media live under the transcript envelope, not `media`.
    const inbound = (raw as any)?.__openclaw?.media;
    if (Array.isArray(inbound)) {
      for (const item of inbound) {
        if (!item || typeof item !== "object") continue;
        const url = typeof item.url === "string" && item.url.trim() ? item.url.trim() :
          typeof item.path === "string" && isInboundMediaReference(item.path.trim()) ? item.path.trim() : "";
        if (!url) continue;
        const kind = typeof item.kind === "string" ? item.kind : "";
        const mimeType = typeof item.contentType === "string" ? item.contentType : undefined;
        if (kind === "audio" || mimeType?.startsWith("audio/")) {
          blocks.push({ kind: "file", path: url, name: "Voice message", mimeType });
        } else if (url.startsWith("media://")) {
          blocks.push({ kind: "file", path: url, mimeType });
        }
      }
    }
    for (const items of [raw.attachments, raw.documents]) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const file = attachmentBlock(item);
        if (file) addAttachment(file);
      }
    }
    for (const path of filesOf(raw)) addFile(path);
    if (!blocks.length) return;
    const canonicalId = chatMessageId(raw);
    const message: Message = {
      id: String(canonicalId ?? raw?.responseId ?? `h-${raw?.timestamp ?? 0}-${raw?.__openclaw?.seq ?? index}`),
      canonicalId,
      assistantTranscriptKey: assistantTranscriptKey(raw),
      runId: raw?.runId ?? raw?.__openclaw?.runId,
      role,
      blocks,
      // Historical pages keep their gateway order when they carry no timestamp; live events need a clock.
      ts: Number(raw?.timestamp ?? (opts.historical ? 0 : Date.now())),
    };
    const identity = message.canonicalId ? `${role}:${message.canonicalId}` : null;
    const existingIndex = identity === null ? undefined : canonicalRows.get(identity);
    if (existingIndex === undefined) {
      if (identity !== null) canonicalRows.set(identity, out.length);
      out.push(message);
    } else {
      const existing = out[existingIndex];
      message.blocks = preserveFiles(message.blocks, existing.blocks);
      message.assistantTranscriptKey ??= existing.assistantTranscriptKey;
      out[existingIndex] = message;
    }
  });
  if (!listings.length) return out;
  const recovered = out.map(message => recoverPdfBlocks(message, listings));
  pdfListings.set(recovered, listings);
  return recovered;
}

function sameAssistantRun(message: Message, runId: string, canonicalId?: string): boolean {
  return message.role === "assistant" && message.runId === runId &&
    (!canonicalId || !message.canonicalId || message.canonicalId === canonicalId);
}

/** A live `chat` delta or final, with the shapes the gateway has used. */
export function applyChatEvent(list: Message[], payload: any, opts: ReduceOptions): Message[] {
  if (!payload || typeof payload !== "object") return list;
  const full = payload.message ?? payload;
  const runId = payload.runId ?? payload.run_id ?? full?.runId ?? undefined;
  const canonicalId = chatMessageId(full);
  const transcriptKey = assistantTranscriptKey(full);
  const terminal = ["final", "error", "aborted"].includes(payload.state) || payload.final === true || payload.done === true;
  const displayContent = terminal && full?.role === "assistant" && Array.isArray(full.openclawDisplayContent)
    ? full.openclawDisplayContent : undefined;

  const runRows = runId ? list.filter((message) => sameAssistantRun(message, runId, canonicalId)) : [];
  const activeStream = runRows.find((message) => message.streaming && !message.assistantTranscriptKey && !message.canonicalId);
  const keyedRows = transcriptKey ? list.filter((message) => message.role === "assistant" &&
    message.assistantTranscriptKey === transcriptKey) : [];
  const keyedRow = keyedRows.length === 1 && (!canonicalId || !keyedRows[0].canonicalId ||
    keyedRows[0].canonicalId === canonicalId) ? keyedRows[0] : undefined;
  const durable = keyedRow?.canonicalId && !keyedRow.transient ? keyedRow : undefined;
  const previous = transcriptKey
    ? (keyedRow?.transient ? keyedRow : activeStream)
    : displayContent && !canonicalId
      ? activeStream
      : runId
      ? runRows.find((message) => message.transient) ?? (runRows.length === 1 ? runRows[0] : undefined)
      : list.find((message) => message.role === "assistant" && !message.runId && message.streaming);
  const seq = typeof payload.seq === "number" ? payload.seq : undefined;
  if (seq !== undefined && previous?.seq !== undefined && seq <= previous.seq) return list;
  const snapshot = historyMessages({
    messages: [displayContent ? { ...full, content: displayContent, text: undefined } : full],
  }, opts)[0];
  if (displayContent && !snapshot && payload.state === "final") {
    return activeStream ? list.filter((message) => message !== activeStream) : list;
  }
  const committed = snapshot?.canonicalId && previous?.transient
    ? list.find((message) => message !== previous && message.role === snapshot.role &&
      message.canonicalId === snapshot.canonicalId)
    : undefined;
  const text = displayContent ? undefined :
    payload.deltaText ?? (typeof payload.delta === "string" ? payload.delta : payload.delta?.text ?? payload.delta?.content) ?? payload.text;
  const streaming = !terminal && (payload.state === "delta" || typeof text === "string");
  if (durable && (!previous?.streaming || !terminal ||
    durable.id !== durable.canonicalId || durable.seq !== undefined)) return list;
  if (previous && !previous.streaming && streaming) return list;
  const notice = payload.state === "error" ? String(payload.errorMessage ?? "Reply failed") : payload.state === "aborted" ? "Stopped" : undefined;
  if (!snapshot && !text && !previous && payload.state !== "error") return list;
  let blocks = snapshot?.blocks ?? (displayContent ? [] : previous?.blocks ?? []);
  if (!snapshot && typeof text === "string") {
    if (payload.replace === true) blocks = [{ kind: "text", text }, ...blocks.filter((block) => block.kind !== "text")];
    else {
      blocks = [...blocks];
      const last = blocks[blocks.length - 1];
      if (last?.kind === "text") blocks[blocks.length - 1] = { kind: "text", text: last.text + text };
      else blocks.push({ kind: "text", text });
    }
  }
  if (durable && previous && transcriptKey) {
    return reconcileAssistantTranscript(list.map((message) => message === previous ? {
      ...previous, blocks, assistantTranscriptKey: transcriptKey, seq: seq ?? previous.seq, streaming: false,
    } : message), transcriptKey);
  }
  const settledId = snapshot?.canonicalId ?? previous?.canonicalId;
  const liveId = runId ? `live-${runId}` : snapshot?.id;
  const id = committed?.id ?? previous?.id ?? settledId ??
    (list.some((message) => message.id === liveId) ? undefined : liveId) ?? `live-${crypto.randomUUID()}`;
  const next = upsert(committed ? list.filter((message) => message !== previous) : list, {
    id, canonicalId: settledId, assistantTranscriptKey: transcriptKey ?? previous?.assistantTranscriptKey,
    role: snapshot?.role ?? "assistant", blocks, ts: previous?.ts ?? snapshot?.ts ?? Date.now(),
    runId, seq: seq ?? previous?.seq, streaming, transient: !!(runId || transcriptKey) && !settledId, notice,
  }, !transcriptKey && !displayContent);
  return transcriptKey ? reconcileAssistantTranscript(next, transcriptKey) : next;
}

function reconcileAssistantTranscript(list: Message[], key: string): Message[] {
  const matching = list.filter((message) => message.role === "assistant" && message.assistantTranscriptKey === key);
  if (matching.length !== 2) return list;
  const live = matching.find((message) => message.transient && !message.canonicalId && !message.streaming);
  const durable = matching.find((message) => !!message.canonicalId && !message.transient);
  if (!live || !durable) return list;
  return list.filter((message) => message !== live).map((message) => message === durable ? {
    ...durable, id: live.id, runId: live.runId ?? durable.runId, seq: live.seq ?? durable.seq,
    blocks: preserveFiles(durable.blocks, live.blocks),
  } : message);
}

export function upsert(list: Message[], message: Message, allowRunMatch = true): Message[] {
  let index = list.findIndex((existing) => existing.role === message.role && (
    message.canonicalId && existing.canonicalId ? message.canonicalId === existing.canonicalId : existing.id === message.id
  ));
  const runId = message.runId;
  if (index < 0 && allowRunMatch && runId && message.role === "assistant") {
    const matches = list.filter((existing) => sameAssistantRun(existing, runId, message.canonicalId) &&
      !(existing.transient && existing.assistantTranscriptKey) && !(message.transient && message.assistantTranscriptKey));
    if (matches.length === 1 && (matches[0].transient || message.transient)) index = list.indexOf(matches[0]);
  }
  if (index < 0) return [...list, message];
  const previous = list[index];
  if (previous === message) return list;
  if (!previous.transient && message.transient && message.streaming) return list;
  const blocks = preserveFiles(message.blocks, previous.blocks);
  const canonicalId = message.canonicalId ?? previous.canonicalId;
  const nextMessage = { ...message, id: previous.id, canonicalId, transient: message.transient && !canonicalId,
    assistantTranscriptKey: message.assistantTranscriptKey ?? previous.assistantTranscriptKey,
    blocks, runId: message.runId ?? previous.runId, seq: message.seq ?? previous.seq,
    streaming: message.streaming ?? false };
  if (JSON.stringify(nextMessage) === JSON.stringify({ ...previous, streaming: previous.streaming ?? false })) return list;
  const next = list.slice();
  next[index] = nextMessage;
  return next;
}

type FileBlock = Extract<Block, { kind: "file" }>;

function sameAttachment(file: FileBlock, other: FileBlock): boolean {
  if (file.artifactId && other.artifactId) return file.artifactId === other.artifactId;
  if (file.data || other.data) {
    return !!file.data && file.data === other.data && file.path === other.path && file.mimeType === other.mimeType;
  }
  return !file.artifactId && !other.artifactId && file.path === other.path;
}

function preserveFiles(blocks: Block[], previous: Block[]): Block[] {
  const files = previous.filter((block) => block.kind === "file");
  if (!files.length) return blocks;
  const incoming = blocks.filter((block) => block.kind === "file");
  const used = new Set<number>();
  const merged = files.map((file) => {
    const index = incoming.findIndex((block, position) => !used.has(position) && sameAttachment(file, block));
    if (index < 0) return file;
    used.add(index);
    return { ...file, ...incoming[index] };
  });
  merged.push(...incoming.filter((_, index) => !used.has(index)));
  let index = 0;
  return [...blocks.map((block) => block.kind === "file" ? merged[index++]! : block), ...merged.slice(index)];
}

export function commitMessage(list: Message[], payload: any, opts: ReduceOptions): Message[] {
  const raw = payload?.message;
  if (!raw) return list;
  if (raw.role === "toolResult") {
    const results = toolResults([raw]);
    let next = list;
    for (const [position, message] of list.entries()) {
      let blocks = message.blocks;
      for (const [index, block] of message.blocks.entries()) {
        if (block.kind !== "tool") continue;
        const result = results.get(block.id);
        if (!result) continue;
        const status = result.isError ? "error" : "ok";
        if (block.status === status && block.result === result.text) continue;
        if (blocks === message.blocks) blocks = blocks.slice();
        blocks[index] = { ...block, result: result.text, status };
      }
      if (blocks === message.blocks) continue;
      if (next === list) next = list.slice();
      next[position] = { ...message, blocks };
    }
    return next;
  }
  const message = historyMessages({ messages: [{ ...raw, id: payload.messageId ?? raw.id, runId: raw.runId ?? payload.runId }] }, opts)[0];
  if (!message) return list;
  const next = upsert(list, message);
  return message.assistantTranscriptKey ? reconcileAssistantTranscript(next, message.assistantTranscriptKey) : next;
}

export function textOf(message: Message): string {
  return message.blocks
    .filter((block): block is Extract<Block, { kind: "text" }> => block.kind === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}
