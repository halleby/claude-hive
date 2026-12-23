// The one worktree removal and the start sweep's folder list, on throwaway repos
// (docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md). A junction needs no rights on Windows; elsewhere
// symlinkSync's "junction" makes a plain symlink, which the removal treats the same way.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeRepo, removeTemp, type TempRepo } from "../testing";
import { createCardWorktree, removeWorktree } from "./index";
import { removeCardWorktree } from "./ship";
import { insideWorktreesFolder, leftoverWorktreeFolders, removeWorktreeFolder } from "./worktreeRemoval";

describe("the worktree removal", () => {
  let repo: TempRepo;
  let outside: string;

  beforeEach(() => {
    repo = makeRepo();
    outside = mkdtempSync(join(tmpdir(), "hive-outside-"));
    mkdirSync(join(outside, "shared", "deep"), { recursive: true });
    writeFileSync(join(outside, "shared", "tool.txt"), "keep me\n");
    writeFileSync(join(outside, "shared", "deep", "lib.txt"), "keep me too\n");
  });
  afterEach(() => {
    repo.cleanup();
    removeTemp(outside);
  });

  const listed = () => repo.git("worktree", "list", "--porcelain");
  const name = (path: string) => path.replace(/\\/g, "/").split("/").at(-1)!;

  it("removes a worktree with a junction to a folder outside it, and the outside folder keeps its files", async () => {
    const { worktreePath } = await createCardWorktree(repo.root, "card-a");
    mkdirSync(join(worktreePath, "node_modules"));
    symlinkSync(join(outside, "shared"), join(worktreePath, "toolchains"), "junction");
    symlinkSync(join(outside, "shared"), join(worktreePath, "node_modules", "pkg"), "junction");

    await removeWorktreeFolder(repo.root, worktreePath);

    expect(existsSync(worktreePath)).toBe(false);
    expect(listed()).not.toContain(name(worktreePath));
    expect(readdirSync(join(outside, "shared")).sort()).toEqual(["deep", "tool.txt"]);
    expect(readdirSync(join(outside, "shared", "deep"))).toEqual(["lib.txt"]);
  });

  it("removes a worktree with an untracked file at a path over 260 characters", async () => {
    const { worktreePath } = await createCardWorktree(repo.root, "card-b");
    let dir = worktreePath;
    while (dir.length < 300) dir = join(dir, "a-long-folder-name-for-windows");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "untracked.txt"), "x\n");

    await removeWorktreeFolder(repo.root, worktreePath);

    expect(existsSync(worktreePath)).toBe(false);
    expect(listed()).not.toContain(name(worktreePath));
  });

  it("deletes a folder in .claude/worktrees/ that git doesn't know, though git fails on it", async () => {
    const folder = join(repo.root, ".claude", "worktrees", "left-over");
    mkdirSync(join(folder, "src"), { recursive: true });
    writeFileSync(join(folder, "src", "a.txt"), "a\n");
    symlinkSync(join(outside, "shared"), join(folder, "src", "link"), "junction");

    await removeWorktreeFolder(repo.root, folder);

    expect(existsSync(folder)).toBe(false);
    expect(readdirSync(join(outside, "shared")).sort()).toEqual(["deep", "tool.txt"]);
  });

  it("gives git's reason and deletes nothing outside .claude/worktrees/", async () => {
    const folder = join(repo.root, "not-a-worktree");
    mkdirSync(folder);
    writeFileSync(join(folder, "keep.txt"), "keep\n");

    await expect(removeWorktreeFolder(repo.root, folder)).rejects.toThrow(/not a working tree/i);
    expect(existsSync(join(folder, "keep.txt"))).toBe(true);
  });

  it("deletes nothing when .claude leads out of the repo through a link", async () => {
    mkdirSync(join(outside, "elsewhere", "worktrees", "x"), { recursive: true });
    writeFileSync(join(outside, "elsewhere", "worktrees", "x", "keep.txt"), "keep\n");
    symlinkSync(join(outside, "elsewhere"), join(repo.root, ".claude"), "junction");

    await expect(removeWorktreeFolder(repo.root, join(repo.root, ".claude", "worktrees", "x")))
      .rejects.toThrow(/not a working tree/i);
    expect(existsSync(join(outside, "elsewhere", "worktrees", "x", "keep.txt"))).toBe(true);
  });

  it("succeeds when the folder is already gone, and git forgets it", async () => {
    const { worktreePath } = await createCardWorktree(repo.root, "card-c");
    removeTemp(worktreePath);

    await removeWorktreeFolder(repo.root, worktreePath);

    expect(listed()).not.toContain(name(worktreePath));
  });

  it("is what removeWorktree does", async () => {
    const { worktreePath } = await createCardWorktree(repo.root, "card-d");
    symlinkSync(join(outside, "shared"), join(worktreePath, "toolchains"), "junction");

    await removeWorktree(repo.root, worktreePath);

    expect(existsSync(worktreePath)).toBe(false);
    expect(existsSync(join(outside, "shared", "tool.txt"))).toBe(true);
  });

  it("removeCardWorktree removes the folder and the branch", async () => {
    const { worktreePath, branch } = await createCardWorktree(repo.root, "card-e");
    symlinkSync(join(outside, "shared"), join(worktreePath, "toolchains"), "junction");

    await removeCardWorktree(repo.root, worktreePath, branch);

    expect(existsSync(worktreePath)).toBe(false);
    expect(repo.git("branch", "--list", branch)).toBe("");
    expect(existsSync(join(outside, "shared", "tool.txt"))).toBe(true);
  });

  it("removeCardWorktree deletes the branch even when the folder stays, and throws the removal's reason", async () => {
    // A folder outside .claude/worktrees/ that git doesn't know: git refuses it and nothing deletes it.
    const folder = join(repo.root, "elsewhere");
    mkdirSync(folder);
    repo.git("branch", "hive/stays");

    await expect(removeCardWorktree(repo.root, folder, "hive/stays")).rejects.toThrow(/not a working tree/i);
    expect(repo.git("branch", "--list", "hive/stays")).toBe("");
    expect(existsSync(folder)).toBe(true);
  });

  it("removeCardWorktree gives both reasons when the folder and the branch both stay", async () => {
    const folder = join(repo.root, "elsewhere");
    mkdirSync(folder);

    const error = await removeCardWorktree(repo.root, folder, "hive/never-was").catch((e: unknown) => e as Error);
    expect(error).toBeInstanceOf(Error);
    expect(error!.message).toMatch(/^The worktree: .*not a working tree.* The branch: .*hive\/never-was/is);
  });
});

describe("insideWorktreesFolder", () => {
  const root = join(tmpdir(), "repo");

  it("is true only strictly inside <root>/.claude/worktrees/", () => {
    expect(insideWorktreesFolder(root, join(root, ".claude", "worktrees", "a"))).toBe(true);
    expect(insideWorktreesFolder(root, join(root, ".claude", "worktrees", "a", "b"))).toBe(true);
    expect(insideWorktreesFolder(root, join(root, ".claude", "worktrees"))).toBe(false);
    expect(insideWorktreesFolder(root, join(root, ".claude", "worktrees-x", "a"))).toBe(false);
    expect(insideWorktreesFolder(root, join(root, ".claude", "worktrees", "..", "a"))).toBe(false);
    expect(insideWorktreesFolder(root, root)).toBe(false);
  });

  it.runIf(process.platform === "win32")("compares paths case-insensitively on Windows", () => {
    expect(insideWorktreesFolder(root, join(root.toUpperCase(), ".Claude", "Worktrees", "a"))).toBe(true);
  });
});

describe("leftoverWorktreeFolders", () => {
  let repo: TempRepo;
  let outside: string;

  beforeEach(() => {
    repo = makeRepo();
    outside = mkdtempSync(join(tmpdir(), "hive-outside-"));
  });
  afterEach(() => {
    repo.cleanup();
    removeTemp(outside);
  });

  const worktrees = () => join(repo.root, ".claude", "worktrees");

  it("is empty when .claude/worktrees/ is missing", async () => {
    expect(await leftoverWorktreeFolders(repo.root, [])).toEqual([]);
  });

  it("names only the folder git doesn't list and no card points to", async () => {
    const { worktreePath: listedPath } = await createCardWorktree(repo.root, "listed");
    const carded = join(worktrees(), "carded");
    const left = join(worktrees(), "left");
    mkdirSync(carded);
    mkdirSync(left);
    writeFileSync(join(worktrees(), "a-file.txt"), "x\n");
    symlinkSync(outside, join(worktrees(), "a-link"), "junction");

    expect(await leftoverWorktreeFolders(repo.root, [carded])).toEqual([left]);
    expect(existsSync(listedPath)).toBe(true);
  });

  // docs/changelog/2026-12-23-security-review-fixes.md
  it("keeps a folder that is a repo of its own or another repo's worktree, and names one whose git is gone", async () => {
    const clone = join(worktrees(), "clone");
    mkdirSync(join(clone, ".git"), { recursive: true });
    const elsewhere = join(worktrees(), "elsewhere");
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, ".git"), `gitdir: ${outside}\n`);
    const half = join(worktrees(), "half-removed");
    mkdirSync(half);
    writeFileSync(join(half, ".git"), `gitdir: ${join(repo.root, ".git", "worktrees", "gone")}\n`);
    expect(await leftoverWorktreeFolders(repo.root, [])).toEqual([half]);
  });

  it("keeps a folder that holds a listed worktree or a card's path deeper inside it", async () => {
    mkdirSync(join(worktrees(), "nest"), { recursive: true });
    repo.git("worktree", "add", "-q", join(worktrees(), "nest", "inner"), "-b", "inner");
    mkdirSync(join(worktrees(), "kept", "deeper"), { recursive: true });

    expect(await leftoverWorktreeFolders(repo.root, [join(worktrees(), "kept", "deeper")])).toEqual([]);
  });

  it("matches git's C:/ paths and a card's path in another case", async () => {
    await createCardWorktree(repo.root, "listed");
    const carded = join(worktrees(), "carded");
    mkdirSync(carded);
    const keep = process.platform === "win32" ? carded.toUpperCase() : carded;

    expect(await leftoverWorktreeFolders(repo.root, [keep])).toEqual([]);
  });

  it("throws when .claude/worktrees/ leads out of the repo through a link, and names nothing there", async () => {
    mkdirSync(join(outside, "theirs", "a-folder"), { recursive: true });
    mkdirSync(join(repo.root, ".claude"));
    symlinkSync(join(outside, "theirs"), worktrees(), "junction");

    await expect(leftoverWorktreeFolders(repo.root, [])).rejects.toThrow(/leads elsewhere through a link/);
    expect(existsSync(join(outside, "theirs", "a-folder"))).toBe(true);
  });

  it("throws when git can't list the worktrees", async () => {
    const root = join(outside, "broken");
    mkdirSync(join(root, ".claude", "worktrees", "x"), { recursive: true });
    writeFileSync(join(root, ".git"), "gitdir: ./nowhere\n");

    await expect(leftoverWorktreeFolders(root, [])).rejects.toThrow();
  });
});
