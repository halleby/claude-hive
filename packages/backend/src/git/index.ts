import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { appendFile, mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { gitEnv } from "./env";
import { removeWorktreeFolder } from "./worktreeRemoval";

const run = promisify(execFile);

/** A git failure whose message is safe to show the user (git's reason, trimmed). */
export class GitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitError";
  }
}

/** Why a git runner refused a call with no folder: `execFile` would run git in the hive process's own folder. */
export const NO_FOLDER = "git has no folder to run in";

/**
 * Refuses a call with no folder. Thrown, not returned: callers read a failed result as git's answer
 * (docs/specs/2026-12-16-build-never-runs-git-without-a-worktree.md, docs/specs/2026-12-16-build-needs-a-worktree-check.md).
 */
export function needFolder(cwd: string | null | undefined): asserts cwd is string {
  if (!cwd) throw new GitError(NO_FOLDER);
}

const WORKTREES_LINE = ".claude/worktrees/";

interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export async function git(cwd: string, args: string[]): Promise<GitResult> {
  needFolder(cwd);
  try {
    const { stdout, stderr } = await run("git", args, { cwd, env: gitEnv(args), maxBuffer: 16 * 1024 * 1024 });
    return { ok: true, stdout, stderr };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string; code?: string };
    if (e.code === "ENOENT") throw new GitError("git is not installed or not on PATH");
    return { ok: false, stdout: e.stdout ?? "", stderr: (e.stderr || e.message).trim() };
  }
}

function reason(stderr: string): string {
  return stderr.replace(/^(fatal|error): /gm, "").trim() || "git failed";
}

/**
 * What git makes of a folder (docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md): null outside any
 * repo; `insideGitDir` inside a `.git` folder or a bare repo; otherwise the work tree's top, the repo's main checkout
 * (a linked worktree's or a subfolder's repo, never a worktree's folder), whether it's a linked worktree, and whether
 * HEAD has a commit. Every path is real.
 *
 * A linked worktree of a bare repo, of a `--separate-git-dir` repo or of a submodule has no `<checkout>/.git` to find
 * its checkout from, and git itself names the common git dir as its main worktree. Then `mainCheckout` is that
 * folder, and `mainIsWorkTree` is false: it's git's own data, not a folder to add.
 */
export type RepoAt =
  | { insideGitDir: true }
  | {
    insideGitDir: false; top: string; mainCheckout: string; mainIsWorkTree: boolean; linked: boolean; hasCommits: boolean;
  };

/** Ask git what `dir`, an existing folder, is part of. */
export async function repoAt(dir: string): Promise<RepoAt | null> {
  // The first call also works inside git's own data, where --show-toplevel fails, so it settles that case.
  const r = await git(dir, ["rev-parse", "--is-inside-git-dir", "--is-bare-repository", "--git-dir", "--git-common-dir"]);
  if (!r.ok) return null;
  const [insideGitDir, bare, gitDirLine, commonDirLine] = r.stdout.split("\n").map((l) => l.trim());
  if (insideGitDir === "true" || bare === "true") return { insideGitDir: true };
  if (!gitDirLine || !commonDirLine) return null;
  // git prints these relative to `dir` (".git", "../.git") or absolute.
  const gitDir = await realpath(resolve(dir, gitDirLine));
  const commonDir = await realpath(resolve(dir, commonDirLine));
  const t = await git(dir, ["rev-parse", "--show-toplevel"]);
  const topLine = t.stdout.trim();
  if (!t.ok || !topLine) return null;
  const top = await realpath(topLine);
  const hasCommits = (await git(dir, ["rev-parse", "-q", "--verify", "HEAD"])).ok;
  const linked = gitDir !== commonDir;
  let main = { mainCheckout: top, mainIsWorkTree: true };
  if (basename(commonDir) === ".git") main = { mainCheckout: dirname(commonDir), mainIsWorkTree: true };
  else if (linked) main = await mainWorktree(dir, commonDir);
  return { insideGitDir: false, top, ...main, linked, hasCommits };
}

/** The first entry of `git worktree list`: the main worktree, or the bare repo or common git dir when there is none. */
async function mainWorktree(dir: string, commonDir: string): Promise<{ mainCheckout: string; mainIsWorkTree: boolean }> {
  const r = await git(dir, ["worktree", "list", "--porcelain"]);
  const first = r.ok ? r.stdout.split("\n\n")[0]!.split("\n") : [];
  const line = first.find((l) => l.startsWith("worktree "));
  if (!line) return { mainCheckout: commonDir, mainIsWorkTree: false };
  const path = await realpath(line.slice("worktree ".length)).catch(() => line.slice("worktree ".length));
  return { mainCheckout: path, mainIsWorkTree: path !== commonDir && !first.includes("bare") };
}

/**
 * Make `dir` a repo on main with one empty commit, in the user's own git identity: `git init -b main` in a folder
 * that isn't a repo, or HEAD pointed at main in a repo top with no commits. A failed commit leaves the folder as it
 * was: the fresh `.git` is removed, or HEAD goes back to its old ref.
 */
export async function initEmptyRepo(dir: string): Promise<void> {
  const repo = await repoAt(dir);
  if (repo && (repo.insideGitDir || repo.hasCommits || repo.top !== (await realpath(dir)))) {
    throw new GitError(`${dir} is already part of a git repo with commits.`);
  }
  const commit = ["commit", "--allow-empty", "-q", "-m", "Initial commit"];
  if (!repo) {
    const init = await git(dir, ["init", "-q", "-b", "main"]);
    if (!init.ok) throw new GitError(reason(init.stderr));
    const c = await git(dir, commit);
    if (!c.ok) {
      await rm(join(dir, ".git"), { recursive: true, force: true });
      throw new GitError(reason(c.stderr));
    }
    return;
  }
  const head = await git(dir, ["symbolic-ref", "HEAD"]);
  const oldRef = head.ok ? head.stdout.trim() : null;
  const point = await git(dir, ["symbolic-ref", "HEAD", "refs/heads/main"]);
  if (!point.ok) throw new GitError(reason(point.stderr));
  const c = await git(dir, commit);
  if (!c.ok) {
    if (oldRef) await git(dir, ["symbolic-ref", "HEAD", oldRef]);
    throw new GitError(reason(c.stderr));
  }
}

/** True if the repo has a local branch with this name. */
export async function hasBranch(root: string, branch: string): Promise<boolean> {
  const r = await git(root, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);
  return r.ok;
}

/** Make sure `.claude/worktrees/` is listed in the repo's exclude file. */
export async function ensureWorktreesExcluded(root: string): Promise<void> {
  const r = await git(root, ["rev-parse", "--git-path", "info/exclude"]);
  if (!r.ok) throw new GitError(reason(r.stderr));
  const p = r.stdout.trim();
  const file = isAbsolute(p) ? p : resolve(root, p);
  let existing = "";
  try {
    existing = await readFile(file, "utf8");
  } catch {
    await mkdir(dirname(file), { recursive: true });
  }
  const has = existing
    .split(/\r?\n/)
    .some((l) => l.trim() === WORKTREES_LINE || l.trim() === "/" + WORKTREES_LINE);
  if (has) return;
  const prefix = existing === "" || existing.endsWith("\n") ? "" : "\n";
  await appendFile(file, `${prefix}${WORKTREES_LINE}\n`);
}

/**
 * `git worktree add <root>/.claude/worktrees/<slug> -b hive/<slug> <base>`, run in `root`. The base is the hive's one
 * base: a fetched `origin/main`, or `main` without a remote (docs/specs/2026-11-27-ship-lane.md).
 */
export async function createCardWorktree(
  root: string,
  slug: string,
  base = "main",
): Promise<{ worktreePath: string; branch: string }> {
  const worktreePath = join(root, ".claude", "worktrees", slug);
  const branch = `hive/${slug}`;
  const r = await git(root, ["worktree", "add", "--no-track", worktreePath, "-b", branch, base]);
  if (!r.ok) throw new GitError(reason(r.stderr));
  return { worktreePath, branch };
}

/**
 * A checkpoint commit of one file on the worktree's branch: `git add -- <path>`, then `git commit -m <message> --
 * <path>`. The add is needed because the file may be new. Returns false when the file has no changes to commit.
 * `noVerify` skips the repo's hooks, as `commitAll`'s checkpoints do: a step's record must not be lost to a hook.
 */
export async function commitFile(
  worktree: string, path: string, message: string, opts?: { noVerify?: boolean },
): Promise<boolean> {
  const add = await git(worktree, ["add", "--", path]);
  if (!add.ok) throw new GitError(reason(add.stderr));
  const staged = await git(worktree, ["diff", "--cached", "--quiet", "--", path]);
  if (staged.ok) return false; // nothing staged for this file
  const verify = opts?.noVerify ? ["--no-verify"] : [];
  const commit = await git(worktree, ["commit", "-q", ...verify, "-m", message, "--", `:(literal)${path}`]);
  if (!commit.ok) throw new GitError(reason(commit.stderr || commit.stdout));
  return true;
}

/**
 * Takes a path out of git and leaves its files where they are, so a `.gitignore` can then keep them out: git goes on
 * tracking what's in the index whatever `.gitignore` says. What a refused `commitFile` left staged is unstaged. What an
 * earlier commit on the branch holds is removed in a commit of its own, past the repo's hooks as `commitAll`'s
 * checkpoints are; everything is unstaged before that, so nothing else goes into it.
 */
export async function untrack(worktree: string, path: string, message: string): Promise<void> {
  const run = async (args: string[]) => {
    const r = await git(worktree, args);
    if (!r.ok) throw new GitError(reason(r.stderr || r.stdout));
    return r.stdout;
  };
  await run(["reset", "-q", "--", path]);
  if ((await run(["ls-files", "--", path])).trim() === "") return;
  await run(["reset", "-q"]);
  await run(["rm", "-r", "--cached", "-q", "--", path]);
  await run(["commit", "-q", "--no-verify", "-m", message]);
}

/** A file's text at a commit: `git show <commit>:<path>`, `path` relative to the repo's root. */
export async function fileAt(root: string, commit: string, path: string): Promise<string> {
  const show = await git(root, ["show", `${commit}:${path}`]);
  if (!show.ok) throw new GitError(reason(show.stderr));
  return show.stdout;
}

/**
 * A file as the branch had it at `before`: the last commit on `branch` that touched `path` and was committed at or
 * before that time, with its time and the file's text at it (docs/specs/2026-12-01-a-card-s-lane-history-with-times.md,
 * The spec of a Spec visit). Null when no commit that old touches the path. `before` is an ISO time; git's bound
 * includes a commit made in the same second. Throws GitError when git fails, as for a missing branch.
 */
export async function fileBefore(
  root: string,
  branch: string,
  path: string,
  before: string,
): Promise<{ commit: string; at: string; text: string } | null> {
  const log = await git(root, ["log", "-1", "--format=%H%x09%cI", `--before=${before}`, branch, "--", path]);
  if (!log.ok) throw new GitError(reason(log.stderr));
  const line = log.stdout.trim();
  if (!line) return null;
  const [commit, at] = line.split("\t") as [string, string];
  return { commit, at, text: await fileAt(root, commit, path) };
}

/**
 * The subjects of the last `count` commits on the local `main`, newest first, for Next's ranker
 * (docs/changelog/2026-12-12-up-next.md). Local, never fetched, so a ranking makes no network call. Empty when the repo
 * has no `main` or no commit.
 */
export async function recentSubjects(root: string, count: number): Promise<string[]> {
  const log = await git(root, ["log", `-${count}`, "--format=%s", "main", "--"]);
  if (!log.ok) return [];
  return log.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

/** The commit the worktree's branch is at: `git rev-parse HEAD`. */
export async function headCommit(worktree: string): Promise<string> {
  const head = await git(worktree, ["rev-parse", "HEAD"]);
  if (!head.ok) throw new GitError(reason(head.stderr));
  return head.stdout.trim();
}

/**
 * The object a revision names, such as `HEAD:<path>` (a file's blob) or `HEAD^{tree}` (the branch's tree): `git rev-parse
 * --verify -q`. Null when it names nothing, such as a file not in the commit. A step's run keeps it as its `base`, and
 * loses its run when it changes (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Per-step facts).
 */
export async function objectAt(worktree: string, rev: string): Promise<string | null> {
  const r = await git(worktree, ["rev-parse", "--verify", "-q", rev]);
  return r.ok ? r.stdout.trim() || null : null;
}

/**
 * One file's changes since a commit, as it is on disk now: `git diff <commit> -- <path>`. An amendment's spec diff
 * (docs/specs/2026-11-28-try-it-send-back.md); empty when the file hasn't changed.
 */
export async function diffFile(worktree: string, commit: string, path: string): Promise<string> {
  const diff = await git(worktree, ["diff", commit, "--", path]);
  if (!diff.ok) throw new GitError(reason(diff.stderr));
  return diff.stdout;
}

/**
 * The tracked files that differ between a commit and the worktree as it is on disk, committed or not, leaving out one
 * path: `git diff --name-only -z --no-relative <commit>`, whose names start at the repo's top. An amendment with nothing
 * to build goes straight back to Try it only while this is empty
 * (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, An amendment with nothing to build).
 */
export async function changedSince(worktree: string, commit: string, except: string): Promise<string[]> {
  const r = await git(worktree, ["diff", "--name-only", "--no-relative", "-z", commit, "--"]);
  if (!r.ok) throw new GitError(reason(r.stderr));
  return r.stdout.split("\0").filter((path) => path !== "" && path !== except);
}

/**
 * The files changed by hand on the branch since a commit: those of its own commits, and in a merge only those that differ
 * from what git merges by itself, so a resolved conflict counts and what main brought in doesn't
 * (`git log --first-parent --remerge-diff`, git 2.35). Null when that can't be told: the commit isn't behind the branch any
 * more, such as after a rebase, the worktree has something else checked out than `branch`, or a merge brought in commits that aren't on `base`, which a merge's own diff doesn't show
 * (docs/changelog/2026-12-23-a-docs-conflict-skips-check.md).
 */
export async function changedByHand(worktree: string, commit: string, base: string, branch: string): Promise<string[] | null> {
  // The branch is what lands, so it is what's read, and work left on another commit isn't passed over.
  const head = `refs/heads/${branch}`;
  if ((await git(worktree, ["symbolic-ref", "-q", "HEAD"])).stdout.trim() !== head) return null;
  if (!(await git(worktree, ["merge-base", "--is-ancestor", commit, head])).ok) return null;
  const merges = await git(worktree, ["log", "--first-parent", "--merges", "--format=%P", `${commit}..${head}`, "--"]);
  if (!merges.ok) throw new GitError(reason(merges.stderr));
  for (const line of merges.stdout.split("\n").filter(Boolean)) {
    for (const parent of line.trim().split(" ").slice(1)) {
      if (!(await git(worktree, ["merge-base", "--is-ancestor", parent, base])).ok) return null;
    }
  }
  const r = await git(worktree, [
    "log", "--first-parent", "--remerge-diff", "--no-renames", "--name-only", "--format=", "-z", `${commit}..${head}`, "--",
  ]);
  if (!r.ok) throw new GitError(reason(r.stderr));
  return [...new Set(r.stdout.split(/[\0\n]/).filter(Boolean))];
}

/** What bringing in main did (docs/specs/2026-11-26-build-lane-developer.md, Starting the developer). */
export type MergeResult =
  | { kind: "clean"; commits: number }
  | { kind: "conflict"; files: string[] }
  | { kind: "failed"; reason: string };

/** True while a merge in the worktree is unfinished: MERGE_HEAD exists. */
export async function mergeInProgress(worktree: string): Promise<boolean> {
  return (await git(worktree, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])).ok;
}

async function conflictedFiles(worktree: string): Promise<string[]> {
  const r = await git(worktree, ["diff", "--name-only", "--diff-filter=U"]);
  return r.stdout.split("\n").filter(Boolean);
}

/**
 * Bring the base (a fetched `origin/main`, or local `main` without a remote) into the worktree's branch with
 * `git merge --no-edit --no-verify <base>`. A merge left unfinished earlier is reported as a conflict without starting
 * a new one. `--no-verify`, because a project's hook mustn't stop a lane's own bookkeeping; Ship runs the project's
 * checks on what lands.
 */
export async function mergeMain(worktree: string, base = "main"): Promise<MergeResult> {
  if (await mergeInProgress(worktree)) return { kind: "conflict", files: await conflictedFiles(worktree) };
  const count = await git(worktree, ["rev-list", "--count", `HEAD..${base}`]);
  if (!count.ok) return { kind: "failed", reason: reason(count.stderr) };
  const commits = Number(count.stdout.trim()) || 0;
  if (commits === 0) return { kind: "clean", commits: 0 };
  const merge = await git(worktree, ["merge", "--no-edit", "--no-verify", base]);
  if (merge.ok) return { kind: "clean", commits };
  if (await mergeInProgress(worktree)) return { kind: "conflict", files: await conflictedFiles(worktree) };
  return { kind: "failed", reason: reason(merge.stderr || merge.stdout) };
}

/** `git merge --abort`: back to the branch as it was before the unfinished merge. */
export async function abortMerge(worktree: string): Promise<void> {
  const r = await git(worktree, ["merge", "--abort"]);
  if (!r.ok) throw new GitError(reason(r.stderr));
}

/**
 * A lane-exit checkpoint: commit everything left in the worktree (`git add -A`, so .gitignore applies) with
 * `--no-verify`, since a checkpoint is never what lands on main. Returns false when there's nothing to commit.
 * `local` is what setup copied from your checkout, such as `.env`: a new file there is left out, whatever .gitignore
 * says by now, so a card that changed .gitignore never commits it.
 */
export async function commitAll(worktree: string, message: string, local: readonly string[] = []): Promise<boolean> {
  const add = await git(worktree, ["add", "-A"]);
  if (!add.ok) throw new GitError(reason(add.stderr));
  if (local.length > 0) {
    const names = local.map((path) => path.replace(/\/+$/, ""));
    const added = await git(worktree, ["diff", "--cached", "--name-only", "--no-renames", "--diff-filter=A", "-z", "--", ...names]);
    if (!added.ok) throw new GitError(reason(added.stderr));
    const files = added.stdout.split("\0").filter(Boolean);
    // In parts, so a copied folder's many files don't pass the command line's limit.
    for (let i = 0; i < files.length; i += 100) {
      const out = await git(worktree, ["reset", "-q", "--", ...files.slice(i, i + 100)]);
      if (!out.ok) throw new GitError(reason(out.stderr || out.stdout));
    }
  }
  if ((await git(worktree, ["diff", "--cached", "--quiet"])).ok) return false;
  const commit = await git(worktree, ["commit", "-q", "--no-verify", "-m", message]);
  if (!commit.ok) throw new GitError(reason(commit.stderr || commit.stdout));
  return true;
}

/**
 * The files changed on the worktree's branch against main (`git diff --numstat <base>...HEAD`). `base` is the base Build
 * brought in: with a remote, a local main left behind would list what others landed as the card's own. `-z` keeps paths
 * unquoted, and `--no-renames` lists a rename as a delete and an add rather than as `old => new`.
 */
export async function changedFiles(
  worktree: string, base = "main", head = "HEAD",
): Promise<{ path: string; added: number | null; removed: number | null }[]> {
  const r = await git(worktree, ["diff", "--numstat", "-z", "--no-renames", `${base}...${head}`, "--"]);
  if (!r.ok) throw new GitError(reason(r.stderr));
  return r.stdout
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const [added, removed, ...path] = line.split("\t");
      const n = (v: string | undefined) => (v === undefined || v === "-" ? null : Number(v));
      return { path: path.join("\t"), added: n(added), removed: n(removed) };
    });
}

/**
 * Deleting, parking or dropping a card, and a landed card's last owed step (docs/specs/2026-11-27-delete-a-card.md):
 * the one removal that leaves no folder (docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md).
 */
export async function removeWorktree(root: string, worktree: string): Promise<void> {
  await removeWorktreeFolder(root, worktree);
}

/** Forgets worktrees whose folder is already gone, so their branch can be deleted. */
export async function pruneWorktrees(root: string): Promise<void> {
  const r = await git(root, ["worktree", "prune"]);
  if (!r.ok) throw new GitError(reason(r.stderr));
}

/** `git branch -D`: the card's branch goes, whatever it holds. */
export async function deleteBranch(root: string, branch: string): Promise<void> {
  const r = await git(root, ["branch", "-D", branch]);
  if (!r.ok) throw new GitError(reason(r.stderr));
}

/** The worktree's data folder, where setup points the app's data and the seeder makes its test data. */
export const DATA_FOLDER = ".hive-data";

/**
 * Makes `<worktree>/.hive-data/` with a `.gitignore` of `*`, so the folder is git-ignored in any project without touching
 * a tracked file or `.git/info/exclude`. Anything already there is kept, the `.gitignore` included. Returns the folder's
 * absolute path.
 */
export async function ensureDataFolder(worktree: string): Promise<string> {
  const folder = join(worktree, DATA_FOLDER);
  await mkdir(folder, { recursive: true });
  try {
    await writeFile(join(folder, ".gitignore"), "*\n", { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  return folder;
}

/** The lockfiles a setup installs from, by name, in any folder. */
const LOCKFILES = [
  "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb", "Cargo.lock", "go.sum",
  "poetry.lock", "uv.lock", "Pipfile.lock", "Gemfile.lock", "composer.lock", "packages.lock.json", "gradle.lockfile",
  "pubspec.lock",
];

/**
 * A fingerprint of what a setup goes by: every CLAUDE.md and lockfile git tracks in the worktree, by path and staged
 * content; null when git can't list them. Taken as a setup starts and again before a landing's tests, to tell whether
 * the setup is out of date (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md). Git keeps only a symlink's
 * target path, so a CLAUDE.md that links to another file, such as AGENTS.md, adds what it reads as.
 */
export async function setupInputs(worktree: string): Promise<string | null> {
  // No "--": these are patterns, and gitEnv() makes every path after one a plain name.
  const r = await git(worktree, ["ls-files", "-s", "-z", ...["CLAUDE.md", ...LOCKFILES].map((name) => `:(glob)**/${name}`)]);
  if (!r.ok) return null;
  const hash = createHash("sha256").update(r.stdout);
  for (const entry of r.stdout.split("\0").filter((e) => e.startsWith("120000 "))) {
    hash.update(await linkedFile(worktree, entry.slice(entry.indexOf("\t") + 1)));
  }
  return hash.digest("hex");
}

/** What a tracked symlink reads as; empty for a dead link, and for one that leads out of the worktree or to no plain file. */
async function linkedFile(worktree: string, path: string): Promise<Buffer | string> {
  try {
    const target = await realpath(join(worktree, path));
    const inside = relative(await realpath(worktree), target);
    if (inside.startsWith("..") || isAbsolute(inside)) return "";
    const info = await stat(target);
    return info.isFile() && info.size <= 1_000_000 ? await readFile(target) : "";
  } catch {
    return "";
  }
}

/** A folder- and branch-safe slug from the title plus the first 6 chars of the id. */
export function cardSlug(title: string, id: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  const idPart = id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6);
  return base ? `${base}-${idPart}` : `card-${idPart}`;
}

/** A path git lists. A folder's `path` ends in "/": a submodule (gitlink) or a nested repo git won't enter. */
export interface ListedPath {
  path: string;
  folder: boolean;
}

/** Parse `-z` output of `--format=<kind>%x09%(path)`; `folderKind` is the kind that marks a folder. */
function parseKinds(stdout: string, folderKind: string): ListedPath[] {
  const out: ListedPath[] = [];
  for (const entry of stdout.split("\0")) {
    const tab = entry.indexOf("\t");
    if (tab < 0) continue;
    const path = entry.slice(tab + 1);
    if (!path) continue;
    out.push(entry.slice(0, tab) === folderKind ? { path: `${path}/`, folder: true } : { path, folder: false });
  }
  return out;
}

/**
 * The files git doesn't ignore in `dir`: what `git ls-files -z --cached --others --exclude-standard --deduplicate`
 * lists, as two runs started together, since git refuses `--format` with `--others` and `--deduplicate`, and only
 * the mode (160000) shows a gitlink. A folder's path ends in "/". Never throws: a missing folder or a failing git
 * answers [] (docs/changelog/2026-12-23-file-list-with-at.md).
 */
export async function listFiles(dir: string): Promise<ListedPath[]> {
  try {
    const [tracked, others] = await Promise.all([
      git(dir, ["-c", "core.quotepath=off", "ls-files", "-z", "--cached", "--format=%(objectmode)%x09%(path)"]),
      git(dir, ["-c", "core.quotepath=off", "ls-files", "-z", "--others", "--exclude-standard"]),
    ]);
    if (!tracked.ok || !others.ok) return [];
    const seen = new Map<string, ListedPath>();
    for (const item of parseKinds(tracked.stdout, "160000")) seen.set(item.path, item);
    for (const path of others.stdout.split("\0")) {
      if (path && !seen.has(path)) seen.set(path, { path, folder: path.endsWith("/") });
    }
    return [...seen.values()];
  } catch {
    return [];
  }
}

/** Every file committed at `ref` in the repo at `root`, a submodule as a folder. Never throws; [] on any failure. */
export async function listTreeFiles(root: string, ref: string): Promise<ListedPath[]> {
  try {
    const r = await git(root, ["-c", "core.quotepath=off", "ls-tree", "-r", "-z", "--format=%(objecttype)%x09%(path)", ref]);
    return r.ok ? parseKinds(r.stdout, "commit") : [];
  } catch {
    return [];
  }
}

export * from "./instructions";
export * from "./localFiles";
export * from "./ship";
export * from "./rulebook";
export * from "./record";
export * from "./worktreeRemoval";
