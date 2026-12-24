// The restart's git, in the hive's own checkout (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
// What's running, and what's new): what's new on origin/main against the commit the hive runs, what refuses an update,
// the fast-forward and its undo, and whether package-lock.json changed against what's installed.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { RestartCommit } from "@hive/shared";
import { gitEnv } from "../git/env";

const run = promisify(execFile);

interface GitResult {
  ok: boolean;
  code: number;
  stdout: string;
  stderr: string;
}

async function git(cwd: string, args: string[], timeoutMs = 0): Promise<GitResult> {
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

/** How many new commits are listed by name; the rest are only counted. */
export const LISTED_COMMITS = 20;

/** The checkout the folder is in, by its top folder; null outside a git work tree. */
export async function ownCheckout(from: string): Promise<string | null> {
  const r = await git(from, ["rev-parse", "--show-toplevel"]);
  return r.ok ? r.stdout.trim() || null : null;
}

/** The commit `ref` names, full sha; null when it names none. */
export async function commitOf(root: string, ref: string): Promise<string | null> {
  const r = await git(root, ["rev-parse", "-q", "--verify", `${ref}^{commit}`]);
  return r.ok ? r.stdout.trim() : null;
}

export async function hasOrigin(root: string): Promise<boolean> {
  return (await git(root, ["remote", "get-url", "origin"])).ok;
}

/** The branch the checkout is on; null when HEAD is detached. */
export async function currentBranch(root: string): Promise<string | null> {
  const r = await git(root, ["symbolic-ref", "--short", "-q", "HEAD"]);
  return r.ok ? r.stdout.trim() || null : null;
}

/** `git fetch -q origin main`, as Ship's base fetches it, within a minute. */
export async function fetchMain(root: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const r = await git(root, ["fetch", "-q", "origin", "main"], 60_000);
  return r.ok ? { ok: true } : { ok: false, reason: reason(r.stderr) };
}

/** The commits in `from..to`, newest first: the newest LISTED_COMMITS by name, and how many in all. */
export async function commitsBetween(root: string, from: string, to: string): Promise<{ commits: RestartCommit[]; count: number }> {
  const range = `${from}..${to}`;
  const count = await git(root, ["rev-list", "--count", range]);
  if (!count.ok) return { commits: [], count: 0 };
  const n = Number(count.stdout.trim()) || 0;
  if (n === 0) return { commits: [], count: 0 };
  const log = await git(root, ["log", `-n${LISTED_COMMITS}`, "--format=%H%x1f%s%x1f%cI", range]);
  const commits = log.ok
    ? log.stdout.split("\n").filter(Boolean).map((line) => {
        const [sha = "", subject = "", at = ""] = line.split("\x1f");
        return { sha, subject, at };
      })
    : [];
  return { commits, count: n };
}

/** The one refusal that goes on with git's own words. */
export const CANT_READ_CHECKOUT = "Can't update: git can't read the checkout.";

/** Why the checkout can't update now, in the panel's words; null when nothing refuses. */
export async function refusal(root: string): Promise<string | null> {
  const status = await git(root, ["status", "--porcelain", "--untracked-files=no"]);
  if (!status.ok) return `${CANT_READ_CHECKOUT} ${reason(status.stderr)}`;
  const changed = status.stdout.split("\n").filter((line) => line.trim()).map((line) => {
    const path = line.slice(3);
    const arrow = path.indexOf(" -> ");
    return (arrow >= 0 ? path.slice(arrow + 4) : path).replace(/^"(.*)"$/, "$1");
  });
  if (changed.length > 0) {
    const more = changed.length - 1;
    return more > 0
      ? `Can't update: ${changed[0]} and ${more} more ${more === 1 ? "file are" : "files are"} changed in the hive's checkout.`
      : `Can't update: ${changed[0]} is changed in the hive's checkout.`;
  }
  const branch = await currentBranch(root);
  if (branch !== "main") {
    return branch
      ? `Can't update: the hive's checkout is on ${branch}, not main.`
      : "Can't update: the hive's checkout isn't on a branch.";
  }
  if (await hasOrigin(root)) {
    const known = await commitOf(root, "refs/remotes/origin/main");
    if (known) {
      const ahead = await git(root, ["rev-list", "--count", "origin/main..main"]);
      const n = ahead.ok ? Number(ahead.stdout.trim()) || 0 : 0;
      if (n > 0) {
        return `Can't update: main has ${n} ${n === 1 ? "commit" : "commits"} origin/main doesn't have. Push ${n === 1 ? "it" : "them"} first.`;
      }
    }
  }
  return null;
}

/** `git merge --ff-only origin/main`: whether main moved, or why it couldn't. */
export async function fastForward(root: string): Promise<{ ok: true; moved: boolean } | { ok: false; reason: string; output: string }> {
  const before = await commitOf(root, "HEAD");
  const r = await git(root, ["merge", "--ff-only", "-q", "origin/main"], 120_000);
  if (!r.ok) return { ok: false, reason: reason(r.stderr), output: `${r.stdout}\n${r.stderr}`.trim() };
  return { ok: true, moved: (await commitOf(root, "HEAD")) !== before };
}

/** `git reset --keep <commit>`: main back where it was, keeping anything uncommitted. */
export async function resetKeep(root: string, commit: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const r = await git(root, ["reset", "-q", "--keep", commit]);
  return r.ok ? { ok: true } : { ok: false, reason: reason(r.stderr) };
}

/** The SHA-256 of package-lock.json as it is on disk, lowercase hex; null when there's none. */
export function lockHash(root: string): string | null {
  const path = join(root, "package-lock.json");
  if (!existsSync(path)) return null;
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** What the stamp beside hive.db says was installed last, trimmed; null without one. */
export function readStamp(stampPath: string): string | null {
  try {
    return readFileSync(stampPath, "utf8").trim() || null;
  } catch {
    return null;
  }
}

/**
 * Whether the restart onto `next` installs first, by `hive`'s own rule: the lock's SHA-256 against the stamp beside
 * hive.db, compared without regard to case (`hive` writes uppercase hex, Node lowercase). When the stamp says what's on
 * disk is installed, the lock's diff between the running commit and `next` decides, so the panel can say it before main
 * moves; when the stamp is missing, the diff alone decides.
 */
export async function lockChanged(root: string, running: string, next: string, stampPath: string): Promise<boolean> {
  const stamp = readStamp(stampPath);
  if (stamp) {
    const onDisk = lockHash(root);
    if (!onDisk || onDisk.toLowerCase() !== stamp.toLowerCase()) return true;
  }
  if (running === next) return false;
  const diff = await git(root, ["diff", "--quiet", running, next, "--", "package-lock.json"]);
  return !diff.ok;
}

/** A file as it is at `commit`, or null when git can't show it. */
export async function showFile(root: string, commit: string, path: string): Promise<string | null> {
  const r = await git(root, ["show", `${commit}:${path}`]);
  return r.ok ? r.stdout : null;
}
