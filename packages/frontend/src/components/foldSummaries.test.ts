import { describe, expect, it } from "vitest";
import type { BuildReport, Brief, CheckRound, Decision, Plan, SpecIssue } from "@hive/shared";
import { briefSummary, buildSummary, checkFound, checkSummary, planSummary, summaryText } from "./foldSummaries";

const bug = { where: "a", what: "b" } as never;
const bullet = (result: string) => ({ n: 1, key: "k", result }) as never;
const round = (over: Partial<CheckRound> = {}): CheckRound => ({ round: 2, summary: "", bugs: [], ...over }) as CheckRound;
const tester = (outcome: string, bullets: unknown[] = [], app: unknown[] = []) =>
  ({ outcome, reason: "", summary: "", bullets, mockup: null, app, shared: [], issues: [] }) as never;

describe("checkSummary", () => {
  it("says passed in round N, with the tester's count", () => {
    const parts = checkSummary(round({ tester: tester("checked", [...Array(5).fill(bullet("pass")), bullet("cant-verify")]) }));
    expect(summaryText(parts)).toBe("Passed in round 2 · the tester passed 5 of 6");
    expect(parts[0]).toEqual(["Passed in round ", 2]);
    expect(typeof parts[1]![1]).toBe("number");
  });

  it("says Round N with bugs, singular and plural, and small bugs", () => {
    expect(summaryText(checkSummary(round({ round: 3, bugs: [bug, bug] })))).toBe("Round 3 · 2 bugs");
    expect(summaryText(checkSummary(round({ round: 3, bugs: [bug] })))).toBe("Round 3 · 1 bug");
    expect(summaryText(checkSummary(round({ smallBugs: [bug] })))).toBe("Passed in round 2 · 1 small bug");
    expect(summaryText(checkSummary(round({ smallBugs: [bug, bug] })))).toBe("Passed in round 2 · 2 small bugs");
  });

  it("leaves the bugs part out at 0 when a tester fail sends it back", () => {
    const r = round({ round: 1, tester: tester("checked", [bullet("fail")]) });
    expect(checkFound(r)).toBe(true);
    expect(summaryText(checkSummary(r))).toBe("Round 1 · the tester passed 0 of 1");
  });

  it("says the tester didn't run for any other outcome, and nothing without one", () => {
    expect(summaryText(checkSummary(round({ tester: tester("no-page") })))).toBe("Passed in round 2 · the tester didn't run");
    expect(summaryText(checkSummary(round({ tester: null })))).toBe("Passed in round 2");
    expect(summaryText(checkSummary(round()))).toBe("Passed in round 2");
  });
});

describe("buildSummary", () => {
  const build = (files: number, departures: number) =>
    ({ summary: "", files: Array(files).fill({}), departures: Array(departures).fill({}) }) as unknown as BuildReport;
  const issues = (n: number) => Array(n).fill({}) as SpecIssue[];
  const decisions = (n: number) => Array(n).fill({}) as Decision[];

  it("words every part", () => {
    expect(summaryText(buildSummary(build(9, 1), issues(1), decisions(2)))).toBe(
      "9 files changed · 1 departure from the plan · 2 decisions made without you · 1 spec issue",
    );
  });
  it("uses the singular and leaves out zeros", () => {
    expect(summaryText(buildSummary(build(1, 2), issues(2), decisions(1)))).toBe(
      "1 file changed · 2 departures from the plan · 1 decision made without you · 2 spec issues",
    );
    expect(buildSummary(build(0, 0), [], [])).toEqual([]);
  });
  it("works with no build", () => {
    expect(summaryText(buildSummary(null, issues(1), []))).toBe("1 spec issue");
    expect(buildSummary(null, [], [])).toEqual([]);
  });
});

describe("planSummary", () => {
  const plan = (steps: number, chunks: number, tests: number) =>
    ({ steps: Array(steps).fill({}), chunks: Array(chunks).fill({}), tests: Array(tests).fill("t") }) as unknown as Plan;
  it("words steps, chunks and tests", () => {
    const parts = planSummary(plan(5, 2, 4));
    expect(summaryText(parts)).toBe("5 steps in 2 chunks · 4 tests");
    expect(parts[0]).toEqual([5, " steps", " in ", 2, " chunks"]);
  });
  it("uses the singular and leaves parts out", () => {
    expect(summaryText(planSummary(plan(1, 1, 1)))).toBe("1 step in 1 chunk · 1 test");
    expect(summaryText(planSummary(plan(5, 0, 0)))).toBe("5 steps");
  });
});

describe("briefSummary", () => {
  const brief = (done: number, out: number) =>
    ({ whatDoneLooksLike: Array(done).fill("d"), outOfScope: Array(out).fill("o") }) as unknown as Brief;
  it("words the done points and the out of scope count", () => {
    const parts = briefSummary(brief(6, 4));
    expect(summaryText(parts)).toBe("What done looks like: 6 points · Out of scope: 4");
    expect(parts[1]).toEqual(["Out of scope: ", 4]);
  });
  it("uses the singular and leaves out zeros", () => {
    expect(summaryText(briefSummary(brief(1, 0)))).toBe("What done looks like: 1 point");
    expect(briefSummary(brief(0, 0))).toEqual([]);
  });
});
