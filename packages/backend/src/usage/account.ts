// Where Claude Code keeps its files, and who it says is signed in
// (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription). Only the display name and the
// organization name leave this file, and only to name a personal subscription: never the email or an id. The sign-in key
// (docs/specs/2026-12-12-usage-reads-that-hang.md, The usage process) holds two ids, so it stays in memory: it is only
// compared, never logged, stored or sent.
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

/** `.claude.json` parsed, or undefined when it can't be read or parsed: every Claude Code session rewrites it. */
async function readConfig(file: string): Promise<Record<string, unknown> | null | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return undefined;
  }
}

/**
 * Who is signed in, as a key to compare: `oauthAccount`'s `accountUuid` and `organizationUuid`, joined. Null when the
 * file parsed and names no account (signed out, an API key). Undefined when the file couldn't be read or parsed, a
 * missing file included: a write in progress, so the caller keeps the key it had. Never logged.
 */
export async function readSignInKey(file: string): Promise<string | null | undefined> {
  const config = await readConfig(file);
  if (config === undefined) return undefined;
  const account = config?.oauthAccount;
  if (!account || typeof account !== "object") return null;
  const { accountUuid, organizationUuid } = account as { accountUuid?: unknown; organizationUuid?: unknown };
  const id = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  if (!id(accountUuid) && !id(organizationUuid)) return null;
  return `${id(accountUuid)}/${id(organizationUuid)}`;
}

/**
 * When Claude Code last fetched the plan usage, from its snapshot in `.claude.json` (`cachedUsageUtilization.fetchedAtMs`,
 * an undocumented field). Its usage request answers from that snapshot when it can't fetch, so the age tells a stored
 * answer from a fresh one. Null when the file can't be read or parsed, or has no such field.
 */
export async function readUsageSnapshotAt(file: string): Promise<number | null> {
  const config = await readConfig(file);
  const snapshot = config?.cachedUsageUtilization;
  if (!snapshot || typeof snapshot !== "object") return null;
  const at = (snapshot as { fetchedAtMs?: unknown }).fetchedAtMs;
  return typeof at === "number" && Number.isFinite(at) ? at : null;
}
