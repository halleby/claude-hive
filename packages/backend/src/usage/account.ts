// Where Claude Code keeps its files, and the account it is signed in with
// (docs/specs/2026-12-03-usage-history-on-the-usage-page.md, The account). Only the account's display name and its
// plan leave this file: never the email or an id.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { UsageAccount } from "@hive/shared";

/** Claude Code's projects folder and its config file: under `$CLAUDE_CONFIG_DIR` when it is set, else the home folder. */
export function claudePaths(env: NodeJS.ProcessEnv, home: string): { projects: string; config: string } {
  const dir = env.CLAUDE_CONFIG_DIR?.trim();
  if (dir) return { projects: join(dir, "projects"), config: join(dir, ".claude.json") };
  return { projects: join(home, ".claude", "projects"), config: join(home, ".claude.json") };
}

/** The plan's name for `oauthAccount.organizationType`; anything else has none. */
const PLANS: Record<string, string> = {
  claude_max: "Max plan",
  claude_pro: "Pro plan",
  claude_team: "Team plan",
  claude_enterprise: "Enterprise plan",
};

/** The signed-in account from `.claude.json`: null for a missing file, no display name, or a file that doesn't parse. */
export async function readAccount(file: string): Promise<UsageAccount | null> {
  let account: unknown;
  try {
    account = (JSON.parse(await readFile(file, "utf8")) as { oauthAccount?: unknown } | null)?.oauthAccount;
  } catch {
    return null;
  }
  if (!account || typeof account !== "object") return null;
  const { displayName, organizationType } = account as { displayName?: unknown; organizationType?: unknown };
  if (typeof displayName !== "string" || !displayName.trim()) return null;
  const plan = typeof organizationType === "string" ? PLANS[organizationType] ?? null : null;
  return { name: displayName, plan };
}
