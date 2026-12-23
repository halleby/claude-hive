// Windows looks for a program named without a folder, such as `git`, in the folder the command runs in before it looks
// on PATH. The hive runs git, node and npm inside your repos and their worktrees, so a `git.exe` committed to a repo
// would run instead of yours. This turns that off for the hive and everything it starts, as Claude Code does for its own
// commands (docs/changelog/2026-12-23-security-review-fixes.md). Elsewhere the variable means nothing.
export function findProgramsOnPathOnly(env: NodeJS.ProcessEnv = process.env): void {
  env.NoDefaultCurrentDirectoryInExePath = "1";
}
