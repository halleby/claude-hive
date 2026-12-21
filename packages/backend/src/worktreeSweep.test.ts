// The worktree sweep at each start: the folders in a project's .claude/worktrees/ that git doesn't list and no card
// points to go, within WORKTREE_SWEEP_LIMIT_MS (docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md,
// The sweep), on real repos in temp folders.
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, WORKTREE_SWEEP_LIMIT_MS, type GitService } from "./hive";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, removeTemp, type TempRepo } from "./testing";

describe("the worktree sweep", () => {
  let db: HiveDb;
  let hive: Hive;
  let repo: TempRepo;
  let other: TempRepo;
  let outside: string;
  let format: ReturnType<typeof makeSpecFormat>;
  let logged: string[];

  const role = (name: string): Role => ({ name, model: "opus", kind: "work", instructions: `Be the ${name}.` });
  const newHive = (gitService: GitService = git) => new Hive({
    db, hub: new EventHub(), git: gitService, runner: new FakeRunner(), probe: new FakeProbe(), role,
    log: (m) => logged.push(m), specFormatDir: format.dir, today: () => "2026-12-20",
  });
  const worktrees = (root: string) => join(root, ".claude", "worktrees");
  const folder = (root: string, name: string) => {
    const path = join(worktrees(root), name);
    mkdirSync(join(path, "src"), { recursive: true });
    writeFileSync(join(path, "src", "a.txt"), "a\n");
    return path;
  };
  const card = (id: string, projectId: string, worktreePath: string) => db.insertCard({
    id, projectId, title: id, ideaTitle: id, ideaText: "An idea.", lane: "build", state: "working", branch: `hive/${id}`,
    worktreePath, brief: null, moveError: null, specPath: null, reviewedSpecHash: null, reviewApplying: false,
    plan: null, build: null, check: null, setup: null, port: null, feedback: null, appStopped: false, landing: null,
    landed: null, shipAfterCheck: false,
  });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    format = makeSpecFormat();
    repo = makeRepo();
    other = makeRepo();
    outside = mkdtempSync(join(tmpdir(), "hive-outside-"));
    mkdirSync(join(outside, "toolchains"));
    writeFileSync(join(outside, "toolchains", "gcc.txt"), "keep\n");
    logged = [];
    db.insertProject({ id: "p", name: "repo", path: repo.root, trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertProject({ id: "q", name: "other", path: other.root, trustWarning: false, color: "red", icon: "anchor", notify: true });
    hive = newHive();
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    other.cleanup();
    removeTemp(outside);
    format.cleanup();
    db.close();
  });

  it("removes only the folder git doesn't list and no card points to, and logs it", async () => {
    const left = folder(repo.root, "left");
    symlinkSync(join(outside, "toolchains"), join(left, "toolchains"), "junction");
    const { worktreePath: listed } = await git.createCardWorktree(repo.root, "listed");
    const carded = folder(repo.root, "carded");
    card("c1", "p", carded);

    await hive.sweepWorktreeFolders();

    expect(existsSync(left)).toBe(false);
    expect(existsSync(listed)).toBe(true);
    expect(existsSync(carded)).toBe(true);
    expect(existsSync(join(outside, "toolchains", "gcc.txt"))).toBe(true);
    expect(logged).toEqual([`Removed the leftover folder ${left}.`]);
  });

  it("keeps a folder a card of another project points to", async () => {
    const carded = folder(repo.root, "carded");
    card("c1", "q", carded);

    await hive.sweepWorktreeFolders();

    expect(existsSync(carded)).toBe(true);
    expect(logged).toEqual([]);
  });

  it("skips a project whose worktree list fails, and sweeps the others", async () => {
    const broken = folder(repo.root, "left");
    const left = folder(other.root, "left");
    hive.close();
    hive = newHive({
      ...git,
      leftoverWorktreeFolders: (root, keep) => root === repo.root
        ? Promise.reject(new Error("not a git repository")) : git.leftoverWorktreeFolders(root, keep),
    });

    await hive.sweepWorktreeFolders();

    expect(existsSync(broken)).toBe(true);
    expect(existsSync(left)).toBe(false);
    expect(logged).toEqual([
      "The worktree sweep skipped repo: not a git repository.",
      `Removed the leftover folder ${left}.`,
    ]);
  });

  it("logs a folder it couldn't remove, and goes on", async () => {
    const first = folder(repo.root, "a-first");
    const second = folder(repo.root, "b-second");
    hive.close();
    hive = newHive({
      ...git,
      removeWorktree: (root, worktree) => worktree === first
        ? Promise.reject(new Error("The folder is still there.")) : git.removeWorktree(root, worktree),
    });

    await hive.sweepWorktreeFolders();

    expect(existsSync(first)).toBe(true);
    expect(existsSync(second)).toBe(false);
    expect(logged).toEqual([
      `Couldn't remove the leftover folder ${first}: The folder is still there.`,
      `Removed the leftover folder ${second}.`,
    ]);
  });

  it("starts no new folder past its limit, and the next start removes the rest", async () => {
    const first = folder(repo.root, "a-first");
    const second = folder(repo.root, "b-second");
    const third = folder(other.root, "c-third");
    let now = 0;
    hive.close();
    hive = newHive({
      ...git,
      // The first removal takes the whole limit.
      removeWorktree: async (root, worktree) => {
        await git.removeWorktree(root, worktree);
        now += WORKTREE_SWEEP_LIMIT_MS;
      },
    });

    await hive.sweepWorktreeFolders(() => now);

    expect(existsSync(first)).toBe(false);
    expect(existsSync(second)).toBe(true);
    expect(existsSync(third)).toBe(true);
    expect(logged).toEqual([
      `Removed the leftover folder ${first}.`,
      "The worktree sweep stopped at its 30 s limit. The next start removes the rest.",
    ]);

    logged = [];
    hive.close();
    hive = newHive();
    await hive.sweepWorktreeFolders();
    expect(existsSync(second)).toBe(false);
    expect(existsSync(third)).toBe(false);
  });

  it("does nothing in a project with no .claude/worktrees/", async () => {
    await hive.sweepWorktreeFolders();
    expect(logged).toEqual([]);
  });
});
