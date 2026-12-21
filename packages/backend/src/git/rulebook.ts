// The project rulebook's git: read a file from the base, and save it as one commit on the base that changes only that
// file, built in a throwaway index so no working folder, HEAD or the repo's own index is touched
// (docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md, Save).
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { needFolder } from "./index";
import { commitAndTree, commitTree } from "./ship";

const run = promisify(execFile);

interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

async function git(
  cwd: string, args: string[], opts: { env?: Record<string, string>; input?: string } = {},
): Promise<GitResult> {
  needFolder(cwd);
  try {
    const pending = run("git", args, {
      cwd, maxBuffer: 16 * 1024 * 1024, env: opts.env ? { ...process.env, ...opts.env } : process.env,
    });
    if (opts.input !== undefined) {
      // execFile has no `input`: the child's stdin takes it and ends. A git that exits first fails on its own.
      pending.child.stdin?.on("error", () => {});
      pending.child.stdin?.end(opts.input);
    }
    const { stdout, stderr } = await pending;
    return { ok: true, stdout, stderr };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string };
    return { ok: false, stdout: e.stdout ?? "", stderr: (e.stderr || e.message).trim() };
  }
}

const reason = (stderr: string) => stderr.replace(/^(fatal|error|hint): /gm, "").trim() || "git failed";

/**
 * The blob id of `path` at `ref`, or null when the file isn't there. Throws when `ref` isn't a commit. One
 * `git cat-file --batch-check` answers both: a line per name, `<id> <type> <size>`, or the name and `missing`
 * (docs/specs/2026-12-20-backend-tests-under-many-suites.md).
 */
export async function blobAt(root: string, ref: string, path: string): Promise<string | null> {
  const r = await git(root, ["cat-file", "--batch-check"], { input: `${ref}^{commit}\n${ref}:${path}\n` });
  if (!r.ok) throw new Error(reason(r.stderr));
  const [commit = "", file = ""] = r.stdout.split("\n").map((line) => line.trim());
  const unknown = (line: string) => !line || / (missing|ambiguous)$/.test(line);
  if (unknown(commit)) throw new Error(`${ref} isn't a known commit`);
  return unknown(file) ? null : file.split(" ")[0]!;
}

/** A blob's content, exactly. */
export async function readBlob(root: string, blob: string): Promise<string> {
  const r = await git(root, ["cat-file", "blob", blob]);
  if (!r.ok) throw new Error(reason(r.stderr));
  return r.stdout;
}

/** The newest commit on `ref` that touched `path` (a deletion counts), with its committer date, or null. */
export async function lastChange(root: string, ref: string, path: string): Promise<{ commit: string; at: string } | null> {
  const r = await git(root, ["log", "-1", "--format=%H%x00%cI", ref, "--", path]);
  if (!r.ok) throw new Error(reason(r.stderr));
  const [commit, at] = r.stdout.trim().split("\0");
  return commit && at ? { commit, at } : null;
}

export type FileCommit = { kind: "commit"; commit: string; base: string; blob: string | null } | { kind: "same"; base: string };

/**
 * One commit on top of `baseRef` that sets `path` to `content` (or removes it for null), made in a temporary index.
 * `same` when the base already has exactly that. Never touches HEAD, refs, the repo's index or any working file.
 */
export async function commitFileOnBase(
  root: string, baseRef: string, path: string, content: string | null, message: string,
): Promise<FileCommit> {
  const [base, baseTree] = await commitAndTree(root, baseRef);
  const dir = await mkdtemp(join(tmpdir(), "hive-rulebook-index-"));
  try {
    const env = { GIT_INDEX_FILE: join(dir, "index") };
    const step = async (args: string[]) => {
      const r = await git(root, args, { env });
      if (!r.ok) throw new Error(reason(r.stderr));
      return r.stdout.trim();
    };
    await step(["read-tree", base]);
    let blob: string | null = null;
    if (content === null) {
      await step(["update-index", "--force-remove", path]);
    } else {
      const file = join(dir, "content");
      await writeFile(file, content);
      blob = await step(["hash-object", "-w", "--no-filters", file]);
      await step(["update-index", "--add", "--cacheinfo", `100644,${blob},${path}`]);
    }
    const tree = await step(["write-tree"]);
    if (tree === baseTree) return { kind: "same", base };
    const commit = await commitTree(root, tree, base, message);
    return { kind: "commit", commit, base, blob };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The commit a ref points at, or null when it doesn't resolve: `git rev-parse -q --verify <ref>^{commit}`. */
export async function refCommit(root: string, ref: string): Promise<string | null> {
  const r = await git(root, ["rev-parse", "-q", "--verify", `${ref}^{commit}`]);
  return r.ok && r.stdout.trim() ? r.stdout.trim() : null;
}
