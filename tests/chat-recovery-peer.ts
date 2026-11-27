import { Buffer } from "buffer";

export const fixturePng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQSFjwHwADpAIQs3+0EAAAAABJRU5ErkJggg==";
export const secondPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGN4sEDhPwAGpAKgyYVqegAAAABJRU5ErkJggg==";
export const prompt = "Recover this PNG";
export const imageName = "recovery.png";
export const scope = { sessionKey: "fixture-chat", sessionId: "fixture-instance" };
export const managedPng = { name: "Managed.png", url: "https://example.invalid/managed.png" };
export const invalidPng = { name: "Invalid.png", url: "https://example.invalid/invalid.png" };
export const inboundPhoto = "photo---11111111-2222-3333-4444-555555555555.png";
export const inboundJpeg = "photo---22222222-3333-4444-5555-666666666666.jpg";
export const inboundJpegDocument = "scan---33333333-4444-5555-6666-777777777777.jpeg";
export const fixtureJpeg = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0quP8c/8ALh/20/8AZa7CuE+I/wDzDP8Atr/7JX5zwviPq2bUqtr25v8A0lo+geC+ur6vzcvN1tfbXy7HN0VkUV+vf6w/9O/x/wCAT/qZ/wBP/wDyX/7Y/9k=";
export const progressText = "Checking the release";
export const tailText = "Release checked";

type Request = { id: string; method: string; params: Record<string, any> };

export function installRecoveryPeer(changed: () => void, { listSession = true } = {}) {
  let acceptFirst = true;
  let admissions = 0;
  let terminal = "";
  let active = "";
  let completeBeforeHistory = false;
  let holdAck = false;
  let mediaRequests = 0;
  let releaseMedia: (() => void) | undefined;
  let pendingAck: (() => void) | undefined;
  let pendingStop: (() => void) | undefined;
  const activeRuns = new Set<string>();
  const sockets: ScriptedSocket[] = [];
  const sends: Request[] = [];
  const stops: Request[] = [];
  const messages: Record<string, unknown>[] = [];
  const nextHistory: Record<string, unknown>[] = [];
  const image = { type: "image", fileName: imageName, mimeType: "image/png", content: fixturePng };
  const user = (id: string, body: string, withImage = false) => ({
    id, role: "user", timestamp: 10 + messages.length,
    content: [{ type: "text", text: body }, ...(withImage ? [image] : [])],
  });

  class ScriptedSocket {
    readyState = 1;
    onmessage?: (event: { data: string }) => void;
    onclose?: () => void;

    constructor(url: string) {
      if (url !== "ws://127.0.0.1:1") throw Error("Unexpected scripted gateway address");
      sockets.push(this);
      queueMicrotask(() => this.event("connect.challenge", { nonce: "fixture", ts: 1 }));
      changed();
    }

    frame(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }); }
    event(event: string, payload: unknown) { this.frame({ type: "event", event, payload }); }
    respond(id: string, payload: unknown) { this.frame({ type: "res", id, ok: true, payload }); }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.onclose?.();
    }

    send(serialized: string) {
      const request: Request = JSON.parse(serialized);
      const { id, method, params } = request;
      if (method === "connect") {
        this.respond(id, {
          type: "hello-ok", protocol: 4, server: { version: "shell-scripted", namespace: "fixture-boot" },
          controlUiBasePath: "/dashboard",
          auth: { role: "operator", scopes: ["operator.admin"], principal: "fixture-operator" },
          features: { methods: ["chat.history", "chat.send", "chat.abort", "sessions.messages.subscribe"] },
        });
      } else if (method === "sessions.list") {
        this.respond(id, { sessions: listSession ? [{ key: scope.sessionKey, isMain: true, displayName: "Scripted chat" }] : [] });
      } else if (method === "chat.history") {
        const recovered = acceptFirst && messages.some((message) => message.id === "user-initial");
        const initial = sends[0]?.params.idempotencyKey;
        const earlyRun = recovered && completeBeforeHistory ? active : "";
        if (earlyRun) {
          active = "";
          activeRuns.delete(earlyRun);
          this.event("chat", { ...scope, sessionId: "retired-instance", runId: earlyRun, state: "aborted" });
          this.event("chat", { ...scope, runId: earlyRun, state: "final", message: {
            role: "assistant", content: "Finished during recovery", timestamp: 20, __openclaw: { id: "early-reply" },
          } });
        }
        this.respond(id, {
          ...scope, messages,
          ...(recovered && params.inputRunIds?.includes(initial) ? {
            inputReceipts: [{ runId: initial, state: "consumed", consumedByEventId: "user-initial" }],
          } : {}),
          ...(earlyRun || active || terminal ? {
            inFlightRun: { runId: earlyRun || active || terminal, text: earlyRun ? "Stale recovery text" : "" },
          } : {}),
        });
      } else if (method === "artifacts.download" && params.sessionKey === scope.sessionKey) {
        const png = params.artifactId === "managed-png" ? managedPng : params.artifactId === "invalid-png" ? invalidPng : null;
        this.respond(id, png ? { url: png.url, artifact: { id: params.artifactId, mimeType: "image/png" } } : {});
      } else if (method === "chat.send") {
        sends.push(request);
        if (holdAck) {
          admissions++;
          pendingAck = () => this.respond(id, { runId: params.idempotencyKey, status: "started" });
        } else if (sends.length === 1) {
          if (JSON.stringify(params.attachments) !== JSON.stringify([image]) || params.message !== prompt) {
            throw Error("The first send did not contain the exact PNG wire fields and bytes");
          }
          if (acceptFirst) {
            active = params.idempotencyKey;
            activeRuns.add(active);
            messages.push(user("user-initial", params.message, true));
            admissions++;
          }
          this.close();
        } else {
          if (params.idempotencyKey === sends[0].params.idempotencyKey || params.attachments || params.message !== "Follow up") {
            throw Error("Expected a fresh, text-only follow-up");
          }
          admissions++;
          const committed = user("user-follow-up", params.message);
          messages.push(committed);
          this.event("session.message", { ...scope, message: committed });
          this.respond(id, { runId: params.idempotencyKey, status: "started" });
          this.event("chat", { ...scope, runId: params.idempotencyKey, state: "final",
            message: { id: "reply-follow-up", role: "assistant", content: "Follow-up complete", timestamp: 20 } });
        }
        changed();
      } else if (method === "chat.abort") {
        stops.push(request);
        pendingStop = () => {
          activeRuns.add("peer-successor");
          if (params.sessionKey !== scope.sessionKey || Object.keys(params).length !== 2 ||
            !activeRuns.delete(params.runId) || params.runId !== active) {
            throw Error("Stop did not target the admitted run");
          }
          terminal = active;
          active = "";
          this.event("chat", { ...scope, runId: terminal, state: "aborted" });
          this.respond(id, { ok: true, aborted: true, runIds: [terminal] });
          changed();
        };
        changed();
      } else {
        this.respond(id, {});
      }
    }
  }

  const fixtureFetch = async (input: string, init?: RequestInit) => {
    mediaRequests++;
    changed();
    const url = new URL(input);
    if (url.origin !== "http://127.0.0.1:1" || url.pathname !== "/dashboard/__openclaw__/assistant-media" ||
      url.searchParams.get("sessionKey") !== scope.sessionKey) throw Error("Unexpected media route");
    const source = url.searchParams.get("source");
    const jpeg = /\.jpe?g$/.test(source ?? "");
    const mimeType = jpeg ? "image/jpeg" : "image/png";
    const jpegBytes = jpeg ? Uint8Array.from(Buffer.from(fixtureJpeg, "base64")) : undefined;
    if (url.searchParams.get("meta") === "1") {
      if (new Headers(init?.headers).get("authorization") !== "Bearer scripted") throw Error("Missing fixture auth");
      if (source?.endsWith("/delayed.png")) await new Promise<void>(resolve => { releaseMedia = resolve; });
      return new Response(JSON.stringify({
        available: true, mediaTicket: "fixture-ticket", mimeType,
        sizeBytes: jpegBytes?.length ?? 70,
        mediaTicketExpiresAt: "2099-01-01T00:00:00.000Z",
      }));
    }
    if (url.searchParams.get("mediaTicket") !== "fixture-ticket" ||
      new Headers(init?.headers).has("authorization") || new Headers(init?.headers).get("accept") !== mimeType ||
      init?.redirect !== "error" || init.credentials !== "omit") throw Error("Invalid ticket request");
    const body = source?.endsWith("/missing.jpg") ? null
      : source?.endsWith("/corrupt.jpg") ? "invalid JPEG"
      : jpegBytes ?? (source?.endsWith(inboundPhoto) ? Uint8Array.from(Buffer.from(fixturePng, "base64")) : "invalid PNG");
    return new Response(body, {
      headers: { "content-type": mimeType },
    });
  };
  Object.assign(globalThis, { WebSocket: ScriptedSocket, fetch: fixtureFetch });
  return {
    publishProgress: (withTail: boolean) => {
      const socket = sockets.at(-1);
      const run = { ...scope, runId: "progress-run" };
      const text = (value: string) => ({ type: "text", text: value });
      const progress = { role: "assistant", timestamp: 40, content: [text(progressText)] };
      socket?.event("chat", {
        ...run, seq: 40, state: "delta", deltaText: progressText, message: progress,
      });
      const stored = { ...progress, __openclaw: { id: "progress", seq: 4, runId: "source-progress-run", idempotencyKey: "progress-item" } };
      messages.push(stored);
      socket?.event("session.message", { ...scope, messageId: "progress", messageSeq: 4, message: stored });
      if (withTail) {
        nextHistory.push({ ...progress, timestamp: 41, __openclaw: {
          id: "other-progress", seq: 5, runId: run.runId, idempotencyKey: "independent-item",
        } });
        nextHistory.push({ ...progress, timestamp: 42, content: [text(tailText)], __openclaw: {
          id: "tail", seq: 6, runId: run.runId, idempotencyKey: "terminal-answer",
        } });
      }
      const final = {
        ...run, seq: 42, state: "final", message: {
          ...progress, timestamp: 42, content: [text(withTail ? `${progressText}\n${tailText}` : progressText)],
          openclawDisplayContent: withTail ? [text(tailText)] : [],
          ...(withTail ? { __openclaw: { runId: run.runId, idempotencyKey: "terminal-answer" } } : {}),
        },
      };
      socket?.event("chat", final);
      socket?.event("chat", final);
    },
    advanceHistory: () => messages.push(...nextHistory.splice(0)),
    mediaRequests: () => mediaRequests,
    showDelayedPhoto: () => {
      messages.push({
        role: "user", timestamp: 35, content: "Delayed from Telegram",
        __openclaw: { id: "delayed-input", seq: 2, media: [
          { path: "media://inbound/delayed.png", contentType: "image/png" },
        ] },
      });
    },
    finishMedia: () => releaseMedia?.(),
    showInboundJpeg: () => {
      messages.push({
        role: "user", timestamp: 35, content: "JPEG from Telegram",
        __openclaw: { id: "telegram-jpeg", seq: 1, media: [
          { path: `media://inbound/${inboundJpeg}`, contentType: "image/jpeg", kind: "image" },
        ] },
      });
      nextHistory.push({
        role: "user", timestamp: 36, content: "Album and document from Telegram",
        __openclaw: { id: "telegram-album", seq: 2, media: [
          { path: "media://inbound/corrupt.jpg", contentType: "image/jpeg" },
          { path: "media://inbound/missing.jpg", contentType: "image/jpeg" },
          { url: `media://inbound/${inboundJpegDocument}`, contentType: "image/jpeg", kind: "image" },
        ] },
      });
    },
    showInboundPhotos: () => {
      messages.push({
        role: "user", timestamp: 35, content: "From Telegram",
        __openclaw: { id: "telegram-input", seq: 1, media: [
          { path: `media://inbound/${inboundPhoto}`, contentType: "image/png" },
          { url: "media://inbound/corrupt.png", contentType: "image/png" },
        ] },
      });
    },
    completeBeforeHistory: () => { completeBeforeHistory = true; },
    showArtifactExamples: () => sockets.at(-1)?.event("session.message", { ...scope, messageId: "png-examples", message: {
      role: "assistant", timestamp: 30, content: [
        { type: "attachment", attachment: { ...managedPng, artifactId: "managed-png", mimeType: "image/png", data: fixturePng } },
        { type: "attachment", attachment: { ...invalidPng, artifactId: "invalid-png", mimeType: "image/png", data: "broken" } },
      ],
    } }),
    holdAcknowledgments: () => { holdAck = true; },
    finishAcknowledgment: () => { pendingAck?.(); pendingAck = undefined; },
    composerWire: () => sends.map(({ params }) => `${params.message}:${params.attachments?.[0]?.content === fixturePng ? "first" :
      params.attachments?.[0]?.content === secondPng ? "replacement" : "other"}`).join(" | ") +
      (sends.length === 2 && sends[0].params.idempotencyKey !== sends[1].params.idempotencyKey ? " · distinct keys" : ""),
    dropWithoutAdmission: () => { acceptFirst = false; },
    finishStop: () => { pendingStop?.(); pendingStop = undefined; },
    lateFrames: () => {
      const current = sockets.at(-1);
      if (terminal) current?.event("chat", { ...scope, runId: terminal, state: "delta", text: "Late token" });
      const initial = messages[0];
      if (initial) current?.event("session.message", { ...scope, message: { ...initial, content: prompt } });
      if (terminal) sockets[0]?.event("chat", { ...scope, runId: terminal, state: "error", errorMessage: "Stale connection" });
      if (activeRuns.delete("peer-successor")) current?.event("chat", { ...scope, runId: "peer-successor", state: "final" });
    },
    metrics: () => `Sockets ${sockets.length} · Sends ${sends.length} · Admissions ${admissions} · Stops ${stops.length}`,
    successor: () => activeRuns.has("peer-successor"),
  };
}
