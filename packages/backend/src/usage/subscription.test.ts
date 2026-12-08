// How a subscription is named (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription).
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isPersonal, planName, subscriptionId, toSubscription } from "./subscription";

const team = { organization: "FOSS (Corvus)", subscriptionType: "Claude Team", email: "you@foss.dk" };
const personal = { organization: "Someone@Example.com's Organization", subscriptionType: "Claude Max", email: "someone@example.com" };

describe("subscriptionId", () => {
  it("is the first 16 hex characters of the SHA-256 of the trimmed organization", () => {
    const expected = createHash("sha256").update("FOSS (Corvus)").digest("hex").slice(0, 16);
    expect(subscriptionId("FOSS (Corvus)")).toBe(expected);
    expect(subscriptionId("  FOSS (Corvus) \n")).toBe(expected);
    expect(subscriptionId("FOSS (Corvus)")).toMatch(/^[0-9a-f]{16}$/);
    expect(subscriptionId("Acme")).not.toBe(expected);
  });
});

describe("isPersonal", () => {
  it("is true when the organization holds the account's email, without case", () => {
    expect(isPersonal(personal)).toBe(true);
    expect(isPersonal({ organization: "x@y.com's Organization", email: "X@Y.COM" })).toBe(true);
  });

  it("is true for any @ in the organization, also with no email or another one", () => {
    expect(isPersonal({ organization: "x@y.com's Organization", email: null })).toBe(true);
    expect(isPersonal({ organization: "x@y.com's Organization", email: "other@z.com" })).toBe(true);
  });

  it("is false for a named organization", () => {
    expect(isPersonal(team)).toBe(false);
    expect(isPersonal({ organization: "FOSS (Corvus)", email: null })).toBe(false);
  });
});

describe("planName", () => {
  it.each([
    ["max", "Max plan"],
    ["Claude Max", "Max plan"],
    ["claude_pro", "Pro plan"],
    ["PRO", "Pro plan"],
    ["Claude Team", "Team plan"],
    ["team", "Team plan"],
    ["Claude Enterprise", "Enterprise plan"],
    ["ENTERPRISE", "Enterprise plan"],
  ])("names %s as %s", (type, plan) => expect(planName(type)).toBe(plan));

  it("gives any other type as sent, and none as null", () => {
    expect(planName("Claude Someday")).toBe("Claude Someday");
    expect(planName("  free ")).toBe("free");
    expect(planName(null)).toBeNull();
    expect(planName(undefined)).toBeNull();
    expect(planName("  ")).toBeNull();
  });
});

describe("toSubscription", () => {
  it("names a non-personal subscription by its organization, with its plan and id", () => {
    expect(toSubscription(team)).toEqual({ id: subscriptionId("FOSS (Corvus)"), name: "FOSS (Corvus)", plan: "Team plan" });
  });

  it("names the personal one by .claude.json's display name when its organization is the same", () => {
    const user = { displayName: "Hallaxy", organizationName: ` ${personal.organization} ` };
    expect(toSubscription(personal, user).name).toBe("Hallaxy");
  });

  it("says Personal when the user is missing, the organization differs, or the display name holds an @", () => {
    expect(toSubscription(personal, null).name).toBe("Personal");
    expect(toSubscription(personal).name).toBe("Personal");
    expect(toSubscription(personal, { displayName: "Hallaxy", organizationName: "Another" }).name).toBe("Personal");
    expect(toSubscription(personal, { displayName: "me@example.com", organizationName: personal.organization }).name).toBe("Personal");
    expect(toSubscription(personal, { displayName: null, organizationName: personal.organization }).name).toBe("Personal");
  });

  it("calls a read with no email whose organization holds an address personal", () => {
    const raw = { organization: "who@where.org's Organization", subscriptionType: null, email: null };
    expect(toSubscription(raw)).toEqual({ id: subscriptionId(raw.organization), name: "Personal", plan: null });
  });

  it("never puts an email in the result", () => {
    const sub = toSubscription(personal, { displayName: "Hallaxy", organizationName: personal.organization });
    expect(JSON.stringify(sub)).not.toContain("@");
    expect(JSON.stringify(toSubscription(personal))).not.toContain("@");
  });
});
