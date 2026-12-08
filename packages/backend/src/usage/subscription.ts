// A subscription as the hive names it (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per
// subscription). accountInfo() sends the organization's name, and for a personal account that name holds the email
// ("someone@example.com's Organization"). So the key is a hash of the name, and the name shown is never an email.
import { createHash } from "node:crypto";
import type { UsageAccount } from "@hive/shared";
import type { RawAccount } from "./classify";
import type { ClaudeUser } from "./account";

/** The first 16 hex characters of the SHA-256 of the trimmed organization name. */
export function subscriptionId(organization: string): string {
  return createHash("sha256").update(organization.trim()).digest("hex").slice(0, 16);
}

/**
 * A personal subscription: the organization's name holds the account's email (compared without case), or holds any `@`.
 * The email is optional in accountInfo(), and can differ from the address in the name, so the `@` check catches what
 * the email check misses.
 */
export function isPersonal(raw: Pick<RawAccount, "organization" | "email">): boolean {
  const name = raw.organization.toLowerCase();
  if (raw.email && name.includes(raw.email.toLowerCase())) return true;
  return name.includes("@");
}

const PLANS: Record<string, string> = { max: "Max plan", pro: "Pro plan", team: "Team plan", enterprise: "Enterprise plan" };

/** "Max plan" and the like for `max`, `pro`, `team` and `enterprise`, with or without "Claude " and in any case; any other type as sent; none is null. */
export function planName(type: string | null | undefined): string | null {
  const text = type?.trim();
  if (!text) return null;
  const key = text.replace(/^claude[\s_-]+/i, "").toLowerCase();
  return PLANS[key] ?? text;
}

/**
 * The shared `UsageAccount` for what accountInfo() said. `claudeUser` is `.claude.json`'s display name and
 * organization name: it names the personal subscription, when its organization is the same one and the name holds no
 * `@`. Otherwise the personal one is "Personal". Never an email.
 */
export function toSubscription(raw: RawAccount, claudeUser: ClaudeUser | null = null): UsageAccount {
  const organization = raw.organization.trim();
  let name = organization;
  if (isPersonal(raw)) {
    const display = claudeUser?.displayName?.trim();
    name = claudeUser && claudeUser.organizationName?.trim() === organization && display && !display.includes("@") ? display : "Personal";
  }
  return { id: subscriptionId(organization), name, plan: planName(raw.subscriptionType) };
}
