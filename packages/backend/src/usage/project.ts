// Which project a transcript line's `cwd` counts under (docs/specs/2026-12-03-usage-history-on-the-usage-page.md,
// Which project a message counts under). Resolved when the message is counted, while its folder may still exist, and
// stored as the resolved path, or "" for Other folders.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

/** What the rules need to know about the disk; tests give their own. */
export interface PathProbe {
  platform: NodeJS.Platform;
  /** Whether a file or folder is there. */
  exists(p: string): boolean;
  isDir(p: string): boolean;
  /** A small file's text, or null when it can't be read. */
  readFile(p: string): string | null;
}

/** A hive project, as the rules and the names need it. */
export interface ProjectRef {
  name: string;
  path: string;
}

/** The disk as it is. */
export const fsProbe: PathProbe = {
  platform: process.platform,
  exists: (p) => {
    try {
      statSync(p);
      return true;
    } catch {
      return false;
    }
  },
  isDir: (p) => {
    try {
      return statSync(p).isDirectory();
    } catch {
      return false;
    }
  },
  readFile: (p) => {
    try {
      return readFileSync(p, "utf8");
    } catch {
      return null;
    }
  },
};

/** The name shown for Other folders. */
export const OTHER_FOLDERS = "Other folders";

/** A path to compare by: either slash and any case on Windows, no trailing slash. */
export function pathKey(p: string, platform: NodeJS.Platform): string {
  const k = platform === "win32" ? p.replace(/\\/g, "/").toLowerCase() : p;
  return k.length > 1 ? k.replace(/\/+$/, "") : k;
}

function isAtOrInside(child: string, parent: string): boolean {
  return child === parent || child.startsWith(parent.endsWith("/") ? parent : `${parent}/`);
}

/**
 * The project a `cwd` counts under, by the spec's five rules in order:
 * 1. a `.claude/worktrees/<name>` segment: the folder above `.claude`, even after the worktree is gone;
 * 2. at or inside a hive project's path: that project's path;
 * 3. the nearest folder upward, the path itself included, holding a `.git`: a `.git` file is a linked worktree, which
 *    counts under its main checkout through its `gitdir:` line;
 * 4. a folder that exists: itself;
 * 5. otherwise "": Other folders.
 * A path the rules land on that is a hive project's comes back spelled as the project's path, so its rows group.
 */
export function resolveProject(cwd: string | null, projects: readonly ProjectRef[], probe: PathProbe): string {
  if (!cwd) return "";
  const P = probe.platform === "win32" ? path.win32 : path.posix;
  /** The hive project the path is at or inside, the deepest one; null for none. */
  const containing = (p: string): ProjectRef | null => {
    const k = pathKey(p, probe.platform);
    let best: ProjectRef | null = null;
    for (const project of projects) {
      const pk = pathKey(project.path, probe.platform);
      if (isAtOrInside(k, pk) && (!best || pk.length > pathKey(best.path, probe.platform).length)) best = project;
    }
    return best;
  };
  const exact = (p: string): string => {
    const k = pathKey(p, probe.platform);
    return projects.find((project) => pathKey(project.path, probe.platform) === k)?.path ?? p;
  };

  // 1. A worktree counts under its repo.
  const worktree = (probe.platform === "win32"
    ? /^(.*?)[\\/]\.claude[\\/]worktrees[\\/][^\\/]+/i
    : /^(.*?)\/\.claude\/worktrees\/[^/]+/).exec(cwd);
  if (worktree) return exact(worktree[1] || P.parse(cwd).root);

  // 2. A hive project, its own folder included, even once that folder is gone.
  const project = containing(cwd);
  if (project) return project.path;

  // 3. The nearest repo upward.
  for (let folder = cwd; ; ) {
    const git = P.join(folder, ".git");
    if (probe.exists(git)) {
      if (probe.isDir(git)) return exact(folder);
      return exact(mainCheckout(folder, probe.readFile(git), P, probe.platform) ?? folder);
    }
    const up = P.dirname(folder);
    if (up === folder) break;
    folder = up;
  }

  // 4. A folder that exists, by its own name.
  if (probe.isDir(cwd)) return cwd;

  // 5. Gone.
  return "";
}

/** A linked worktree's main checkout, from its `.git` file's `gitdir: <main>/.git/worktrees/<name>`; null otherwise. */
function mainCheckout(folder: string, gitFile: string | null, P: typeof path.win32, platform: NodeJS.Platform): string | null {
  const line = gitFile ? /^gitdir:\s*(.+?)\s*$/m.exec(gitFile) : null;
  if (!line?.[1]) return null;
  const gitdir = P.resolve(folder, line[1]);
  const main = (platform === "win32"
    ? /^(.*)[\\/]\.git[\\/]worktrees[\\/][^\\/]+[\\/]?$/i
    : /^(.*)\/\.git\/worktrees\/[^/]+\/?$/).exec(gitdir);
  return main?.[1] ?? null;
}

/** `resolveProject` with a cache by `cwd`, for one scan: the disk is asked once per folder. */
export function projectResolver(projects: readonly ProjectRef[], probe: PathProbe): (cwd: string | null) => string {
  const cache = new Map<string, string>();
  return (cwd) => {
    if (!cwd) return "";
    let hit = cache.get(cwd);
    if (hit === undefined) {
      hit = resolveProject(cwd, projects, probe);
      cache.set(cwd, hit);
    }
    return hit;
  };
}

/** The name shown for a resolved path: the hive project's name, else the folder's own name; "Other folders" for "". */
export function projectName(p: string, projects: readonly ProjectRef[], platform: NodeJS.Platform = process.platform): string {
  if (!p) return OTHER_FOLDERS;
  const k = pathKey(p, platform);
  const project = projects.find((x) => pathKey(x.path, platform) === k);
  if (project) return project.name;
  const parts = p.split(platform === "win32" ? /[\\/]/ : /\//).filter(Boolean);
  return parts.at(-1) ?? p;
}
