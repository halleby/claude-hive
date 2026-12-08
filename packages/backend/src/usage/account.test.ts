// Claude Code's folders and the names in its config (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage
// per subscription): every null case, CLAUDE_CONFIG_DIR, and nothing but two names leaving the file.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { removeTemp } from "../testing";
import { claudePaths, readClaudeUser } from "./account";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "hive-usage-account-"));
});
afterEach(() => removeTemp(dir));

function config(content: unknown): string {
  const p = join(dir, ".claude.json");
  writeFileSync(p, typeof content === "string" ? content : JSON.stringify(content));
  return p;
}

const signedIn = (extra: Record<string, unknown> = {}) => ({
  numStartups: 12,
  oauthAccount: {
    accountUuid: "11111111-2222-3333-4444-555555555555",
    emailAddress: "someone@example.com",
    organizationUuid: "66666666-7777-8888-9999-000000000000",
    displayName: "Hallaxy 💫",
    organizationType: "claude_max",
    organizationName: "someone@example.com's Organization",
    ...extra,
  },
});

describe("readClaudeUser", () => {
  it("returns the display name and the organization name", async () => {
    expect(await readClaudeUser(config(signedIn()))).toEqual({
      displayName: "Hallaxy 💫",
      organizationName: "someone@example.com's Organization",
    });
  });

  it("keeps the two names only: no email, no id, no type", async () => {
    const user = await readClaudeUser(config(signedIn()));
    expect(Object.keys(user!).sort()).toEqual(["displayName", "organizationName"]);
    expect(JSON.stringify(user)).not.toMatch(/emailAddress|1111|claude_max|66666666/);
  });

  it("gives null for a name that is missing, empty or not text", async () => {
    expect(await readClaudeUser(config(signedIn({ displayName: "  ", organizationName: 7 })))).toEqual({
      displayName: null,
      organizationName: null,
    });
  });

  it("is null for a missing file, no account, or a file that doesn't parse", async () => {
    expect(await readClaudeUser(join(dir, "missing.json"))).toBeNull();
    expect(await readClaudeUser(config({ numStartups: 1 }))).toBeNull();
    expect(await readClaudeUser(config("{ not json"))).toBeNull();
    expect(await readClaudeUser(config("null"))).toBeNull();
  });
});

describe("claudePaths", () => {
  it("uses the home folder by default", () => {
    expect(claudePaths({}, "/home/x")).toEqual({
      projects: join("/home/x", ".claude", "projects"),
      config: join("/home/x", ".claude.json"),
    });
  });

  it("uses CLAUDE_CONFIG_DIR when it is set", () => {
    expect(claudePaths({ CLAUDE_CONFIG_DIR: "/cfg" }, "/home/x")).toEqual({
      projects: join("/cfg", "projects"),
      config: join("/cfg", ".claude.json"),
    });
    expect(claudePaths({ CLAUDE_CONFIG_DIR: "" }, "/home/x").projects).toBe(join("/home/x", ".claude", "projects"));
  });
});
