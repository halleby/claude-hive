// One removal for every worktree the hive removes, and the list of folders the start sweep removes
// (docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md). On Windows `git worktree remove --force` exits 0
// and keeps each directory junction and the folders above it, so git's exit code can't say the folder is gone.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Dirent } from "node:fs";
import { lstat, readdir, readFile, realpath, rm, unlink } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { GitError, needFolder } from "./index";

const run = promisify(execFile);

interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

async function git(cwd: string, args: string[]): Promise<GitResult> {
  needFolder(cwd);
  try {
    const { stdout, stderr } = await run("git", args, { cwd, maxBuffer: 16 * 1024 * 1024 });
    return { ok: true, stdout, stderr };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string; code?: string };
    if (e.code === "ENOENT") throw new GitError("git is not installed or not on PATH");
    return { ok: false, stdout: e.stdout ?? "", stderr: (e.stderr || e.message).trim() };
  }
}

const reason = (stderr: string) => stderr.replace(/^(fatal|error): /gm, "").trim() || "git failed";

const code = (error: unknown) => (error as NodeJS.ErrnoException).code;

/** A path as the platform compares it: resolved, and lowercased on Windows, as `restart/controller.ts`'s `samePath`. */
const comparable = (path: string) => (process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path));

/** `lstat`, so a link counts as there even when its target is gone. Null when nothing is at the path. */
async function entryAt(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (code(error) === "ENOENT") return null;
    throw error;
  }
}

/** True when `path` lies inside `<root>/.claude/worktrees/`, never the folder itself. */
export function insideWorktreesFolder(root: string, path: string): boolean {
  const folder = comparable(join(root, ".claude", "worktrees")) + sep;
  const target = comparable(path);
  return target.length > folder.length && target.startsWith(folder);
}

/**
 * True when `path`'s real place, through every link above it but not through `path` itself, lies inside the real
 * `<root>/.claude/worktrees/`. A `.claude` or `.claude/worktrees` that is a link, such as a symlink a cloned repo
 * tracks, leads elsewhere, and nothing there is deleted. `path` itself may be a link: `fs.rm` removes the link only.
 */
async function reallyInsideWorktreesFolder(root: string, path: string): Promise<boolean> {
  try {
    return insideWorktreesFolder(await realpath(root), join(await realpath(dirname(path)), basename(path)));
  } catch {
    return false;
  }
}

/**
 * Unlinks each symbolic link and junction under `dir`, and goes into each folder that isn't a link. A junction's
 * `Dirent` says `isSymbolicLink()`, and `unlink` removes the junction only, never its target's files. A folder gone
 * meanwhile is skipped; any other failure throws, since a folder it can't read may hold a link.
 */
async function unlinkLinks(dir: string): Promise<void> {
  let entries: Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (code(error) === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) await unlink(path);
    else if (entry.isDirectory()) await unlinkLinks(path);
  }
}

/**
 * Removes a worktree and its folder: links first, never followed; then `git worktree remove --force`; then `fs.rm` of
 * what git left, only inside `<root>/.claude/worktrees/`, as given and as real paths; then `git worktree prune` when
 * git failed or the delete ran. Done means the folder is gone: a git failure followed by a delete that worked is a success. Throws a `GitError`
 * only when the folder is still there, with git's reason, else the delete's, else "The folder is still there."
 */
export async function removeWorktreeFolder(root: string, worktree: string): Promise<void> {
  // 1. Links. A worktree folder that is itself a link isn't walked: the delete below removes the link only.
  const before = await entryAt(worktree);
  if (before?.isDirectory()) await unlinkLinks(worktree);
  // 2. Git.
  const removed = await git(root, ["worktree", "remove", "--force", worktree]);
  // 3. What git left.
  let deleted = false;
  let deleteError: Error | null = null;
  const deletable = insideWorktreesFolder(root, worktree) && (await reallyInsideWorktreesFolder(root, worktree));
  if (deletable && (await entryAt(worktree))) {
    deleted = true;
    try {
      await rm(worktree, { recursive: true, force: true });
    } catch (error) {
      deleteError = error as Error;
    }
  }
  // 4. Prune, so git forgets a folder that is now gone. Its failure leaves the folder as it is, so it isn't one here.
  if (!removed.ok || deleted) await git(root, ["worktree", "prune"]);
  // 5. Check.
  if (!(await entryAt(worktree))) return;
  if (!removed.ok) throw new GitError(reason(removed.stderr));
  if (deleteError) throw new GitError(deleteError.message);
  throw new GitError("The folder is still there.");
}

/**
 * Whether git still works in a folder: a `.git` folder, or a `.git` file whose `gitdir:` is there. A half-removed worktree
 * can keep its `.git` file, but git has forgotten the folder it names. A `.git` that can't be read counts as live.
 */
async function hasLiveGit(path: string): Promise<boolean> {
  const dotGit = join(path, ".git");
  const entry = await entryAt(dotGit);
  if (!entry) return false;
  if (!entry.isFile()) return true;
  const named = /^gitdir: (.+)$/m.exec(await readFile(dotGit, "utf8").catch(() => ""))?.[1]?.trim();
  return named === undefined || (await entryAt(resolve(path, named))) !== null;
}

/**
 * The folders in `<root>/.claude/worktrees/` that no worktree holds: folders, not links or files, that neither a path
 * `git worktree list` names nor a `keep` path is or lies inside. Paths are compared as real paths where they exist,
 * lowercased on Windows, in name order; `[]` when the folder is missing. Throws when `.claude` or `.claude/worktrees`
 * is a link, or when git can't list the worktrees, so the sweep skips the project rather than remove a folder that
 * isn't the hive's or that git may hold. A folder that is a repo of its own, or another repo's worktree, isn't left over
 * either: this repo's git doesn't list it, and its work is nowhere else.
 */
export async function leftoverWorktreeFolders(root: string, keep: string[]): Promise<string[]> {
  const folder = join(root, ".claude", "worktrees");
  let entries: Dirent[];
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if (code(error) === "ENOENT") return [];
    throw error;
  }
  const folders = entries.filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => join(folder, e.name)).sort();
  if (folders.length === 0) return [];
  // A `.claude` or `.claude/worktrees` that is a link leads out of the repo: its folders aren't the hive's to remove.
  if (comparable(await realpath(folder)) !== comparable(join(await realpath(root), ".claude", "worktrees"))) {
    throw new GitError(`${folder} leads elsewhere through a link, so the sweep leaves it alone.`);
  }
  // -z, so no path comes back quoted: a path git quoted would match no folder, and that folder would go.
  const list = await git(root, ["worktree", "list", "--porcelain", "-z"]);
  if (!list.ok) throw new GitError(reason(list.stderr));
  const listed = list.stdout.split("\0").filter((l) => l.startsWith("worktree ")).map((l) => l.slice("worktree ".length));
  const real = async (path: string) => comparable(await realpath(path).catch(() => path));
  const held = await Promise.all([...listed, ...keep].map(real));
  const left: string[] = [];
  for (const path of folders) {
    const mine = await real(path);
    if (held.some((h) => h === mine || h.startsWith(mine + sep))) continue;
    if (!(await hasLiveGit(path))) left.push(path);
  }
  return left;
}
