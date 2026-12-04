// The signed-in account and Claude Code's folders (docs/specs/2026-12-03-usage-history-on-the-usage-page.md, The
// account): the four plans, every null case, CLAUDE_CONFIG_DIR, and nothing but a name and a plan leaving the file.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { removeTemp } from "../testing";
import { claudePaths, readAccount } from "./account";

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

function signedIn(organizationType: unknown) {
  return {
    numStartups: 12,
    oauthAccount: {
      accountUuid: "11111111-2222-3333-4444-555555555555",
      emailAddress: "someone@example.com",
      organizationUuid: "66666666-7777-8888-9999-000000000000",
      displayName: "Hallaxy 💫",
      organizationType,
      organizationName: "Someone's Organization",
    },
  };
}

describe("readAccount", () => {
  it.each([
    ["claude_max", "Max plan"],
    ["claude_pro", "Pro plan"],
    ["claude_team", "Team plan"],
    ["claude_enterprise", "Enterprise plan"],
  ])("names %s as %s", async (type, plan) => {
    expect(await readAccount(config(signedIn(type)))).toEqual({ name: "Hallaxy 💫", plan });
  });

  it("gives no plan for a type it doesn't know, or none", async () => {
    expect(await readAccount(config(signedIn("claude_someday")))).toEqual({ name: "Hallaxy 💫", plan: null });
    expect(await readAccount(config(signedIn(undefined)))).toEqual({ name: "Hallaxy 💫", plan: null });
  });

  it("keeps the name and the plan only: no email, no id", async () => {
    const account = await readAccount(config(signedIn("claude_max")));
    expect(Object.keys(account!).sort()).toEqual(["name", "plan"]);
    expect(JSON.stringify(account)).not.toMatch(/example\.com|1111|Organization/);
  });

  it("is null for a missing file, no account, no display name, or a file that doesn't parse", async () => {
    expect(await readAccount(join(dir, "missing.json"))).toBeNull();
    expect(await readAccount(config({ numStartups: 1 }))).toBeNull();
    expect(await readAccount(config({ oauthAccount: { organizationType: "claude_max" } }))).toBeNull();
    expect(await readAccount(config({ oauthAccount: { displayName: "  ", organizationType: "claude_max" } }))).toBeNull();
    expect(await readAccount(config("{ not json"))).toBeNull();
    expect(await readAccount(config("null"))).toBeNull();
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
