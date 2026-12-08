/**
 * The one line each folded panel shows on its head (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md,
 * Folds). Pure: a summary is a list of parts, each a run of text and counts, so the head can set the counts in mono.
 */
import type { BuildReport, Brief, CheckRound, Decision, Plan, SpecIssue } from "@hive/shared";

/** One part of a summary: a run of text and numbers, such as `["Passed in round ", 2]`. Parts are joined with " · ". */
export type SummaryPart = ReadonlyArray<string | number>;

/** A round that sends the card back: the reviewer's bugs, a tester's fail, or an app process that didn't come up. */
export function checkFound(check: CheckRound): boolean {
  const tester = check.tester;
  return (
    check.bugs.length > 0 ||
    (tester?.bullets.some((b) => b.result === "fail") ?? false) ||
    (tester?.app.length ?? 0) > 0
  );
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

export function summaryText(parts: readonly SummaryPart[]): string {
  return parts.map((p) => p.join("")).join(" · ");
}

export function checkSummary(round: CheckRound): SummaryPart[] {
  const parts: SummaryPart[] = [];
  if (!checkFound(round)) {
    parts.push(["Passed in round ", round.round]);
  } else {
    parts.push(["Round ", round.round]);
    const bugs = round.bugs.length;
    if (bugs > 0) parts.push([bugs, plural(bugs, " bug", " bugs")]);
  }
  const tester = round.tester;
  if (tester) {
    if (tester.outcome === "checked") {
      const passed = tester.bullets.filter((b) => b.result === "pass").length;
      parts.push(["the tester passed ", passed, " of ", tester.bullets.length]);
    } else {
      parts.push(["the tester didn't run"]);
    }
  }
  const small = round.smallBugs?.length ?? 0;
  if (small > 0) parts.push([small, plural(small, " small bug", " small bugs")]);
  return parts;
}

export function buildSummary(build: BuildReport | null, issues: SpecIssue[], decisions: Decision[]): SummaryPart[] {
  const parts: SummaryPart[] = [];
  const files = build?.files.length ?? 0;
  if (files > 0) parts.push([files, plural(files, " file changed", " files changed")]);
  const departures = build?.departures.length ?? 0;
  if (departures > 0) parts.push([departures, plural(departures, " departure from the plan", " departures from the plan")]);
  if (decisions.length > 0) {
    parts.push([decisions.length, plural(decisions.length, " decision made without you", " decisions made without you")]);
  }
  if (issues.length > 0) parts.push([issues.length, plural(issues.length, " spec issue", " spec issues")]);
  return parts;
}

export function planSummary(plan: Plan): SummaryPart[] {
  const parts: SummaryPart[] = [];
  const steps = plan.steps.length;
  const chunks = plan.chunks.length;
  if (steps > 0 || chunks > 0) {
    const part: Array<string | number> = [steps, plural(steps, " step", " steps")];
    if (chunks > 0) part.push(" in ", chunks, plural(chunks, " chunk", " chunks"));
    parts.push(part);
  }
  const tests = plan.tests.length;
  if (tests > 0) parts.push([tests, plural(tests, " test", " tests")]);
  return parts;
}

export function briefSummary(brief: Brief): SummaryPart[] {
  const parts: SummaryPart[] = [];
  const done = brief.whatDoneLooksLike.length;
  if (done > 0) parts.push(["What done looks like: ", done, plural(done, " point", " points")]);
  const out = brief.outOfScope.length;
  if (out > 0) parts.push(["Out of scope: ", out]);
  return parts;
}
