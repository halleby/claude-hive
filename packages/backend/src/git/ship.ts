// Ship's git: one base for the whole hive (a fetched origin/main, or local main without a remote), a squash made without
// touching any working file, main moved forward only, and your checkout touched only when that's safe
// (docs/specs/2026-11-27-ship-lane.md).
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gitEnv } from "./env";
import { needFolder } from "./index";
import { removeWorktreeFolder } from "./worktreeRemoval";

const run = promisify(execFile);

interface GitResult {
  ok: boolean;
  code: number;
  stdout: string;
  stderr: string;
}

async function git(cwd: string, args: string[], timeoutMs = 0): Promise<GitResult> {
  needFolder(cwd);
  try {
    const { stdout, stderr } = await run("git", args, { cwd, env: gitEnv(args), maxBuffer: 16 * 1024 * 1024, timeout: timeoutMs });
    return { ok: true, code: 0, stdout, stderr };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string; code?: number | string };
    return {
      ok: false, code: typeof e.code === "number" ? e.code : -1, stdout: e.stdout ?? "",
      stderr: (e.stderr || e.message).trim(),
    };
  }
}

const reason = (stderr: string) => stderr.replace(/^(fatal|error|hint): /gm, "").trim() || "git failed";

/** The base the hive works from, and why a fetch failed if it did. */
export interface MainBase {
  ref: "origin/main" | "main";
  /** The fetch of origin failed: the base is the last fetched origin/main (or main, if there never was one). */
  fetchFailed?: string;
}

export async function hasOrigin(root: string): Promise<boolean> {
  return (await git(root, ["remote", "get-url", "origin"])).ok;
}

/**
 * With an `origin`, a freshly fetched `origin/main`; without one, local `main`. A failed fetch falls back to the last
 * fetched `origin/main`, and says why (docs/specs/2026-11-27-ship-lane.md, Key decisions: one base). `origin` is the
 * caller's own `hasOrigin` answer, when it has one, so git isn't asked again
 * (docs/specs/2026-12-20-backend-tests-under-many-suites.md).
 */
export async function mainBase(root: string, origin?: boolean): Promise<MainBase> {
  if (!(origin ?? (await hasOrigin(root)))) return { ref: "main" };
  const fetch = await git(root, ["fetch", "-q", "origin", "main"], 60_000);
  const known = (await git(root, ["rev-parse", "-q", "--verify", "refs/remotes/origin/main"])).ok;
  if (fetch.ok && known) return { ref: "origin/main" };
  const why = fetch.ok ? "origin has no main" : reason(fetch.stderr);
  return known ? { ref: "origin/main", fetchFailed: why } : { ref: "main", fetchFailed: why };
}

/**
 * The base as last known, without fetching: `origin/main` when there's an `origin` and it has been fetched, `main`
 * otherwise. Only for a count that's a warning, such as a project removal's unlanded cards, never for landing.
 */
export async function knownBase(root: string): Promise<"origin/main" | "main"> {
  if (!(await hasOrigin(root))) return "main";
  const known = (await git(root, ["rev-parse", "-q", "--verify", "refs/remotes/origin/main"])).ok;
  return known ? "origin/main" : "main";
}

/**
 * A ref's commit and that commit's tree, from one `git log`. `--no-show-signature` keeps a `log.showSignature` setting
 * from writing lines before them. Throws git's reason when the ref isn't a commit.
 */
export async function commitAndTree(root: string, ref: string): Promise<[commit: string, tree: string]> {
  const r = await git(root, ["log", "-1", "--no-show-signature", "--format=%H%x00%T", ref, "--"]);
  const [commit, tree] = r.stdout.trim().split("\0");
  if (!r.ok || !commit || !tree) throw new Error(r.ok ? `${ref} isn't a known commit` : reason(r.stderr));
  return [commit, tree];
}

/** What the card's branch squashed onto the base gives. */
export type SquashResult =
  | { kind: "tree"; tree: string; base: string }
  | { kind: "same"; base: string }
  | { kind: "conflict"; files: string[] };

/**
 * The card's branch merged onto the base as a tree, with `git merge-tree --write-tree`: nothing in any working folder
 * changes, and a conflict is found before anything does. `same` means the branch adds nothing to the base.
 */
export async function squashTree(root: string, baseRef: string, branch: string): Promise<SquashResult> {
  const [baseCommit, baseTree] = await commitAndTree(root, baseRef);
  const merged = await git(root, ["merge-tree", "--write-tree", "--name-only", baseCommit, branch]);
  if (merged.code === 1) {
    // The tree, then the conflicted files, then a blank line and git's messages.
    const lines = merged.stdout.split("\n");
    const end = lines.indexOf("", 1);
    const files = lines.slice(1, end === -1 ? undefined : end).filter(Boolean);
    return { kind: "conflict", files: [...new Set(files)] };
  }
  if (!merged.ok) throw new Error(reason(merged.stderr));
  const tree = merged.stdout.split("\n")[0]!.trim();
  return tree === baseTree ? { kind: "same", base: baseCommit } : { kind: "tree", tree, base: baseCommit };
}

/** The one commit: the tree on top of the base, with the message. `commit-tree` runs no hooks. */
export async function commitTree(root: string, tree: string, parent: string, message: string): Promise<string> {
  const r = await git(root, ["commit-tree", tree, "-p", parent, "-m", message]);
  if (!r.ok) throw new Error(reason(r.stderr));
  return r.stdout.trim();
}

/** The changed files between the base and the tree, for the commit message session. */
export async function diffStat(root: string, base: string, tree: string): Promise<string> {
  return (await git(root, ["diff", "--stat", base, tree])).stdout.trim();
}

/** The last commit messages on the base, for the repo's style. */
export async function recentMessages(root: string, baseRef: string, count = 15): Promise<string[]> {
  const r = await git(root, ["log", `-${count}`, "--format=%B%x00", baseRef]);
  return r.stdout.split("\0").map((m) => m.trim()).filter(Boolean);
}

export type PushResult = { kind: "pushed" } | { kind: "moved" } | { kind: "failed"; reason: string };

/**
 * `git push origin <commit>:refs/heads/main`, never forced. `moved` is a refusal because main moved on; anything else
 * (offline, auth, a protected branch, your pre-push hook, which runs) is `failed` with git's reason.
 */
export async function pushMain(root: string, commit: string): Promise<PushResult> {
  const r = await git(root, ["push", "origin", `${commit}:refs/heads/main`], 120_000);
  if (r.ok) return { kind: "pushed" };
  if (/non-fast-forward|fetch first|\[rejected\].*\(fetch first\)|stale info/i.test(r.stderr)) return { kind: "moved" };
  return { kind: "failed", reason: reason(r.stderr) };
}

/** Commits on local main that origin/main lacks; 0 without an origin. `origin` is the caller's `hasOrigin` answer. */
export async function unpushedCount(root: string, origin?: boolean): Promise<number> {
  if (!(origin ?? (await hasOrigin(root)))) return 0;
  const r = await git(root, ["rev-list", "--count", "origin/main..main"]);
  return r.ok ? Number(r.stdout.trim()) || 0 : 0;
}

/** The folder that has main checked out, and its `HEAD` there (main's commit), from `git worktree list`. */
async function mainWorktree(root: string): Promise<{ path: string; head: string } | null> {
  const list = await git(root, ["worktree", "list", "--porcelain"]);
  for (const block of list.stdout.split("\n\n")) {
    const lines = block.split("\n");
    if (lines.includes("branch refs/heads/main")) {
      const path = lines.find((l) => l.startsWith("worktree "))?.slice("worktree ".length);
      if (!path) return null;
      return { path, head: lines.find((l) => l.startsWith("HEAD "))?.slice("HEAD ".length) ?? "" };
    }
  }
  return null;
}

async function isDirty(path: string): Promise<boolean> {
  const status = await git(path, ["status", "--porcelain", "--untracked-files=no"]);
  return status.stdout.trim() !== "";
}

/** Where main is checked out (a checkout or worktree folder), and whether it has uncommitted tracked changes. */
export async function mainCheckout(root: string): Promise<{ path: string; dirty: boolean } | null> {
  const where = await mainWorktree(root);
  return where ? { path: where.path, dirty: await isDirty(where.path) } : null;
}

/** The commits on `to` that `from` doesn't have, newest first: what main got since a landing squashed onto it. */
export async function commitsSince(root: string, from: string, to: string): Promise<string[]> {
  const r = await git(root, ["rev-list", `${from}..${to}`]);
  if (!r.ok) throw new Error(reason(r.stderr));
  return r.stdout.split("\n").filter(Boolean);
}

/** Whether a commit is already on the base ref (`merge-base --is-ancestor`). */
export async function isOn(root: string, commit: string, ref: string): Promise<boolean> {
  return (await git(root, ["merge-base", "--is-ancestor", commit, ref])).ok;
}

/**
 * Moves your local main forward to the commit, only as a fast-forward: by compare-and-swap when main isn't checked
 * out anywhere, or with `git merge --ff-only` in a clean checkout. Returns "updated", or why not.
 */
export async function moveLocalMain(root: string, commit: string): Promise<string> {
  // Where main is checked out, the worktree list's HEAD line is main's commit, so no `rev-parse` runs for it.
  const where = await mainWorktree(root);
  const current = where ? where.head : (await git(root, ["rev-parse", "refs/heads/main"])).stdout.trim();
  if (current === commit) return "updated";
  if (current && !(await isOn(root, current, commit))) {
    return "it has commits that aren't in the landed one, so it can't be moved forward";
  }
  if (!where) {
    const r = await git(root, ["update-ref", "refs/heads/main", commit, current]);
    return r.ok ? "updated" : reason(r.stderr);
  }
  if (await isDirty(where.path)) return "it has main checked out with uncommitted changes";
  const r = await git(where.path, ["merge", "--ff-only", "-q", commit]);
  return r.ok ? "updated" : reason(r.stderr);
}

/**
 * Uncommitted work in a worktree: tracked changes and untracked files that aren't git-ignored. Throws when git can't say,
 * since an empty answer would let a landing go on and remove the worktree with the work in it.
 */
export async function worktreeStatus(worktree: string): Promise<string[]> {
  const r = await git(worktree, ["status", "--porcelain"]);
  if (!r.ok) throw new Error(`git couldn't read the worktree's status: ${reason(r.stderr)}`);
  return r.stdout.split("\n").filter(Boolean);
}

/**
 * Discard Them and land: staged changes unstaged first (so a staged new file is untracked and goes too), tracked
 * changes reverted, untracked files removed; git-ignored files such as .env stay.
 */
export async function discardChanges(worktree: string): Promise<void> {
  for (const args of [["reset", "-q"], ["checkout", "--", "."], ["clean", "-fdq"]]) {
    const r = await git(worktree, args);
    if (!r.ok) throw new Error(reason(r.stderr));
  }
}

/**
 * Puts the worktree back on `branch` at `commit`, for a session that may have committed or switched there. True when it
 * had moved. What it left uncommitted in tracked files goes too.
 */
export async function restoreBranch(worktree: string, branch: string, commit: string): Promise<boolean> {
  const head = await git(worktree, ["rev-parse", "HEAD"]);
  const on = await git(worktree, ["symbolic-ref", "--short", "-q", "HEAD"]);
  if (head.stdout.trim() === commit && on.stdout.trim() === branch) return false;
  const r = await git(worktree, ["checkout", "-q", "-f", "-B", branch, commit]);
  if (!r.ok) throw new Error(reason(r.stderr));
  return true;
}

/** Switch the worktree to a commit (detached) or back to its branch. */
export async function switchWorktree(worktree: string, target: { commit: string } | { branch: string }): Promise<void> {
  const args = "commit" in target ? ["checkout", "-q", "--detach", target.commit] : ["checkout", "-q", target.branch];
  const r = await git(worktree, args);
  if (!r.ok) throw new Error(reason(r.stderr));
}

/**
 * Puts the worktree back on its branch after a landing ran the tests on the squash, however that landing ended. A commit
 * made while it's detached is on no branch, and the next landing would squash the branch without it
 * (docs/changelog/2026-12-23-a-failed-landing-never-loses-later-work.md). What the tests left stays when git can carry it
 * over, and goes when it stands in the way: the worktree was clean before they ran. Throws, and touches nothing, when the
 * worktree holds commits past the squash. `squash` is the landing's commit, when known; the hive also knows its own
 * squash by the `Hive-Card:` line.
 */
export async function putOnBranch(worktree: string, branch: string, squash: string | null = null): Promise<void> {
  const on = await git(worktree, ["symbolic-ref", "-q", "--short", "HEAD"]);
  if (on.ok) {
    if (on.stdout.trim() === branch) return;
    throw new Error(`the worktree is on the branch ${on.stdout.trim()}, not on ${branch}`);
  }
  const head = await git(worktree, ["log", "-1", "--no-show-signature", "--format=%H%n%B"]);
  if (!head.ok) throw new Error(reason(head.stderr));
  const [commit = "", ...message] = head.stdout.split("\n");
  const onBranch = (await git(worktree, ["merge-base", "--is-ancestor", commit, branch])).ok;
  if (commit !== squash && !onBranch && !message.some((line) => line.startsWith("Hive-Card: "))) {
    throw new Error(`the worktree holds the commit ${commit.slice(0, 7)}, which isn't on ${branch}. ` +
      `Bring its work onto ${branch} by hand, in ${worktree}`);
  }
  if ((await git(worktree, ["checkout", "-q", branch])).ok) return;
  await discardChanges(worktree);
  await switchWorktree(worktree, { branch });
}

/**
 * After landing: the card's worktree and branch go. The branch delete runs even when the folder stays; when both fail,
 * the error gives both reasons (docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md).
 */
export async function removeCardWorktree(root: string, worktree: string, branch: string): Promise<void> {
  let removal: Error | null = null;
  try {
    await removeWorktreeFolder(root, worktree);
  } catch (error) {
    removal = error as Error;
  }
  const del = await git(root, ["branch", "-D", branch]);
  const end = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);
  if (removal && !del.ok) throw new Error(`The worktree: ${end(removal.message)} The branch: ${end(reason(del.stderr))}`);
  if (removal) throw removal;
  if (!del.ok) throw new Error(reason(del.stderr));
}
