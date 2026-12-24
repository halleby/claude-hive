// A done step's line, recorded in the repo (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md): before
// the landing a checkpoint commit on the card's branch, after it one more commit on main, made the way the rulebook's
// Save makes its commit. The line's text and where it goes in the file come from `spec/record.ts`.
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { hasRecordLine, withRecordLine } from "../spec/record";
import { gitEnv } from "./env";
import { GitError, commitFile, needFolder, objectAt } from "./index";
import { blobAt, commitFileOnBase, readBlob, refCommit } from "./rulebook";
import { hasOrigin, mainBase, mainCheckout, moveLocalMain, pushMain } from "./ship";

const run = promisify(execFile);

async function git(cwd: string, args: string[]): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  needFolder(cwd);
  try {
    const { stdout, stderr } = await run("git", args, { cwd, env: gitEnv(args), maxBuffer: 16 * 1024 * 1024 });
    return { ok: true, stdout, stderr };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string };
    return { ok: false, stdout: e.stdout ?? "", stderr: (e.stderr || e.message).trim() };
  }
}

const reason = (stderr: string) => stderr.replace(/^(fatal|error|hint): /gm, "").trim() || "git failed";

/** The line went in with a new commit, or was there already. */
export type BranchRecord =
  | { kind: "there" }
  | {
    kind: "recorded";
    commit: string;
    /** The branch's tree before and after the commit, so a step's run based on the old one can follow. */
    tree: { before: string | null; after: string | null };
    /** The recorded file's blob before (null for a new file) and after. */
    blob: { before: string | null; after: string | null };
  };

export type MainRecord =
  | { kind: "there" }
  /** `checkout` is "updated", or why your checkout's main wasn't moved. */
  | { kind: "recorded"; commit: string; checkout: string };

const DIRTY_NO_REMOTE =
  "Your checkout has main checked out with uncommitted changes, and without a remote main can only move there. " +
  "Commit or stash them, then press Retry.";
const ATTEMPTS = 3;

async function readWorking(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * The line as one checkpoint commit on the card's branch, of that one file, past the repo's hooks. Refuses a file with
 * uncommitted changes, since the hive never overwrites your edits. `there` when HEAD's copy already holds the line. A
 * commit that fails puts the file back as HEAD has it, or removes a file the hive made, and throws.
 */
export async function recordOnBranch(
  worktree: string, path: string, line: string, title: string, message: string,
): Promise<BranchRecord> {
  const status = await git(worktree, ["status", "--porcelain", "--", path]);
  if (!status.ok) throw new GitError(reason(status.stderr));
  if (status.stdout.trim() !== "") {
    throw new GitError(`${path} has uncommitted changes in the card's worktree. Commit or discard them, then press Retry.`);
  }
  const file = join(worktree, path);
  const treeBefore = await objectAt(worktree, "HEAD^{tree}");
  const blobBefore = await objectAt(worktree, `HEAD:${path}`);
  if (blobBefore && hasRecordLine(await readBlob(worktree, blobBefore), line)) return { kind: "there" };
  const text = await readWorking(file);
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, withRecordLine(text, line, title));
    if (!(await commitFile(worktree, path, message, { noVerify: true }))) {
      throw new GitError(`${path} didn't change, so there was nothing to commit.`);
    }
  } catch (error) {
    // The file had no uncommitted changes, so its text as read is HEAD's. Unstaging may fail on the same lock the
    // commit did; then nothing was staged.
    await git(worktree, ["reset", "-q", "--", path]);
    if (text === null) await rm(file, { force: true });
    else await writeFile(file, text);
    throw error;
  }
  const commit = await objectAt(worktree, "HEAD");
  if (!commit) throw new GitError("The card's branch has no HEAD after the record's commit.");
  return {
    kind: "recorded",
    commit,
    tree: { before: treeBefore, after: await objectAt(worktree, "HEAD^{tree}") },
    blob: { before: blobBefore, after: await objectAt(worktree, `HEAD:${path}`) },
  };
}

/**
 * The line as one more commit on main, after the landing: built on a fresh base in a throwaway index, as the rulebook's
 * Save builds its commit, then pushed to origin, or moved onto local main without a remote. Up to three tries while main
 * moves; `there` when the base already holds the line. Takes no landing lock: a non-forced push, or a move of main from
 * a known old value, refuses a main that moved. Throws git's reason.
 */
export async function recordOnMain(
  root: string, path: string, line: string, title: string, message: string,
): Promise<MainRecord> {
  const origin = await hasOrigin(root);
  if (!origin && (await mainCheckout(root))?.dirty) throw new GitError(DIRTY_NO_REMOTE);
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const base = await mainBase(root);
    if (origin && base.fetchFailed) throw new GitError(`Couldn't fetch origin: ${base.fetchFailed}`);
    const blob = await blobAt(root, base.ref, path);
    const text = blob ? await readBlob(root, blob) : null;
    if (hasRecordLine(text, line)) return { kind: "there" };
    const made = await commitFileOnBase(root, base.ref, path, withRecordLine(text, line, title), message);
    if (made.kind === "same") return { kind: "there" };
    if (origin) {
      const push = await pushMain(root, made.commit);
      if (push.kind === "moved") continue;
      if (push.kind === "failed") throw new GitError(push.reason);
      const moved = await moveLocalMain(root, made.commit);
      return { kind: "recorded", commit: made.commit, checkout: moved.replace("the landed one", "the recorded one") };
    }
    if ((await refCommit(root, "refs/heads/main")) !== made.base) continue;
    const moved = await moveLocalMain(root, made.commit);
    if (moved !== "updated") throw new GitError(`Main wasn't moved: ${moved}`);
    return { kind: "recorded", commit: made.commit, checkout: "updated" };
  }
  throw new GitError(`Main kept moving: the ${origin ? "push" : "move"} was refused ${ATTEMPTS} times.`);
}
