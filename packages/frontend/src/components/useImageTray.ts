import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { IMAGES_PER_BOX, isImageId } from "@hive/shared";
import { imageUrl } from "../api/client";
import { uploadImageFile } from "./images";
import { registerUnsent, takeUnsent } from "./unsentText";

/** One image in a box: still uploading, ready with the id a send carries, or failed (shown no longer, its reason in the line). */
export interface TrayImage {
  key: string;
  state: "uploading" | "ready" | "failed";
  id?: string;
  /** An object URL of the file while it's in the box, or the hive's own URL for an image refilled from stored words. */
  previewUrl: string;
}

export interface ImageTrayState {
  images: TrayImage[];
  /** The ready images' ids, in order: what `joinImages` takes. */
  ids: string[];
  /** Some upload still runs: Send waits. */
  busy: boolean;
  count: number;
  /** The red line: why something didn't go in. */
  error: string | null;
  /** Files are dragged over the box. */
  dragging: boolean;
  add: (files: Iterable<File> | ArrayLike<File>) => void;
  remove: (key: string) => void;
  /** Empties the tray; with ids, only of those, as after a send: an image added while it was sent stays. */
  clear: (sent?: readonly string[]) => void;
  /** Refills the tray from stored markers' ids, as ready images. */
  set: (ids: readonly string[]) => void;
  onPaste: (event: ClipboardEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragLeave: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  /** The four handlers together, for a box or the element around it. */
  handlers: Pick<ImageTrayState, "onPaste" | "onDragOver" | "onDragLeave" | "onDrop">;
}

/** Why Send is greyed while an image uploads. */
export const WAIT_FOR_IMAGES = "Wait for the images to finish.";

/** "notes.pdf isn't one." / "a.pdf, b.txt aren't." */
function notImages(names: string[]): string {
  return names.length === 1 ? `Only images go in: ${names[0]} isn't one.` : `Only images go in: ${names.join(", ")} aren't.`;
}

/** A drag that carries files, not a tile or a project's heading. */
const hasFiles = (types: readonly string[] | undefined) => Array.from(types ?? []).includes("Files");

let trays = 0;
/** Dropped beside a box, a file would open in the page's place and take what you typed with it. */
function strayDrop(event: globalThis.DragEvent) {
  if (event.defaultPrevented || !hasFiles(event.dataTransfer?.types)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
}

const readyImage = (id: string, index: number): TrayImage => ({ key: `stored-${index}-${id}`, state: "ready", id, previewUrl: imageUrl(id) });

interface Options {
  /** The ids the tray starts with, as ready images: an idea's own, or what a field held before. Read once. */
  initial?: readonly string[];
  /**
   * Which box of the page this is, so its ready images survive a restart's reload and a look at an earlier lane beside
   * the box's words (components/unsentText.ts). Left out, nothing is kept.
   */
  keep?: string;
}

/**
 * A box's images while you write (docs/changelog/2026-12-23-pasted-images.md): paste, drop and
 * a picked photo upload at once as pending images, and a send carries their ids as marker lines.
 */
export function useImageTray({ initial = [], keep }: Options = {}): ImageTrayState {
  const [images, setImages] = useState<TrayImage[]>(() => initial.map(readyImage));
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const live = useRef<TrayImage[]>(images);
  const made = useRef(new Set<string>()); // object URLs this tray made, to revoke
  const counter = useRef(0);
  const mounted = useRef(true);

  const write = useCallback((next: TrayImage[]) => {
    live.current = next;
    if (mounted.current) setImages(next);
  }, []);

  const revoke = useCallback((url: string) => {
    if (made.current.delete(url)) URL.revokeObjectURL(url);
  }, []);

  useEffect(() => {
    mounted.current = true;
    const urls = made.current;
    return () => {
      mounted.current = false;
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (trays++ === 0) {
      window.addEventListener("dragover", strayDrop);
      window.addEventListener("drop", strayDrop);
    }
    return () => {
      if (--trays > 0) return;
      window.removeEventListener("dragover", strayDrop);
      window.removeEventListener("drop", strayDrop);
    };
  }, []);

  const base = keep === undefined ? null : `${window.location.pathname}|images:${keep}`;
  const start = useRef(initial.join(","));
  useEffect(() => {
    if (base === null) return;
    const { key, off } = registerUnsent(base, () => {
      const now = live.current.flatMap((image) => (image.state === "ready" && image.id ? [image.id] : [])).join(",");
      return now === start.current ? "" : now;
    });
    const saved = takeUnsent(key)?.split(",").filter(isImageId) ?? [];
    if (saved.length > 0) write(saved.map(readyImage));
    return off;
  }, [base, write]);

  const settle = useCallback(
    (key: string, patch: Partial<TrayImage> | null) => {
      const found = live.current.find((image) => image.key === key);
      if (!found) return; // removed while it uploaded
      if (patch === null) {
        revoke(found.previewUrl);
        write(live.current.filter((image) => image.key !== key));
      } else {
        write(live.current.map((image) => (image.key === key ? { ...image, ...patch } : image)));
      }
    },
    [revoke, write],
  );

  const add = useCallback(
    (given: Iterable<File> | ArrayLike<File>) => {
      const files = Array.from(given as ArrayLike<File>);
      const pictures = files.filter((file) => file.type.startsWith("image/"));
      const others = files.filter((file) => !file.type.startsWith("image/"));
      const room = Math.max(0, IMAGES_PER_BOX - live.current.length);
      const taken = pictures.slice(0, room);
      let line: string | null = null;
      if (others.length > 0) line = notImages(others.map((file) => file.name || "a file"));
      else if (pictures.length > taken.length) line = "Ten images at most.";
      setError(line);
      if (taken.length === 0) return;
      const added = taken.map((file): [TrayImage, File] => {
        const previewUrl = URL.createObjectURL(file);
        made.current.add(previewUrl);
        counter.current += 1;
        return [{ key: `image-${counter.current}`, state: "uploading", previewUrl }, file];
      });
      write([...live.current, ...added.map(([image]) => image)]);
      for (const [image, file] of added) {
        uploadImageFile(file).then(
          (id) => settle(image.key, { state: "ready", id }),
          (err: unknown) => {
            if (!live.current.some((one) => one.key === image.key)) return;
            settle(image.key, null);
            if (mounted.current) setError(err instanceof Error ? err.message : "Could not add the image.");
          },
        );
      }
    },
    [settle, write],
  );

  const remove = useCallback(
    (key: string) => {
      const found = live.current.find((image) => image.key === key);
      if (!found) return;
      revoke(found.previewUrl);
      write(live.current.filter((image) => image.key !== key));
    },
    [revoke, write],
  );

  const clear = useCallback(
    (sent?: readonly string[]) => {
      const goes = (image: TrayImage) => !sent || (image.id !== undefined && sent.includes(image.id));
      for (const image of live.current) if (goes(image)) revoke(image.previewUrl);
      write(live.current.filter((image) => !goes(image)));
      setError(null);
    },
    [revoke, write],
  );

  const set = useCallback(
    (ids: readonly string[]) => {
      for (const image of live.current) revoke(image.previewUrl);
      write(ids.map(readyImage));
      setError(null);
    },
    [revoke, write],
  );

  const onPaste = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const data = event.clipboardData;
      if (!data) return;
      let files = Array.from(data.files ?? []).filter((file) => file.type.startsWith("image/"));
      if (files.length === 0) {
        files = Array.from(data.items ?? []).flatMap((item) => {
          const file = item.kind === "file" && item.type.startsWith("image/") ? item.getAsFile() : null;
          return file ? [file] : [];
        });
      }
      if (files.length === 0) return;
      // A spreadsheet's or Word's copy holds plain text and HTML beside its picture: the text is what you meant.
      const types = Array.from(data.types ?? []);
      if (types.includes("text/plain") && types.includes("text/html")) return;
      event.preventDefault();
      add(files);
    },
    [add],
  );

  const onDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    if (!hasFiles(event.dataTransfer?.types)) return;
    event.preventDefault();
    setDragging(true);
  }, []);

  const onDragLeave = useCallback((event: DragEvent<HTMLElement>) => {
    const to = event.relatedTarget;
    if (to instanceof Node && event.currentTarget.contains(to)) return;
    setDragging(false);
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      event.preventDefault();
      add(files);
    },
    [add],
  );

  const ids = images.flatMap((image) => (image.state === "ready" && image.id ? [image.id] : []));
  const busy = images.some((image) => image.state === "uploading");
  return {
    images, ids, busy, count: images.length, error, dragging, add, remove, clear, set,
    onPaste, onDragOver, onDragLeave, onDrop,
    handlers: { onPaste, onDragOver, onDragLeave, onDrop },
  };
}
