import { Buffer } from "buffer";
import { PROTOCOL } from "./protocol";

const releases = new Set(["2026.10.8", "2026.11.8"]);
const requestLimit = 8 * 1024 * 1024;
export const chatPngLimit = 2 * 1024 * 1024;
const pngSignature = "89504e470d0a1a0a";
const crcTable = Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc;
});

export type ChatAttachment = { fileName: string; mimeType: string; content: string };
export type SendParams = Readonly<{
  sessionKey: string;
  message: string;
  idempotencyKey: string;
  attachments?: readonly Readonly<ChatAttachment & { type: "image" }>[];
}>;
export type ChatCapabilities = ReturnType<typeof chatCapabilities>;

export function chatCapabilities(hello: any, scripted = false) {
  const valid = hello?.protocol === PROTOCOL && hello?.auth?.role === "operator";
  const scopes: unknown[] = valid && Array.isArray(hello.auth.scopes) ? hello.auth.scopes : [];
  const methods: unknown[] = valid && Array.isArray(hello.features?.methods) ? hello.features.methods : [];
  const write = scopes.includes("operator.admin") || scopes.includes("operator.write");
  const read = scopes.includes("operator.admin") || scopes.includes("operator.read");
  const fixtureOwner = scripted && hello?.server?.version === "shell-scripted" && read && write &&
    nonempty(hello.server.namespace) && nonempty(hello.auth.principal)
    ? JSON.stringify([hello.server.namespace, hello.auth.principal]) : null;
  const fixture = fixtureOwner !== null && methods.includes("chat.history") && methods.includes("sessions.messages.subscribe");
  const send = methods.includes("chat.send") &&
    (fixture || (releases.has(hello?.server?.version) && (write || scopes.includes("operator.sessions.write"))));
  const basePath = hello?.controlUiBasePath;
  return {
    text: send,
    images: send,
    approvalList: releases.has(hello?.server?.version) && methods.includes("exec.approval.list") &&
      (scopes.includes("operator.admin") || scopes.includes("operator.approvals")),
    recoveryOwner: fixture ? fixtureOwner : null,
    stop: fixture && methods.includes("chat.abort"),
    mediaBasePath: valid && (read || write) && (fixture || releases.has(hello?.server?.version)) &&
      (basePath === undefined || (typeof basePath === "string" &&
        /^(?:\/[\w.-]+)+$/.test(basePath) && !basePath.split("/").some(part => part === "." || part === "..")))
      ? basePath ?? "" : null,
    maxPayload: Number.isSafeInteger(hello?.policy?.maxPayload) && hello.policy.maxPayload > 0
      ? Math.min(requestLimit, hello.policy.maxPayload) : requestLimit,
  };
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isChatPng(bytes: Buffer): boolean {
  if (bytes.length < 57 || bytes.length > chatPngLimit || bytes.subarray(0, 8).toString("hex") !== pngSignature) return false;
  let offset = 8;
  let hasData = false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (offset + 12 <= bytes.length) {
    const size = view.getUint32(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const end = offset + size + 12;
    if (end > bytes.length) return false;
    if (offset === 8) {
      if (type !== "IHDR" || size !== 13) return false;
      const width = view.getUint32(16);
      const height = view.getUint32(20);
      if (!width || !height || width > 4096 || height > 4096) return false;
    }
    let crc = 0xffffffff;
    for (let index = offset + 4; index < end - 4; index++) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[index]!) & 0xff]!;
    }
    if ((~crc >>> 0) !== view.getUint32(end - 4)) return false;
    if (type === "IDAT" && size > 0) hasData = true;
    if (type === "IEND") return hasData && size === 0 && end === bytes.length;
    offset = end;
  }
  return false;
}

export function decodeChatPng(content: string): Buffer | null {
  if (content.length > Math.ceil(chatPngLimit / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) return null;
  const bytes = Buffer.from(content, "base64");
  const canonical = bytes.toString("base64");
  return canonical.replace(/=+$/, "") === content.replace(/=+$/, "") && isChatPng(bytes)
    ? bytes : null;
}

export function validateChatImage({ fileName, mimeType, content }: ChatAttachment) {
  if (mimeType !== "image/png" || !/^[^/\\\x00-\x1f]{1,240}\.png$/i.test(fileName)) {
    throw Error("Choose a PNG image of up to 2 MiB.");
  }
  const bytes = decodeChatPng(content);
  if (!bytes) throw Error("Choose a valid PNG image of up to 2 MiB and 4096 pixels per side.");
  return { fileName, mimeType, content: bytes.toString("base64") };
}

export function prepareSend(
  capabilities: ChatCapabilities, sessionKey: string, idempotencyKey: string,
  text: string, images: readonly ChatAttachment[],
): SendParams {
  if (!capabilities.text) throw Error("This gateway is not qualified for sending chat.");
  if (images.length && !capabilities.images) throw Error("Image delivery is unavailable on this gateway. Remove the image to send text.");
  if (images.length > 4) throw Error("Attach up to four PNG images.");
  const attachments = images.map((image) => Object.freeze({ type: "image" as const, ...validateChatImage(image) }));
  const params = Object.freeze({
    sessionKey, idempotencyKey, message: text.trim(),
    ...(attachments.length ? { attachments: Object.freeze(attachments) } : {}),
  });
  const envelope = { type: "req", id: "operator-00000000-0000-0000-0000-000000000000", method: "chat.send", params };
  if (Buffer.byteLength(JSON.stringify(envelope), "utf8") > capabilities.maxPayload) {
    throw Error("This message exceeds the gateway request size limit.");
  }
  return params;
}

export function sendCustody(payload: any, submissionId: string): "started" | "queued" | null {
  if (payload?.runId !== submissionId) return null;
  if (payload.status === "started" || payload.status === "queued") return payload.status;
  return null;
}

export function consumedUser(page: any, submissionId: string): string | null {
  if (!Array.isArray(page?.inputReceipts) || !Array.isArray(page?.messages)) return null;
  const receipts = page.inputReceipts.filter((receipt: any) => receipt?.runId === submissionId);
  const receipt = receipts[0];
  if (receipts.length !== 1 || receipt.state !== "consumed" || !nonempty(receipt.consumedByEventId)) return null;
  const messages = page.messages.filter((raw: any) => (raw?.__openclaw?.id ?? raw?.id) === receipt.consumedByEventId);
  return messages.length === 1 && messages[0].role === "user" ? receipt.consumedByEventId : null;
}

export function activeSnapshot(page: any): { runId: string; text: string } | null {
  const snapshot = page?.inFlightRun;
  if (!nonempty(snapshot?.runId) || typeof snapshot.text !== "string" ||
      (snapshot.sessionAbortable !== undefined && snapshot.sessionAbortable !== false)) return null;
  return { runId: snapshot.runId, text: snapshot.text };
}

export function confirmedAbort(payload: any, runId: string): boolean {
  return payload?.ok === true && payload.aborted === true &&
    Array.isArray(payload.runIds) && payload.runIds.length === 1 && payload.runIds[0] === runId;
}

export function isAbortNoOp(payload: any): boolean {
  return payload?.ok === true && payload.aborted === false && Array.isArray(payload.runIds) && payload.runIds.length === 0;
}
