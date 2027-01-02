// Types the backend and frontend both use: API bodies, event-stream messages and the brief.
// A change here lands in backend and frontend in the same change (packages/shared/CLAUDE.md).

export { APP_VERSION } from "./version";
export * from "./laneActions";
export * from "./projectChat";
export * from "./notifications";
export * from "./prices";
export * from "./usageLimit";
export * from "./visits";
export * from "./rulebook";
export * from "./specChapters";
export * from "./waits";
export * from "./phone";
export * from "./restart";
export * from "./files";
export * from "./images";
export * from "./commands";
export * from "./sizes";
export * from "./words";
export * from "./skippedLanes";
export * from "./park";
export * from "./drop";
export * from "./projectOrder";
export * from "./result";
export * from "./differences";
export * from "./adb";
export * from "./machine";
export * from "./stats";
export * from "./scratch";
import type { ErrorAction, LaneActionState } from "./laneActions";
import type { VerifyBullet } from "./specChapters";
import type { ChainEntry, DeletedWith, WaitLink } from "./waits";
import type { SettingsResponse } from "./notifications";
import type { PhoneApp, PhoneNotifications } from "./phone";
import type { RestartingScreen } from "./restart";
import type { CardRoute, CardSizeInfo, SizeChange } from "./sizes";
import type { BriefResult, CardResultView, ForYouResult, OwedStep } from "./result";
import type { BriefDifferences } from "./differences";

// ---------- Lanes ----------

export type Lane =
  | "ideas"
  | "refine"
  | "mockup"
  | "spec"
  | "plan"
  | "build"
  | "check"
  | "tryit"
  | "ship"
  | "done";

export interface LaneInfo {
  id: Lane;
  name: string;
  /** Who works in the lane, as the board's lane header shows it. */
  who: string;
  /** Lanes where you're in the conversation; the rest run hands off. */
  withYou: boolean;
}

/** The ten lanes, in board order (docs/CONCEPT.md, The Board). */
export const LANES: readonly LaneInfo[] = [
  { id: "ideas", name: "Ideas", who: "You", withYou: true },
  { id: "refine", name: "Refine", who: "You ⇄ product owner", withYou: true },
  { id: "mockup", name: "Mockup", who: "You ⇄ designer", withYou: true },
  { id: "spec", name: "Spec", who: "Spec writer, then you", withYou: true },
  { id: "plan", name: "Plan", who: "Planner", withYou: false },
  { id: "build", name: "Build", who: "Developer", withYou: false },
  { id: "check", name: "Check", who: "Reviewer, tester", withYou: false },
  { id: "tryit", name: "Try it", who: "You", withYou: true },
  { id: "ship", name: "Ship", who: "The hive", withYou: false },
  { id: "done", name: "Done", who: "", withYou: false },
];

/**
 * The lanes before `current` in board order: the ones a card has finished, as far as the hive can tell. There are no
 * lane-visit records, so order is the only signal (docs/specs/2026-11-27-card-lane-artifacts.md).
 */
export function lanesBefore(current: Lane): Lane[] {
  const index = LANES.findIndex((l) => l.id === current);
  return LANES.slice(0, Math.max(index, 0)).map((l) => l.id);
}

// ---------- The brief ----------

/** The product owner's brief, written through the hive's write_brief tool. */
export interface Brief {
  title: string;
  problem: string;
  whoItsFor: string;
  whatDoneLooksLike: string[];
  outOfScope: string[];
  openPoints: string[];
  /**
   * What the card delivers, where it goes, and each step outside the repo with when it runs
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md). Null or missing in a brief stored before it.
   */
  result?: BriefResult | null;
}

// ---------- The mockup ----------

/**
 * One of the versions the designer built for a real choice, each in its own subfolder of the card's folder
 * (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md).
 */
export interface MockupVersion {
  /** The designer's name for it, shown on the page: "A · Slider in the print dialog". */
  name: string;
  /** Its subfolder's name in the card's folder, and the pick route's :v: "a-slider". */
  folder: string;
  /** Its first page, relative to the worktree: "docs/mockups/<card>/a-slider/index.html". */
  page: string;
}

/** What the designer last named with set_mockup (docs/specs/2026-11-28-mockup-lane-and-designer-role.md). */
export type MockupRef =
  /** The page to open, relative to the worktree: "docs/mockups/<card>/index.html". */
  | { kind: "pages"; page: string }
  /** A Claude Design mockup, or any https page you pasted. */
  | { kind: "link"; url: string }
  /** Two or more versions to pick from with Pick a version; the pick makes the picked one `pages`. */
  | { kind: "versions"; versions: MockupVersion[] };

/** What Pick a version recorded: the version you picked, the others it deleted, and whether the designer heard of it. */
export interface MockupPick {
  name: string;
  others: string[];
  /** The designer's next message named the pick. */
  told: boolean;
}

/** The card's mockup, once it has entered Mockup. */
export interface MockupInfo {
  /** "docs/mockups/<card>", relative to the worktree. */
  folder: string;
  /** What the designer last named with set_mockup. */
  current: MockupRef | null;
  /** Your choice at Good; null while the card is in Mockup. */
  kept: boolean | null;
  /** The folder's files, relative to it, read now; [] once the folder or worktree is gone. */
  files: string[];
  /** The version you picked with Pick a version; null or missing until a pick, and after a new set_mockup. */
  picked?: MockupPick | null;
  /** The picture taken of the pages at Good, by its id; missing until it's taken, and for a link. */
  shot?: string | null;
}

// ---------- The spec and the plan ----------

/**
 * Where the spec stands with the review gate (docs/specs/2026-11-26-spec-lane-review-gate.md):
 * none: no review yet · running: the blind reviewer is reading · applying: the spec writer is applying its findings ·
 * unfinished: the review turn ended without finishing (Retry re-sends the findings) ·
 * fresh: the file is the reviewed text, so Sign off is enabled · stale: the file changed since the review ·
 * skipped: an amendment's spec writer chose no review, and the file is the text it vouched for, so Sign off is enabled
 * (docs/specs/2026-11-28-try-it-send-back.md).
 */
export type ReviewState = "none" | "running" | "applying" | "unfinished" | "fresh" | "stale" | "skipped";

export interface SpecInfo {
  /** Relative to the card's worktree, e.g. docs/specs/2026-11-26-printer-font-size.md. */
  path: string;
  /** The file's text as it is on disk; null until the spec writer has written it. */
  text: string | null;
  review: ReviewState;
  /**
   * A Review & sign off request is set for the current review: if it asks you nothing, the card signs off and goes to
   * Plan by itself (docs/specs/2026-11-29-review-sign-off.md). Every review start writes it; a question, a Stop or a
   * failure clears it.
   */
  signoffAfterReview: boolean;
  /**
   * Why the request is set: you answered the review's question with Send & sign off, rather than pressing Review &
   * sign off. It picks the sign-off note and the Review bar's wording, and is read only while `signoffAfterReview` is
   * set; every review start writes it false (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md).
   */
  signoffAfterAnswers: boolean;
  /**
   * The blind reviewer's retelling of the spec, from the spec alone, and whether the spec on disk is still the text it
   * read (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md). Null before a review stored one, or
   * after Park; missing reads as null.
   */
  retelling?: SpecRetelling | null;
}

/** The reviewer's retelling as the page shows it: `current` is false once the spec has changed since it was read. */
export interface SpecRetelling {
  text: string;
  current: boolean;
}

export interface PlanStep {
  title: string;
  detail: string;
  /** The name of the chunk that does this step. */
  chunk: string;
  /** How the step is checked. */
  check: string;
}

export interface PlanChunk {
  name: string;
  /** The files (or globs) this chunk owns. */
  owns: string[];
  model: string;
}

/** The planner's build plan: the part of its report the board keeps on the card. */
export interface Plan {
  steps: PlanStep[];
  chunks: PlanChunk[];
  tests: string[];
}

// ---------- The build ----------

/** Where the developer departed from the plan, and why. */
export interface Departure {
  step: string;
  what: string;
  why: string;
}

/** A file changed on the card's branch against main. Null line counts mean a binary file. */
export interface FileChange {
  path: string;
  added: number | null;
  removed: number | null;
}

/**
 * The developer's `done` report, as the board keeps it on the card (docs/specs/2026-11-26-build-lane-developer.md).
 * `files` is the whole branch against main, filled in once the hive's checkpoint is committed.
 */
export interface BuildReport {
  summary: string;
  departures: Departure[];
  files: FileChange[];
}

export type ChecklistStatus = "pending" | "in_progress" | "completed";

/**
 * One item of the developer's own task list, as its session keeps it through `TodoWrite` or `TaskCreate` /
 * `TaskUpdate` (docs/specs/2026-11-28-build-lane-checklist.md). `id` is the task's id from `TaskCreate`; `TodoWrite`
 * items have none.
 */
export interface ChecklistItem {
  id: string | null;
  text: string;
  status: ChecklistStatus;
}

/**
 * The spec keeper's verdict on an issue (docs/specs/2026-11-28-spec-keeper.md, The batch): the spec changes, the code
 * changes, or neither.
 */
export type IssueVerdict = "spec-wrong" | "code-wrong" | "no-change";

/** How far an issue reaches: the keeper settles it, it changes what you signed off, or it stops the card. */
export type IssueLevel = "minor" | "changes-signoff" | "severe";

/**
 * The spec keeper's judgment of one issue said again in plain words, for you (docs/specs/2026-11-29-readable-spec-keeper-
 * questions.md). `reason` and `recommendation` stay the developer's.
 */
export interface PlainIssue {
  /** What the issue is, in one line. */
  headline: string;
  /** What the spec says about it, or that it says nothing. */
  spec: string;
  /** What was built. */
  built: string;
  /** What the keeper recommends and why; for a `spec-wrong` / `minor` issue that isn't a repeat, what it did and why. */
  advice: string;
  /** What it means if the spec changes to fit the code: Keep it as built in Check, Change the spec on a blocked build. */
  specChanges: string;
  /** What it means if the code follows the spec: Change the code in Check, Keep the spec on a blocked build. */
  codeChanges: string;
}

/** The spec keeper's judgment of one issue. */
export interface IssueJudgment {
  verdict: IssueVerdict;
  level: IssueLevel;
  reason: string;
  /** For `changes-signoff` and `severe`: what the keeper would do. Empty for `minor`. */
  recommendation: string;
  /** The earlier issue on this card that this one repeats, if any. */
  repeats: string | null;
  /** The keeper's plain words for you; null for a judgment from before them, or one whose plain words were unusable. */
  plain: PlainIssue | null;
  /**
   * For `severe`: the way out the keeper recommends (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The keeper's way
   * out). The severe line stores it as its `recommended` action; a stored judgment doesn't keep it. Null for every other
   * level; missing reads as null.
   */
  wayOut?: WayOut | null;
}

/**
 * The ways out of a severe issue: `spec` redesigns (the spec is wrong), `refine` rethinks (the brief is wrong), `narrow`
 * cuts a part that can't work and keeps the rest, `drop` ends the card (the idea itself doesn't hold).
 */
export type WayOut = "spec" | "refine" | "narrow" | "drop";

/**
 * Where an issue stands:
 * - `open`: no verdict yet; waiting for the spec keeper, or "Not judged" on a card moved on past a failed keeper turn;
 * - `spec-fixed`: the keeper changed the spec;
 * - `no-change`: neither the spec nor the code changes;
 * - `sent`: sent to the developer as a code fix, not yet verified by a passing Check round; `fixed` once it is;
 * - `judged`: judged in a batch that stopped on a severe issue, and not acted on yet;
 * - `severe`: the severe issue that stopped the card;
 * - `waiting`: waits for your answer;
 * - `held`: you answered Change the code (or in your own words); it goes to Build as soon as your answers move the card;
 * - `kept`: you answered Keep it as built (or Change the spec, for a blocked build); the spec changes to match;
 * - `settled`: closed by Back to Spec;
 * - `parked`: closed by Park, unsettled when the card went back to Ideas
 *   (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md);
 * - `dropped`: closed by Drop, unsettled when the card went to Done as Dropped
 *   (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
 */
export type IssueStatus =
  | "open" | "spec-fixed" | "no-change" | "sent" | "fixed" | "judged" | "severe" | "waiting" | "held" | "kept" | "settled"
  | "parked" | "dropped";

/** Your answer to a spec keeper question about an issue. */
export interface IssueAnswer {
  /** `keep`: Keep it as built, or Change the spec; `change`: Change the code, or Keep the spec. */
  choice: "keep" | "change";
  /** Your own words, when you answered in them. */
  words: string | null;
}

/** A mismatch between spec and code, found while building or checking, and judged by the spec keeper. */
export interface SpecIssue {
  id: string;
  /** The lane the issue was found in. */
  foundIn: Lane;
  /** The spec's section. */
  where: string;
  problem: string;
  /** What was done instead. */
  guess: string;
  status: IssueStatus;
  /** The spec keeper's judgment, once it has judged the issue. */
  judgment: IssueJudgment | null;
  /** Your answer, once you've given one. */
  answer: IssueAnswer | null;
}

/** A decision made without you, listed so you can ask for it the other way in Try it. */
export interface Decision {
  id: string;
  lane: Lane;
  what: string;
  alternative: string;
  /** Who decided, e.g. "developer". */
  source: string;
}

// ---------- Check ----------

/** A bug Check's reviewer found: code that doesn't do what the spec clearly says, or is broken. */
export interface Bug {
  /** Where in the code, as `file:line`. */
  where: string;
  problem: string;
}

/**
 * The last finished Check round, as the board keeps it on the card (docs/specs/2026-11-27-check-lane-reviewer.md).
 * Bugs fail the round; no bugs moves the card on to Try it.
 */
export interface CheckRound {
  /** 1 for the first round since the last plan. */
  round: number;
  /** The reviewer's summary. */
  summary: string;
  /** The reviewer's bugs. The tester's fails and an app that didn't come up are bugs too: `roundBugs()` adds them. */
  bugs: Bug[];
  /**
   * The reviewer's small bugs: only in docs or tests, or on a rare path that loses nothing. They don't fail the round:
   * they go to the developer with the card's next entry to Build, and Try it lists them otherwise
   * (docs/changelog/2026-12-05-check-tester-test-data-and-park.md). Missing or empty on a round from before them.
   */
  smallBugs?: Bug[];
  /**
   * The tester's part of the round; null or missing on a round from before the tester
   * (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
   */
  tester?: TesterRound | null;
  /**
   * The round's bugs about steps outside the repo: a read-back that failed, a step that should have run in Build and
   * didn't, and one that ran in Build without waiting for its yes or the landing
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Check reads back the steps that ran). `roundBugs()`
   * adds them. Missing reads as none.
   */
  stepBugs?: Bug[];
  /**
   * The round's bugs wait here for your answer to a step's question, and go to Build with it
   * (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The round that asks). Missing reads as false.
   */
  held?: boolean;
}

/**
 * One How-to-verify bullet as the tester checked it. `n` is the bullet's place in the spec, from 1; `key` is
 * `howToVerify()`'s key, which the test guide matches a bullet by, so a bullet reworded since has no result.
 */
export interface BulletResult {
  n: number;
  /** `howToVerify()`'s key: the bullet's lines trimmed and joined with single spaces. */
  key: string;
  /** The bullet's Markdown, as the hive read it from the spec. */
  text: string;
  result: "pass" | "fail" | "cant-verify";
  /** What the tester did and saw, in words; for a bullet it never checked, why. */
  evidence: string;
}

/**
 * The tester's part of a Check round (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
 * - `checked`: the tester ran and reported;
 * - `no-page`: the setup has no entry to open, so the round is the reviewer alone;
 * - `setup-failed`: the setup failed or never ran;
 * - `app-failed`: the entry to open didn't come up, or was refused;
 * - `didnt-finish`: Move on landed the round before the tester reported;
 * - `nothing-to-check`: no How-to-verify bullets and no kept mockup with pages.
 */
export interface TesterRound {
  outcome: "checked" | "no-page" | "setup-failed" | "app-failed" | "didnt-finish" | "nothing-to-check";
  /** Why it didn't run or finish; "" for `checked`. */
  reason: string;
  /** The tester's summary; "" when it didn't report. */
  summary: string;
  bullets: BulletResult[];
  /** What comparing the kept mockup's pages found; null without one, or when it didn't report. */
  mockup: string | null;
  /** The app's processes that didn't come up or were refused: what, why, and their last output lines. */
  app: { what: string; reason: string; output: string[] }[];
  /** What the tester changed in what's shared with your checkout, and whether it undid it. */
  shared: { what: string; undone: boolean }[];
  /**
   * The spec issues the tester reported in this round: a bullet that can't be carried out as written, a difference
   * from the kept mockup. The reviewer's are the round's own.
   */
  issues: ReportedIssue[];
}

/**
 * A Check round under way, while the reviewer's part waits for the tester's: stored on the card from the reviewer's
 * `done` report until the round lands, and cleared whenever the card leaves Check.
 */
export interface CheckRun {
  round: number;
  /**
   * The reviewer's `done` report; null until it's in. `stepAsks`: each `build` step that failed in a second round, by
   * key, with what the reviewer found; the round raises a question for each instead of a bug. Missing reads as none.
   */
  reviewer: {
    summary: string; bugs: Bug[]; smallBugs: Bug[]; issues: ReportedIssue[]; stepBugs?: Bug[];
    stepAsks?: { key: string; found: string }[];
  } | null;
  /**
   * The How-to-verify bullets as `howToVerify()` read them when the tester's run started, in the spec's order: bullet
   * `n` is `bullets[n - 1]`. Null until the run starts.
   */
  bullets: VerifyBullet[] | null;
  /** The address of the app's entry the tester opens; null until the run starts. */
  url: string | null;
  /**
   * This round's seeder ended `ready`, before its tester (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md);
   * missing reads as false.
   */
  seeded?: boolean;
}

// ---------- History ----------

/** A spec issue as a role reported it, before the hive gave it an id. */
export interface ReportedIssue {
  where: string;
  problem: string;
  /** What was done instead. */
  guess: string;
}

/** A decision made without you, as a role reported it. */
export interface ReportedDecision {
  what: string;
  alternative: string;
}

/** One Build round: the developer's `done` report as it came in. The files changed aren't part of it. */
export interface BuildRound {
  summary: string;
  departures: Departure[];
  issues: ReportedIssue[];
  decisions: ReportedDecision[];
}

/**
 * One finished Check round, with the spec issues the reviewer reported in it; the tester's are in `tester.issues`.
 * `round` is the chat's number.
 */
export interface CheckRecord extends CheckRound {
  issues: ReportedIssue[];
}

/** One point of your Try it feedback, as the spec keeper read it: a bug for Build, or a change to the spec. */
export interface SendBackPoint {
  what: string;
  kind: "bug" | "spec";
  why: string;
}

/**
 * A change to a signed-off spec, made from your Try it feedback: a numbered round the card carries through Spec, Plan,
 * Build, Check and Try it (docs/specs/2026-11-28-try-it-send-back.md).
 */
export interface AmendmentInfo {
  /** Amendment 1, 2, … on this card. */
  n: number;
  /** Your words from Try it. */
  words: string;
  /** How the spec keeper read them. */
  points: SendBackPoint[];
  /** What the spec writer changed; null until its amendment turn reports. */
  summary: string | null;
  /** Who signed it off; null while it's still in Spec. */
  signedOff: "auto" | "you" | null;
  /** A blind review read it before sign-off. */
  reviewed: boolean;
  /**
   * Sign off is yours: you wrote in its Spec chat, or pressed Back to Spec on it from a pause. Until then it signs off
   * on its own (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Pause before the planner). Missing reads
   * as false.
   */
  takenOver?: boolean;
}

/** One of Try it's rounds: a piece of your feedback, an amendment it started, or your acceptance. */
export type TryItRound =
  | { kind: "feedback"; text: string }
  | { kind: "amendment"; amendment: AmendmentInfo }
  | { kind: "accepted" };

/**
 * What the later lanes produced, newest round first, from the card's event rows
 * (docs/specs/2026-11-27-later-lane-artifacts.md).
 */
export interface CardHistory {
  plans: Plan[];
  builds: BuildRound[];
  checks: CheckRecord[];
  /** Your feedback, newest first, below one `accepted` when the card's last Try it row is an acceptance. */
  tryit: TryItRound[];
}

// ---------- Worktree setup ----------

/** One process of the card's app, as setup worked it out: a server the hive runs for Try it on the card's ports. */
export interface StartCommand {
  /** What it starts, e.g. "backend" or "the app". */
  what: string;
  /** Run with `sh -c` in `dir`. */
  command: string;
  /** The folder to run it in, relative to the worktree; "." for the root. Missing in setups made before it existed. */
  dir?: string;
  /** The one port of the card's block it listens on. Missing in setups made before it existed: read from `url`. */
  port?: number;
  /** The address to open, if it serves one. */
  url: string | null;
  /**
   * The process a person opens to try the app, e.g. the frontend (docs/specs/2026-11-29-accept-and-the-app-s-link-on-for-you.md).
   * Missing in setups made before it existed: For you then links to the last entry with a `url`.
   */
  open?: boolean;
}

/** One process of the card's app as the hive runs it in Try it (docs/specs/2026-11-27-try-it-runs-the-app.md). */
export interface AppProcess {
  what: string;
  port: number | null;
  url: string | null;
  state: "starting" | "running" | "stopped";
  /** Why it stopped, or why it couldn't start. */
  reason: string | null;
  /** The last lines of its output, stdout and stderr together. */
  output: string[];
}

/**
 * The one command that runs once to put a card in front of you, such as installing the debug build on the phone or
 * opening the ROM in the emulator (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md). No port.
 */
export interface OnceCommand {
  /** What it does, in words you'd read on Home: "Install the debug build on the phone". */
  what: string;
  /** Run with `sh -c` in `dir`. */
  command: string;
  /** The folder to run it in, relative to the worktree; "." for the root. */
  dir: string;
}

/** The run-once command as the hive runs it in Try it. */
export interface OnceProcess {
  what: string;
  command: string;
  /** `idle` is Not run: never run since the hive started, or dropped before it ran. */
  state: "idle" | "waiting" | "running" | "done" | "failed" | "stopped";
  /** How it ended, or why it didn't run. */
  reason: string | null;
  /** When its last run started (ISO time). */
  startedAt: string | null;
  /** When its last run ended (ISO time). */
  endedAt: string | null;
  /** Another card of the project has run its command since this one ran: run it again before you test. */
  outOfDate: boolean;
  /** The last lines of its output, stdout and stderr together. */
  output: string[];
}

/** A How to verify bullet ticked in Try it. */
export type TickMark = "pass" | "fail";

/** PUT /api/cards/:id/ticks: set or clear one bullet's tick. */
export interface TicksBody {
  /** The bullet's text on one line: its key. */
  bullet: string;
  /** Null clears the tick. */
  mark: TickMark | null;
}

/**
 * The card's worktree setup (docs/specs/2026-11-27-worktree-setup-and-try-it.md): the local files copied from your
 * checkout, the dependencies installed, and how to run the app and its tests on the card's own ports.
 */
export interface SetupReport {
  status: "running" | "done" | "failed";
  /** Why a failed setup didn't finish. */
  reason: string | null;
  /** The local files and folders the hive copied into the worktree. */
  copied: string[];
  /** The git-ignored entries that weren't copied: junk the code left out, and what the session didn't pick. */
  leftOut: string[];
  /** What was run to install dependencies. */
  installed: string;
  /** The servers, on the card's ports. May be empty. */
  start: StartCommand[];
  /** The command that runs once in Try it, after any servers are up. Missing (setups made before it) means none. */
  once?: OnceCommand | null;
  /** How to run the tests. */
  test: string;
  /** What the worktree still shares with your checkout, e.g. a server database. */
  shared: string[];
  notes: string;
  /**
   * Where the app keeps its data, as setup reports it (docs/specs/2026-12-03-test-data-for-try-it.md); null or missing
   * for a setup from before the field, or a report whose field was missing or malformed.
   */
  data?: SetupData | null;
  /**
   * The lane the card was in when the setup ended, done or failed
   * (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md). Build runs a setup that failed in Refine,
   * Mockup, Spec or Plan once more. Null or missing for a running setup, or one stored before the field.
   */
  endedIn?: Lane | null;
  /**
   * A fingerprint of the worktree's CLAUDE.md files and lockfiles as this setup started: a landing runs the setup again
   * when it differs (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md). Null when git couldn't list them;
   * missing for a setup from before the field, which a landing leaves alone.
   */
  inputs?: string | null;
  /** You pressed Prepare again & land: the card's next landing runs the setup again before its tests. */
  again?: boolean;
  /** While a setup runs again: the finished one it replaces, which stays if this one doesn't finish. */
  previous?: SetupReport;
}

/**
 * No finished setup: none, one still running, or one that failed. The landing then runs no tests, so Land on main and
 * Accept & land on main ask first, and the server refuses without your yes
 * (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
 */
export function setupUnfinished(setup: SetupReport | null | undefined): boolean {
  return setup?.status !== "done";
}

/**
 * Where the app keeps its data: `worktree` (in the worktree's `.hive-data/`, or a git-ignored data file copied from the
 * checkout), `outside` (a server database, a container, a fixed path outside), or `none`. `where` is relative to the
 * worktree, or names the place outside.
 */
export interface SetupData {
  kind: "worktree" | "outside" | "none";
  where: string;
}

/**
 * The seeder's run, as the card keeps it (docs/specs/2026-12-03-test-data-for-try-it.md): running, ready, didn't finish,
 * or none prepared with why.
 */
export interface SeedRun {
  state: "running" | "ready" | "didnt-finish" | "none";
  /**
   * The lane it ran in: `check`, before the tester of the first round the reviewer passed, or `tryit`, as the card first
   * entered Try it (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md).
   */
  lane: "check" | "tryit";
  /** Why it didn't finish, or why none was prepared; null while running and once ready. */
  reason: string | null;
  /** The seeder's summary; null until it reports. */
  summary: string | null;
  /** One line per thing it made: a `didnt-finish` run's are what it made before it stopped. */
  made: string[];
  /** Where the data is, relative to the worktree; null until it reports. */
  where: string | null;
  /** The project's rules for the seeder as they stood when it started. */
  rules: string[];
  startedAt: string | null;
  endedAt: string | null;
  /**
   * The files `git status --porcelain` listed after a Check seeder run, outside its data folder: the developer's message
   * on the card's next entry to Build lists them, then they're emptied. Empty otherwise.
   */
  changed: string[];
}

/** How many ports each card gets, starting at `CardDetail.port`. */
export const CARD_PORTS = 10;

/** 1 → "1st", 2 → "2nd", 11 → "11th", 22 → "22nd": the queue's places, in the backend's notes and the page's label. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const suffix = ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}

// ---------- Ship ----------

/** The one commit a card landed as (docs/specs/2026-11-27-ship-lane.md). */
export interface Landed {
  commit: string;
  subject: string;
  /** What it landed on: "origin/main", or "main" in a project without a remote. */
  base: string;
  /** Pushed to origin. */
  remote: boolean;
  /** "updated", or why your checkout's main wasn't brought up to date. */
  checkout: string;
}

/** What Land on main would do now, for the Ship page (GET /api/cards/:id/ship). */
export interface ShipPlan {
  base: "origin/main" | "main";
  /** Uncommitted work in the card's worktree, as `git status --porcelain` lines. Blocks Land on main. */
  uncommitted: string[];
  /** Commits on your local main that origin/main lacks. Blocks Land on main. */
  unpushed: number;
  /** The test command that will run on the squash, or null. */
  tests: string | null;
  /** Why no tests will run, when `tests` is null. */
  noTestsReason: string | null;
  /** Without a remote: your checkout has main checked out with uncommitted changes, so main can't move yet. */
  checkoutBlocks: boolean;
  /**
   * The place in the project's queue Land on main would give the card now (docs/specs/2026-11-29-queue-land-on-main.md),
   * or null when it would land at once. Never a reason to grey Land on main.
   */
  wouldQueue: number | null;
  /**
   * The card has no finished setup (`setupUnfinished`), so the landing runs no tests: Land on main asks first. Missing
   * reads as false.
   */
  untested?: boolean;
  /**
   * Ship's last line offers Prepare again & land, for Home's confirm row, which doesn't have the line. Missing reads as
   * false.
   */
  prepare?: boolean;
  /** Files the card changes that later sessions obey: any CLAUDE.md, `.claude/`, `.mcp.json`, the rulebook. Missing reads as none. */
  instructions?: string[];
}

// ---------- Board ----------

/**
 * working: a turn is running. needs-you: it's your turn, or a question waits. paused: you paused the card
 * (docs/specs/2026-12-04-pause-a-card.md); only `CardSummary` carries it, built from the card's `paused` column, and
 * the stored state underneath stays working or needs-you. stopped: the lane's newest chat line is an error that isn't
 * a plan's wait, and no question is open (`stoppedBy`, docs/specs/2026-12-16-way-out-for-stopped-cards.md); read, never
 * stored, as paused is. Paused wins over working, working over stopped, and stopped over needs you.
 */
export type CardState = "working" | "needs-you" | "paused" | "stopped";

/**
 * A Dropped card (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop): when it was dropped, the lane it was dropped
 * from, and when the branch sweep deleted its branches, null while they're kept.
 */
export interface CardDropInfo {
  at: string;
  from: Lane;
  branchesGone: string | null;
}

/**
 * A paused card, as the page shows it (docs/specs/2026-12-04-pause-a-card.md): since when, the role whose turn Pause
 * stopped, in words ("developer", "spec keeper"), or null when none ran, and whether Pause took it out of the Land on
 * main queue.
 */
export interface CardPauseInfo {
  since: string;
  stopped: string | null;
  leftQueue: boolean;
  /**
   * A sign-off paused the card, with Pause before the planner on: Resume starts the lane's role, and Back to Spec is
   * offered beside it (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). Missing reads as false.
   */
  signoff?: boolean;
}

/**
 * The project palette: herdr's 28 colours in its order, which is the picker's. A new project's colour follows its own
 * order (the backend's `nextProjectColor`). The key is what the project row stores; the value lives in the frontend's
 * `--color-project-<key>` token.
 */
export const PROJECT_COLORS = [
  { id: "crimson", name: "Crimson" },
  { id: "red", name: "Red" },
  { id: "coral", name: "Coral" },
  { id: "orange", name: "Orange" },
  { id: "rust", name: "Rust" },
  { id: "amber", name: "Amber" },
  { id: "gold", name: "Gold" },
  { id: "mustard", name: "Mustard" },
  { id: "lime", name: "Lime" },
  { id: "green", name: "Green" },
  { id: "mint", name: "Mint" },
  { id: "teal", name: "Teal" },
  { id: "cyan", name: "Cyan" },
  { id: "aqua", name: "Aqua" },
  { id: "sky", name: "Sky" },
  { id: "blue", name: "Blue" },
  { id: "indigo", name: "Indigo" },
  { id: "periwinkle", name: "Periwinkle" },
  { id: "violet", name: "Violet" },
  { id: "lavender", name: "Lavender" },
  { id: "purple", name: "Purple" },
  { id: "magenta", name: "Magenta" },
  { id: "pink", name: "Pink" },
  { id: "rose", name: "Rose" },
  { id: "brown", name: "Brown" },
  { id: "sage", name: "Sage" },
  { id: "slate", name: "Slate" },
  { id: "stone", name: "Stone" },
] as const;

export type ProjectColor = (typeof PROJECT_COLORS)[number]["id"];

/**
 * The project icons, in id order, which is the picker's order and the assignment's: herdr's 108, and the hive's own from
 * before them (docs/specs/2026-12-05-clearer-project-headings-without-the-dot.md). The id is what the project row stores
 * and the name of its file in the frontend's `icons/projects/`; the name is what a screen reader says for it.
 */
export const PROJECT_ICONS = [
  { id: "anchor", name: "Anchor" },
  { id: "atom", name: "Atom" },
  { id: "bee", name: "Bee" },
  { id: "beehive", name: "Beehive" },
  { id: "beer", name: "Beer" },
  { id: "bird", name: "Bird" },
  { id: "blocks", name: "Blocks" },
  { id: "book-open", name: "Book open" },
  { id: "bot", name: "Bot" },
  { id: "bottle", name: "Bottle" },
  { id: "briefcase", name: "Briefcase" },
  { id: "bug", name: "Bug" },
  { id: "building", name: "Building" },
  { id: "calendar", name: "Calendar" },
  { id: "camera", name: "Camera" },
  { id: "car", name: "Car" },
  { id: "cat", name: "Cat" },
  { id: "chart-bar", name: "Chart bar" },
  { id: "chart-line", name: "Chart line" },
  { id: "chart-line-up", name: "Chart line up" },
  { id: "circuit-board", name: "Circuit board" },
  { id: "cloud", name: "Cloud" },
  { id: "code", name: "Code" },
  { id: "coffee", name: "Coffee" },
  { id: "compass", name: "Compass" },
  { id: "cooking-pot", name: "Cooking pot" },
  { id: "cpu", name: "Cpu" },
  { id: "credit-card", name: "Credit card" },
  { id: "crown", name: "Crown" },
  { id: "cube", name: "Cube" },
  { id: "database", name: "Database" },
  { id: "dice", name: "Dice" },
  { id: "dog", name: "Dog" },
  { id: "drawing-tablet", name: "Drawing tablet" },
  { id: "dumbbell", name: "Dumbbell" },
  { id: "file-text", name: "File text" },
  { id: "fish", name: "Fish" },
  { id: "flame", name: "Flame" },
  { id: "flask", name: "Flask" },
  { id: "flower", name: "Flower" },
  { id: "folder", name: "Folder" },
  { id: "game-console", name: "Game console" },
  { id: "gamepad", name: "Gamepad" },
  { id: "gem", name: "Gem" },
  { id: "ghost", name: "Ghost" },
  { id: "gift", name: "Gift" },
  { id: "git-branch", name: "Git branch" },
  { id: "globe", name: "Globe" },
  { id: "graduation-cap", name: "Graduation cap" },
  { id: "guitar", name: "Guitar" },
  { id: "hammer", name: "Hammer" },
  { id: "handheld-console", name: "Handheld console" },
  { id: "headphones", name: "Headphones" },
  { id: "heart", name: "Heart" },
  { id: "heart-pulse", name: "Heart pulse" },
  { id: "hexagon", name: "Hexagon" },
  { id: "home", name: "Home" },
  { id: "hourglass", name: "Hourglass" },
  { id: "inbox", name: "Inbox" },
  { id: "joystick", name: "Joystick" },
  { id: "kanban", name: "Kanban" },
  { id: "key", name: "Key" },
  { id: "laptop", name: "Laptop" },
  { id: "layers", name: "Layers" },
  { id: "leaf", name: "Leaf" },
  { id: "library", name: "Library" },
  { id: "lightbulb", name: "Lightbulb" },
  { id: "list-checks", name: "List checks" },
  { id: "lock", name: "Lock" },
  { id: "mail", name: "Mail" },
  { id: "map", name: "Map" },
  { id: "megaphone", name: "Megaphone" },
  { id: "message-circle", name: "Message circle" },
  { id: "mic", name: "Mic" },
  { id: "monitor", name: "Monitor" },
  { id: "mountain", name: "Mountain" },
  { id: "music", name: "Music" },
  { id: "package", name: "Package" },
  { id: "paintbrush", name: "Paintbrush" },
  { id: "palette", name: "Palette" },
  { id: "party-popper", name: "Party popper" },
  { id: "pen-tool", name: "Pen tool" },
  { id: "pencil", name: "Pencil" },
  { id: "person-standing", name: "Person standing" },
  { id: "pizza", name: "Pizza" },
  { id: "plane", name: "Plane" },
  { id: "planet", name: "Planet" },
  { id: "plant", name: "Plant" },
  { id: "podium", name: "Podium" },
  { id: "presentation", name: "Presentation" },
  { id: "printer", name: "Printer" },
  { id: "puzzle", name: "Puzzle" },
  { id: "rocket", name: "Rocket" },
  { id: "sailboat", name: "Sailboat" },
  { id: "search", name: "Search" },
  { id: "server", name: "Server" },
  { id: "settings", name: "Settings" },
  { id: "shapes", name: "Shapes" },
  { id: "shield", name: "Shield" },
  { id: "smartphone", name: "Smartphone" },
  { id: "smile", name: "Smile" },
  { id: "sparkles", name: "Sparkles" },
  { id: "sprout", name: "Sprout" },
  { id: "star", name: "Star" },
  { id: "sticky-note", name: "Sticky note" },
  { id: "sticky-notes", name: "Sticky notes" },
  { id: "store", name: "Store" },
  { id: "stylus", name: "Stylus" },
  { id: "sunrise", name: "Sunrise" },
  { id: "target", name: "Target" },
  { id: "tent", name: "Tent" },
  { id: "terminal", name: "Terminal" },
  { id: "thermometer", name: "Thermometer" },
  { id: "timer", name: "Timer" },
  { id: "toolbox", name: "Toolbox" },
  { id: "trophy", name: "Trophy" },
  { id: "users", name: "Users" },
  { id: "vinyl", name: "Vinyl" },
  { id: "wand", name: "Wand" },
  { id: "wand-sparkles", name: "Wand sparkles" },
  { id: "whiteboard", name: "Whiteboard" },
  { id: "workflow", name: "Workflow" },
  { id: "wrench", name: "Wrench" },
  { id: "zap", name: "Zap" },
] as const;

export type ProjectIcon = (typeof PROJECT_ICONS)[number]["id"];

export interface ProjectSummary {
  id: string;
  name: string;
  path: string;
  /** The repo has a CLAUDE.md but Claude Code didn't load it: the folder isn't trusted. */
  trustWarning: boolean;
  /** One of PROJECT_COLORS' keys, picked when the project was added and changeable on the Projects page. */
  color: ProjectColor;
  /** One of PROJECT_ICONS' ids, picked when the project was added and changeable on the Projects page. */
  icon: ProjectIcon;
  /** Its cards notify you on macOS when they need you (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md). */
  notify: boolean;
  /** An accepted card, and one whose route leaves out Try it, lands without your press. Missing reads as off. */
  landByItself?: boolean;
}

export interface CardSummary {
  id: string;
  projectId: string;
  title: string;
  lane: Lane;
  state: CardState;
  /** Why the last move failed (git's reason), shown on the tile. Null once a move succeeds. */
  moveError: string | null;
  /**
   * The card's place in its project's Land on main queue, 1 landing next; null when it isn't queued. Worked out from
   * the tickets each time a summary is built, never stored.
   */
  queuePlace: number | null;
  /**
   * Land on main is running for this card: it holds its project's landing lock. Read from memory each time a summary
   * is built, never stored, so each `card.updated` carries it (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md).
   * The server always sets it; missing reads as false.
   */
  landing?: boolean;
  /**
   * The landing's push has started, so Stop is no longer offered: from a push's start until it finds that main moved,
   * or else to the landing's end. In memory only, as `landing` is. The server always sets it; missing reads as false.
   */
  pushing?: boolean;
  /**
   * A session of the card holds the phone: the kit's phone lock was taken from the card's worktree
   * (docs/changelog/2026-12-25-the-card-that-holds-the-phone.md). Read from memory each time a summary is built, never
   * stored. The server always sets it; missing reads as false.
   */
  holdsPhone?: boolean;
  /**
   * The card waits for Claude's API (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md): `limit` while it
   * waits for the plan's usage limit to lift, named by `limitWords` and reset at `resetsAt` (null when unknown); `api`
   * while a passing API failure is tried again at `at`. Null otherwise, and while the retried turn runs.
   */
  waiting: CardWaiting;
  /**
   * What the lane's session said as its last turn ended, through `set_status`: its work is ready to move on, or it
   * waits for your reply (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md). Null when it said neither, while a
   * turn runs, once a question opens, and in a new lane.
   */
  turnStatus: TurnStatus | null;
  /**
   * The cards this one waits for, as they are now, of any project
   * (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md), in `sortWaits`' order: an idea's Start is
   * refused while `waitsLeft` holds any. Kept after Start, so a card's page can say what it waited for. Empty when it
   * names none.
   */
  waitsFor: WaitLink[];
  /**
   * The card's size, from the product owner's `size_card` in Refine or the planner's report since
   * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md). Missing or null: the card has no size.
   */
  size?: CardSizeInfo | null;
  /** The product owner's recommended route out of Refine, with its reason. Missing or null: none recommended. */
  route?: CardRoute | null;
  /**
   * The lanes the card passed or will pass without entering, from `skippedLanes`: Mockup for a card past it with no
   * mockup, and once it's past Refine the lanes its route leaves out that it has no visit to. A tile's coupon track
   * strikes them through, as the card page's does. Missing reads as none.
   */
  skipped?: Lane[];
  /**
   * The card is paused (docs/specs/2026-12-04-pause-a-card.md): `state` reads `paused` while this is set. Null when it
   * isn't; missing reads as null.
   */
  paused?: CardPauseInfo | null;
  /**
   * Pause before the planner: the card's next sign-off, whichever it is, leaves it paused in Plan (in Build when its
   * route leaves out Plan), and turns this off (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). Set in
   * Spec with PUT /api/cards/:id/pause-before-planner; cleared whenever the card changes lane. The backend always sends
   * it; missing reads as false.
   */
  pauseBeforePlanner?: boolean;
  /**
   * How many times the card was parked (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md): 0 for a card never
   * parked. Delete's question on a tile and the Ideas page names the old branch from it. Missing reads as 0.
   */
  parkCount?: number;
  /**
   * When a card in Done got there, from its last Done visit (docs/changelog/2026-12-06-done-shows-the-latest-landed-card.md):
   * the Board's Done cell shows the newest. Sent only for a card in Done; null for one that landed before lane visits
   * were recorded. Missing reads as null.
   */
  landedAt?: string | null;
  /**
   * The card's mockup folder and what the designer last named, for the Board tile's Open the mockup link
   * (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, The Board tile). Sent only for a card in
   * Mockup; null when it has no mockup yet. Missing reads as null.
   */
  mockup?: Pick<MockupInfo, "folder" | "current"> | null;
  /**
   * The first step outside the repo still owed, in the spec's order, or null
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md). Missing reads as null.
   */
  owed?: OwedStep | null;
  /**
   * The card's commit is on main: a card in Done, and a card that landed while a step outside the repo is still owed,
   * which stays in Ship and counts as on main everywhere code asks. `CardDetail.landed` says where it landed. Missing
   * reads as false.
   */
  onMain?: boolean;
  /**
   * The card was dropped (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop): it is in Done, and its commit isn't
   * on main. Null for any other card; missing reads as null.
   */
  dropped?: CardDropInfo | null;
}

/**
 * One Park of a card: the lane it was parked from, the branch its work is kept on, and when
 * (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
 */
export interface ParkRecord {
  lane: Lane;
  branch: string;
  at: string;
}

/** A talk lane session's word on where the card stands: see `CardSummary.turnStatus`. */
export interface TurnStatus {
  status: "ready" | "waiting";
  /** What it waits for, in a few words on one line; null for `ready`. */
  waitingFor: string | null;
}

/** What a waiting card shows on its tiles and in its chat: see `CardSummary.waiting`. */
export type CardWaiting =
  | { kind: "limit"; name: string; resetsAt: string | null }
  /** `of` is null once the first three tries are over and the hive tries every 30 minutes, for a day. */
  | { kind: "api"; attempt: number; of: 3 | null; at: string }
  /**
   * The card holds a turn until the hive restarts (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md):
   * "Waits for the restart". Wins over any other wait.
   */
  | { kind: "restart" }
  | null;

/**
 * One idea on a project's Ideas page (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md): the card,
 * the idea's whole text, and the project chat it came from while that chat exists.
 */
export interface ProjectIdea {
  card: CardSummary;
  text: string;
  fromChat: { id: string; title: string } | null;
  /** What Delete does to the ideas that wait for this one. Missing reads as none. */
  deletedWith?: DeletedWith;
}

/** GET /api/projects/:id/ideas: the project and its cards in Ideas, oldest first, as the Board orders them. */
export interface ProjectIdeas {
  project: ProjectSummary;
  ideas: ProjectIdea[];
}

/** GET /api/projects/:id/about: what the project is, in a few sentences of its repo's own; null when it doesn't say. */
export interface ProjectAbout {
  about: string | null;
}

export interface BoardResponse {
  projects: ProjectSummary[];
  cards: CardSummary[];
  /** Every project chat, newest first: the board's Chat buttons show ● for a project with one that's asking. */
  chats: ProjectChatSummary[];
}

// ---------- Project chats ----------

/**
 * A chat with a project, with no card behind it (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md).
 * idle: nothing runs · working: a turn runs · asking: a question waits for you.
 */
export interface ProjectChatSummary {
  id: string;
  projectId: string;
  /** The first message's first sentence; fixed. */
  title: string;
  state: "idle" | "working" | "asking";
  /**
   * Idle after a reply you haven't had in view since: Chat carries the new-reply dot, and it notifies under Your turn in
   * a chat (docs/changelog/2026-12-12-project-chat-unread-replies.md). Sent only when true: missing reads as false.
   */
  unread?: true;
  /** When the chat was last active (ISO time): the list sorts on it, newest first. */
  updatedAt: string;
}

/**
 * The draft Make it an idea asks for. drafting: the quiet draft turn runs · ready: title and text came back ·
 * failed: no draft came back, and `reason` says why; the form opens empty · start-failed: Add & start added the idea
 * as card `cardId`, and the form waits on that card with Start and Close
 * (docs/specs/2026-11-30-add-start-in-new-idea.md). It keeps the added idea's title and text; an empty `reason` means
 * the start is still under way, otherwise `reason` says why it didn't start.
 */
export interface IdeaDraft {
  status: "drafting" | "ready" | "failed" | "start-failed";
  /**
   * Make it an idea, or Make it phases (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Make it
   * phases). A stored draft without it reads as `idea`; a start-failed draft is always `idea`, on phase 1's card.
   */
  kind: "idea" | "phases";
  title: string;
  text: string;
  /** A ready phases draft's phases, in the chat's order; empty for an idea, and for a failed draft. */
  phases: PhaseDraft[];
  reason: string;
  /** The card Add & start added: set only on start-failed. */
  cardId?: string;
}

/** One phase of a phases draft, and of POST /api/chats/:id/phases. */
export interface PhaseDraft {
  title: string;
  text: string;
}

/** GET /api/chats/:id: one chat as its page shows it. */
export interface ProjectChatDetail extends ProjectChatSummary {
  projectName: string;
  chat: ChatItem[];
  pending: PendingItem | null;
  turnRunning: boolean;
  /** The draft form's contents while one is open; null when no form is open. */
  draft: IdeaDraft | null;
}

/** GET /api/projects/:id/chats: the project's chats, newest first, and its name for the page's top band. */
export interface ProjectChatList {
  projectName: string;
  chats: ProjectChatSummary[];
}

// ---------- For you ----------

/**
 * What a card waiting for you wants (docs/specs/2026-11-27-for-you.md, What each entry says). `question` and
 * `permission` are answered on the list; every other kind opens the card. `waiting` is the fallback that shouldn't
 * happen: a card that waits with nothing to say why. `ready` is a talk lane whose session said its brief, mockup or
 * spec is ready (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md).
 */
export type ForYouKind =
  | "question" | "permission" | "stuck" | "your-turn" | "ready" | "sign-off" | "review-again" | "try-it" | "land"
  | "waiting"
  /** A plan that has to wait for code that isn't in the card's worktree (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md). */
  | "plan-waits"
  /**
   * Try it with a step outside the repo still owed that doesn't run after the landing, and a landed card in Ship that
   * still owes one (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Home).
   */
  | "your-yes" | "still-owed";

/** One card waiting for you, as the For you page lists it. */
export interface ForYouItem {
  card: CardSummary;
  projectName: string;
  projectColor: ProjectColor;
  projectIcon: ProjectIcon;
  /** When the card started waiting for you (ISO time). */
  since: string;
  kind: ForYouKind;
  /** What the card wants, in one line. */
  text: string;
  /** The open question or permission, answered on the list. Null for every other kind. */
  pending: PendingItem | null;
  /**
   * The lane actions the entry offers as buttons (docs/specs/2026-11-28-for-you-actions.md, What For you offers):
   * none for a question or permission. Send back is never offered: its feedback is written on the card page. Land on
   * main is always enabled here, since it only opens the confirm row, which reads the Ship plan.
   */
  actions: LaneActionState[];
  /**
   * A Try it entry's link to the card's running app, or the line that says why there's none
   * (docs/specs/2026-11-29-accept-and-the-app-s-link-on-for-you.md, The link or the line). Null outside Try it, and
   * when no process of the app has an address.
   */
  app: ForYouApp | null;
  /**
   * A Try it entry's run-once line, worded on the server: "<what>: running…", or that another card's command has run
   * since. `alert` when it failed or is out of date. Null outside Try it, without a run-once, and while the setup
   * isn't done (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
   */
  once: { line: string; alert: boolean } | null;
  /**
   * The card's mockup, filled only for a card in Mockup and null elsewhere. The page builds the entry's Open the
   * mockup link from it with the card page's helper, so the two links can't drift apart
   * (docs/specs/2026-11-30-mockup-entry-on-for-you-links-to-the-moc.md).
   */
  mockup: MockupInfo | null;
  /**
   * What the card will deliver: a Spec card's What you get from its Outcome, a Refine card's What done looks like from
   * its brief, or the line that says there's none yet. Filled for a card in Refine or Spec whatever the entry's kind,
   * null elsewhere, and worded on the server like `app` (docs/specs/2026-12-01-what-you-get-on-home-s-refine-and-spec-e.md).
   */
  whatYouGet: ForYouWhatYouGet | null;
  /**
   * The idea's text, on a card in Ideas: a ready idea's entry shows it in a panel labelled "The idea"
   * (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Ready, on Home). Null in every other lane.
   */
  idea: string | null;
  /**
   * What the card delivers and the first step still owed, for the open entry's panel in Try it and Ship
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Home). Null elsewhere, and for a card without a
   * result; missing reads as null.
   */
  result?: ForYouResult | null;
  /**
   * What the spec really says, for a Spec entry with a written spec and no open amendment: the reviewer's retelling
   * and the spec's differences from the brief, drawn above What you get
   * (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md, Home). Null elsewhere; missing reads as null.
   */
  says?: ForYouSays | null;
}

/** A Spec entry's retelling and differences from the brief. */
export interface ForYouSays {
  retelling: SpecRetelling | null;
  differences: BriefDifferences;
}

/** The running app's address, or its state in one line: "App starting…", "App stopped" or "App didn't start". */
export type ForYouApp = { url: string } | { line: string };

/**
 * A Home entry's What you get panel: the spec's Markdown as written, the brief's bullets, or a line when there's
 * nothing to show yet ("No spec yet", "Nothing under What done looks like yet").
 */
export type ForYouWhatYouGet =
  | { from: "spec"; markdown: string }
  | { from: "brief"; bullets: string[] }
  | { line: string };

/** A project chat that asks you something, as Home lists it (docs/changelog/2026-12-23-waiting-chats-on-home.md). */
export interface ForYouChat {
  chat: { id: string; projectId: string; title: string };
  projectName: string;
  projectColor: ProjectColor;
  projectIcon: ProjectIcon;
  /** When the question was asked (ISO time). */
  since: string;
  /** The question on one line, as a card's entry and a notification say it. */
  text: string;
  pending: Extract<PendingItem, { kind: "question" }>;
}

/**
 * GET /api/for-you: every card waiting for you, and every project chat whose question waits, each list the one waiting
 * longest first. Missing `chats` read as none.
 */
export interface ForYouResponse {
  items: ForYouItem[];
  chats?: ForYouChat[];
}

// ---------- Role prompts ----------

/** A JSON schema, as a report's `outputFormat` or a hive tool's inputs. The page reads only a few keywords of it. */
export type JsonSchema = Record<string, unknown>;

/** One of the hive's own tools a role's sessions are offered (docs/specs/2026-11-27-role-prompts-page.md). */
export interface RoleTool {
  name: string;
  description: string;
  input: JsonSchema;
}

/**
 * One role as the Role prompts page shows it (docs/specs/2026-11-27-role-prompts-page.md). An errored entry has lane,
 * model and kind null, instructions "", extras [], report null, tools [] and taskTools false; a planned one is the same,
 * except that it has its lane.
 */
export interface RoleInfo {
  /** "developer": the file name without `.md`, and the name the hive loads it by. */
  name: string;
  /** From the front matter; null when missing or not a known lane. */
  lane: Lane | null;
  /** "opus" */
  model: string | null;
  /** "xhigh": the front matter's `effort:`; missing for a role without one, which runs at your settings' effort. */
  effort?: string;
  /** "conversation", "work" or "one-off" */
  kind: string | null;
  /**
   * The role's own text: its file after the front matter. The shared files it gets are listed in `shared`
   * (docs/specs/2026-12-03-review-the-role-instructions.md).
   */
  instructions: string;
  /** The ids of the files in roles/shared/ added after its own text, in file-name order; missing reads as none. */
  shared?: string[];
  /** The role whose session carries this one's text in its message, such as `spec-writer`; missing for its own session. */
  ridesIn?: string;
  /** Full paths of the files appended after the instructions, e.g. the spec format's `format.md`. */
  extras: string[];
  /** The fixed-format report each turn must end with. */
  report: JsonSchema | null;
  /** The hive's own tools the role's sessions are offered. */
  tools: RoleTool[];
  /** Claude Code's task-list tools are switched on for its sessions (docs/specs/2026-11-28-build-lane-checklist.md). */
  taskTools: boolean;
  /**
   * Its sessions get a headless browser of their own (Playwright), and none of your MCP servers
   * (docs/specs/2026-12-02-tester-in-check-for-web-apps.md). Missing reads as false.
   */
  browser?: boolean;
  /** Set when the file can't be read as a role. */
  error?: string;
  /** No file yet: listed from the hive's short list of roles still to be written. */
  planned?: true;
}

/**
 * A file in roles/shared/: rules several roles share, written once and added after each named role's own text
 * (docs/specs/2026-12-03-review-the-role-instructions.md).
 */
export interface SharedRuleInfo {
  /** "hands-off": the file name without `.md`. */
  id: string;
  /** "Hands-off roles" */
  title: string;
  /** One line, for the page. */
  summary: string;
  /** "roles/shared/hands-off.md" */
  path: string;
  /** The roles it's added to, as its front matter names them. */
  roles: string[];
  /** The text after the front matter. */
  text: string;
}

/** GET /api/roles: every role, lanes in board order, and the shared files in file-name order. */
export interface RolesResponse {
  roles: RoleInfo[];
  /** Left out when the hive has no reader for roles/shared/; a broken file is left out, and its roles show the error. */
  shared?: SharedRuleInfo[];
}

// ---------- Card detail ----------

/** Who wrote a chat line. `hive` is the hive's own note, e.g. "The review found two fixes and one decision". */
export type ChatAuthor =
  | "you" | "product-owner" | "designer" | "spec-writer" | "spec-keeper" | "planner" | "developer" | "reviewer"
  | "tester" | "seeder" | "hive"
  /** The read-only session that reads a step's result back from where it went. */
  | "verifier"
  /** A project chat's session (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md). */
  | "project-chat";

export type ChatItem =
  | {
      kind: "message"; id: string; at: string; from: ChatAuthor; text: string;
      /**
       * Set only on a "Made an idea" note, in a project chat or a card's (docs/changelog/2026-12-31-card-sessions-add-ideas.md), and only
       * while that card still exists: the page shows such a note as a link to /cards/:cardId
       * (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md, Amendments).
       */
      cardId?: string;
      /**
       * Set on a hive note written on the hive's own clock, such as setup's "The worktree is set up.": an aside. It never
       * counts as the lane's newest line, so an error line before it stays the card's way on (`wayOnLine`,
       * docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md). Missing reads as a plain line.
       */
      aside?: true;
      /**
       * The files a project chat's turn made or changed in its scratch folder, on the turn's last reply, or on a hive note
       * when it wrote none (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md).
       */
      files?: string[];
      /** Those of the first FILES_PER_REPLY `files` that aren't in the folder any more, read as the chat is. */
      filesGone?: string[];
    }
  | {
      kind: "error"; id: string; at: string; message: string; actions: ErrorAction[];
      /**
       * Set on a plan that has to wait for code that isn't in the card's worktree
       * (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The wait line): what's missing, in the planner's
       * words, and the card that brings it as it is now. `card` is non-null only while Park would set it as the idea's
       * Waits for (`parkWaitTarget`): a card in Done means the idea reads ready at once.
       */
      wait?: { missing: string; card: WaitLink | null };
      /**
       * The way out the spec keeper recommends on a severe line (docs/specs/2026-12-16-way-out-for-stopped-cards.md):
       * `laneActions` puts it first, as the main button, with " (Recommended)". Missing reads as none.
       */
      recommended?: ErrorAction;
    };

export interface QuestionOption {
  label: string;
  description: string;
}

/** One question of an AskUserQuestion call, as the session asked it. */
export interface Question {
  question: string;
  header: string;
  options: QuestionOption[];
  multiSelect: boolean;
}

/**
 * What the page shows for one spec keeper question with plain words (docs/specs/2026-11-29-readable-spec-keeper-
 * questions.md, The question item): the issue as it stood when asked, the recommended option's label, and for a repeat
 * the earlier issue in words.
 */
export interface ExplainedIssue {
  issue: SpecIssue;
  recommended: string;
  repeatOf: string | null;
}

/** Something waiting for your answer on the card. */
export type PendingItem =
  | {
      id: string;
      kind: "question";
      questions: Question[];
      /**
       * Set on the spec keeper's questions: the issue each question asks about, in the same order. The hive routes the
       * answers itself; no session reads them (docs/specs/2026-11-28-spec-keeper.md, Your answer in Try it).
       */
      issueIds?: string[];
      /**
       * Keeper questions only, aligned with `questions` and `issueIds`: null for an issue judged before plain words
       * existed. Left out when no question has plain words, so such an item looks as it did before them.
       */
      explained?: (ExplainedIssue | null)[];
      /**
       * Set on a question the spec writer asks while a review's findings are applied (`card.reviewApplying`). It gets
       * no Chat about this, and the reply box answers it (docs/specs/2026-11-29-chat-about-this.md).
       */
      duringReview?: boolean;
      /**
       * Set on a question the spec writer asks while a review is applied, when Sign off would be yours: the card offers
       * Send & sign off beside Send, and the answer decides whether the card signs off by itself once the review is
       * applied (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md).
       */
      offersSignoff?: boolean;
      /**
       * Set by Chat about this where the turn must end with its report (Plan, Build, Check, an amendment's own turn):
       * the question stays open, its turn waits for your words, and the page shows a talk box in its place
       * (docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md).
       */
      talking?: true;
    }
  | { id: string; kind: "permission"; toolName: string; detail: string };

/**
 * Whether Chat about this is on offer for a pending item: only a session's question, never the spec keeper's (with
 * `issueIds`), one asked while a review is applied (`duringReview`), or a permission. The server's refusal and the
 * page's button both read it, so they agree.
 */
export function canChatAbout(item: PendingItem | null | undefined): boolean {
  return !!item && item.kind === "question" && !item.issueIds && !item.duringReview;
}

/** Whether you chose to talk the open question over where its turn waits for your words: it has no answers any more. */
export function isTalking(item: PendingItem | null | undefined): boolean {
  return !!item && item.kind === "question" && item.talking === true;
}

// The detail has the whole `MockupInfo`, the summary only what the Board tile's link needs.
export interface CardDetail extends Omit<CardSummary, "mockup"> {
  projectName: string;
  projectColor: ProjectColor;
  projectIcon: ProjectIcon;
  /** The idea's title as you typed it. `title` starts as this, and the brief's title replaces it in Refine. */
  ideaTitle: string;
  ideaText: string;
  branch: string | null;
  worktreePath: string | null;
  brief: Brief | null;
  /** The card's mockup; null when the card never entered Mockup. */
  mockup: MockupInfo | null;
  /** The spec, once the card has entered Spec, while its worktree is there to read it from. */
  spec: SpecInfo | null;
  /** Where the spec is, relative to the repo, even once it can't be read: a landed card's worktree is gone. */
  specPath: string | null;
  /** The planner's plan, once it has written one. */
  plan: Plan | null;
  /** The developer's last `done` report, once it has built. */
  build: BuildReport | null;
  /** Check's last finished round since the last plan, once one has finished. */
  check: CheckRound | null;
  /** The worktree's setup, once one has started. */
  setup: SetupReport | null;
  /**
   * The card's place in the hive's one setup queue, 1 starting next, while its setup waits its turn; null when it has
   * no ticket, as once its setup has started. Worked out from the tickets, never stored
   * (docs/specs/2026-12-18-worktree-setups-take-turns.md).
   */
  setupPlace: number | null;
  /** The first of the card's CARD_PORTS ports, once it has them. */
  port: number | null;
  /** Your Try it feedback, or Ship's reason for sending the card back, while the developer works on it. */
  feedback: string | null;
  /** Ship sent the card back to Build, so `feedback` is Ship's reason and the card returns to Ship after Check. */
  shipAfterCheck: boolean;
  /**
   * Your Send back words while the spec keeper reads them, or after a pick that failed, until the card leaves Try it
   * or you edit them (docs/specs/2026-11-28-try-it-send-back.md).
   */
  sendBack: { text: string } | null;
  /** The amendment the card is carrying, from Send back until it's next in Try it; null when none is open. */
  amendment: AmendmentInfo | null;
  /** The developer session's own task list, live in Build; null until it starts one. */
  checklist: ChecklistItem[] | null;
  /** The card's app as the hive runs it in Try it; empty elsewhere. */
  apps: AppProcess[];
  /** You stopped the app: a hive restart or a finished setup leaves it stopped. */
  appStopped: boolean;
  /** The setup's run-once command as the hive runs it in Try it; null elsewhere, and in Try it before it has any. */
  once: OnceProcess | null;
  /** Your How to verify ticks in this Try it visit, keyed by the bullet's one-line text. */
  ticks: Record<string, TickMark>;
  /** Where the card landed, once it has. */
  landed: Landed | null;
  /** Spec issues found so far, waiting for the spec keeper. */
  issues: SpecIssue[];
  /** Decisions made without you. */
  decisions: Decision[];
  /** The chat of the card's current lane. */
  chat: ChatItem[];
  /** The chat of every lane before the current one that has any, for looking back. Live events never touch it. */
  pastChats: Partial<Record<Lane, ChatItem[]>>;
  /** What the later lanes produced, round by round. Live events never touch it; a lane change reloads it. */
  history: CardHistory;
  pending: PendingItem | null;
  turnRunning: boolean;
  /** The project chat the card was made from, while that chat exists; null for a typed idea or a deleted chat. */
  fromChat: { id: string; title: string } | null;
  /** How many sessions the card has run: the card page's Sessions link shows it, and hides at 0. */
  sessionCount: number;
  /**
   * Every idea that waits for this card, directly or through other ideas, breadth-first; empty for a card in Done
   * (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md), in any project.
   */
  waitedBy: ChainEntry[];
  /** What Delete card does to the ideas that wait for this card. Missing reads as none. */
  deletedWith?: DeletedWith;
  /** Every size the card has had, oldest first, from its `size` events: the chip names the product owner's. */
  sizes?: SizeChange[];
  /**
   * The lanes the card has a recorded visit to, in board order: the lane strip strikes a left-out lane through only
   * when the card never entered it, so a keeper-only Check reads as a past lane. Missing reads as none.
   */
  visited?: Lane[];
  /** The card has been signed off at least once: Spec's Put back is offered only before that. Missing reads as not. */
  signedOffBefore?: boolean;
  /** The Check round under way, while the reviewer's part waits for the tester's; null otherwise. Missing reads as null. */
  checkRun?: CheckRun | null;
  /**
   * Check's small bugs that went to the developer with the card's current trip to Build, empty for a fresh build.
   * Card.check is cleared on every trip but Check's own bugs, so this is where the Build page finds them. Missing reads
   * as none.
   */
  smallBugsSent?: Bug[];
  /**
   * The seeder's run for this start (docs/specs/2026-12-03-test-data-for-try-it.md). `laterVisit`: the card has entered
   * Try it again since the run. Null or missing until a seeder ran.
   */
  seed?: (SeedRun & { laterVisit: boolean }) | null;
  /** Every Park of the card, oldest first; empty or missing for a card never parked. The Ideas view and Delete read it. */
  parks?: ParkRecord[];
  /**
   * The spec's `## The result` as stored at sign-off, joined with each step's run
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md). Null for a card signed off before results;
   * missing reads as null.
   */
  result?: CardResultView | null;
}

// ---------- Sessions (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md) ----------

/**
 * Where a session's Claude Code transcript stands: `there`, `never-written` (its first turn failed before Claude Code
 * wrote anything), or `gone` (it was written, and Claude Code has deleted it, or it was never kept).
 */
export type TranscriptState = "there" | "never-written" | "gone";

/** A role whose turns ride in another role's session: the spec keeper, amender and feedback reader in the spec writer's. */
export type RideRole = "spec keeper" | "spec amender" | "feedback reader" | "step runner";

/** One session a card ran, as the Sessions page lists it (GET /api/cards/:id/sessions, oldest first). */
export interface SessionSummary {
  /** Claude Code's session id. */
  id: string;
  /** An unanswered question or permission of this session waits for you. */
  asking: boolean;
  /** The role's file name: "product-owner", "spec-reviewer", "committer", … */
  role: string;
  lane: Lane;
  /** The round or review the session belongs to: "round 2", "review 1", "Amendment 1 review"; null for most. */
  label: string | null;
  /** "conversation", "work" or "one-off". */
  kind: string;
  /** ISO time. */
  startedAt: string;
  /** A turn runs in it now. */
  running: boolean;
  /** Claude Code's own title for the session; null when it has none or the transcript isn't there. */
  title: string | null;
  transcript: TranscriptState;
  /** The turns the hive recorded; null for a session from before turns were recorded. */
  turns: number | null;
  /** Turns of other roles that rode in this session, by role; only those with a count above 0. */
  rides: { who: RideRole; count: number }[];
}

/** A tool's result, as the server sends it: text over 500 lines is cut, keeping the full count. */
export interface ToolResultView {
  text: string;
  /** The result's full line count, before any cut. */
  lines: number;
  /** The server cut the text. */
  cut: boolean;
  /** The result was only images: `text` is "[image]". */
  image: boolean;
}

/** One question of an AskUserQuestion call, with the answer read from its result. */
export interface FeedAsk {
  question: string;
  options: string[];
  answer: string | null;
}

/** done · error (`is_error`) · running (no result yet, while the turn runs) · no-result (none, and the turn is over). */
export type FeedToolStatus = "done" | "error" | "running" | "no-result";

/**
 * One entry of a session's feed, built on the server from the transcript (`buildFeed`). `id` is the same on every
 * refetch: the tool_use_id for a tool or Agent call, the turn row's id for a turn line or its end, and the message's
 * uuid plus the block's index for anything else. The page keys what you opened on it.
 */
export type FeedEntry =
  /** `Turn <n> · <at>`, and the label of a turn that rode in another role's session. */
  | { kind: "turn"; id: string; n: number; at: string; label: string | null }
  /** `Turn <n> ended after <duration> · <outcome>`. */
  | { kind: "turn-end"; id: string; n: number; durationMs: number | null; outcome: string | null }
  /** A user message with text: from the hive or from you, by the turn's origin. */
  | { kind: "prompt"; id: string; from: "you" | "hive"; text: string }
  | { kind: "text"; id: string; text: string }
  | { kind: "thinking"; id: string; text: string }
  | {
      kind: "tool"; id: string; name: string;
      /** A one-line argument: the path, command or pattern. */
      arg: string;
      /** The input as pretty JSON, with any string over 20,000 characters cut. */
      input: string;
      result: ToolResultView | null;
      status: FeedToolStatus;
      /** An Edit's change, as − and + lines. */
      edit?: { removed: string[]; added: string[] };
      /** An AskUserQuestion's questions. */
      ask?: FeedAsk[];
    }
  | {
      kind: "agent"; id: string; agentType: string; description: string;
      /** The subagent's model, from its messages; null when they don't say. */
      model: string | null;
      prompt: string;
      /** The subagent's steps, built the same way, and nested again for its own subagents. */
      children: FeedEntry[];
      result: ToolResultView | null;
      status: FeedToolStatus;
      /** How many tool calls the subagent made. */
      toolCalls: number;
      /** From the first to the last child's timestamp; null without timestamps. */
      durationMs: number | null;
    }
  /** `Context compacted`, at a compact boundary. */
  | { kind: "compacted"; id: string; at: string | null }
  /**
   * A notice Claude Code adds to a running turn itself, never your words or the hive's: a `<task-notification>` when a
   * background task or subagent ends. `title` says what happened ("Background task finished"), `summary` is the
   * notice's own one-line summary when it has one, and `text` is the notice as written.
   */
  | { kind: "notice"; id: string; title: string; summary: string | null; text: string };

/** One session's whole feed (GET /api/cards/:id/sessions/:sessionId). */
export interface SessionFeed {
  session: SessionSummary;
  /** The folder the session ran in, where Claude Code files its transcript. */
  cwd: string | null;
  /** `message.model` of the newest assistant message. */
  model: string | null;
  /** The copied `cd <cwd> && claude --resume <id> --fork-session` would work: the transcript and the folder are there. */
  resumable: boolean;
  /** Why it can't be resumed, when `resumable` is false. */
  notResumable: string | null;
  /** Empty unless the transcript is there. */
  entries: FeedEntry[];
}

// ---------- API bodies ----------

export interface AddProjectBody {
  path: string;
  /** Create a missing folder and make it a repo (docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md). */
  create?: boolean;
}

/** GET /api/projects: every project, in board order. */
export interface ProjectsResponse {
  projects: ProjectSummary[];
}

/**
 * Change a project (PATCH /api/projects/:id): its color, any palette key, its icon, any of PROJECT_ICONS' ids (either
 * may be one another project uses), its notification switch, its Land by itself switch, or any mix of them. At least one is required.
 */
export interface UpdateProjectBody {
  color?: ProjectColor;
  icon?: ProjectIcon;
  notify?: boolean;
  landByItself?: boolean;
}

/**
 * Change the order of projects (PUT /api/projects/order): the projects the page shows, in their new order. The server
 * fits them into the places they hold with `fillSlots`, so a hidden project keeps its place, and skips ids it doesn't
 * know. It answers ProjectsResponse, every project in the new order
 * (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md).
 */
export interface ReorderProjectsBody {
  projectIds: string[];
}

/**
 * What removing a project would delete (GET /api/projects/:id/removal): its cards, how many of them have work that isn't
 * on main, counted with git and without fetching, and its chats. DELETE /api/projects/:id answers with a DeleteResult.
 */
export interface ProjectRemoval {
  cards: number;
  unlanded: number;
  /** The project's chats, which go with it. */
  chats: number;
  /** How many files those chats made in their own folders, which go too; left out with none. */
  chatFiles?: number;
}

/** One folder that completes a typed path: `value` is the field's new text, ending in `/` (docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md). */
export interface FolderCompletion {
  name: string;
  value: string;
}

/** `GET /api/folders?path=`: the first 50 matching folders, and how many more there are (docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md). */
export interface FolderCompletions {
  folders: FolderCompletion[];
  more: number;
}

/** `POST /api/projects`: the board, or `{ missing }` for a folder that doesn't exist yet, so the page asks (docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md). */
export type AddProjectResponse = BoardResponse | { missing: string };

/** A new idea: both fields are trimmed and required (docs/specs/2026-11-27-card-lane-artifacts.md). */
export interface NewCardBody {
  projectId: string;
  title: string;
  text: string;
  /** The project chat the idea was made from: the card gets a copy of its messages so far. */
  chatId?: string;
  /**
   * Add & start: add the idea, then make Start's move to Refine (docs/specs/2026-11-30-add-start-in-new-idea.md).
   * The answer is the card as it then stands: in Refine, or in Ideas with its `moveError` when the start failed.
   */
  start?: boolean;
  /**
   * The id the page chose for the new card, a UUID, so a page whose answer was lost can look the card up and never
   * add the idea twice. A card that already has it is refused with 409, adding and moving nothing.
   */
  id?: string;
  /**
   * The ids of the cards the idea waits for, of any project: Start is refused until they're all on main. Refused with
   * 409 for a gone card, one on main already, and one that would make ideas wait for each other; a list that isn't empty
   * is refused together with `start`.
   */
  waitsFor?: string[];
}

/**
 * An idea's edit, allowed only while the card is in Ideas and not moving. Both fields trimmed and required. `waitsFor`
 * left out keeps the list, and a list replaces it, an empty one clearing it: each id that wasn't in it is checked as an
 * add checks it, and one that was is never refused.
 */
export interface UpdateIdeaBody {
  title: string;
  text: string;
  waitsFor?: string[];
}

/**
 * Make it phases' Add (POST /api/chats/:id/phases): every phase becomes an idea, in order, each waiting for the one
 * before it, and phase 1 for `waitsFor`. `start` makes Start's move on phase 1; refused together with a `waitsFor` that
 * isn't empty.
 */
export interface NewPhasesBody {
  phases: PhaseDraft[];
  waitsFor?: string[];
  start?: boolean;
}

/** POST /api/chats/:id/phases: the cards added, in the phases' order. */
export interface PhasesResponse {
  cards: CardSummary[];
}

export interface MoveBody {
  lane: Lane;
}

/**
 * Good (POST /api/cards/:id/good). `skipMockup` is read in Refine: true goes straight to Spec. `keep` is required in
 * Mockup: true commits the mockup's folder on the card's branch.
 */
export interface GoodBody {
  skipMockup?: boolean;
  keep?: boolean;
}

/**
 * Review (POST /api/cards/:id/review). `signoff` true is Review & sign off: the card signs off by itself once the review
 * is fresh, if it asked you nothing (docs/specs/2026-11-29-review-sign-off.md).
 */
export interface ReviewBody {
  signoff?: boolean;
}

/**
 * Pause before the planner (PUT /api/cards/:id/pause-before-planner), set in Spec: with it on, the card's next sign-off
 * leaves it paused in Plan (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
 */
export interface PauseBeforePlannerBody {
  on: boolean;
}

/**
 * What deleting for good left behind (DELETE /api/bin, DELETE /api/bin/:id, DELETE /api/projects/:id): a line for each git
 * step that failed, with git's reason.
 */
export interface DeleteResult {
  left: string[];
}

/** How long a deleted card stays in the bin (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md). */
export const BIN_MS = 3_600_000;

/**
 * A card in the bin, with the ideas that went with it (GET /api/bin). `lane` is the lane it left, `stopped` the role whose
 * turn Delete stopped, in words ("developer"), and `paused` whether Restore brings it back paused, with work to carry on.
 * `branches` are the ones that go with it for good.
 */
export interface BinEntry {
  card: { id: string; projectId: string; title: string; lane: Lane; onMain: boolean };
  binnedAt: string;
  goesAt: string;
  stopped: string | null;
  paused: boolean;
  branches: string[];
  ideas: { id: string; title: string }[];
}

/** Delete card (DELETE /api/cards/:id): the card went to the bin. */
export interface BinCardResult {
  entry: BinEntry;
}

/** Restore (POST /api/bin/:id/restore): the card, back where it was. */
export interface RestoreResult {
  card: CardSummary;
}

/**
 * Accept (POST /api/cards/:id/accept). `land` true is Accept & land on main: Land on main's checks run before the card
 * leaves Try it, and it starts or queues its landing as it enters Ship
 * (docs/changelog/2026-12-10-upstream-through-013e445.md).
 */
export interface AcceptBody {
  land?: boolean;
  /**
   * Only with `land`: throws away the worktree's uncommitted work first, as `LandBody.discard`
   * (docs/changelog/2026-12-23-discard-them-and-land-from-try-it.md).
   */
  discard?: boolean;
  /** As `LandBody.owed`: you confirmed landing with a step still owed that doesn't run after the landing. */
  owed?: boolean;
  /** As `LandBody.untested`: you confirmed landing with no finished setup. */
  untested?: boolean;
}

/** Land on main (POST /api/cards/:id/land). `discard` throws away the worktree's uncommitted work first. */
export interface LandBody {
  discard?: boolean;
  /**
   * You confirmed landing with a step outside the repo still owed that doesn't run after the landing: the card stays in
   * Ship until it's done (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Ship).
   */
  owed?: boolean;
  /**
   * You confirmed landing with no finished setup, so no tests run on the squash
   * (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
   */
  untested?: boolean;
  /**
   * Prepare again & land: the worktree's setup runs again before the tests. Only while Ship's last line offers it
   * (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md).
   */
  prepare?: boolean;
}

/** Try it feedback (POST /api/cards/:id/feedback). Only `build` is accepted as the lane for now. */
export interface FeedbackBody {
  /** Required: the spec keeper's questions are answered in Check, so Send back always carries words. */
  text: string;
  /** Without it, the spec keeper reads the words and picks the lane; with it, the card goes there at once. */
  lane?: "build" | "spec";
}

export interface MessageBody {
  text: string;
}

/**
 * Answer to a PendingItem (POST /api/for-you/:itemId).
 * question: `answers` maps each question's text to the picked label, comma-separated labels, or your own words.
 * question: `chat` closes it unanswered and gives the session your words to talk it over, only where `canChatAbout` says
 * so: typed in the reply box while it waits, or in the talk box once it's `talking`.
 * question: `talk: true` is Chat about this, with no words, only where `canChatAbout` says so. Where the session can
 * wait for you, it closes the question and the turn ends. Where the turn must end with its report, it marks the question
 * `talking`, and the turn waits for your `chat` (docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md).
 * question: `signoff: true` is Send & sign off, only on an item with `offersSignoff` while its review is applied: once
 * the review is applied, the card signs off by itself. Without it, the answer leaves Sign off to you
 * (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md).
 * permission: `allow` says whether the action may run.
 */
export type AnswerBody =
  | { answers: Record<string, string>; signoff?: boolean }
  | { allow: boolean }
  | { chat: string }
  | { talk: true };

/** Whether an answer's body is Chat about this's press, `{ talk: true }`. */
export function isTalk(body: unknown): body is { talk: true } {
  return typeof body === "object" && body !== null && (body as { talk?: unknown }).talk === true;
}

/**
 * Answer to a project chat's question (POST /api/chats/:id/answer), your words to talk it over with `chat`, or Chat
 * about this's press with `talk: true`, which closes the question. A chat asks only questions, never permissions.
 */
export type ChatAnswerBody =
  | { itemId: string; answers: Record<string, string> }
  | { itemId: string; chat: string }
  | { itemId: string; talk: true };

export interface ApiError {
  error: string;
}

export interface HealthResponse {
  status: "ok";
  version: string;
}

// ---------- Remote access (docs/specs/2026-12-01-mobile-view-over-meshnet.md) ----------

/** A phone paired over Meshnet. Its secret and mockup key never leave the hive this way. */
export interface RemotePhone {
  id: string;
  /** From its User-Agent: "iPhone · Safari", "Android · Chrome", else "A phone". */
  name: string;
  /** ISO times. */
  pairedAt: string;
  lastSeenAt: string;
  /** How the phone last said it runs: a real app, a Chrome shortcut or a browser tab; null before it has reported. */
  app: PhoneApp | null;
  /**
   * Its notifications, from its row: `blocked` when Android said no, `on` or `off` with a push subscription by its own
   * switch, else `not-asked` (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md).
   */
  notifications: PhoneNotifications;
  /** It wasn't used for 90 days: it has to pair again (docs/changelog/2026-12-23-unused-phones-expire.md). */
  expired?: true;
}

/** The open pairing offer: either the link or the passphrase pairs one phone, once, until `expiresAt`. */
export interface RemotePairing {
  /** `http://<meshnet-ip>:<port>/pair/<code>`, what the QR code holds. */
  link: string;
  /** Four words, lowercase, separated by spaces. */
  passphrase: string;
  /** ISO time. */
  expiresAt: string;
}

/** GET /api/remote, on the desktop only: the switch, where the phone opens the hive, the offer and the phones. */
export interface RemoteInfo {
  on: boolean;
  /** `https://<meshnet-ip>:<port>` while the switch is on and the listener is up; null otherwise. */
  address: string | null;
  /** Why the listener isn't up although Meshnet is, e.g. "Couldn't listen on 100.74.12.9:4317: …"; null otherwise. */
  problem: string | null;
  pairing: RemotePairing | null;
  /**
   * The hive's own CA, which each phone installs and trusts once before it opens the https address: the plain-http
   * page that hands it out (`http://<meshnet-ip>:<port>/`), and its SHA-256 fingerprint, "AB:CD:…", to check on the
   * phone. Null while the listener isn't up.
   */
  certificate: RemoteCertificate | null;
  phones: RemotePhone[];
}

export interface RemoteCertificate {
  url: string;
  fingerprint: string;
}

/** PATCH /api/remote. */
export interface RemotePatchBody {
  on: boolean;
}

/** POST /api/pair: the link's code, or the passphrase as typed. */
export type PairBody = { code: string } | { passphrase: string };

/**
 * GET /api/pair. On loopback `{ remote: false, paired: false, signedOut: false }`. Over Meshnet, `paired` with its
 * `mockupKey`, or not, with `signedOut` true when the phone's cookie names a phone that was signed out, and `expired`
 * when it names one that wasn't used for 90 days.
 */
export interface PairStatus {
  remote: boolean;
  paired: boolean;
  signedOut: boolean;
  expired?: true;
  mockupKey?: string;
}

/** POST /api/pair, when it pairs. */
export interface PairResult {
  paired: true;
  mockupKey: string;
}

/** The 401 a remote request gets without a valid phone cookie. */
export interface NotPairedBody {
  error: string;
  paired: false;
  signedOut: boolean;
  expired?: true;
}

// ---------- Plan usage (GET /api/usage, docs/specs/2026-11-29-usage-status.md) ----------

/** One limit window, as Claude Code's `/usage` reported it, in the server's order. */
export interface UsageWindow {
  /** The server's: "session", "weekly_all", "weekly_scoped", … The page picks windows on this, never on `label`. */
  kind: string;
  /** "Current session", "Current week (all models)", "Current week (Fable)". Made in one place, in the backend. */
  label: string;
  /** 0–100. */
  percent: number;
  /** ISO time, or null when the server gave none. */
  resetsAt: string | null;
  /** The server's: "normal", "warning", "critical", … Passed through as it was sent; the hive never grades a percentage. */
  severity: string;
  /** The model a scoped window is for, by the server's display name ("Fable"); left out when the scope names none. */
  model?: string;
  /**
   * A row only the last full `/usage` read had, now over 30 minutes old (docs/specs/2026-12-12-usage-reads-that-hang.md,
   * What the page gets): the page greys it, as it greys a failed read's windows. Missing reads as false.
   */
  stale?: boolean;
}

export type UsageStatus = "reading" | "ok" | "no-limits" | "failed";

/**
 * One idea in Next (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md): an
 * idea that can start, in the ranker's order.
 */
export interface NextIdea {
  cardId: string;
  projectId: string;
  title: string;
  /** The ranker's one line on why it stands here; null for an idea added since the last ranking ("Not ranked yet"). */
  reason: string | null;
}

/**
 * Work the ranker found in a repo that no idea or card covers yet, suggested as an idea
 * (docs/changelog/2026-12-12-next-suggests-missing-work.md). Add makes it an idea; Decline drops it for good.
 */
export interface NextSuggestion {
  id: string;
  projectId: string;
  title: string;
  /** Two or three sentences: the problem and what to do. Add makes this the idea's text. */
  text: string;
  /** Where the ranker found it, such as "docs/TODO.md: Export to CSV". */
  source: string;
}

/** Next as the hive holds it: every idea that can start, in order, the work it suggests, and how the ranking stands. */
export interface NextView {
  /** Every idea that can start, of every project: the ranked ones in the ranker's order, then the ones not ranked yet. */
  ideas: NextIdea[];
  /** What the last ranking suggests adding, in project order; Add and Decline take one out. */
  suggestions: NextSuggestion[];
  /** When the order was last ranked, ISO; null before the first ranking. */
  rankedAt: string | null;
  /** A ranker runs now. */
  ranking: boolean;
  /** Why the last ranking failed or waits, in words the page shows; null while all is well. */
  line: string | null;
  /** Settings' Auto mode: Next starts each project's first idea while the project has no card in progress. */
  auto: boolean;
}

/** The plan usage the hive holds: the last read's windows and tips, and how the latest read went. */
export interface UsageInfo {
  /** `reading` only before the first read ends; after that, how the latest read went. */
  status: UsageStatus;
  /** The last good read's windows; greyed on the page when `failed`. */
  windows: UsageWindow[];
  /**
   * True when `windows` come from an `ok` read since the hive started (docs/specs/2026-12-12-usage-reads-that-hang.md):
   * the header then greys them while a read fails, instead of saying "Usage unavailable". A failed read keeps it as it
   * was. False before the first `ok` read, and for a stored subscription's windows after a sign-in change. Missing
   * reads as false.
   */
  windowsLive?: boolean;
  /** The last good read's tips; null before the first read ends. */
  tips: UsageTips | null;
  /** When `windows` and `tips` were read (ISO). */
  readAt: string | null;
  /** What went wrong, when `failed`. */
  error: string | null;
  /** When the next read runs (ISO). */
  nextReadAt: string | null;
  /**
   * The plan's usage limit the hive holds for, while it holds (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md):
   * its name from `limitWords`, when it resets (ISO, null when unknown) and how many cards wait for it. Null otherwise.
   */
  limit: { name: string; resetsAt: string | null; waiting: number } | null;
  /**
   * The subscription Claude Code is signed in to, from the SDK's accountInfo() on each read
   * (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). Null when unknown, before the first read ends, or
   * not a subscription. The page treats missing and null alike.
   */
  account?: UsageAccount | null;
  /**
   * Every other subscription the hive has seen, with its last known windows, sorted by name. Shown only on the Usage
   * page, always with its age; the header meter reads only their resets, for its clock. Missing reads as none.
   */
  others?: SubscriptionUsage[];
  /**
   * The path of the `fixed-usage.json` this usage was read from instead of `/usage`, on a test hive. Absent or null for
   * a real read.
   */
  fixedFrom?: string | null;
}

/**
 * A subscription: `id` is the first 16 hex characters of the SHA-256 of its organization's name, so the name, which
 * holds the email for a personal one, is never the key. `name` is the organization, or for the personal one the Claude
 * username, or "Personal". Never an email. `plan` is "Max plan" and the like, null when none was sent.
 */
export interface UsageAccount {
  id: string;
  name: string;
  plan: string | null;
}

/** Another subscription's last known usage: the windows of the last `ok` read made while it was signed in. */
export interface SubscriptionUsage extends UsageAccount {
  windows: UsageWindow[];
  /** When `windows` were read (ISO). */
  readAt: string;
}

// ---------- Usage history (GET /api/usage/history, docs/specs/2026-12-03-usage-history-on-the-usage-page.md) ----------

/** Every Claude Code session's usage on this PC, from its transcripts: the last 30 local days, priced when read. */
export interface UsageHistory {
  /** `reading` during the first read of the transcripts; `missing` when the projects folder doesn't exist. */
  status: "reading" | "ready" | "missing";
  /** The first read's files, while `reading`; null otherwise. */
  progress: { done: number; total: number } | null;
  /** The projects folder, for the missing line. */
  folder: string;
  /** The first local day with figures, YYYY-MM-DD; null with no figures. */
  firstDay: string | null;
  /** Today's 24 local hours, from local midnight. */
  hours: UsageBucket[];
  /** The last 30 local days, today last. */
  days: UsageBucket[];
  projects: Record<"today" | "7d" | "30d", UsageProjects>;
  /** 7 rows, Monday first, × 24 local hours: dollars over the last 30 days. */
  heat: number[][];
}

/** One hour or day: its start (ISO), estimated dollars and tokens. */
export interface UsageBucket {
  start: string;
  dollars: number;
  tokens: number;
}

/** A period's projects: the top 5 by dollars, the rest, and the period's totals. */
export interface UsageProjects {
  /** Up to 5, by dollars. `path` is null for Other folders. */
  top: { name: string; path: string | null; dollars: number; tokens: number }[];
  rest: { count: number; dollars: number; tokens: number };
  dollars: number;
  tokens: number;
  /** Tokens of models the price table has no price for: in `tokens`, never in `dollars`. */
  unpriced: number;
}

/** "What's contributing to your usage?" from `/usage`'s text: parsed, or the section's raw text when a line didn't parse. */
export type UsageTips =
  | { kind: "parsed"; note: string | null; periods: UsagePeriod[] }
  | { kind: "raw"; text: string };

/** One period of the tips, e.g. "Last 24h · 5213 requests · 141 sessions". */
export interface UsagePeriod {
  name: string;
  requests: number;
  sessions: number;
  tips: UsageTip[];
  tops: UsageTop[];
}

/** One tip line: "60%  Title · detail". */
export interface UsageTip {
  /** 0–100. */
  share: number;
  title: string;
  detail: string | null;
}

/** One top list: "Top skills: /code-review 3%, /spec 2%". */
export interface UsageTop {
  /** "skills", "subagents", "MCP servers", … as the text names it. */
  name: string;
  items: { name: string; share: number }[];
}

// ---------- Event stream (GET /api/events) ----------

export type HiveEvent =
  | { type: "project.updated"; project: ProjectSummary }
  /** The project was removed. Sent after the `card.deleted` of each of its cards. */
  | { type: "project.deleted"; projectId: string }
  /**
   * The order of projects changed: every project's id, in the new order. The one event that carries the order;
   * `project.updated` never does (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md).
   */
  | { type: "projects.reordered"; projectIds: string[] }
  | { type: "card.updated"; card: CardSummary }
  /** A piece of the text block being written. */
  | { type: "chat.delta"; cardId: string; text: string }
  /** A finished chat item (a text block, your message, or an error). Replaces any partial text. */
  | { type: "chat.message"; cardId: string; item: ChatItem }
  /**
   * A passing line such as "reading src/market.ts…". Null clears it. Never stored. `wait: true` is sent only with the
   * committer's "Trying the committer again in …": that line is a wait, not work, so the page shows it still.
   */
  | { type: "chat.activity"; cardId: string; text: string | null; wait?: true }
  | { type: "brief.updated"; cardId: string; brief: Brief }
  /** The designer named a mockup or changed its files, or you chose to keep it or not. */
  | { type: "mockup.updated"; cardId: string; mockup: MockupInfo }
  | { type: "spec.updated"; cardId: string; spec: SpecInfo }
  | { type: "plan.updated"; cardId: string; plan: Plan }
  /** The developer changed its task list: the whole list as the card now holds it. */
  | { type: "checklist.updated"; cardId: string; checklist: ChecklistItem[] }
  /**
   * A Check round finished, or its run moved on (the reviewer's part is in, the tester's run started): the round as
   * stored, the run under way, and the card's spec issues with the ones it added.
   */
  | { type: "check.updated"; cardId: string; check: CheckRound | null; checkRun: CheckRun | null; issues: SpecIssue[] }
  /** The seeder's run was written: the same shape as `CardDetail.seed`, so the page replaces it whole. */
  | { type: "seed.updated"; cardId: string; seed: CardDetail["seed"] }
  /** The card's result or a step's run changed: the same shape as `CardDetail.result`, so the page replaces it whole. */
  | { type: "result.updated"; cardId: string; result: CardResultView | null }
  /** The spec keeper judged issues, or your answers changed them, while the card stays in its lane. */
  | { type: "issues.updated"; cardId: string; issues: SpecIssue[] }
  | { type: "setup.updated"; cardId: string; setup: SetupReport; port: number | null }
  /**
   * The card's place in the setup queue changed: `CardDetail.setupPlace` as it is now, null once it left the queue.
   * Sent only to cards whose place changed. Home doesn't listen to it, so a moving queue never reloads Home.
   */
  | { type: "setup.place"; cardId: string; place: number | null }
  | { type: "app.updated"; cardId: string; apps: AppProcess[]; appStopped: boolean; once: OnceProcess | null }
  /** A How to verify tick was set or cleared: the card's ticks as now stored. Never reloads Home. */
  | { type: "ticks.updated"; cardId: string; ticks: Record<string, TickMark> }
  | { type: "pending.updated"; cardId: string; pending: PendingItem | null }
  /** The card left the page: to the bin, or for good. A Restore brings it back with `card.updated`. */
  | { type: "card.deleted"; cardId: string }
  /** A card went into the bin or left it: how many cards it holds now, the ideas that went with one not counted. */
  | { type: "bin.updated"; count: number }
  | { type: "turn.started"; cardId: string }
  | { type: "turn.ended"; cardId: string }
  /**
   * A session's transcript has grown, or its turn started or ended: the open feed refetches. At most once a second per
   * session while it works (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md).
   */
  | { type: "session.updated"; cardId: string; sessionId: string }
  /** A piece of the text block a session is writing, for every session, quiet ones included. */
  | { type: "session.delta"; cardId: string; sessionId: string; text: string }
  /** A session's passing line, such as "reading src/market.ts…", background ones included. Null clears it. */
  | { type: "session.activity"; cardId: string; sessionId: string; text: string | null }
  /**
   * A turn started, or its tokens were written, setup's and the committer's included, which send no `turn.started` or
   * `turn.ended`: the Tokens page refetches (docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md).
   */
  | { type: "tokens.updated"; cardId: string }
  // Project chats: their own events, keyed on chatId, so nothing that follows cards (For you) reacts to them.
  /** A chat was made, or its state, title, draft or last activity changed. */
  | { type: "projectChat.updated"; chat: ProjectChatSummary }
  | { type: "projectChat.deleted"; chatId: string }
  /** A piece of the text block being written. */
  | { type: "projectChat.delta"; chatId: string; text: string }
  /** A finished chat item: a text block, your message, a note or an error. Replaces any partial text. */
  | { type: "projectChat.message"; chatId: string; item: ChatItem }
  /** A passing line such as "reading src/market.ts…". Null clears it. Never stored. */
  | { type: "projectChat.activity"; chatId: string; text: string | null }
  | { type: "projectChat.pending"; chatId: string; pending: PendingItem | null }
  /** The chat's scratch folder changed, or a turn that may have changed it ended. The page reads the list again. */
  | { type: "projectChat.files"; chatId: string }
  /** A usage read finished, whatever its outcome: the whole state as the hive now holds it. */
  | { type: "usage.updated"; usage: UsageInfo }
  /** Next changed: its order, its suggestions, its ranking state, its line or Auto mode. The whole view, so the page replaces it. */
  | { type: "next.updated"; next: NextView }
  /**
   * A transcript scan added usage, or the first read moved on (at most once a second). No body: the Usage page refetches
   * GET /api/usage/history (docs/specs/2026-12-03-usage-history-on-the-usage-page.md).
   */
  | { type: "usage.history" }
  /** The notification switches changed, or whether a notification can reach you did: the whole response, status too. */
  | { type: "settings.updated"; settings: SettingsResponse }
  /**
   * A project's rulebook on the base changed: a Save, or a new blob a refresh found. The Projects page refetches it
   * (docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md).
   */
  | { type: "rulebook.updated"; projectId: string }
  /**
   * Remote access changed: the switch, the address, the offer or the phones. No body, so nothing about pairing reaches
   * a phone's stream; the desktop's Settings page refetches GET /api/remote.
   */
  | { type: "remote.updated" }
  /**
   * adb's device list changed, or its server stopped or started answering
   * (docs/specs/2026-12-14-phone-connection-status-in-the-header.md). No body, so no serial or model reaches a phone's
   * stream; the desktop page refetches GET /api/adb.
   */
  | { type: "adb.updated" }
  /**
   * Restart and update changed: its phase, a step, what runs, what's held, or the last restart
   * (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md). No body, so the page refetches GET
   * /api/restart; the one exception is `restarting`, sent as the hive hands over, with what the restarting screen needs
   * once the hive is gone.
   */
  | { type: "restart.updated"; restarting?: RestartingScreen };
