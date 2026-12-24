// Getting an image ready for the hive (docs/changelog/2026-12-23-pasted-images.md): kept as
// it is when it's one of the four types within the limits, otherwise redrawn on a canvas, which turns any other
// type the browser can read into JPEG. The server never resizes.
import { IMAGE_MAX_BYTES, IMAGE_MAX_EDGE } from "@hive/shared";
import { api } from "../api/client";

const KEPT_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const JPEG_QUALITY = 0.85;

/** The file's bytes as base64, with no `data:` prefix. */
function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.onload = () => {
      const url = typeof reader.result === "string" ? reader.result : "";
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** The bitmap drawn on a canvas `scale` times its size; JPEG has no transparency, so it gets a white ground. */
function draw(bitmap: ImageBitmap, scale: number, ground: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not read the image.");
  if (ground) {
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * A file the page may send, as base64. Refuses a file that isn't an image. Keeps the file's own bytes when it is PNG,
 * JPEG, GIF or WebP, at most `IMAGE_MAX_EDGE` px on its long edge and `IMAGE_MAX_BYTES`; otherwise redraws it to at
 * most that edge, as PNG for a PNG or GIF source while that fits the byte limit, else as JPEG at 0.85 (smaller still
 * when even that is too big).
 */
export async function prepareImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name || "That file"} isn't an image.`);
  if (typeof createImageBitmap !== "function") throw new Error("This browser can't read images.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`This browser can't read ${file.name || "the image"}. Send it as a PNG or a JPEG.`);
  }
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    if (KEPT_TYPES.has(file.type) && longest <= IMAGE_MAX_EDGE && file.size <= IMAGE_MAX_BYTES) return await toBase64(file);
    let scale = Math.min(1, IMAGE_MAX_EDGE / longest);
    if (file.type === "image/png" || file.type === "image/gif") {
      const png = await canvasBlob(draw(bitmap, scale, false), "image/png");
      if (png && png.size <= IMAGE_MAX_BYTES) return await toBase64(png);
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const jpeg = await canvasBlob(draw(bitmap, scale, true), "image/jpeg", JPEG_QUALITY);
      if (jpeg && jpeg.size <= IMAGE_MAX_BYTES) return await toBase64(jpeg);
      scale *= 0.75;
    }
    throw new Error(`${file.name || "The image"} is too big to send.`);
  } finally {
    bitmap.close?.();
  }
}

/** Prepares the file and uploads it as a pending image; resolves to its id. The server's refusal is the error. */
export async function uploadImageFile(file: File): Promise<string> {
  const data = await prepareImage(file);
  const { id } = await api.uploadImage(data);
  return id;
}

/** The long edge an SVG is drawn at: large enough to read, whatever size the file gives itself. */
const SVG_EDGE_MIN = 1000;

/**
 * A picture of a project chat's folder as a file a tray takes (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md).
 * An SVG becomes a PNG on white, since a session reads no SVG: drawn from its own URL, as an image, so nothing in it runs.
 */
export async function chatPicture(url: string, path: string): Promise<File> {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const unreadable = () => new Error(`Could not read ${path}.`);
  if (!/\.svg$/i.test(name)) {
    const response = await fetch(url);
    if (!response.ok) throw unreadable();
    const blob = await response.blob();
    return new File([blob], name, { type: blob.type });
  }
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(unreadable());
    image.src = url;
  });
  const width = image.naturalWidth || SVG_EDGE_MIN;
  const height = image.naturalHeight || SVG_EDGE_MIN;
  const longest = Math.max(width, height);
  const scale = Math.min(IMAGE_MAX_EDGE, Math.max(SVG_EDGE_MIN, longest)) / longest;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw unreadable();
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const png = await canvasBlob(canvas, "image/png");
  if (!png) throw unreadable();
  return new File([png], name.replace(/\.svg$/i, ".png"), { type: "image/png" });
}
