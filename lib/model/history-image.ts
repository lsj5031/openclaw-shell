import type { Buffer } from "buffer";

export type HistoryImageMime = "image/png" | "image/jpeg";

export function isHistoryImageMime(value: unknown): value is HistoryImageMime {
  return value === "image/png" || value === "image/jpeg";
}

export function hasBoundedJpegFrame(bytes: Buffer): boolean {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 ||
    bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false;

  const end = bytes.length - 2;
  let hasFrame = false;
  for (let offset = 2; offset < end;) {
    if (bytes[offset++] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset++;
    if (offset + 3 > end) return false;
    const marker = bytes[offset++]!;

    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > end) return false;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (hasFrame || length < 8) return false;
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      const components = bytes[offset + 7]!;
      if (!width || !height || width > 4096 || height > 4096 ||
        !components || length !== 8 + 3 * components) return false;
      hasFrame = true;
    } else if (marker === 0xda) {
      return hasFrame && length >= 8 && offset + length < end;
    } else if (marker !== 0xc4 && marker !== 0xdb && marker !== 0xdd &&
      marker !== 0xfe && (marker < 0xe0 || marker > 0xef)) {
      return false;
    }
    offset += length;
  }
  return false;
}
