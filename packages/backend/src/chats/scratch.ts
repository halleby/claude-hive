// A project chat's scratch folder (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md): what it
// holds, what a turn made or changed, and which paths are in it. The folder itself is the list of its files.
import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { SCRATCH_WALK_MAX, type ScratchFile } from "@hive/shared";

/** Folders a tool fills by itself: never listed, so `npm install` or a venv doesn't bury what the chat made. */
const SKIPPED = new Set(["node_modules", "venv", "__pycache__"]);

export interface ScratchListing {
  /** Sorted by path. */
  files: ScratchFile[];
  /** The look stopped at its limit: there may be more. */
  stopped: boolean;
}

/**
 * The folder's files. Links, names that start with a dot and the folders in SKIPPED are left out. It reads at most `max`
 * files and folders. A missing folder has no files.
 */
export function listScratch(dir: string, max = SCRATCH_WALK_MAX): ScratchListing {
  const files: ScratchFile[] = [];
  const folders = [dir];
  let read = 0;
  for (let folder = folders.shift(); folder !== undefined; folder = folders.shift()) {
    let names: string[];
    try {
      names = readdirSync(folder).sort();
    } catch {
      continue; // gone, or not ours to read
    }
    for (const name of names) {
      if (name.startsWith(".") || SKIPPED.has(name)) continue;
      if (++read > max) return { files: sorted(files), stopped: true };
      const full = join(folder, name);
      const stat = lstatSync(full, { throwIfNoEntry: false });
      if (stat?.isDirectory()) folders.push(full);
      else if (stat?.isFile()) {
        files.push({ path: relative(dir, full).split(sep).join("/"), bytes: stat.size, modifiedAt: stat.mtime.toISOString() });
      }
    }
  }
  return { files: sorted(files), stopped: false };
}

const sorted = (files: ScratchFile[]) => files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

/** The paths that are new in `after`, or whose size or time changed. A deleted file is never one. */
export function changedPaths(before: ScratchFile[], after: ScratchFile[]): string[] {
  const was = new Map(before.map((f) => [f.path, f]));
  return after
    .filter((f) => was.get(f.path)?.bytes !== f.bytes || was.get(f.path)?.modifiedAt !== f.modifiedAt)
    .map((f) => f.path);
}

/** Whether two looks found the same files, with the same sizes and times. */
export function sameListing(a: ScratchListing, b: ScratchListing): boolean {
  return a.stopped === b.stopped && a.files.length === b.files.length && changedPaths(a.files, b.files).length === 0;
}

/**
 * A file of the folder to serve or read: the folder's real path, and the file's path in it. Null for a path the listing
 * would never give (a dot name, `..`, a backslash, a Windows stream's `:`), for what isn't a file, and for a link that
 * leads out of the folder.
 */
export function resolveScratch(dir: string, path: string): { root: string; file: string } | null {
  if (path.split("/").some((name) => name === "" || name.startsWith(".") || /[\\:\0]/.test(name))) return null;
  try {
    const root = realpathSync.native(dir);
    const real = realpathSync.native(join(root, path));
    return real.startsWith(root + sep) && statSync(real).isFile() ? { root, file: relative(root, real) } : null;
  } catch {
    return null;
  }
}

/**
 * Whether a file tool's path, absolute or from `cwd`, lands in the folder once every link on its way is followed. The
 * file may not exist yet: then its nearest folder that does decides.
 */
export function insideScratch(dir: string, cwd: string, path: string): boolean {
  let existing = isAbsolute(path) ? resolve(path) : resolve(cwd, path);
  const rest: string[] = [];
  // A link to nothing doesn't exist, yet a write goes through it: it counts as there, and its real path then fails.
  while (!existsSync(existing) && !lstatSync(existing, { throwIfNoEntry: false })) {
    if (dirname(existing) === existing) return false;
    rest.unshift(basename(existing));
    existing = dirname(existing);
  }
  if (rest.some((name) => name.includes(":"))) return false;
  try {
    return join(realpathSync.native(existing), ...rest).startsWith(realpathSync.native(dir) + sep);
  } catch {
    return false;
  }
}
