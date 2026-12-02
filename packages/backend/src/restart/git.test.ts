// The restart's git on throwaway repos with a bare origin (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
// What's running, and what's new): never the hive's own checkout.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeRepo, removeTemp, type TempRepo } from "../testing";
import {
  commitOf, commitsBetween, currentBranch, fastForward, fetchMain, hasOrigin, lockChanged, lockHash, ownCheckout, refusal,
  resetKeep, showFile,
} from "./git";

const sh = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();

describe("the restart's git", { timeout: 60_000 }, () => {
  let repo: TempRepo;
  let base: string;
  let bare: string;
  let other: string;
  let running: string;

  /** A commit pushed to origin from another clone, as if it landed elsewhere. */
  function pushElsewhere(file: string, content: string, subject: string): string {
    sh(other, "pull", "-q", "origin", "main");
    writeFileSync(join(other, file), content);
    sh(other, "add", "-A");
    sh(other, "commit", "-q", "-m", subject);
    sh(other, "push", "-q", "origin", "main");
    return sh(other, "rev-parse", "HEAD");
  }

  beforeEach(() => {
    repo = makeRepo();
    writeFileSync(join(repo.root, "package-lock.json"), '{ "lockfileVersion": 3 }\n');
    writeFileSync(join(repo.root, "notes.txt"), "notes\n");
    repo.git("add", "-A");
    repo.git("commit", "-q", "-m", "lock");
    repo.git("config", "maintenance.auto", "false");
    base = mkdtempSync(join(tmpdir(), "hive-restart-git-"));
    bare = join(base, "origin.git");
    sh(base, "init", "-q", "--bare", "-b", "main", bare);
    repo.git("remote", "add", "origin", bare);
    repo.git("push", "-q", "origin", "main");
    repo.git("fetch", "-q", "origin");
    other = join(base, "other");
    sh(base, "clone", "-q", bare, other);
    sh(other, "config", "core.autocrlf", "false");
    running = repo.git("rev-parse", "HEAD");
  });
  afterEach(() => {
    repo.cleanup();
    removeTemp(base);
  });

  it("finds the checkout from a folder inside it, and nothing outside one", async () => {
    const found = await ownCheckout(repo.root);
    expect(found && (await commitOf(found, "HEAD"))).toBe(running);
    expect(await ownCheckout(base)).toBeNull();
  });

  it("counts running..origin/main, not HEAD..origin/main: a landing that moved main doesn't hide what the hive lacks", async () => {
    const first = pushElsewhere("a.txt", "a\n", "First");
    const second = pushElsewhere("b.txt", "b\n", "Second");
    expect(await fetchMain(repo.root)).toEqual({ ok: true });
    // A landed card moved your main to the first one already.
    repo.git("merge", "-q", "--ff-only", first);
    const origin = await commitOf(repo.root, "refs/remotes/origin/main");
    expect(origin).toBe(second);
    const fromRunning = await commitsBetween(repo.root, running, origin!);
    expect(fromRunning.count).toBe(2);
    expect(fromRunning.commits.map((c) => c.subject)).toEqual(["Second", "First"]);
    expect(fromRunning.commits[0]).toMatchObject({ sha: second });
    expect(Number.isNaN(Date.parse(fromRunning.commits[0]!.at))).toBe(false);
    expect((await commitsBetween(repo.root, "HEAD", origin!)).count).toBe(1);
    expect(await commitsBetween(repo.root, origin!, origin!)).toEqual({ commits: [], count: 0 });
  });

  it("lists the newest 20 by name and counts the rest", async () => {
    for (let i = 1; i <= 22; i++) {
      writeFileSync(join(other, "n.txt"), `${i}\n`);
      sh(other, "commit", "-qam", `Commit ${i}`, "--allow-empty");
    }
    sh(other, "push", "-q", "origin", "main");
    await fetchMain(repo.root);
    const between = await commitsBetween(repo.root, running, "origin/main");
    expect(between.count).toBe(22);
    expect(between.commits).toHaveLength(20);
    expect(between.commits[0]!.subject).toBe("Commit 22");
  });

  it("refuses changed tracked files, naming the first and counting the rest; untracked files don't refuse", async () => {
    expect(await refusal(repo.root)).toBeNull();
    writeFileSync(join(repo.root, "untracked.txt"), "new\n");
    expect(await refusal(repo.root)).toBeNull();
    writeFileSync(join(repo.root, "app.txt"), "changed\n");
    expect(await refusal(repo.root)).toBe("Can't update: app.txt is changed in the hive's checkout.");
    writeFileSync(join(repo.root, "notes.txt"), "changed\n");
    repo.git("add", "notes.txt");
    expect(await refusal(repo.root)).toBe("Can't update: app.txt and 1 more file are changed in the hive's checkout.");
    writeFileSync(join(repo.root, "package-lock.json"), "{}\n");
    expect(await refusal(repo.root)).toBe("Can't update: app.txt and 2 more files are changed in the hive's checkout.");
  });

  it("refuses another branch, a detached HEAD, and a main origin/main lacks", async () => {
    repo.git("switch", "-q", "-c", "side");
    expect(await currentBranch(repo.root)).toBe("side");
    expect(await refusal(repo.root)).toBe("Can't update: the hive's checkout is on side, not main.");
    repo.git("switch", "-q", "--detach", "main");
    expect(await refusal(repo.root)).toBe("Can't update: the hive's checkout isn't on a branch.");
    repo.git("switch", "-q", "main");
    repo.git("commit", "-q", "--allow-empty", "-m", "Local only");
    expect(await refusal(repo.root)).toBe("Can't update: main has 1 commit origin/main doesn't have. Push it first.");
  });

  it("knows a checkout with no origin: a plain restart, never ahead of anything", async () => {
    repo.git("remote", "remove", "origin");
    expect(await hasOrigin(repo.root)).toBe(false);
    repo.git("commit", "-q", "--allow-empty", "-m", "Local only");
    expect(await refusal(repo.root)).toBeNull();
  });

  it("fast-forwards main to origin/main and puts it back with reset --keep, keeping uncommitted work", async () => {
    const next = pushElsewhere("a.txt", "a\n", "New");
    await fetchMain(repo.root);
    expect(await fastForward(repo.root)).toEqual({ ok: true, moved: true });
    expect(await commitOf(repo.root, "HEAD")).toBe(next);
    expect(await fastForward(repo.root)).toEqual({ ok: true, moved: false });
    writeFileSync(join(repo.root, "scratch.txt"), "mine\n");
    expect(await resetKeep(repo.root, running)).toEqual({ ok: true });
    expect(await commitOf(repo.root, "HEAD")).toBe(running);
    expect(sh(repo.root, "status", "--porcelain")).toContain("scratch.txt");
  });

  it("refuses a fast-forward an untracked file would be overwritten by, and says so", async () => {
    pushElsewhere("clash.txt", "theirs\n", "Clash");
    await fetchMain(repo.root);
    writeFileSync(join(repo.root, "clash.txt"), "mine\n");
    const ff = await fastForward(repo.root);
    expect(ff.ok).toBe(false);
    expect(ff.ok === false && ff.reason).toMatch(/clash\.txt/);
  });

  it("says a fetch failed with git's reason", async () => {
    repo.git("remote", "set-url", "origin", join(base, "missing.git"));
    const fetched = await fetchMain(repo.root);
    expect(fetched.ok).toBe(false);
  });

  it("reads the lockfile against the stamp without regard to case, and by the diff when there's no stamp", async () => {
    const stampPath = join(base, "installed-package-lock.sha256");
    const hash = lockHash(repo.root)!;
    expect(hash).toBe(createHash("sha256").update('{ "lockfileVersion": 3 }\n').digest("hex"));
    // `hive` writes uppercase hex with no newline.
    writeFileSync(stampPath, hash.toUpperCase());
    expect(await lockChanged(repo.root, running, running, stampPath)).toBe(false);

    // A new commit that changes the lock: the diff says so while main hasn't moved.
    const next = pushElsewhere("package-lock.json", '{ "lockfileVersion": 3, "x": 1 }\n', "Bump");
    await fetchMain(repo.root);
    expect(await lockChanged(repo.root, running, next, stampPath)).toBe(true);
    // Moved there, the lock on disk no longer matches what's installed.
    await fastForward(repo.root);
    expect(await lockChanged(repo.root, running, next, stampPath)).toBe(true);
    await resetKeep(repo.root, running);

    // A new commit that leaves the lock alone.
    const plain = pushElsewhere("c.txt", "c\n", "Plain");
    await fetchMain(repo.root);
    expect(await lockChanged(repo.root, next, plain, stampPath)).toBe(false);

    // No stamp: the diff between the two commits decides.
    const missing = join(base, "no-stamp");
    expect(await lockChanged(repo.root, running, next, missing)).toBe(true);
    expect(await lockChanged(repo.root, next, plain, missing)).toBe(false);
  });

  it("shows a file as it is at a commit", async () => {
    expect(await showFile(repo.root, running, "app.txt")).toBe("hello\n");
    expect(await showFile(repo.root, running, "missing.txt")).toBeNull();
  });
});
