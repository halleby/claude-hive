import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SPEND_ROLES, TESTER_OUTCOMES } from "@hive/shared";
import {
  TESTER_OUTCOME_WORDS,
  THIS_WEEK,
  coverageLine,
  gapWords,
  hostSessionLine,
  shareText,
  spendOrder,
  spendRoleName,
  nBeforeTester,
  sendBacksRead,
  startLine,
  weekLabel,
} from "./statsWords";

describe("week labels", () => {
  const was = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = "America/Los_Angeles";
  });
  afterEach(() => {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  });

  it("is a day range within a month", () => {
    expect(weekLabel("2026-12-14")).toBe("14–20 Dec");
  });

  it("names both months across a month, and across a year", () => {
    expect(weekLabel("2026-12-28")).toBe("28 Dec – 3 Jan");
    expect(weekLabel("2026-11-30")).toBe("30 Nov – 6 Dec");
  });

  it("names this week", () => {
    expect(THIS_WEEK).toBe("This week, so far");
  });
});

describe("start lines", () => {
  it("says what began and when", () => {
    expect(startLine("tokens", "2026-11-29")).toBe("Token counts from 29 Nov");
    expect(startLine("tester", "2026-12-02")).toBe("Tester from 2 Dec");
    expect(startLine("smallBugs", "2026-12-03")).toBe("Small bugs from 3 Dec");
    expect(startLine("seeder", "2026-12-04")).toBe("Seeder from 4 Dec");
  });
});

describe("gap words", () => {
  it("has none for none, and words for some and all", () => {
    expect(gapWords("none")).toBeNull();
    expect(gapWords("some")).toBe("some not recorded");
    expect(gapWords("all")).toBe("Not recorded");
    expect(nBeforeTester(3)).toBe("3 before the tester");
  });
});

describe("coverage lines", () => {
  it("uses the unit of what the row spans", () => {
    expect(coverageLine("project", 9, 12)).toBe("from 9 of 12 weeks");
    expect(coverageLine("week", 3, 4)).toBe("from 3 of 4 projects");
    expect(coverageLine("all", 20, 26)).toBe("from 20 of 26 project-weeks");
  });
  it("is absent when every cell was used", () => {
    expect(coverageLine("all", 5, 5)).toBeNull();
  });
});

describe("other words", () => {
  it("counts Send backs read", () => {
    expect(sendBacksRead(2, 3)).toBe("2 of 3 Send backs read");
  });
  it("words every tester outcome", () => {
    for (const o of TESTER_OUTCOMES) expect(TESTER_OUTCOME_WORDS[o]).toBeTruthy();
  });
});

describe("what every role costs", () => {
  it("rounds a share to a whole percent", () => {
    expect(shareText(0, 10)).toBe("0%");
    expect(shareText(0.3, 100)).toBe("< 1%");
    expect(shareText(0.5, 100)).toBe("1%");
    expect(shareText(49.6, 100)).toBe("50%");
    expect(shareText(3, 10)).toBe("30%");
    expect(shareText(0, 0)).toBe("–");
  });
  it("orders the listed roles, then the others alphabetically", () => {
    const o = spendOrder(["zeta", "manager", "reviewer", "alpha", "manager"]);
    expect(o.slice(0, SPEND_ROLES.length)).toEqual([...SPEND_ROLES]);
    expect(o.slice(SPEND_ROLES.length)).toEqual(["alpha", "manager", "zeta"]);
  });
  it("names a role, or falls back to its key", () => {
    expect(spendRoleName("spec-reviewer")).toBe("Blind spec review");
    expect(spendRoleName("manager")).toBe("manager");
    for (const key of SPEND_ROLES) expect(spendRoleName(key), key).not.toBe(key);
  });
  it("says whose session a rider runs in", () => {
    for (const key of ["review-findings", "spec-keeper", "feedback-reader", "spec-amender"]) {
      expect(hostSessionLine(key), key).toBe("In the spec writer's session");
    }
    expect(hostSessionLine("step-runner")).toBe("In the developer's session");
    expect(hostSessionLine("developer")).toBeNull();
    expect(hostSessionLine("verifier")).toBeNull();
  });
});
