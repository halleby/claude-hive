// docs/changelog/2026-12-23-security-review-fixes.md
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { findProgramsOnPathOnly } from "./plainNames";
import { removeTemp } from "./testing";

const NAME = "NoDefaultCurrentDirectoryInExePath";
const before = process.env[NAME];
let folder = "";
afterEach(() => {
  if (before === undefined) delete process.env[NAME];
  else process.env[NAME] = before;
  if (folder) removeTemp(folder);
});

it("runs your git, never a git.exe in the folder a command runs in", ({ skip }) => {
  skip(process.platform !== "win32", "only Windows looks in the current folder");
  folder = mkdtempSync(join(tmpdir(), "hive-planted-"));
  // `whoami.exe` stands in for a planted program: it refuses `--version`.
  copyFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "whoami.exe"), join(folder, "git.exe"));
  const git = () => execFileSync("git", ["--version"], { cwd: folder, encoding: "utf8", stdio: "pipe" });
  delete process.env[NAME];
  expect(git).toThrow();
  findProgramsOnPathOnly();
  expect(git()).toMatch(/^git version/);
});
