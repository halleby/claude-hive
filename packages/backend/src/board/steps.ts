// Steps outside the repo (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md): plain code over the
// card's stored result and its runs. What each Build message lists, what Check counts as a bug, what the page and Home
// show, and when a spec change takes a yes away.
import {
  nextStep, owedSteps, stepOwed, STEP_FLAG,
  type Bug, type CardResult, type CardResultView, type OwedStep, type ResultOutput, type ResultStep, type StepRun,
} from "@hive/shared";

/**
 * The Check rounds a `build` step may fail before it's no bug any more: the round that counts this many asks you
 * instead (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The fail count).
 */
export const STEP_ASK_AFTER = 2;

/** The `where` of the spec issue a step that failed twice in Check raises; the step's name follows it. */
export const STEP_WHERE = "Step outside the repo: ";

/**
 * What a spec change did to a step that you decide: took your yes away (its flag changed, or the step is gone), moved a
 * step that ran after the landing into Build, or added a step that runs in Build with no press of yours
 * (docs/changelog/2026-12-23-new-build-steps-ask-you.md).
 */
export type StepAskKind = "yes-dropped" | "into-build" | "new-in-build";

/** The steps a spec change puts to you, against the result you signed off; none for a card with no result before. */
export function stepAsks(before: CardResult | null, after: CardResult): { step: ResultStep; kind: StepAskKind }[] {
  if (!before) return [];
  const dropped = before.steps
    .filter((step) => step.when === "yes" && after.steps.find((s) => s.key === step.key)?.when !== "yes")
    .map((step) => ({ step, kind: "yes-dropped" as const }));
  const inBuild = after.steps.flatMap((step): { step: ResultStep; kind: StepAskKind }[] => {
    if (step.when !== "build") return [];
    const was = before.steps.find((s) => s.key === step.key);
    if (!was) return [{ step, kind: "new-in-build" }];
    return was.when === "after" ? [{ step, kind: "into-build" }] : [];
  });
  return [...dropped, ...inBuild];
}

/**
 * The spec's result with only the changes you accepted (`accepted`, by step key): every other step `stepAsks` names
 * stays as you signed it off, so one yes never lets another step through.
 */
export function acceptedResult(before: CardResult | null, after: CardResult, accepted: ReadonlySet<string>): CardResult {
  const steps = [...after.steps];
  for (const { step, kind } of stepAsks(before, after)) {
    if (accepted.has(step.key)) continue;
    const at = steps.findIndex((s) => s.key === step.key);
    const signed = before!.steps.findIndex((s) => s.key === step.key);
    if (kind === "new-in-build") steps.splice(at, 1);
    else if (at === -1) steps.splice(signed, 0, before!.steps[signed]!);
    else steps[at] = before!.steps[signed]!;
  }
  return { ...after, steps };
}

/** What one step's line in a Build message tells the developer, by its `when` and its run. */
export function buildStepLine(step: ResultStep, run: StepRun | undefined): string {
  if (step.when === "yes") return "Prepare it on the branch, report where, and don't run it.";
  if (step.when === "after") return "Prepare it on the branch, report where, and don't run it: it runs after the landing.";
  // Your Mark it done in Check's question: no read-back follows, so the developer leaves it be.
  if (run?.readBy === "you" && run.state === "done") return "You marked it done. Don't run it.";
  if (run?.state === "done") {
    return `Done at ${run.link ?? "no link"}. Run it again only if this visit changes its output, and report it.`;
  }
  return "Run it, and report what you did and its link.";
}

/**
 * The numbered steps block every developer message that starts a Build visit carries; nothing for a card without
 * steps. The numbers are the ones the developer's report matches by.
 */
export function buildStepsLines(result: CardResult | null, runs: Record<string, StepRun>): string[] {
  const steps = result?.steps ?? [];
  if (steps.length === 0) return [];
  return [
    "Steps outside the repo, from the spec's `## The result`. Report each in your report's `steps`, by its number:",
    ...steps.flatMap((step, i) => [
      `${i + 1}. ${step.name} (${STEP_FLAG[step.when].replace(/\.$/, "")})`,
      `   ${buildStepLine(step, runs[step.key])}`,
      `   Read back: ${step.readBack}`,
    ]),
    "",
  ];
}

/** The `build` steps Check's reviewer reads back: each one that ran in Build and isn't read back yet, numbered from 1. */
export function readBackSteps(result: CardResult | null, runs: Record<string, StepRun>): ResultStep[] {
  return (result?.steps ?? []).filter((step) => step.when === "build" && runs[step.key]?.state === "ran");
}

/**
 * The `build` steps that are step bugs this round, each with what the reviewer found in one line: a read-back that
 * failed, a listed step the reviewer didn't read back (both in `failed`), and a step with no run state. Each one adds
 * to its run's `checkFails` (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The fail count).
 */
export function failingBuildSteps(
  result: CardResult | null, runs: Record<string, StepRun>, failed: { step: ResultStep; found: string[] }[],
): { step: ResultStep; found: string }[] {
  const failing = failed
    .filter(({ step }) => step.when === "build")
    .map(({ step, found }) => ({ step, found: found.join("; ") || "the reviewer didn't find it." }));
  for (const step of result?.steps ?? []) {
    if (step.when === "build" && !runs[step.key]?.state) failing.push({ step, found: "It didn't run in Build." });
  }
  return failing;
}

/**
 * The round's bugs about steps (Check reads back the steps that ran): each read-back that failed, each `build` step with
 * no run, and each `yes` or `after` step the last Build report says ran. A step in `asked` (by key) failed a second time
 * and asks you instead, so it's no bug; a step that ran early still is.
 */
export function stepBugs(
  result: CardResult | null, runs: Record<string, StepRun>, failed: { step: ResultStep; found: string[] }[],
  ranEarly: ResultStep[], asked: ReadonlySet<string> = new Set(),
): Bug[] {
  const bugs: Bug[] = failed.filter(({ step }) => !asked.has(step.key)).map(({ step, found }) => ({
    where: `Step: ${step.name}`,
    problem: `“${step.name}” didn't reach its place: ${found[0] ?? "the reviewer didn't find it."}`,
  }));
  for (const step of result?.steps ?? []) {
    if (step.when === "build" && !runs[step.key]?.state && !asked.has(step.key)) {
      bugs.push({ where: `Step: ${step.name}`, problem: `“${step.name}” didn't run in Build.` });
    }
  }
  for (const step of ranEarly) {
    bugs.push({
      where: `Step: ${step.name}`,
      problem: `“${step.name}” ran in Build. It ${step.when === "yes" ? "waits for the person's yes" : "runs after the landing"}.`,
    });
  }
  return bugs;
}

/** The step Run the step and Mark it done act on, as `CardSummary.owed` and the lane actions read it. */
export function owedOf(
  result: CardResult | null, runs: Record<string, StepRun>, checkLeftOut: boolean, landed: boolean,
): OwedStep | null {
  const step = nextStep(result, runs, checkLeftOut, landed);
  return step ? { name: step.name, when: step.when, state: runs[step.key]?.state ?? null } : null;
}

/** How many steps are still owed. */
export function owedCount(result: CardResult | null, runs: Record<string, StepRun>, checkLeftOut: boolean): number {
  return owedSteps(result, runs, checkLeftOut).length;
}

/** `CardDetail.result`: the stored result joined with its runs; null for a card without one. */
export function resultView(
  result: CardResult | null, runs: Record<string, StepRun>, checkLeftOut: boolean, outputs: ResultOutput[],
  landed: boolean,
): CardResultView | null {
  if (!result) return null;
  return {
    what: result.what,
    goesTo: result.goesTo,
    steps: result.steps.map((step) => {
      const run = runs[step.key] ?? null;
      return { ...step, run, owed: stepOwed(run, checkLeftOut) };
    }),
    outputs,
    landed,
  };
}
