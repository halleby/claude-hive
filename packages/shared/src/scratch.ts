// A project chat's scratch folder: the shapes, the limits and the words that the backend and the page share
// (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md).

/** One file in a chat's scratch folder, as the listing found it. */
export interface ScratchFile {
  /** From the folder's top, with `/`. */
  path: string;
  bytes: number;
  /** When it last changed, ISO. */
  modifiedAt: string;
}

/** GET /api/chats/:id/files. `more`: how many files the listing left out. `stopped`: there may be more than that. */
export interface ScratchFiles {
  files: ScratchFile[];
  more: number;
  stopped: boolean;
}

/** The Files list shows at most this many, by path. */
export const SCRATCH_LIST_MAX = 500;
/** One look through a folder reads at most this many files and folders, so a big one can't hold the hive up. */
export const SCRATCH_WALK_MAX = 2000;
/** A reply shows at most this many of its files, then "and 4 more". */
export const FILES_PER_REPLY = 20;

/** Whether a scratch file is shown as a picture, by its name. */
export function isScratchImage(path: string): boolean {
  return /\.(svg|png|jpe?g|gif|webp)$/i.test(path);
}

const count = (n: number, more = false) => `${n.toLocaleString("en-US")}${more ? "+" : ""}`;

/** The line in Delete's question on a chat: "Its 2 files are deleted too.", or "" with none. */
export function scratchDeleteLine(listing: ScratchFiles): string {
  const n = listing.files.length + listing.more;
  if (n === 0) return "";
  return n === 1 && !listing.stopped ? "Its 1 file is deleted too." : `Its ${count(n, listing.stopped)} files are deleted too.`;
}

/** Under a list that was cut: "and 3 more", or "and 1,500+ more" when the look through the folder stopped early. */
export function scratchMoreLine(listing: Pick<ScratchFiles, "more" | "stopped">): string {
  return listing.more > 0 || listing.stopped ? `and ${count(listing.more, listing.stopped)} more` : "";
}

/** The hive's line for a turn that made files and wrote no reply. */
export function filesMadeLine(files: number): string {
  return files === 1 ? "Made or changed 1 file." : `Made or changed ${count(files)} files.`;
}
