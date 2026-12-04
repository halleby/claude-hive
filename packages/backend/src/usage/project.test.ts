// Which project a transcript line counts under (docs/specs/2026-12-03-usage-history-on-the-usage-page.md, Which project
// a message counts under): the five rules in order, on temp folders, and Windows paths on a probe of their own.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { removeTemp } from "../testing";
import { fsProbe, projectName, projectResolver, resolveProject, type PathProbe } from "./project";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "hive-usage-project-"));
});
afterEach(() => removeTemp(root));

function folder(...parts: string[]): string {
  const p = join(root, ...parts);
  mkdirSync(p, { recursive: true });
  return p;
}

describe("resolveProject", () => {
  it("1. counts a worktree under the folder above .claude, even once the worktree is gone", () => {
    const repo = folder("hive");
    mkdirSync(join(repo, ".git"));
    const worktree = folder("hive", ".claude", "worktrees", "card-1");
    expect(resolveProject(worktree, [], fsProbe)).toBe(repo);
    expect(resolveProject(join(worktree, "packages", "backend"), [], fsProbe)).toBe(repo);
    removeTemp(worktree);
    expect(resolveProject(worktree, [], fsProbe)).toBe(repo);
  });

  it("1. spells a worktree's repo as the hive project's path when it is one", () => {
    const repo = folder("hive");
    const projects = [{ name: "claude-hive", path: repo }];
    expect(resolveProject(join(repo, ".claude", "worktrees", "gone"), projects, fsProbe)).toBe(repo);
  });

  it("2. counts a path at or inside a hive project's path under that project", () => {
    const repo = folder("app");
    const projects = [{ name: "App", path: repo }];
    expect(resolveProject(repo, projects, fsProbe)).toBe(repo);
    expect(resolveProject(folder("app", "src"), projects, fsProbe)).toBe(repo);
    // Inside, even when that folder is gone.
    expect(resolveProject(join(repo, "gone"), projects, fsProbe)).toBe(repo);
    // A sibling whose name starts the same isn't inside.
    expect(resolveProject(folder("app-two"), projects, fsProbe)).toBe(join(root, "app-two"));
  });

  it("2. counts a hive project's own folder under it after the folder is gone", () => {
    const gone = join(root, "moved-away");
    const projects = [{ name: "Moved", path: gone }];
    expect(resolveProject(gone, projects, fsProbe)).toBe(gone);
    expect(resolveProject(join(gone, "src"), projects, fsProbe)).toBe(gone);
    // Spelled another way on Windows, it still counts under the project's own spelling.
    const probe = windowsProbe([]);
    expect(resolveProject("c:/users/x/gone-repo", [{ name: "Gone", path: "C:\\Users\\X\\gone-repo" }], probe))
      .toBe("C:\\Users\\X\\gone-repo");
  });

  it("3. counts a folder under the nearest repo above it", () => {
    const repo = folder("other-repo");
    mkdirSync(join(repo, ".git"));
    expect(resolveProject(folder("other-repo", "deep", "er"), [], fsProbe)).toBe(repo);
    expect(resolveProject(repo, [], fsProbe)).toBe(repo);
  });

  it("3. counts a linked worktree under its main checkout, through its .git file", () => {
    const main = folder("main-repo");
    mkdirSync(join(main, ".git", "worktrees", "side"), { recursive: true });
    const linked = folder("elsewhere", "side");
    writeFileSync(join(linked, ".git"), `gitdir: ${join(main, ".git", "worktrees", "side")}\n`);
    expect(resolveProject(join(linked), [], fsProbe)).toBe(main);
    expect(resolveProject(folder("elsewhere", "side", "src"), [], fsProbe)).toBe(main);
  });

  it("3. counts a .git file that isn't a linked worktree under its own folder", () => {
    const sub = folder("super", "sub");
    writeFileSync(join(sub, ".git"), "gitdir: ../.git/modules/sub\n");
    expect(resolveProject(sub, [], fsProbe)).toBe(sub);
  });

  it("4. counts a folder with no repo under itself", () => {
    const plain = folder("ClaudeCode", "clau-apps");
    expect(resolveProject(plain, [], fsProbe)).toBe(plain);
  });

  it("5. counts a gone folder with no repo above it under Other folders", () => {
    expect(resolveProject(join(root, "gone", "away"), [], fsProbe)).toBe("");
    expect(resolveProject(null, [], fsProbe)).toBe("");
  });
});

/** A Windows disk in memory: folders and files by lowercased path with forward slashes. */
function windowsProbe(dirs: string[], files: Record<string, string> = {}): PathProbe {
  const key = (p: string) => p.replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "");
  const d = new Set(dirs.map(key));
  const f = new Map(Object.entries(files).map(([k, v]) => [key(k), v]));
  return {
    platform: "win32",
    exists: (p) => d.has(key(p)) || f.has(key(p)),
    isDir: (p) => d.has(key(p)),
    readFile: (p) => f.get(key(p)) ?? null,
  };
}

describe("resolveProject on Windows", () => {
  it("compares paths case-insensitively and with either slash", () => {
    const probe = windowsProbe(["C:\\Users\\X\\ClaudeCode", "C:\\Users\\X\\ClaudeCode\\hive", "C:\\Users\\X\\ClaudeCode\\hive\\src"]);
    const projects = [{ name: "claude-hive", path: "C:\\Users\\X\\ClaudeCode\\hive" }];
    expect(resolveProject("c:/users/x/claudecode/hive/src", projects, probe)).toBe("C:\\Users\\X\\ClaudeCode\\hive");
    expect(resolveProject("c:\\users\\x\\CLAUDECODE\\hive\\.Claude\\Worktrees\\card", projects, probe))
      .toBe("C:\\Users\\X\\ClaudeCode\\hive");
    expect(resolveProject("C:\\Users\\X\\ClaudeCode", projects, probe)).toBe("C:\\Users\\X\\ClaudeCode");
  });

  it("follows a .git file to its main checkout", () => {
    const probe = windowsProbe(
      ["C:\\repo", "C:\\repo\\.git", "D:\\wt"],
      { "D:\\wt\\.git": "gitdir: C:/repo/.git/worktrees/wt\n" },
    );
    expect(resolveProject("D:\\wt", [], probe)).toBe("C:\\repo");
    expect(resolveProject("D:\\wt", [{ name: "Repo", path: "C:\\repo" }], probe)).toBe("C:\\repo");
  });

  it("counts a gone folder under Other folders", () => {
    expect(resolveProject("C:\\Users\\X\\gone", [], windowsProbe(["C:\\Users\\X"]))).toBe("");
  });
});

describe("projectResolver", () => {
  it("asks the disk once per cwd", () => {
    let asked = 0;
    const probe: PathProbe = { ...windowsProbe(["C:\\a"]), isDir: (p) => (asked++, p.toLowerCase() === "c:\\a") };
    const resolve = projectResolver([], probe);
    expect(resolve("C:\\a")).toBe("C:\\a");
    const first = asked;
    expect(resolve("C:\\a")).toBe("C:\\a");
    expect(asked).toBe(first);
  });
});

describe("projectName", () => {
  it("names a hive project by its name, a folder by its own name, and \"\" as Other folders", () => {
    const projects = [{ name: "claude-hive", path: "C:\\Users\\X\\ClaudeCode\\hive" }];
    expect(projectName("c:/users/x/claudecode/hive", projects, "win32")).toBe("claude-hive");
    expect(projectName("C:\\Users\\X\\ClaudeCode", projects, "win32")).toBe("ClaudeCode");
    expect(projectName("/home/x/clau-apps", [], "linux")).toBe("clau-apps");
    expect(projectName("", projects, "win32")).toBe("Other folders");
  });
});
