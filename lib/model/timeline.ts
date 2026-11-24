// The only place that knows gateway message shapes. History and live events
// both reduce to one flat timeline, pure and testable.

export type Block =
  | { kind: "text"; text: string }
  | { kind: "thinking"; text: string }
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
  role: "user" | "assistant" | "system";
  blocks: Block[];
  ts: number;
  streaming?: boolean;
  runId?: string;
  seq?: number;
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

export function historyMessages(payload: unknown, opts: ReduceOptions): Message[] {
  const messages = (payload as any)?.messages;
  if (!Array.isArray(messages)) return [];
  const results = toolResults(messages);
  const out: Message[] = [];
  messages.forEach((raw: any, index: number) => {
    const role = raw?.role;
    if (role !== "user" && role !== "assistant") return;
    const blocks: Block[] = [];
    for (const part of partsOf(raw?.content)) {
      const block = blockOf(part, results, opts);
      if (block) blocks.push(block);
    }
    if (!blocks.length) return;
    out.push({
      id: String(raw?.__openclaw?.id ?? raw?.id ?? raw?.responseId ?? `h-${raw?.timestamp ?? 0}-${raw?.__openclaw?.seq ?? index}`),
      runId: raw?.runId ?? raw?.__openclaw?.runId,
      role,
      blocks,
      ts: Number(raw?.timestamp ?? Date.now()),
    });
  });
  return out;
}

/** A live `chat` delta or final, with the shapes the gateway has used. */
export function applyChatEvent(list: Message[], payload: any, opts: ReduceOptions): Message[] {
  if (!payload || typeof payload !== "object") return list;
  const full = payload.message ?? payload;
  const runId = payload.runId ?? payload.run_id ?? full?.runId ?? undefined;

  const previous = list.find((message) => message.role === "assistant" && (runId
    ? message.runId === runId : !message.runId && message.streaming));
  const seq = typeof payload.seq === "number" ? payload.seq : undefined;
  if (seq !== undefined && previous?.seq !== undefined && seq <= previous.seq) return list;
  const snapshot = historyMessages({ messages: [full] }, opts)[0];
  const text = payload.deltaText ?? (typeof payload.delta === "string" ? payload.delta : payload.delta?.text ?? payload.delta?.content) ?? payload.text;
  const terminal = ["final", "error", "aborted"].includes(payload.state) || payload.final === true || payload.done === true;
  const streaming = !terminal && (payload.state === "delta" || typeof text === "string");
  if (previous && !previous.streaming && streaming) return list;
  const notice = payload.state === "error" ? String(payload.errorMessage ?? "Reply failed") : payload.state === "aborted" ? "Stopped" : undefined;
  if (!snapshot && typeof text !== "string" && !notice && !(terminal && previous)) return list;
  let blocks = snapshot?.blocks ?? previous?.blocks ?? [];
  if (!snapshot && typeof text === "string") {
    if (payload.replace === true) blocks = [{ kind: "text", text }, ...blocks.filter((block) => block.kind !== "text")];
    else {
      blocks = [...blocks];
      const last = blocks[blocks.length - 1];
      if (last?.kind === "text") blocks[blocks.length - 1] = { kind: "text", text: last.text + text };
      else blocks.push({ kind: "text", text });
    }
  }
  return upsert(list, {
    id: previous?.id ?? (runId ? `live-${runId}` : snapshot?.id ?? `live-${crypto.randomUUID()}`),
    role: snapshot?.role ?? "assistant", blocks, ts: previous?.ts ?? snapshot?.ts ?? Date.now(),
    runId, seq: seq ?? previous?.seq, streaming, transient: !!runId, notice,
  });
}

export function upsert(list: Message[], message: Message): Message[] {
  let index = list.findIndex((existing) => existing.id === message.id);
  if (index < 0 && message.runId) {
    index = list.findIndex((existing) => existing.role === message.role && existing.runId === message.runId &&
      (existing.transient || message.transient));
  }
  if (index < 0 && !message.streaming) {
    const text = textOf(message);
    for (let position = list.length - 1; text && position >= 0; position--) {
      const existing = list[position];
      if (existing.role !== message.role || (existing.runId && message.runId && existing.runId !== message.runId)) continue;
      const uncommitted = existing.transient && !message.transient;
      const legacyId = existing.id.startsWith("h-") && existing.ts === message.ts;
      if ((uncommitted || legacyId) && textOf(existing) === text) {
        index = position;
        break;
      }
    }
  }
  if (index < 0) return [...list, message];
  const next = list.slice();
  next[index] = { ...message, runId: message.runId ?? list[index].runId, seq: message.seq ?? list[index].seq,
    streaming: message.streaming ?? false };
  return next;
}

export function commitMessage(list: Message[], payload: any, opts: ReduceOptions): Message[] {
  const raw = payload?.message;
  if (!raw) return list;
  if (raw.role === "toolResult") {
    const results = toolResults([raw]);
    return list.map((message) => ({ ...message, blocks: message.blocks.map((block) => {
      const result = block.kind === "tool" ? results.get(block.id) : undefined;
      return block.kind === "tool" && result ? { ...block, result: result.text, status: result.isError ? "error" : "ok" } : block;
    }) }));
  }
  const message = historyMessages({ messages: [{ ...raw, id: payload.messageId ?? raw.id, runId: raw.runId ?? payload.runId }] }, opts)[0];
  return message ? upsert(list, message) : list;
}

export function textOf(message: Message): string {
  return message.blocks
    .filter((block): block is Extract<Block, { kind: "text" }> => block.kind === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}
