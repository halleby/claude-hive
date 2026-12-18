// A done step's line recorded in the repo, on throwaway repos with a bare origin
// (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md, Before the landing and After the landing).
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeRepo, removeTemp, type TempRepo } from "../testing";
import { GitError, NO_FOLDER } from "./index";
import { recordOnBranch, recordOnMain } from "./record";

const sh = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8", stdio: "pipe" }).trim();

const LINE = "- 2026-12-11 14:03 UTC · Publish it · https://x.test/a · Verifier: The page's version is 2.";
const LINE_2 = "- 2026-12-11 15:00 UTC · Deploy · no link · Verifier: found.";
const PATH = "docs/changelog/x.md";

describe("recordOnBranch", { timeout: 30_000 }, () => {
  let repo: TempRepo;
  let hooks: string;

  beforeEach(() => {
    repo = makeRepo();
    hooks = mkdtempSync(join(tmpdir(), "hive-record-hooks-"));
  });
  afterEach(() => {
    repo.cleanup();
    removeTemp(hooks);
  });

  const commits = () => Number(repo.git("rev-list", "--count", "HEAD"));

  it("commits the one file past a pre-commit hook that refuses, and says what changed", async () => {
    writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\necho nope >&2\nexit 1\n", { mode: 0o755 });
    repo.git("config", "core.hooksPath", hooks.replace(/\\/g, "/"));
    writeFileSync(join(repo.root, "other.txt"), "left alone\n");
    const treeBefore = repo.git("rev-parse", "HEAD^{tree}");
    const before = commits();

    const made = await recordOnBranch(repo.root, PATH, LINE, "Review page", "Record the step “Publish it”");

    expect(commits()).toBe(before + 1);
    expect(repo.git("log", "-1", "--format=%s")).toBe("Record the step “Publish it”");
    expect(repo.git("show", "--name-only", "--format=", "HEAD")).toBe(PATH);
    expect(readFileSync(join(repo.root, PATH), "utf8")).toBe(`# Review page\n\n## Steps run\n\n${LINE}\n`);
    expect(repo.git("status", "--porcelain")).toBe("?? other.txt");
    expect(made).toEqual({
      kind: "recorded",
      commit: repo.git("rev-parse", "HEAD"),
      tree: { before: treeBefore, after: repo.git("rev-parse", "HEAD^{tree}") },
      blob: { before: null, after: repo.git("rev-parse", `HEAD:${PATH}`) },
    });
  });

  it("adds a second line after the first, and gives the blob it changed", async () => {
    await recordOnBranch(repo.root, PATH, LINE, "Review page", "first");
    const blob = repo.git("rev-parse", `HEAD:${PATH}`);
    const made = await recordOnBranch(repo.root, PATH, LINE_2, "Review page", "second");
    expect(readFileSync(join(repo.root, PATH), "utf8")).toBe(`# Review page\n\n## Steps run\n\n${LINE}\n${LINE_2}\n`);
    expect(made.kind === "recorded" && made.blob.before).toBe(blob);
  });

  it("answers there, with no commit, when HEAD already has the line", async () => {
    await recordOnBranch(repo.root, PATH, LINE, "Review page", "first");
    const before = commits();
    expect(await recordOnBranch(repo.root, PATH, LINE, "Review page", "again")).toEqual({ kind: "there" });
    expect(commits()).toBe(before);
  });

  it("refuses a file with uncommitted changes, and leaves them as they are", async () => {
    writeFileSync(join(repo.root, "app.txt"), "my edit\n");
    await expect(recordOnBranch(repo.root, "app.txt", LINE, "T", "m")).rejects.toThrow(/app\.txt has uncommitted changes/);
    expect(readFileSync(join(repo.root, "app.txt"), "utf8")).toBe("my edit\n");
    mkdirSync(join(repo.root, "docs", "changelog"), { recursive: true });
    writeFileSync(join(repo.root, PATH), "untracked\n");
    await expect(recordOnBranch(repo.root, PATH, LINE, "T", "m")).rejects.toThrow(/uncommitted changes/);
    expect(readFileSync(join(repo.root, PATH), "utf8")).toBe("untracked\n");
  });

  it("puts the file back when the commit fails: HEAD's text, or no file the hive made", async () => {
    const lock = join(repo.root, ".git", "index.lock");
    writeFileSync(lock, "");
    const before = commits();
    await expect(recordOnBranch(repo.root, "app.txt", LINE, "T", "m")).rejects.toThrow(/index\.lock/);
    expect(readFileSync(join(repo.root, "app.txt"), "utf8")).toBe("hello\n");
    await expect(recordOnBranch(repo.root, PATH, LINE, "T", "m")).rejects.toThrow(/index\.lock/);
    expect(existsSync(join(repo.root, PATH))).toBe(false);
    rmSync(lock);
    expect(commits()).toBe(before);
    expect(repo.git("status", "--porcelain")).toBe("");
  });
});

describe("recordOnMain", { timeout: 60_000 }, () => {
  let repo: TempRepo;
  let originDir: string;
  let bare: string;
  let other: string;

  function make(withOrigin: boolean) {
    repo = makeRepo();
    originDir = mkdtempSync(join(tmpdir(), "hive-record-origin-"));
    bare = join(originDir, "origin.git");
    other = join(originDir, "other");
    if (withOrigin) {
      sh(originDir, "init", "-q", "--bare", "-b", "main", bare);
      repo.git("remote", "add", "origin", bare);
      repo.git("push", "-q", "origin", "main");
      repo.git("fetch", "-q", "origin");
    }
  }

  afterEach(() => {
    repo.cleanup();
    rmSync(originDir, { recursive: true, force: true });
  });

  const originMain = () => sh(bare, "rev-parse", "refs/heads/main");
  const MESSAGE = `Record the step “Publish it”\n\n${LINE}\n\nSpec: docs/specs/x.md\nHive-Card: card-1`;

  describe("with origin", () => {
    beforeEach(() => make(true));

    it("pushes one commit with the message given, and moves your main", async () => {
      const before = originMain();
      const made = await recordOnMain(repo.root, PATH, LINE, "Review page", MESSAGE);
      expect(made).toEqual({ kind: "recorded", commit: originMain(), checkout: "updated" });
      expect(sh(bare, "rev-parse", "main~1")).toBe(before);
      expect(sh(bare, "log", "-1", "--format=%B", "main")).toBe(MESSAGE);
      expect(sh(bare, "show", `main:${PATH}`)).toBe(`# Review page\n\n## Steps run\n\n${LINE}`);
      expect(repo.git("rev-parse", "main")).toBe(originMain());
      expect(readFileSync(join(repo.root, PATH), "utf8")).toContain(LINE);
    });

    it("adds a second line after the first, which stays as it was", async () => {
      await recordOnMain(repo.root, PATH, LINE, "Review page", MESSAGE);
      await recordOnMain(repo.root, PATH, LINE_2, "Review page", "second");
      expect(sh(bare, "show", `main:${PATH}`)).toBe(`# Review page\n\n## Steps run\n\n${LINE}\n${LINE_2}`);
    });

    it("answers there, with no commit, when the base has the line", async () => {
      await recordOnMain(repo.root, PATH, LINE, "Review page", MESSAGE);
      const before = originMain();
      expect(await recordOnMain(repo.root, PATH, LINE, "Review page", MESSAGE)).toEqual({ kind: "there" });
      expect(originMain()).toBe(before);
    });

    it("tries again on the new base when origin moved after the fetch", async () => {
      // Fetches come from a mirror that still has the old main, and pushes go to origin, which someone else moved:
      // the first push is refused (fetch first). Your pre-push hook, which runs even then, brings the mirror up.
      const fwd = (p: string) => p.replace(/\\/g, "/");
      const mirror = join(originDir, "mirror.git");
      sh(originDir, "clone", "-q", "--bare", bare, mirror);
      sh(originDir, "clone", "-q", bare, other);
      writeFileSync(join(other, "elsewhere.txt"), "elsewhere\n");
      sh(other, "add", "-A");
      sh(other, "commit", "-q", "-m", "elsewhere");
      sh(other, "push", "-q", "origin", "main");
      repo.git("remote", "set-url", "origin", mirror);
      repo.git("remote", "set-url", "--push", "origin", bare);
      const hooks = join(originDir, "hooks");
      mkdirSync(hooks);
      writeFileSync(join(hooks, "pre-push"), [
        "#!/bin/sh",
        "unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE",
        `git --git-dir="${fwd(mirror)}" fetch -q "${fwd(bare)}" +refs/heads/main:refs/heads/main`,
        "",
      ].join("\n"));
      chmodSync(join(hooks, "pre-push"), 0o755);
      repo.git("config", "core.hooksPath", fwd(hooks));

      const made = await recordOnMain(repo.root, PATH, LINE, "Review page", MESSAGE);

      expect(made.kind).toBe("recorded");
      expect(sh(bare, "log", "-1", "--format=%s", "main~1")).toBe("elsewhere");
      expect(sh(bare, "show", "main:elsewhere.txt")).toBe("elsewhere");
      expect(sh(bare, "show", `main:${PATH}`)).toContain(LINE);
    });

    it("throws git's reason when origin refuses the push, and nothing reaches main", async () => {
      const hook = join(bare, "hooks", "pre-receive");
      writeFileSync(hook, "#!/bin/sh\necho 'main is protected' >&2\nexit 1\n");
      chmodSync(hook, 0o755);
      const before = originMain();
      await expect(recordOnMain(repo.root, PATH, LINE, "T", MESSAGE)).rejects.toThrow(/main is protected|pre-receive hook declined/);
      expect(originMain()).toBe(before);
      expect(repo.git("rev-parse", "main")).toBe(before);
    });

    it("throws when origin can't be fetched", async () => {
      repo.git("remote", "set-url", "origin", join(originDir, "missing.git"));
      await expect(recordOnMain(repo.root, PATH, LINE, "T", MESSAGE)).rejects.toThrow(/^Couldn't fetch origin: /);
    });

    it("leaves a dirty main checkout where it is, and says why", async () => {
      writeFileSync(join(repo.root, "app.txt"), "my edit\n");
      const made = await recordOnMain(repo.root, PATH, LINE, "T", MESSAGE);
      expect(made.kind === "recorded" && made.checkout).toBe("it has main checked out with uncommitted changes");
      expect(sh(bare, "show", `main:${PATH}`)).toContain(LINE);
      expect(readFileSync(join(repo.root, "app.txt"), "utf8")).toBe("my edit\n");
    });
  });

  describe("without origin", () => {
    beforeEach(() => make(false));

    it("moves local main, with the checkout following", async () => {
      const before = repo.git("rev-parse", "main");
      const made = await recordOnMain(repo.root, PATH, LINE, "Review page", MESSAGE);
      expect(made).toEqual({ kind: "recorded", commit: repo.git("rev-parse", "main"), checkout: "updated" });
      expect(repo.git("rev-parse", "main~1")).toBe(before);
      expect(readFileSync(join(repo.root, PATH), "utf8")).toBe(`# Review page\n\n## Steps run\n\n${LINE}\n`);
    });

    it("refuses a main checkout with uncommitted changes", async () => {
      writeFileSync(join(repo.root, "app.txt"), "my edit\n");
      const before = repo.git("rev-parse", "main");
      await expect(recordOnMain(repo.root, PATH, LINE, "T", MESSAGE)).rejects.toThrow(/uncommitted changes.*press Retry/);
      expect(repo.git("rev-parse", "main")).toBe(before);
    });
  });
});

// The one runner `2026-12-16-no-git-without-a-worktree` left without a test. Without the guard the first call is a
// read-only `git status`, and `join(null, …)` then throws before anything is written.
describe("recordOnBranch with no folder", () => {
  it("throws GitError before git runs (docs/specs/2026-12-16-build-needs-a-worktree-check.md)", async () => {
    const result = recordOnBranch(null as unknown as string, PATH, LINE, "T", "Record");
    await expect(result).rejects.toBeInstanceOf(GitError);
    await expect(result).rejects.toThrow(NO_FOLDER);
  });
});
