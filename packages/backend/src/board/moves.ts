// Card moves are plain code (docs/architecture/card-moves.md). Every lane the hive moves a card to is decided
// here, from what you did or from the fields of a role's report, never by reading prose.
import type {
  Bug, CheckRound, IssueLevel, IssueVerdict, Lane, SendBackPoint, SetupReport, SkipLane, StartCommand, VerifyBullet,
} from "@hive/shared";
import { DROP_LANES, forTester, PARK_LANES } from "@hive/shared";
import { openStart } from "./forYou";

/** Dragging a card on the board: only Ideas → Refine so far. */
export function canMove(from: Lane, to: Lane): boolean {
  return from === "ideas" && to === "refine";
}

/** What you did on the card page that moves a card. */
export type CardAction =
  | "good" | "skip-mockup" | "signoff" | "back-to-spec" | "back-to-build" | "move-on" | "feedback" | "accept" | "back-to-tryit"
  | "park" | "back-to-refine" | "back-to-mockup" | "narrow" | "drop";

/**
 * The lane a card goes to when you act on it, or null when that action doesn't move a card from this lane. `skip` is
 * the lanes the card's route leaves out (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md): sign-off
 * goes straight to Build when Plan is left out. Move on and Back to Try it still go to Try it, and put it back.
 */
export function laneAfter(from: Lane, action: CardAction, skip: readonly SkipLane[] = []): Lane | null {
  switch (action) {
    case "good":
      // Refine's Good goes on to Mockup, and Mockup's Good (keep or don't keep) to Spec
      // (docs/specs/2026-11-28-mockup-lane-and-designer-role.md)
      return from === "refine" ? "mockup" : from === "mockup" ? "spec" : null;
    case "skip-mockup":
      // Refine's "Good · skip to Spec", when there's nothing to show
      return from === "refine" ? "spec" : null;
    case "signoff":
      return from === "spec" ? (skip.includes("plan") ? "build" : "plan") : null;
    case "back-to-spec":
      // A blocked plan or build, or a severe issue the spec keeper stopped the card on in Check
      // (docs/specs/2026-11-28-spec-keeper.md, After the batch), or a Send back whose pick failed, from Try it
      // (docs/specs/2026-11-28-try-it-send-back.md)
      return from === "plan" || from === "build" || from === "check" || from === "tryit" ? "spec" : null;
    case "back-to-build":
      // One more round for a card that Check stopped (docs/specs/2026-11-27-check-lane-reviewer.md), a landing whose
      // tests failed on the squash (docs/specs/2026-11-27-ship-lane.md), or a Send back whose pick failed
      return from === "check" || from === "ship" || from === "tryit" ? "build" : null;
    case "move-on":
      // Try it as built, for a card that Check stopped or couldn't review
      return from === "check" ? "tryit" : null;
    case "feedback":
      // Send back: your words from Try it go to Build or Spec, as laneAfterSendBack picks (or you, after a failed
      // pick). This only says Try it is where they're sent from (docs/specs/2026-11-28-try-it-send-back.md).
      return from === "tryit" ? "build" : null;
    case "accept":
      return from === "tryit" ? "ship" : null;
    case "back-to-tryit":
      // Out of Ship, until Ship is built
      return from === "ship" ? "tryit" : null;
    case "park":
      // Park: back to Ideas from Refine through Try it, never from Ship (Back to Try it first) or Done
      // (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md). Shared's canPark reads the same list.
      return PARK_LANES.includes(from) ? "ideas" : null;
    case "back-to-refine":
      // A way out of a severe verdict: the brief is wrong (docs/specs/2026-12-16-way-out-for-stopped-cards.md). From
      // Mockup and Spec, a card that hasn't been signed off (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
      return from === "build" || from === "check" || from === "mockup" || from === "spec" ? "refine" : null;
    case "back-to-mockup":
      // A card that hasn't been signed off goes back to its mockup, which it has
      return from === "spec" ? "mockup" : null;
    case "narrow":
      // A way out of a severe verdict: cut what you name, then revise the spec
      return from === "build" || from === "check" ? "spec" : null;
    case "drop":
      // Drop: to Done as Dropped, from Refine through Ship. Shared's canDrop reads the same list.
      return DROP_LANES.includes(from) ? "done" : null;
  }
}

/**
 * Where your Send back goes, from the spec keeper's reading of it: Spec if any point changes the spec, which makes an
 * amendment; otherwise Build. Mixed feedback goes to the earliest lane, and its bugs travel with the amendment
 * (docs/specs/2026-11-28-try-it-send-back.md, The keeper reads, code picks).
 */
export function laneAfterSendBack(points: readonly Pick<SendBackPoint, "kind">[]): "build" | "spec" {
  return points.some((p) => p.kind === "spec") ? "spec" : "build";
}

/** Where the planner's report leaves the card: a done plan moves it to Build; anything else keeps it in Plan. */
export function laneAfterPlan(report: "done" | "blocked" | "waiting" | "missing"): Lane {
  return report === "done" ? "build" : "plan";
}

/**
 * Where a done plan with no steps leaves the card (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, An
 * amendment with nothing to build). Outside an amendment it's no plan, and the card stays in Plan. An amendment's goes
 * straight back to Try it while nothing would reach the developer: every point of your feedback is `spec` (none `bug`,
 * and not none at all), no keeper fixes are held, and no tracked file but the spec changed since the amendment's base
 * (`changed` is null when git couldn't tell, which counts as changed). Otherwise it goes to Build like any plan.
 */
export function laneAfterEmptyPlan(
  amendment: { points: readonly Pick<SendBackPoint, "kind">[]; heldFixes: number; changed: readonly string[] | null } | null,
): Lane {
  if (!amendment) return "plan";
  const { points, heldFixes, changed } = amendment;
  const onlySpec = points.length > 0 && points.every((p) => p.kind === "spec");
  return onlySpec && heldFixes === 0 && changed !== null && changed.length === 0 ? "tryit" : "build";
}

/**
 * The lane after a Check that passes (a passing round, a judged batch, your answers): Try it, or Ship for a card Ship
 * sent back or one whose route leaves out Try it (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
 */
export function laneAfterCheckPasses(shipAfterCheck: boolean, skip: readonly SkipLane[] = []): "tryit" | "ship" {
  return shipAfterCheck || skip.includes("tryit") ? "ship" : "tryit";
}

/**
 * Where the developer's report leaves the card: a done report moves it to Check; anything else keeps it in Build. A
 * `done` report while a merge of main is still unfinished doesn't count as done. With Check left out of the route, a
 * done report goes to Check only for the spec keeper's batch, when spec issues are open, or to ask an issue that waits
 * for you, and otherwise straight on to the lane after Check
 * (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Check holds the card while an issue waits).
 */
export function laneAfterBuild(
  report: "done" | "blocked" | "missing", mergeUnfinished = false,
  { skip = [], openIssues = 0, waitingIssues = 0, shipAfterCheck = false, docsOnly = false }: {
    skip?: readonly SkipLane[]; openIssues?: number; waitingIssues?: number; shipAfterCheck?: boolean;
    /** A trip from Ship that settled a conflict in docs and changed nothing else: straight back to Ship. */
    docsOnly?: boolean;
  } = {},
): Lane {
  if (report !== "done" || mergeUnfinished) return "build";
  if (docsOnly && shipAfterCheck && openIssues === 0 && waitingIssues === 0) return "ship";
  if (!skip.includes("check") || openIssues > 0 || waitingIssues > 0) return "check";
  return laneAfterCheckPasses(shipAfterCheck, skip);
}

/** Check rounds that run without you: round 1's bugs go back to Build on their own; later rounds' bugs stop the card. */
export const CHECK_ROUNDS = 2;

/**
 * Where the landing leaves the card: Done once the commit is on main, Build on a conflict with main, Ship otherwise
 * (a failing test, a refused push, a cut-off landing), waiting for Retry. A card that lands while a step outside the
 * repo is still owed stays in Ship until it's done (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
 */
export function laneAfterLanding(result: "landed" | "conflict" | "stopped", owed = false): Lane {
  if (result === "landed") return owed ? "ship" : "done";
  return result === "conflict" ? "build" : "ship";
}

/**
 * Where a landed card that stayed in Ship goes once a step is done or marked done: Done when no step is owed any more,
 * else it stays in Ship (same spec, Ship keeps what is still owed). A done step whose line isn't recorded in the repo
 * yet holds it in Ship too (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md, A record that fails).
 */
export function laneAfterOwed(stillOwed: number, linesOwed = 0): "ship" | "done" {
  return stillOwed === 0 && linesOwed === 0 ? "done" : "ship";
}

/**
 * Where the reviewer's report leaves the card. A `done` report without bugs moves it to Try it; with bugs, it goes
 * back to Build while the round is under the limit, and otherwise stays in Check for you. A `blocked` or missing
 * report keeps it in Check, and so does a round without bugs while spec issues are open: the spec keeper judges them
 * first (docs/specs/2026-11-28-spec-keeper.md, The batch). So does one while an issue waits for your answer: the
 * keeper's question is asked in Check (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md). A round with
 * bugs that also raised a step's question (`stepAsked`) stays in Check in any round: its bugs are held for your answer
 * (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The round that asks).
 */
export function laneAfterCheck(
  report: "done" | "blocked" | "missing", bugs: number, round: number, shipAfterCheck = false, openIssues = 0,
  skip: readonly SkipLane[] = [], waitingIssues = 0, stepAsked = false,
): Lane {
  if (report !== "done") return "check";
  if (bugs === 0 && (openIssues > 0 || waitingIssues > 0)) return "check";
  // A card Ship sent back goes straight back to Ship, with no second Try it (docs/specs/2026-11-27-ship-lane.md).
  // The spec keeper's questions are asked in Check, so none waits here (docs/specs/2026-11-28-keeper-questions-in-check.md).
  if (bugs === 0) return laneAfterCheckPasses(shipAfterCheck, skip);
  if (stepAsked) return "check";
  return round < CHECK_ROUNDS ? "build" : "check";
}

// ---------- Check's tester (docs/specs/2026-12-02-tester-in-check-for-web-apps.md) ----------

/**
 * Whether a Check round gets a tester, and why not, in the spec's order (A round, step 2):
 * - `setup-failed`: the setup failed or never ran, so no session, and every bullet is `cant-verify` with `reason`;
 * - `no-page`: the setup has no entry to open, so the round is the reviewer alone;
 * - `nothing-to-check`: no How-to-verify bullet for the tester and no kept mockup with pages;
 * - `run`: everything else, with the entry to open.
 * A setup that's still running isn't a plan: the caller waits for it, as Build does, and its end starts the tester.
 */
export type TesterPlan =
  | { kind: "setup-failed" | "no-page" | "nothing-to-check"; reason: string }
  | { kind: "run"; open: StartCommand };

export function testerPlan(input: { setup: SetupReport | null; bullets: VerifyBullet[]; mockupPages: string[] }): TesterPlan {
  const { setup, bullets, mockupPages } = input;
  if (!setup || setup.status !== "done") {
    const why = setup?.status === "running" ? "The worktree's setup hasn't finished."
      : setup?.reason ? `The worktree's setup failed: ${setup.reason}`
      : setup ? "The worktree's setup failed." : "The worktree was never set up.";
    return { kind: "setup-failed", reason: why };
  }
  const open = openStart(setup.start);
  if (!open) return { kind: "no-page", reason: "The worktree's setup has no page to open, so the reviewer checks alone." };
  if (!bullets.some(forTester) && mockupPages.length === 0) {
    const none = bullets.length === 0 ? "The spec has no How-to-verify bullets" : "No How-to-verify bullet is the tester's to check";
    return { kind: "nothing-to-check", reason: `${none}, and there's no kept mockup to compare.` };
  }
  return { kind: "run", open };
}

// ---------- the seeder (docs/specs/2026-12-03-test-data-for-try-it.md) ----------

/**
 * Whether the seeder runs, or why not, first match winning (When the seeder runs):
 * - `setup-failed`: the setup failed or never ran;
 * - `no-page`: the setup has no entry to open, which says nothing in the chat (`note` null);
 * - `outside`: the app keeps its data outside the worktree;
 * - `no-data`: the app keeps no data;
 * - `data-unknown`: a setup from before the hive tracked where the data lives;
 * - `run`: everything else, with the entry to open.
 * `reason` is what Test data shows after "None prepared: ", and `note` the chat's line. A setup that's still running
 * isn't a plan: the caller waits for it, and its end opens Try it.
 */
export type SeederPlan =
  | { kind: "setup-failed" | "no-page" | "outside" | "no-data" | "data-unknown"; reason: string; note: string | null }
  | { kind: "run"; open: StartCommand };

export function seederPlan(input: { setup: SetupReport | null; projectName: string }): SeederPlan {
  const { setup, projectName } = input;
  const none = (kind: Exclude<SeederPlan["kind"], "run">, reason: string, note = true): SeederPlan =>
    ({ kind, reason, note: note ? `No test data: ${reason}` : null });
  if (!setup || setup.status !== "done") return none("setup-failed", "the worktree's setup didn't finish.");
  const open = openStart(setup.start);
  if (!open) return none("no-page", "the app has no page to open.", false);
  const data = setup.data ?? null;
  if (data?.kind === "outside") {
    return none("outside", `${projectName} keeps its data in ${data.where.trim() || "a place outside the worktree"}, ` +
      "outside the worktree, so the seeder didn't run.");
  }
  if (data?.kind === "none") return none("no-data", "the app keeps no data.");
  if (!data) {
    return none("data-unknown", "this worktree was set up before the hive tracked where the app keeps its data. " +
      "Prepare it again, then Prepare test data again.");
  }
  return { kind: "run", open };
}

/** The last lines of a process's output a bug carries. */
const BUG_OUTPUT_LINES = 20;

/**
 * Every bug of a Check round, as everything downstream counts them (Check's way on): the reviewer's, then one per
 * How-to-verify bullet the tester failed, then one per app process that didn't come up. A refused process is a setup
 * problem, not a bug, and is never in `tester.app`. Small bugs never count: they don't fail the round.
 */
export function roundBugs(check: CheckRound): Bug[] {
  const tester = check.tester ?? null;
  const fails = (tester?.bullets ?? []).filter((b) => b.result === "fail").map((b): Bug => ({
    where: `How to verify ${b.n}`,
    problem: `${b.text.trim()}\nThe tester: ${b.evidence.trim()}`,
  }));
  const app = (tester?.app ?? []).map((a): Bug => {
    const output = a.output.slice(-BUG_OUTPUT_LINES);
    return {
      where: `The app: ${a.what}`,
      problem: output.length ? `${a.reason}\nIts last output:\n${output.join("\n")}` : a.reason,
    };
  });
  return [...check.bugs, ...fails, ...app, ...(check.stepBugs ?? [])];
}

// ---------- the spec keeper (docs/specs/2026-11-28-spec-keeper.md) ----------

/** Keeper fix rounds since sign-off that run without you; after them, code fixes come to you as questions. */
export const KEEPER_FIX_ROUNDS = 2;

/** What becomes of one judged issue from a batch. */
export type IssueFate = "spec-fixed" | "no-change" | "fix" | "waits" | "severe";

/**
 * The fate of a judged issue (After the batch). A repeat always comes to you; a minor code fix goes to the developer
 * only in a `batch` turn while fix rounds are left.
 */
export function fateOf(
  judgment: { verdict: IssueVerdict; level: IssueLevel; repeats: string | null },
  turn: "batch" | "as-built",
  fixRoundsUsed: number,
): IssueFate {
  if (judgment.level === "severe") return "severe";
  if (judgment.repeats || judgment.level === "changes-signoff") return "waits";
  if (judgment.verdict === "spec-wrong") return "spec-fixed";
  if (judgment.verdict === "no-change") return "no-change";
  return turn === "batch" && fixRoundsUsed < KEEPER_FIX_ROUNDS ? "fix" : "waits";
}

/** What a judged batch does with the card: `ask` keeps it in Check while its questions wait for you. */
export type AfterJudging = "check" | "ask" | "build" | "tryit" | "ship";

/**
 * Where a judged batch leaves the card, first match winning: a severe issue stops it in Check; an issue that waits for
 * you, from this batch or an earlier one (`waitingBefore`), keeps it in Check and asks, the batch's code fixes waiting
 * for your answers; a code fix sends it to Build; otherwise Try it, or Ship for a card Ship sent back
 * (docs/specs/2026-11-28-keeper-questions-in-check.md, docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md).
 */
export function laneAfterJudging(
  fates: IssueFate[], shipAfterCheck: boolean, skip: readonly SkipLane[] = [], waitingBefore = false,
): AfterJudging {
  if (fates.includes("severe")) return "check";
  if (fates.includes("waits") || waitingBefore) return "ask";
  if (fates.includes("fix")) return "build";
  return laneAfterCheckPasses(shipAfterCheck, skip);
}

/**
 * Where your answers to the spec keeper's questions send the card once they're settled: Build when any answer asks for
 * a code change or the batch had code fixes of its own, or the round that asked held its bugs (`heldBugs`); otherwise
 * Try it, or Ship for a card Ship sent back (docs/specs/2026-11-28-keeper-questions-in-check.md, After your answers;
 * docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The trip to Build).
 */
export function laneAfterAnswers(
  held: boolean, batchFixes: boolean, shipAfterCheck: boolean, skip: readonly SkipLane[] = [], heldBugs = false,
): "build" | "tryit" | "ship" {
  if (held || batchFixes || heldBugs) return "build";
  return laneAfterCheckPasses(shipAfterCheck, skip);
}

/** What follows the keeper's judgment of a blocked build's reason (A blocked build), first row that matches. */
export type AfterBlocking = "stop" | "fall-back" | "ask" | "spec-fixed" | "carry-on";

export function afterBlocking(judgment: { verdict: IssueVerdict; level: IssueLevel; repeats: string | null }): AfterBlocking {
  if (judgment.level === "severe") return "stop";
  if (judgment.verdict === "no-change") return "fall-back";
  if (judgment.level === "changes-signoff" || judgment.repeats) return "ask";
  return judgment.verdict === "spec-wrong" ? "spec-fixed" : "carry-on";
}
