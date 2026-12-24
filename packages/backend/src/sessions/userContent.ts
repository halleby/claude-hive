// A message's markers turned into the images themselves, as the runner hands it to Claude Code
// (docs/changelog/2026-12-23-pasted-images.md). Only the runner does this: every stored
// message keeps its `[[image:<id>]]` lines, so Retry, follow-ups and a message held for the limit keep their images.
import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { MARKER } from "@hive/shared";

/** How many images one message carries at most: the newest. */
export const MESSAGE_IMAGES_MAX = 20;
/** How many bytes of images one message carries at most: 16 MiB in base64, under the API's ~32 MB per request. */
export const MESSAGE_IMAGE_BYTES_MAX = 12 * 1024 * 1024;

export const IMAGE_GONE = "(an image that's no longer in the hive)";
export const IMAGE_LEFT_OUT = "(an earlier image, left out)";

/** The stored images, as ImageStore gives them. */
export interface ImageSource {
  /** An image's size in bytes without reading its file, or null when it's gone. */
  size(id: string): number | null;
  /** Its type and bytes, or null when it's gone. */
  read(id: string): { mediaType: string; bytes: Buffer } | null;
}

export type UserContent = SDKUserMessage["message"]["content"];
type Block = Exclude<UserContent, string>[number];
type MediaType = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

type Part = { text: string } | { image: { mediaType: string; bytes: Buffer } };

/**
 * The content of a user message: the text itself when it holds no marker (or nothing a marker names is left to send);
 * otherwise text and image blocks in the text's order. A message keeps its last images while they fit the caps, which
 * in a chat transcript means the newest; every image before them, and every one that's gone, becomes a line. Only the
 * files of the images it sends are read, each once however often it's named, so words with thousands of markers cost a
 * size each and no more memory than the caps.
 */
export function toUserContent(text: string, source: ImageSource): UserContent {
  const matches = [...text.matchAll(MARKER)];
  if (matches.length === 0) return text;

  const sizes = new Map<string, number | null>();
  const sizeOf = (id: string) => {
    if (!sizes.has(id)) sizes.set(id, source.size(id));
    return sizes.get(id)!;
  };
  // The images, last first, kept until one doesn't fit: that one and every one before it are left out, unread.
  const files = new Map<string, ReturnType<ImageSource["read"]>>();
  const kept = new Map<number, { mediaType: string; bytes: Buffer }>();
  let bytes = 0;
  for (let i = matches.length - 1; i >= 0; i--) {
    const id = matches[i]![1]!;
    const size = sizeOf(id);
    if (size === null) continue;
    if (kept.size + 1 > MESSAGE_IMAGES_MAX || bytes + size > MESSAGE_IMAGE_BYTES_MAX) break;
    if (!files.has(id)) files.set(id, source.read(id));
    const image = files.get(id);
    if (!image) {
      sizes.set(id, null); // its file went between the two
      continue;
    }
    kept.set(i, image);
    bytes += size;
  }

  const parts: Part[] = [];
  let from = 0;
  matches.forEach((m, i) => {
    parts.push({ text: text.slice(from, m.index) });
    const image = kept.get(i);
    if (image) parts.push({ image });
    else parts.push({ text: sizeOf(m[1]!) === null ? IMAGE_GONE : IMAGE_LEFT_OUT });
    from = m.index! + m[0].length;
  });
  parts.push({ text: text.slice(from) });

  // Neighbouring text joins into one block, trimmed of the blank lines the marker lines leave; the API refuses an
  // empty text block.
  const blocks: Block[] = [];
  let words: string[] = [];
  const flush = () => {
    const joined = words.map((w) => w.trim()).filter(Boolean).join("\n");
    if (joined) blocks.push({ type: "text", text: joined });
    words = [];
  };
  for (const part of parts) {
    if ("text" in part) {
      words.push(part.text);
      continue;
    }
    flush();
    blocks.push({
      type: "image",
      source: { type: "base64", media_type: part.image.mediaType as MediaType, data: part.image.bytes.toString("base64") },
    });
  }
  flush();

  if (!blocks.some((b) => b.type === "image")) {
    return blocks.map((b) => (b.type === "text" ? b.text : "")).join("\n");
  }
  return blocks;
}
