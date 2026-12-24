import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GitError,
  abortMerge,
  blobAt,
  cardSlug,
  changedByHand,
  changedFiles,
  changedSince,
  commitAll,
  commitFile,
  diffFile,
  createCardWorktree,
  ensureDataFolder,
  ensureWorktreesExcluded,
  listLocalFiles,
  listFiles,
  listTreeFiles,
  fileAt,
  fileBefore,
  hasBranch,
  headCommit,
  initEmptyRepo,
  mergeInProgress,
  mergeMain,
  repoAt,
  worktreeStatus,
} from "./index.js";
import { gitEnv } from "./env";
import { makeBareRemote, removeTemp } from "../testing.js";

const dirs: string[] = [];
function tmp(): string {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "hive-git-")));
  dirs.push(d);
  return d;
}
function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", ...args], {
    cwd,
    encoding: "utf8",
  });
}
function makeRepo(): string {
  const root = tmp();
  git(root, "init", "-b", "main");
  // Files come out of git as written, whatever the machine's core.autocrlf (testing.ts's makeRepo does the same).
  git(root, "config", "core.autocrlf", "false");
  writeFileSync(join(root, "a.txt"), "a\n");
  git(root, "add", ".");
  git(root, "commit", "-m", "init");
  return root;
}
afterEach(() => {
  while (dirs.length) removeTemp(dirs.pop()!);
});

// With no folder, git would run in the test process's own folder: every call is read-only, so a missing guard only
// reads it (docs/specs/2026-12-16-build-never-runs-git-without-a-worktree.md).
describe("a git call with no folder", () => {
  const refused = { name: "GitError", message: "git has no folder to run in" };
  it("is refused with a GitError in git/index.ts, for null, undefined and an empty folder", async () => {
    for (const folder of [null, undefined, ""]) {
      const call = headCommit(folder as unknown as string);
      await expect(call).rejects.toBeInstanceOf(GitError);
      await expect(call).rejects.toMatchObject(refused);
    }
  });
  it("is refused in ship.ts, rulebook.ts and localFiles.ts too", async () => {
    for (const call of [worktreeStatus(""), blobAt("", "HEAD", "x"), listLocalFiles("")]) {
      await expect(call).rejects.toBeInstanceOf(GitError);
      await expect(call).rejects.toMatchObject(refused);
    }
  });
});

describe("repoAt", () => {
  it("is null outside a repo", async () => {
    expect(await repoAt(tmp())).toBeNull();
  });
  it("answers the top, from the top and from a subfolder, with real paths", async () => {
    const root = makeRepo();
    mkdirSync(join(root, "sub/deep"), { recursive: true });
    const top = { insideGitDir: false, top: root, mainCheckout: root, mainIsWorkTree: true, linked: false, hasCommits: true };
    expect(await repoAt(root)).toEqual(top);
    expect(await repoAt(join(root, "sub/deep"))).toEqual(top);
  });
  it("marks a linked worktree, naming the main checkout, from its top and from inside it", async () => {
    const root = makeRepo();
    const linked = join(tmp(), "linked");
    git(root, "worktree", "add", "-q", linked, "-b", "other", "main");
    mkdirSync(join(linked, "inner"));
    const answer = { insideGitDir: false, top: linked, mainCheckout: root, mainIsWorkTree: true, linked: true, hasCommits: true };
    expect(await repoAt(linked)).toEqual(answer);
    expect(await repoAt(join(linked, "inner"))).toEqual(answer);
  });
  it("names the bare repo, not the worktree, for a worktree of a bare repo, and says it isn't a work tree", async () => {
    const d = tmp();
    const bare = join(d, "bare.git");
    makeBareRemote(bare);
    const emptyTree = git(bare, "hash-object", "-t", "tree", "-w", "/dev/null").trim();
    const commit = git(bare, "commit-tree", "-m", "init", emptyTree).trim();
    git(bare, "update-ref", "refs/heads/main", commit);
    const wt = join(d, "wt");
    git(bare, "worktree", "add", "-q", wt, "main");
    expect(await repoAt(wt)).toEqual({
      insideGitDir: false, top: wt, mainCheckout: bare, mainIsWorkTree: false, linked: true, hasCommits: true,
    });
  });
  it("names the separate git dir for a worktree of a --separate-git-dir repo, whose checkout git can't find", async () => {
    const d = tmp();
    const gitDir = join(d, "gitdir");
    const checkout = join(d, "checkout");
    git(d, "init", "-q", "-b", "main", "--separate-git-dir", gitDir, checkout);
    git(checkout, "commit", "-q", "--allow-empty", "-m", "init");
    const wt = join(d, "wt");
    git(checkout, "worktree", "add", "-q", wt, "-b", "other");
    expect(await repoAt(wt)).toEqual({
      insideGitDir: false, top: wt, mainCheckout: gitDir, mainIsWorkTree: false, linked: true, hasCommits: true,
    });
    // The main checkout itself is still its own top.
    expect(await repoAt(checkout)).toMatchObject({ top: checkout, mainCheckout: checkout, mainIsWorkTree: true, linked: false });
  });
  it("is insideGitDir in .git itself, below it, and in a bare repo", async () => {
    const root = makeRepo();
    expect(await repoAt(join(root, ".git"))).toEqual({ insideGitDir: true });
    expect(await repoAt(join(root, ".git/refs"))).toEqual({ insideGitDir: true });
    const bare = tmp();
    git(bare, "init", "-q", "--bare");
    expect(await repoAt(bare)).toEqual({ insideGitDir: true });
  });
  it("says hasCommits false in a repo with no commits", async () => {
    const d = tmp();
    git(d, "init", "-q", "-b", "main");
    expect(await repoAt(d)).toEqual({
      insideGitDir: false, top: d, mainCheckout: d, mainIsWorkTree: true, linked: false, hasCommits: false,
    });
  });
});

describe("initEmptyRepo", () => {
  beforeEach(() => {
    vi.stubEnv("GIT_AUTHOR_NAME", "T");
    vi.stubEnv("GIT_AUTHOR_EMAIL", "t@example.com");
    vi.stubEnv("GIT_COMMITTER_NAME", "T");
    vi.stubEnv("GIT_COMMITTER_EMAIL", "t@example.com");
  });
  afterEach(() => vi.unstubAllEnvs());

  function failingHook(): void {
    const hooks = tmp();
    writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\necho nope >&2\nexit 1\n", { mode: 0o755 });
    vi.stubEnv("GIT_CONFIG_COUNT", "1");
    vi.stubEnv("GIT_CONFIG_KEY_0", "core.hooksPath");
    vi.stubEnv("GIT_CONFIG_VALUE_0", hooks);
  }

  it("makes one empty commit on main in a folder holding only .DS_Store, which stays untracked", async () => {
    const d = tmp();
    writeFileSync(join(d, ".DS_Store"), "x");
    await initEmptyRepo(d);
    expect(git(d, "branch", "--show-current").trim()).toBe("main");
    expect(git(d, "log", "--oneline").trim().split("\n")).toHaveLength(1);
    expect(git(d, "show", "--stat", "--format=", "HEAD").trim()).toBe("");
    expect(git(d, "status", "--porcelain", "--untracked-files=all").trim()).toBe("?? .DS_Store");
  });
  it("points HEAD at main in a git init -b master repo with no commits, leaving no master", async () => {
    const d = tmp();
    git(d, "init", "-q", "-b", "master");
    await initEmptyRepo(d);
    expect(git(d, "symbolic-ref", "HEAD").trim()).toBe("refs/heads/main");
    expect(git(d, "log", "--oneline").trim().split("\n")).toHaveLength(1);
    expect(git(d, "show", "--stat", "--format=", "HEAD").trim()).toBe("");
    expect(git(d, "branch", "--list").trim()).toBe("* main");
  });
  it("removes the fresh .git when the commit fails", async () => {
    const d = tmp();
    failingHook();
    await expect(initEmptyRepo(d)).rejects.toBeInstanceOf(GitError);
    expect(existsSync(join(d, ".git"))).toBe(false);
  });
  it("puts HEAD back and keeps .git in a no-commits repo when the commit fails", async () => {
    const d = tmp();
    git(d, "init", "-q", "-b", "master");
    failingHook();
    await expect(initEmptyRepo(d)).rejects.toThrow(/nope|hook/);
    expect(existsSync(join(d, ".git"))).toBe(true);
    expect(git(d, "symbolic-ref", "HEAD").trim()).toBe("refs/heads/master");
  });
  it("refuses a repo that has commits", async () => {
    await expect(initEmptyRepo(makeRepo())).rejects.toBeInstanceOf(GitError);
  });
});

// docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, An amendment with nothing to build
describe("changedSince", () => {
  it("lists tracked files changed since a commit, committed or not, leaving out the one path", async () => {
    const root = makeRepo();
    mkdirSync(join(root, "docs", "specs"), { recursive: true });
    writeFileSync(join(root, "docs", "specs", "s.md"), "# Spec\n");
    git(root, "add", ".");
    git(root, "commit", "-qm", "spec");
    const base = git(root, "rev-parse", "HEAD").trim();
    expect(await changedSince(root, base, "docs/specs/s.md")).toEqual([]);
    // The spec alone changes: nothing counts.
    writeFileSync(join(root, "docs", "specs", "s.md"), "# Spec\n\nAmended.\n");
    git(root, "commit", "-qam", "amend");
    expect(await changedSince(root, base, "docs/specs/s.md")).toEqual([]);
    // A committed change and an uncommitted one both count.
    writeFileSync(join(root, "b.txt"), "b\n");
    git(root, "add", "b.txt");
    git(root, "commit", "-qm", "b");
    writeFileSync(join(root, "a.txt"), "changed\n");
    expect((await changedSince(root, base, "docs/specs/s.md")).sort()).toEqual(["a.txt", "b.txt"]);
  });

  it("throws GitError for a commit that isn't there", async () => {
    const root = makeRepo();
    await expect(changedSince(root, "0123456789abcdef0123456789abcdef01234567", "x.md")).rejects.toBeInstanceOf(GitError);
  });
});

// docs/changelog/2026-12-23-a-docs-conflict-skips-check.md
describe("changedByHand", () => {
  it("lists the branch's own files and a conflict's, and none main only brought in", async () => {
    const root = makeRepo();
    writeFileSync(join(root, "notes.md"), "one\n");
    git(root, "add", ".");
    git(root, "commit", "-qm", "notes");
    git(root, "checkout", "-q", "-b", "card");
    writeFileSync(join(root, "notes.md"), "the card's\n");
    git(root, "commit", "-qam", "card");
    const from = git(root, "rev-parse", "HEAD").trim();
    expect(await changedByHand(root, from, "main", "card")).toEqual([]);
    git(root, "checkout", "-q", "main");
    writeFileSync(join(root, "notes.md"), "main's\n");
    writeFileSync(join(root, "app.txt"), "main's too\n");
    git(root, "add", ".");
    git(root, "commit", "-qm", "main moves");
    git(root, "checkout", "-q", "card");
    expect(() => git(root, "merge", "-q", "main")).toThrow();
    writeFileSync(join(root, "notes.md"), "both\n");
    git(root, "add", ".");
    git(root, "commit", "-qm", "merge");
    expect(await changedByHand(root, from, "main", "card")).toEqual(["notes.md"]);
    writeFileSync(join(root, "a.txt"), "code\n");
    git(root, "commit", "-qam", "code too");
    expect((await changedByHand(root, from, "main", "card"))!.sort()).toEqual(["a.txt", "notes.md"]);
    // A commit that isn't behind the branch says nothing about it.
    expect(await changedByHand(root, git(root, "commit-tree", "HEAD^{tree}", "-m", "elsewhere").trim(), "main", "card")).toBeNull();
    // Work on another commit than the branch, which is what lands.
    git(root, "checkout", "-q", "--detach");
    expect(await changedByHand(root, from, "main", "card")).toBeNull();
  });

  it("can't tell when a merge brought in commits that aren't on main", async () => {
    const root = makeRepo();
    git(root, "checkout", "-q", "-b", "side");
    writeFileSync(join(root, "a.txt"), "unseen code\n");
    git(root, "commit", "-qam", "side");
    git(root, "checkout", "-q", "-b", "card", "main");
    const from = git(root, "rev-parse", "HEAD").trim();
    git(root, "merge", "-q", "--no-ff", "-m", "merge side", "side");
    expect(await changedByHand(root, from, "main", "card")).toBeNull();
  });
});

// docs/changelog/2026-12-23-git-takes-every-path-as-written.md
describe("a path git could read as a pattern", () => {
  it("is only itself: a commit, a diff and the left-out local files never take in another file", async () => {
    const root = makeRepo();
    for (const name of ["[id].md", "i.md", "[id].env", "i.env"]) writeFileSync(join(root, name), "one\n");
    git(root, "add", ".");
    git(root, "commit", "-qm", "routes");
    const base = git(root, "rev-parse", "HEAD").trim();
    for (const name of ["[id].md", "i.md"]) writeFileSync(join(root, name), "two\n");
    expect(await diffFile(root, base, "[id].md")).not.toContain("b/i.md");
    expect(await changedSince(root, base, "[id].md")).toEqual(["i.md"]);
    expect(await commitFile(root, "[id].md", "One route")).toBe(true);
    expect(git(root, "show", "--name-only", "--format=", "HEAD").trim()).toBe("[id].md");

    for (const name of ["[ab].local", "a.local"]) writeFileSync(join(root, name), "x\n");
    expect(await commitAll(root, "Checkpoint", ["[ab].local"])).toBe(true);
    expect(git(root, "show", "--name-only", "--format=", "HEAD").trim().split("\n")).toEqual(["a.local", "i.md"]);
  });

  it("says so to git only for a call that names paths, and never to a commit, whose hooks inherit it", () => {
    expect(gitEnv(["diff", "HEAD", "--", "a"]).GIT_LITERAL_PATHSPECS).toBe("1");
    for (const args of [["push", "origin", "x"], ["log", "main", "--"], ["commit", "-m", "x", "--", "a"]]) {
      expect(gitEnv(args)).not.toHaveProperty("GIT_LITERAL_PATHSPECS");
    }
    expect(gitEnv(["read-tree", "x"], { GIT_INDEX_FILE: "i" })).toMatchObject({ GIT_INDEX_FILE: "i" });
  });
});

describe("fileAt", () => {
  it("reads a file as it was at a commit, and throws GitError for one that isn't there", async () => {
    const root = makeRepo();
    const first = git(root, "rev-parse", "HEAD").trim();
    writeFileSync(join(root, "a.txt"), "changed\n");
    git(root, "commit", "-qam", "change");
    expect(await fileAt(root, first, "a.txt")).toBe("a\n");
    await expect(fileAt(root, first, "missing.txt")).rejects.toBeInstanceOf(GitError);
  });
});

describe("fileBefore", () => {
  /** Commits `text` to `path` on the current branch, committed at `at` (an ISO time); returns the commit. */
  function commitAt(root: string, path: string, text: string, at: string): string {
    writeFileSync(join(root, path), text);
    git(root, "add", path);
    execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-qm", `write ${path}`], {
      cwd: root,
      env: { ...process.env, GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at },
    });
    return git(root, "rev-parse", "HEAD").trim();
  }

  it("reads the last commit touching the path at or before the time, with its time and text", async () => {
    const root = makeRepo();
    git(root, "checkout", "-qb", "hive/card");
    const first = commitAt(root, "spec.md", "one\n", "2026-11-28T10:00:00Z");
    commitAt(root, "other.md", "x\n", "2026-11-28T11:00:00Z");
    const second = commitAt(root, "spec.md", "two\n", "2026-11-28T12:00:00Z");

    const atTen = await fileBefore(root, "hive/card", "spec.md", "2026-11-28T11:30:00.000Z");
    expect(atTen).toMatchObject({ commit: first, text: "one\n" });
    expect(new Date(atTen!.at).toISOString()).toBe("2026-11-28T10:00:00.000Z");
    expect(await fileBefore(root, "hive/card", "spec.md", "2026-11-29T00:00:00.000Z")).toMatchObject({ commit: second, text: "two\n" });
  });

  it("includes a commit made in the same second as the time, given with milliseconds", async () => {
    const root = makeRepo();
    git(root, "checkout", "-qb", "hive/card");
    const signedOff = commitAt(root, "spec.md", "signed\n", "2026-11-28T12:00:00Z");
    expect(await fileBefore(root, "hive/card", "spec.md", "2026-11-28T12:00:00.250Z")).toMatchObject({ commit: signedOff });
  });

  it("is null when no commit is that old, or none touches the path", async () => {
    const root = makeRepo();
    git(root, "checkout", "-qb", "hive/card");
    commitAt(root, "spec.md", "one\n", "2026-11-28T10:00:00Z");
    expect(await fileBefore(root, "hive/card", "spec.md", "2026-11-27T10:00:00.000Z")).toBeNull();
    expect(await fileBefore(root, "hive/card", "never.md", "2026-11-29T10:00:00.000Z")).toBeNull();
  });

  it("throws GitError on a missing branch", async () => {
    const root = makeRepo();
    await expect(fileBefore(root, "hive/gone", "spec.md", "2026-11-29T10:00:00.000Z")).rejects.toBeInstanceOf(GitError);
  });
});

describe("hasBranch", () => {
  it("finds existing and not missing branches", async () => {
    const root = makeRepo();
    expect(await hasBranch(root, "main")).toBe(true);
    expect(await hasBranch(root, "hive/x")).toBe(false);
  });
});

describe("ensureWorktreesExcluded", () => {
  it("adds the line once", async () => {
    const root = makeRepo();
    await ensureWorktreesExcluded(root);
    await ensureWorktreesExcluded(root);
    const text = readFileSync(join(root, ".git/info/exclude"), "utf8");
    expect(text.split("\n").filter((l) => l === ".claude/worktrees/")).toHaveLength(1);
  });
  it("creates the file when missing and keeps the checkout clean after a worktree", async () => {
    const root = makeRepo();
    rmSync(join(root, ".git/info"), { recursive: true, force: true });
    await ensureWorktreesExcluded(root);
    await createCardWorktree(root, "x-111111");
    expect(git(root, "status", "--porcelain")).toBe("");
  });
  it("works when the project path is a linked worktree", async () => {
    const root = makeRepo();
    const linked = join(tmp(), "linked");
    git(root, "worktree", "add", linked, "-b", "other", "main");
    expect(readFileSync(join(linked, ".git"), "utf8")).toMatch(/^gitdir:/);
    await ensureWorktreesExcluded(linked);
    const p = git(linked, "rev-parse", "--git-path", "info/exclude").trim();
    expect(readFileSync(resolve(linked, p), "utf8")).toContain(".claude/worktrees/");
  });
});

describe("createCardWorktree", () => {
  it("creates folder and branch; a second call throws GitError", async () => {
    const root = makeRepo();
    const r = await createCardWorktree(root, "fix-1a2b3c");
    expect(r.branch).toBe("hive/fix-1a2b3c");
    expect(r.worktreePath).toBe(join(root, ".claude/worktrees/fix-1a2b3c"));
    expect(existsSync(join(r.worktreePath, "a.txt"))).toBe(true);
    expect(await hasBranch(root, r.branch)).toBe(true);
    await expect(createCardWorktree(root, "fix-1a2b3c")).rejects.toBeInstanceOf(GitError);
  });
});

describe("ensureDataFolder", () => {
  it("makes .hive-data/ with a `*` .gitignore, which git ignores as one entry", async () => {
    const root = makeRepo();
    const folder = await ensureDataFolder(root);
    expect(folder).toBe(join(root, ".hive-data"));
    expect(readFileSync(join(folder, ".gitignore"), "utf8")).toBe("*\n");
    writeFileSync(join(folder, "hive.db"), "data");
    mkdirSync(join(folder, "repos", "demo"), { recursive: true });
    writeFileSync(join(folder, "repos", "demo", "README.md"), "x");
    expect(git(root, "status", "--porcelain")).toBe("");
    const { candidates } = await listLocalFiles(root);
    expect(candidates.map((c) => c.path)).toEqual([".hive-data/"]);
  });

  it("keeps what's there, its .gitignore included, and can run again", async () => {
    const root = makeRepo();
    mkdirSync(join(root, ".hive-data"));
    writeFileSync(join(root, ".hive-data", ".gitignore"), "*\n# mine\n");
    writeFileSync(join(root, ".hive-data", "hive.db"), "data");
    await ensureDataFolder(root);
    await ensureDataFolder(root);
    expect(readFileSync(join(root, ".hive-data", ".gitignore"), "utf8")).toBe("*\n# mine\n");
    expect(readFileSync(join(root, ".hive-data", "hive.db"), "utf8")).toBe("data");
    expect(git(root, "status", "--porcelain")).toBe("");
  });
});

describe("cardSlug", () => {
  it("slugifies", () => {
    expect(cardSlug("Make the Printer Font BIGGER!", "1A2b3c4d")).toBe("make-the-printer-font-bigger-1a2b3c");
  });
  it("drops non-ASCII", () => {
    expect(cardSlug("Café été", "abcdef12")).toBe("caf-t-abcdef");
  });
  it("handles empty titles", () => {
    expect(cardSlug("", "1a2b3c4d")).toBe("card-1a2b3c");
    expect(cardSlug("日本語", "ab-cd-ef-gh")).toBe("card-abcdef");
  });
  it("caps long titles at 40 chars", () => {
    const s = cardSlug("a".repeat(100), "123456");
    expect(s).toBe("a".repeat(40) + "-123456");
    const t = cardSlug("word ".repeat(30), "123456");
    expect(t.length).toBeLessThanOrEqual(47);
    expect(t).not.toMatch(/--/);
  });
});

describe("commitFile", () => {
  it("commits a new file on the worktree's branch, then only real changes", async () => {
    const root = makeRepo();
    git(root, "config", "user.name", "T");
    git(root, "config", "user.email", "t@example.com");
    const { worktreePath, branch } = await createCardWorktree(root, "spec-card");
    mkdirSync(join(worktreePath, "docs", "specs"), { recursive: true });
    writeFileSync(join(worktreePath, "docs", "specs", "s.md"), "# Spec\n");
    expect(await commitFile(worktreePath, "docs/specs/s.md", "Spec: s")).toBe(true);
    expect(git(root, "log", "--format=%s", branch, "-1").trim()).toBe("Spec: s");
    expect(git(worktreePath, "status", "--porcelain")).toBe("");
    expect(await commitFile(worktreePath, "docs/specs/s.md", "Spec: s")).toBe(false);
    writeFileSync(join(worktreePath, "docs", "specs", "s.md"), "# Spec, revised\n");
    expect(await commitFile(worktreePath, "docs/specs/s.md", "Spec: s again")).toBe(true);
  });

  it("throws GitError for a path git can't add", async () => {
    const root = makeRepo();
    const { worktreePath } = await createCardWorktree(root, "nope-card");
    await expect(commitFile(worktreePath, "missing.md", "x")).rejects.toThrow(GitError);
  });
});

describe("Build: bringing in main, checkpoints and changed files", () => {
  /** A repo whose card worktree has a local identity, so the hive's own merges and commits work in it. */
  async function cardRepo() {
    const root = makeRepo();
    git(root, "config", "user.name", "T");
    git(root, "config", "user.email", "t@example.com");
    await ensureWorktreesExcluded(root);
    const { worktreePath } = await createCardWorktree(root, "card-1");
    return { root, wt: worktreePath };
  }

  it("reports main already in, then merges new commits on main", async () => {
    const { root, wt } = await cardRepo();
    expect(await mergeMain(wt)).toEqual({ kind: "clean", commits: 0 });
    writeFileSync(join(root, "b.txt"), "b\n");
    git(root, "add", "b.txt");
    git(root, "commit", "-m", "b on main");
    expect(await mergeMain(wt)).toEqual({ kind: "clean", commits: 1 });
    expect(existsSync(join(wt, "b.txt"))).toBe(true);
  });

  it("stops on conflicts, names the files, and says so again until the merge is finished or aborted", async () => {
    const { root, wt } = await cardRepo();
    writeFileSync(join(wt, "a.txt"), "card\n");
    git(wt, "commit", "-am", "card change");
    writeFileSync(join(root, "a.txt"), "main\n");
    git(root, "commit", "-am", "main change");

    expect(await mergeMain(wt)).toEqual({ kind: "conflict", files: ["a.txt"] });
    expect(await mergeInProgress(wt)).toBe(true);
    expect(await mergeMain(wt)).toEqual({ kind: "conflict", files: ["a.txt"] });

    await abortMerge(wt);
    expect(await mergeInProgress(wt)).toBe(false);
    expect(readFileSync(join(wt, "a.txt"), "utf8")).toBe("card\n");
  });

  it("commits everything left as a checkpoint, and says when there was nothing", async () => {
    const { wt } = await cardRepo();
    expect(await commitAll(wt, "Build: nothing")).toBe(false);
    writeFileSync(join(wt, "new.txt"), "new\n");
    writeFileSync(join(wt, "a.txt"), "changed\n");
    expect(await commitAll(wt, "Build: card")).toBe(true);
    expect(git(wt, "status", "--porcelain")).toBe("");
    expect(git(wt, "log", "-1", "--format=%s").trim()).toBe("Build: card");
  });

  // docs/changelog/2026-12-23-security-review-fixes.md
  it("leaves the files setup copied out of a checkpoint, even when .gitignore no longer names them", async () => {
    const { wt } = await cardRepo();
    mkdirSync(join(wt, "data [1]"));
    writeFileSync(join(wt, ".env"), "SECRET=1\n");
    writeFileSync(join(wt, "data [1]", "app.db"), "rows");
    writeFileSync(join(wt, "a.txt"), "changed\n");
    expect(await commitAll(wt, "Build: card", [".env", "data [1]/", "a.txt", "gone.txt"])).toBe(true);
    // A file git tracked already is the card's work.
    expect(git(wt, "show", "--name-only", "--format=", "HEAD").trim()).toBe("a.txt");
    expect(git(wt, "status", "--porcelain").split("\n").filter(Boolean).sort()).toEqual(['?? "data [1]/"', "?? .env"]);
    expect(await commitAll(wt, "Build: nothing", [".env", "data [1]/"])).toBe(false);
  });

  it("commits a checkpoint even when a pre-commit hook would refuse it", async () => {
    const { root, wt } = await cardRepo();
    const hooks = join(root, ".git", "hooks");
    mkdirSync(hooks, { recursive: true });
    writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    writeFileSync(join(wt, "new.txt"), "new\n");
    expect(await commitAll(wt, "Build: card")).toBe(true);
  });

  it("lists the files changed on the branch against main, with null counts for a binary file", async () => {
    const { wt } = await cardRepo();
    writeFileSync(join(wt, "a.txt"), "a\nmore\n");
    writeFileSync(join(wt, "img.bin"), Buffer.from([0, 1, 2, 0, 255]));
    await commitAll(wt, "Build: card");
    const files = await changedFiles(wt);
    expect(files).toContainEqual({ path: "a.txt", added: 1, removed: 0 });
    expect(files).toContainEqual({ path: "img.bin", added: null, removed: null });
  });
});

describe("listFiles and listTreeFiles", () => {
  function repo(): { root: string; run: (...args: string[]) => string } {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "hive-listfiles-")));
    tmps.push(root);
    const run = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "protocol.file.allow=always", ...args], { cwd: root, encoding: "utf8" });
    run("init", "-q", "-b", "main");
    return { root, run };
  }
  const tmps: string[] = [];
  afterEach(() => {
    for (const d of tmps.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const sorted = (l: { path: string; folder: boolean }[]) => [...l].sort((a, b) => (a.path < b.path ? -1 : 1));

  it("lists tracked and new unignored files, a submodule as a folder, and nothing git ignores", async () => {
    const { root, run } = repo();
    const other = repo();
    writeFileSync(join(other.root, "o.txt"), "o\n");
    other.run("add", "-A");
    other.run("commit", "-qm", "o");
    writeFileSync(join(root, ".gitignore"), ".env\nnode_modules/\n");
    writeFileSync(join(root, "tracked.txt"), "t\n");
    run("add", "-A");
    run("commit", "-qm", "init");
    run("submodule", "add", "-q", other.root, "sub");
    run("commit", "-qm", "sub");
    writeFileSync(join(root, "new file é.txt"), "n\n");
    writeFileSync(join(root, ".env"), "S=1\n");
    mkdirSync(join(root, "node_modules"));
    writeFileSync(join(root, "node_modules/x"), "x\n");
    mkdirSync(join(root, ".hive-data"));
    writeFileSync(join(root, ".hive-data/.gitignore"), "*\n");
    writeFileSync(join(root, ".hive-data/db"), "d\n");
    expect(sorted(await listFiles(root))).toEqual([
      { path: ".gitignore", folder: false },
      { path: "new file é.txt", folder: false },
      { path: "sub/", folder: true },
      { path: "tracked.txt", folder: false },
    ].concat([{ path: ".gitmodules", folder: false }]).sort((a, b) => (a.path < b.path ? -1 : 1)));
  });

  it("lists a nested repo git won't enter as a folder", async () => {
    const { root } = repo();
    mkdirSync(join(root, "inner"));
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: join(root, "inner") });
    writeFileSync(join(root, "inner/f.txt"), "x");
    expect(await listFiles(root)).toEqual([{ path: "inner/", folder: true }]);
  });

  it("lists what main holds, leaving out uncommitted and branch-only files, a submodule as a folder", async () => {
    const { root, run } = repo();
    const other = repo();
    writeFileSync(join(other.root, "o.txt"), "o\n");
    other.run("add", "-A");
    other.run("commit", "-qm", "o");
    writeFileSync(join(root, "a.txt"), "a\n");
    run("add", "-A");
    run("commit", "-qm", "init");
    run("submodule", "add", "-q", other.root, "sub");
    run("commit", "-qm", "sub");
    run("checkout", "-qb", "side");
    writeFileSync(join(root, "branch.txt"), "b\n");
    run("add", "-A");
    run("commit", "-qm", "branch");
    run("checkout", "-q", "main");
    writeFileSync(join(root, "dirty.txt"), "d\n");
    expect(sorted(await listTreeFiles(root, "main"))).toEqual([
      { path: ".gitmodules", folder: false },
      { path: "a.txt", folder: false },
      { path: "sub/", folder: true },
    ]);
  });

  it("answers [] for a missing folder, a missing ref and a folder that isn't a repo", async () => {
    const { root } = repo();
    expect(await listFiles(join(root, "nope"))).toEqual([]);
    expect(await listTreeFiles(root, "origin/main")).toEqual([]);
    expect(await listTreeFiles(join(root, "nope"), "main")).toEqual([]);
    const plain = realpathSync(mkdtempSync(join(tmpdir(), "hive-plain-")));
    tmps.push(plain);
    expect(await listFiles(plain)).toEqual([]);
  });
});
