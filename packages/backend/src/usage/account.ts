// Where Claude Code keeps its files, and who it says is signed in
// (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription). Only the display name and the
// organization name leave this file, and only to name a personal subscription: never the email or an id.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Claude Code's projects folder and its config file: under `$CLAUDE_CONFIG_DIR` when it is set, else the home folder. */
export function claudePaths(env: NodeJS.ProcessEnv, home: string): { projects: string; config: string } {
  const dir = env.CLAUDE_CONFIG_DIR?.trim();
  if (dir) return { projects: join(dir, "projects"), config: join(dir, ".claude.json") };
  return { projects: join(home, ".claude", "projects"), config: join(home, ".claude.json") };
}

/** What `.claude.json`'s `oauthAccount` says about the user. */
export interface ClaudeUser {
  displayName: string | null;
  organizationName: string | null;
}

/** The signed-in user's names from `.claude.json`: null for a missing file, no account, or a file that doesn't parse. */
export async function readClaudeUser(file: string): Promise<ClaudeUser | null> {
  let account: unknown;
  try {
    account = (JSON.parse(await readFile(file, "utf8")) as { oauthAccount?: unknown } | null)?.oauthAccount;
  } catch {
    return null;
  }
  if (!account || typeof account !== "object") return null;
  const { displayName, organizationName } = account as { displayName?: unknown; organizationName?: unknown };
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return { displayName: text(displayName), organizationName: text(organizationName) };
}
