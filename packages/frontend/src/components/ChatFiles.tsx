// A project chat's own files on the page (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md): under
// the reply that made them, in the Files list beside the chat, and as pictures to put into an idea.
import { useEffect, useId, useRef, useState } from "react";
import { FILES_PER_REPLY, isScratchImage, scratchMoreLine, type ScratchFile, type ScratchFiles } from "@hive/shared";
import { chatFileHref, chatPictureUrl } from "../api/client";
import { chatPicture } from "./images";
import { useStackedWidth } from "./phone";
import { SideFold } from "./SideFold";
import type { ImageTrayState } from "./useImageTray";
import { Button } from "./ui/Button";
import { ImageViewer } from "./ui/ImageViewer";
import { Panel } from "./ui/Panel";
import styles from "./ChatFiles.module.css";

/** A size as people read it: "812 B", "1.2 KB", "34 MB". */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let size = bytes;
  let unit = -1;
  while (unit < units.length - 1 && size >= 999.5) {
    size /= 1000;
    unit++;
  }
  return `${size < 9.95 ? size.toFixed(1) : Math.round(size)} ${units[unit]}`;
}

interface Picture {
  path: string;
  /** Changes when the file does. */
  version: string;
}

/** Pictures as thumbnails, each opening the viewer at full size with its path under it. */
function Pictures({ chatId, pictures, named = false }: { chatId: string; pictures: Picture[]; named?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const at = pictures.findIndex((picture) => picture.path === open);
  const url = (path: string) => chatPictureUrl(chatId, path, pictures.find((picture) => picture.path === path)?.version ?? "");
  if (pictures.length === 0) return null;
  return (
    <>
      <ul className={styles.pictures} aria-label="Pictures">
        {pictures.map(({ path }) => (
          <li key={path} className={styles.picture}>
            <button type="button" className={styles.thumb} aria-label={`Open ${path}`} title={path} onClick={() => setOpen(path)}>
              <img className={styles.img} src={url(path)} alt="" loading="lazy" />
            </button>
            {named ? (
              <span className={styles.name} title={path}>
                {path}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <ImageViewer
        open={at >= 0}
        ids={pictures.map((picture) => picture.path)}
        index={Math.max(at, 0)}
        onIndex={(index) => setOpen(pictures[index]?.path ?? null)}
        onClose={() => setOpen(null)}
        caption={open ?? undefined}
        src={url}
      />
    </>
  );
}

/** What a reply made or changed, under its words. A file that has gone since is struck through. */
export function ReplyFiles({ chatId, itemId, files, gone = [] }: { chatId: string; itemId: string; files: string[]; gone?: string[] }) {
  const shown = files.slice(0, FILES_PER_REPLY);
  const more = scratchMoreLine({ more: files.length - shown.length, stopped: false });
  const here = shown.filter((path) => !gone.includes(path));
  const others = shown.filter((path) => gone.includes(path) || !isScratchImage(path));
  return (
    <div className={styles.reply}>
      <Pictures chatId={chatId} pictures={here.filter(isScratchImage).map((path) => ({ path, version: itemId }))} />
      {others.length > 0 ? (
        <ul className={styles.files} aria-label="Files">
          {others.map((path) => (
            <li key={path} className={styles.path}>
              {gone.includes(path) ? (
                <span className={styles.gone}>
                  <s>{path}</s> is gone
                </span>
              ) : (
                <a href={chatFileHref(chatId, path)} target="_blank" rel="noopener">
                  {path}
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {more ? <p className={styles.more}>{more}</p> : null}
    </div>
  );
}

const versionOf = (file: ScratchFile): Picture => ({ path: file.path, version: file.modifiedAt });

/** The Files list under Chats: everything in the chat's folder. No panel while there is nothing in it. */
export function ChatFiles({ chatId, listing }: { chatId: string; listing: ScratchFiles | null }) {
  const stacked = useStackedWidth();
  if (!listing || listing.files.length === 0) return null;
  const others = listing.files.filter((file) => !isScratchImage(file.path));
  const more = scratchMoreLine(listing);
  const body = (
    <div className={styles.body}>
      <Pictures chatId={chatId} pictures={listing.files.filter((file) => isScratchImage(file.path)).map(versionOf)} named />
      {others.length > 0 ? (
        <ul className={styles.files} aria-label="Other files">
          {others.map((file) => (
            <li key={file.path} className={styles.row}>
              <a className={styles.path} href={chatFileHref(chatId, file.path)} target="_blank" rel="noopener">
                {file.path}
              </a>
              <span className={styles.size}>{fileSize(file.bytes)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {more ? <p className={styles.more}>{more}</p> : null}
    </div>
  );
  if (!stacked) return <Panel title="Files">{body}</Panel>;
  return (
    <SideFold title="Files" count={listing.files.length + listing.more} closeOn={chatId}>
      {body}
    </SideFold>
  );
}

/**
 * Chat's files, under an idea's images: the pictures in the chat's folder, and a press puts one into the idea's images as a
 * pasted one. Not drawn while the folder holds no picture.
 */
export function ChatPicturePicker({ chatId, listing, tray, disabled = false }: {
  chatId: string;
  listing: ScratchFiles | null;
  tray: ImageTrayState;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bodyId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const pictures = (listing?.files ?? []).filter((file) => isScratchImage(file.path)).map(versionOf);
  const shown = open && !disabled;

  // The form scrolls, so what the press opened comes into view.
  useEffect(() => {
    if (shown) bodyRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [shown]);

  // Esc closes it wherever the focus is; data-takes-escape keeps the same press from stopping the chat's reply.
  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown]);

  if (pictures.length === 0) return null;

  async function add({ path, version }: Picture) {
    setReading(path);
    setError(null);
    try {
      tray.add([await chatPicture(chatPictureUrl(chatId, path, version), path)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not read ${path}.`);
    } finally {
      setReading(null);
    }
  }

  return (
    <div className={styles.picker} data-takes-escape={shown || undefined}>
      <Button compact disabled={disabled} aria-expanded={shown} aria-controls={bodyId} onClick={() => setOpen((was) => !was)}>
        Chat's files
      </Button>
      <div ref={bodyRef} id={bodyId} hidden={!shown}>
        {shown ? (
          <ul className={styles.pictures} aria-label="Chat's files">
            {pictures.map((picture) => (
              <li key={picture.path} className={styles.picture}>
                <button
                  type="button"
                  className={styles.thumb}
                  aria-label={`Add ${picture.path}`}
                  title={picture.path}
                  disabled={reading !== null}
                  onClick={() => void add(picture)}
                >
                  <img className={styles.img} src={chatPictureUrl(chatId, picture.path, picture.version)} alt="" loading="lazy" />
                </button>
                <span className={styles.name}>{picture.path}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
