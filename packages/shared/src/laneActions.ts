// Lane actions: what you can do to a card in a lane (docs/specs/2026-11-28-for-you-actions.md). One definition that
// the card page and For you both read, so the two can't disagree. It decides only what the page offers: the server's
// own guards stay as they are and have the last word.
import type { ChatItem, Lane, MockupInfo, ReviewState, ShipPlan, TurnStatus } from "./index";
import { dropQuestion } from "./drop";
import { parkQuestion, parkWaitCard } from "./park";
import type { StepState, StepWhen } from "./result";
import { startWaitReason, stillWaits, waitsLeft, type DeletedWith, type WaitLink } from "./waits";

export type LaneActionId =
  | "start" | "good" | "skip-mockup" | "keep" | "dont-keep" | "review" | "review-signoff" | "signoff" | "retry" | "back-to-spec" | "back-to-build" | "move-on"
  | "send-back" | "accept-land" | "accept" | "land" | "prepare-and-land" | "discard-and-land" | "leave-queue" | "back-to-tryit" | "stop" | "pause" | "resume" | "park"
  | "run-step" | "mark-done" | "back-to-refine" | "back-to-mockup" | "narrow" | "drop";

/**
 * Each lane's actions, in display order. Every action an error line can carry is in its lane's list: an action left
 * out would drop off the error line (backend errorActions.test.ts checks every addError against it).
 */
// Pause and Resume end every lane from Refine to Ship (docs/specs/2026-12-04-pause-a-card.md).
export const LANE_ACTIONS = {
  ideas: ["start"],
  refine: ["good", "skip-mockup", "retry", "stop", "pause", "resume"],
  // Mockup's Good is two buttons: keep the mockup in docs/mockups, or don't (docs/specs/2026-11-28-mockup-lane-and-designer-role.md)
  // Back to Refine and Back to Mockup take a card that hasn't been signed off back a lane, with its brief, chats and
  // mockup kept (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md)
  mockup: ["keep", "dont-keep", "back-to-refine", "retry", "stop", "pause", "resume"],
  // Review & sign off starts the same review, then signs off by itself if it asks you nothing
  // (docs/specs/2026-11-29-review-sign-off.md). Whether a sign-off pauses is the card's Pause before the planner switch,
  // not an action (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
  spec: ["review", "review-signoff", "signoff", "back-to-mockup", "back-to-refine", "retry", "stop", "pause", "resume"],
  // Park is a card control in the card's ☰ (docs/specs/2026-12-03-park-moves-into-the-card-s-menu.md), and a lane action
  // only on the line that carries it: a plan that has to wait, where it's the main button
  // (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The actions).
  plan: ["park", "retry", "back-to-spec", "stop", "pause", "resume"],
  // Back to Refine, Narrow the scope and Drop are the ways out of a severe verdict, offered only on the line that carries
  // them (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Lane actions).
  build: ["retry", "back-to-spec", "back-to-refine", "narrow", "drop", "stop", "pause", "resume"],
  check: ["retry", "back-to-build", "move-on", "back-to-spec", "back-to-refine", "narrow", "drop", "stop", "pause", "resume"],
  // A Send back whose pick failed offers both lanes on its error line (docs/specs/2026-11-28-try-it-send-back.md)
  // Stop ends the seeder while it prepares the test data (docs/specs/2026-12-03-test-data-for-try-it.md), and a step or
  // its read-back while it runs. Run the step and Mark it done act on a step outside the repo still owed
  // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md). Accept & land on main accepts the card and
  // lands it in one press (docs/changelog/2026-12-10-upstream-through-013e445.md).
  tryit: ["run-step", "mark-done", "send-back", "accept-land", "accept", "retry", "back-to-build", "back-to-spec", "stop", "pause", "resume"],
  // Leave the queue shows while the card waits its turn to land (docs/specs/2026-11-29-queue-land-on-main.md)
  // Prepare again & land comes only with the line that carries it, a failed test run
  // (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md)
  ship: [
    "land", "discard-and-land", "leave-queue", "run-step", "mark-done", "back-to-tryit", "retry", "prepare-and-land", "back-to-build", "stop",
    "pause", "resume",
  ],
  done: [],
} as const satisfies Record<Lane, readonly LaneActionId[]>;

/** Each action's one label, on the card page and For you alike. */
export const LANE_ACTION_LABEL: Record<LaneActionId, string> = {
  start: "Start",
  good: "Good · on to Mockup",
  "skip-mockup": "Good · skip to Spec",
  keep: "Good · keep in docs/mockups",
  "dont-keep": "Good · don't keep",
  review: "Review",
  "review-signoff": "Review & sign off",
  signoff: "Sign off",
  retry: "Retry",
  "back-to-spec": "Back to Spec",
  "back-to-build": "Back to Build",
  "move-on": "Move on",
  "send-back": "Send back",
  "accept-land": "Accept & land on main",
  accept: "Accept",
  land: "Land on main",
  "prepare-and-land": "Prepare again & land",
  "discard-and-land": "Discard them and land",
  "leave-queue": "Leave the queue",
  "back-to-tryit": "Back to Try it",
  stop: "Stop",
  pause: "Pause",
  resume: "Resume",
  park: "Park",
  "run-step": "Run the step",
  "mark-done": "Mark it done",
  "back-to-refine": "Back to Refine",
  "back-to-mockup": "Back to Mockup",
  narrow: "Narrow the scope",
  drop: "Drop",
};

/** The page's main button for its lane. Try it's depends on the feedback box and the owed step: `laneActions` decides it. */
const PRIMARY: ReadonlySet<LaneActionId> = new Set<LaneActionId>(["start", "good", "keep", "signoff", "land", "resume"]);

/** One action on offer, as a button shows it: greyed with its reason when it isn't enabled. */
export interface LaneActionState {
  id: LaneActionId;
  label: string;
  primary: boolean;
  enabled: boolean;
  /** Why it's greyed, in the card page's words; null when enabled, or when greyed for want of input (an empty box). */
  reason: string | null;
  /**
   * What the line under the buttons says about it while it's enabled: "Recommended: on to Mockup." for the Good the
   * product owner recommends. Left out when there's nothing to say.
   */
  note?: string;
  /**
   * Pressing it asks first, with this line, because the lane's session says it waits for your reply
   * (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, The confirmation). Left out when it doesn't ask.
   */
  confirm?: string;
}

/** The session you talk to in each talk lane, as the status lines name it. */
export const TALK_SESSION: Partial<Record<Lane, string>> = {
  refine: "product owner",
  mockup: "designer",
  spec: "spec writer",
};

/** What a talk lane's `ready` calls its work: "Brief ready". */
const READY_WORK: Partial<Record<Lane, string>> = { refine: "Brief", mockup: "Mockup", spec: "Spec" };

/**
 * The status line a talk lane shows while its card waits: "Brief ready", or "Waiting for your reply: …". Null outside
 * Refine, Mockup and Spec, and when the session said neither. With `versions`, the number of mockup versions that wait
 * for a pick, Mockup's ready reads "2 versions ready" (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md).
 */
export function turnStatusLine(lane: Lane, status: TurnStatus | null | undefined, versions?: number): string | null {
  const work = READY_WORK[lane];
  if (!work || !status) return null;
  if (status.status === "ready") return lane === "mockup" && versions ? `${versions} versions ready` : `${work} ready`;
  return status.waitingFor ? `Waiting for your reply: ${status.waitingFor}` : "Waiting for your reply";
}

/** The number of mockup versions that wait for a pick, or undefined when the mockup isn't versions. */
export function versionCount(mockup: Pick<MockupInfo, "current"> | null | undefined): number | undefined {
  return mockup?.current?.kind === "versions" ? mockup.current.versions.length : undefined;
}

/**
 * Why Good · keep and Good · don't keep are greyed while the designer's versions wait for a pick; the server refuses
 * Good with the same words.
 */
export const PICK_FIRST = "Pick a version first.";

/** The actions that move the card on, or start the review that does: they ask first while the session waits. */
const ASKS_WHILE_WAITING: ReadonlySet<LaneActionId> = new Set<LaneActionId>([
  "good", "skip-mockup", "keep", "dont-keep", "review", "review-signoff", "signoff",
]);

/** What Pause asks first on a queued card (docs/specs/2026-12-04-pause-a-card.md). */
export const PAUSE_LEAVES_QUEUE = "Pause takes the card out of the Land on main queue. After Resume, press Land on main again.";

/** Why Pause is greyed while the card lands on main; the server refuses with the same words. */
export const PAUSE_WHILE_LANDING = "It can't pause while it lands on main.";

/** Why Run the step is greyed before the landing when only steps that run after it are left; the server says it too. */
export function runsAfterLandingReason(name: string): string {
  return `“${name}” runs after the landing. Land on main first.`;
}

/**
 * What Run the step asks first on Home, in the entry's confirm row (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md,
 * Home). The card page runs it on one press: the press is your yes.
 */
export function runStepQuestion(name: string, goesTo: string): string {
  return `Run “${name}”? It goes to ${goesTo.replace(/https?:\/\//g, "").trim()}, and nothing undoes it.`;
}

/** What Land on main asks first while a step that isn't run after the landing is still owed; the server refuses with it. */
export function landOwedQuestion(name: string): string {
  return `Land on main with a step still owed? “${name}” hasn't run. The commit lands, and the card stays in Ship, on Home, ` +
    "until the step is done.";
}

/**
 * What Land on main asks first while the card has no finished setup (`setupUnfinished`): the landing would run no tests.
 * The server refuses with it (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
 */
export const LAND_UNTESTED_QUESTION = "Land with no tests? The setup didn't finish.";

/**
 * What Land on main and Accept & land on main ask first: the owed step's question, then the untested one, joined by one
 * space, or null when neither applies. `owedName` is the owed step's name, null when no step that runs before the
 * landing is owed.
 */
export function landQuestion(owedName: string | null, untested: boolean): string | null {
  const parts = [owedName != null ? landOwedQuestion(owedName) : null, untested ? LAND_UNTESTED_QUESTION : null];
  const asked = parts.filter((part): part is string => part != null);
  return asked.length > 0 ? asked.join(" ") : null;
}

/**
 * Why Accept & land on main is refused while the card's worktree has uncommitted work: in Try it there is nothing to
 * discard it with, so the words name the way. Home's confirm row greys its button with them.
 */
export const UNCOMMITTED_IN_TRY_IT =
  "The card's worktree has uncommitted work that wouldn't land. Press Accept, then Discard them and land in Ship, or send the card back.";

/** Why an action is greyed while the card waits its turn to land. Ship's bar says the place, so it leaves this out. */
export const QUEUED_TO_LAND = "Queued to land on main.";

/** What Mark it done asks first (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Try it). */
export function markDoneQuestion(name: string): string {
  return `Mark “${name}” done? No read-back runs, and History says you marked it.`;
}

/**
 * The confirm line for an action, or null when it moves on without asking. Park always asks, as the card's ☰ does: on a
 * plan's wait that names a card, its question says what the idea will wait for.
 */
function confirmLine(id: LaneActionId, input: LaneActionInput): string | null {
  if (input.lane === "spec" && (id === "back-to-refine" || id === "back-to-mockup")) return DROP_SPEC_QUESTION;
  if (id === "park") return parkQuestion(input.branch ?? null, parkWaitCard(input));
  if (id === "drop") {
    const chain = input.deletedWith ?? null;
    return dropQuestion(input.title ?? "this card", input.branch ?? null, chain?.goes ?? [], chain?.stays ?? []);
  }
  if (id === "mark-done" && input.step) return markDoneQuestion(input.step.name);
  // Accept & land on main asks what Land on main asks: a step that doesn't run after the landing is still owed, or the
  // card has no finished setup.
  if (id === "accept-land") {
    const owedName = input.step && input.step.when !== "after" ? input.step.name : null;
    const question = landQuestion(owedName, !!input.untested);
    if (question) return question;
  }
  if (id === "pause") return input.queuePlace != null ? PAUSE_LEAVES_QUEUE : null;
  const status = input.turnStatus;
  const session = TALK_SESSION[input.lane];
  if (status?.status !== "waiting" || !session || !ASKS_WHILE_WAITING.has(id)) return null;
  const what = status.waitingFor ? `: ${status.waitingFor}` : ".";
  return `The ${session} is waiting for your reply${what}`;
}

/**
 * What an error line offers: retry the failed turn, run the review again, send a blocked plan or build back to Spec,
 * or, for a card that Check stopped, send it back to Build for one more round or move it on to Try it. In Try it, a
 * Send back whose pick failed offers Back to Build and Back to Spec, which send your stored words there. A Review & sign
 * off review the restart cut off offers Review & sign off again. A plan that has to wait offers Park first
 * (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md). A severe verdict in Build or Check offers its ways out:
 * Back to Spec, Back to Refine, Narrow the scope and Drop (docs/specs/2026-12-16-way-out-for-stopped-cards.md). A failed
 * test run in Ship offers Prepare again & land (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md). Offered
 * only while the line is its lane's last chat line, and only the ones its lane lists.
 */
export type ErrorAction = Extract<
  LaneActionId,
  "retry" | "review" | "review-signoff" | "back-to-spec" | "back-to-build" | "move-on" | "park" | "back-to-refine" | "narrow" | "drop"
  | "prepare-and-land"
>;

/**
 * The card stopped: the lane's newest chat line is an error that isn't a plan's wait
 * (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The stopped state). A plan's wait line asks you to park, and
 * nothing failed there, so it stays needs you. The server and the card page both read the state from this; an open
 * question or permission wins over it, which the caller checks.
 */
export function stoppedBy(last: ChatItem | null | undefined): boolean {
  return last?.kind === "error" && !last.wait;
}

/**
 * The lane's way-on line: its newest chat line that isn't the hive's aside. A note the hive writes on its own clock,
 * such as setup's end, is an aside, so it never takes an error line's way on away
 * (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, The way-on line). Null for a chat with no other line.
 */
export function wayOnLine(chat: readonly ChatItem[]): ChatItem | null {
  return chat.findLast((item) => !(item.kind === "message" && item.aside)) ?? null;
}

/** The error actions a lane lists: what an error line written to lane `L` may carry. */
export type LaneErrorAction<L extends Lane> = Extract<(typeof LANE_ACTIONS)[L][number], ErrorAction>;

/** Back a lane from Spec drops the draft spec, so it asks first; back from Mockup loses nothing and goes at once. */
export const DROP_SPEC_QUESTION =
  "This drops the draft spec. The next time the card enters Spec, a new spec writer writes it again.";

/** Why Good is greyed in Refine until the product owner has written a brief. */
export const NO_BRIEF = "Good needs a brief: the product owner hasn't written one yet.";

/** What the rules read. All of it is on CardDetail, or ShipPlan, today. */
export interface LaneActionInput {
  lane: Lane;
  turnRunning: boolean;
  /** A question or permission is open on the card. */
  pending: boolean;
  /** The current lane's way-on line: its newest chat line that isn't the hive's aside, as `wayOnLine` reads it. */
  lastChat: ChatItem | null;
  /** The spec's review state and whether it has text; null when there's no spec, which reads as no review and no text. */
  spec: { review: ReviewState; hasText: boolean } | null;
  /** Land on main is running for the card. */
  landing: boolean;
  /**
   * The landing's push has started, and Stop is no longer offered: a commit on main stays on main
   * (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md). Missing reads as false.
   */
  pushing?: boolean;
  /** What Land on main would do now; null until it's read. */
  shipPlan: ShipPlan | null;
  /** The card's place in its project's Land on main queue. Missing or null reads as not queued. */
  queuePlace?: number | null;
  /** Try it's feedback box has text. */
  hasFeedback: boolean;
  /** Ideas' title and text are both filled. Missing reads as filled, so only the card page's own fields grey Start. */
  ideaFilled?: boolean;
  /** The card has a brief. Missing reads as true, so a caller that doesn't know never greys Good. */
  hasBrief?: boolean;
  /** Your Send back words are stored: the spec keeper is reading them, or its pick failed. Missing reads as none. */
  sendBack?: boolean;
  /** The card's mockup, read in Mockup: Keep needs a named one, and pages in its folder. Missing reads as none. */
  mockup?: MockupInfo | null;
  /**
   * The card waits for Claude's API: the plan's usage limit, or a passing failure tried again
   * (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md). Only Stop is offered, in a lane that lists it.
   * Missing reads as not waiting.
   */
  waiting?: boolean;
  /** What the lane's session said as its last turn ended. A `waiting` makes the actions that move on ask first. */
  turnStatus?: TurnStatus | null;
  /**
   * The cards the idea waits for, in `sortWaits`' order: Start is greyed with `startWaitReason` while any still waits
   * (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md). Missing or empty reads as waiting for nothing.
   */
  waitsFor?: readonly WaitLink[];
  /**
   * The product owner's recommended route out of Refine (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md):
   * its Good comes first, as the primary button, and its `note` says it's recommended. Missing or null keeps today's
   * order.
   */
  route?: "mockup" | "spec" | null;
  /** The card is paused (docs/specs/2026-12-04-pause-a-card.md): only Resume is offered. Missing reads as not paused. */
  paused?: boolean;
  /** The card's branch, which Park's question names on a plan's wait line. Missing or null reads as "its branch". */
  branch?: string | null;
  /**
   * The seeder is preparing Try it's test data (`CardDetail.seed.state === "running"`,
   * docs/specs/2026-12-03-test-data-for-try-it.md). Missing reads as not seeding.
   */
  seeding?: boolean;
  /**
   * A sign-off paused the card (`CardPauseInfo.signoff`), with Pause before the planner on: Back to Spec is offered
   * beside Resume (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). Missing reads as false.
   */
  pausedAtSignoff?: boolean;
  /**
   * The step outside the repo Run the step and Mark it done act on (`nextStep`): the first one still owed, skipping one
   * that runs after the landing until the card has landed, unless only those are left
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md). `landed`: the card's commit is on main. Missing
   * or null: nothing is owed.
   */
  step?: { name: string; when: StepWhen; state: StepState | null; landed: boolean } | null;
  /**
   * The card's commit is on main. A landed card held in Ship with no step owed, by a done step's line not yet recorded
   * in the repo, offers the landed card's actions (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md).
   * Missing reads as `step?.landed`.
   */
  landed?: boolean;
  /** The card's title, which Drop's question names. Missing reads as "this card". */
  title?: string;
  /** What Drop does to the ideas that wait for the card, which its question names. Missing or null reads as none. */
  deletedWith?: DeletedWith | null;
  /**
   * The card has no finished setup (`setupUnfinished(CardDetail.setup)`): Accept & land on main asks
   * `LAND_UNTESTED_QUESTION` first (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md). Missing reads
   * as false.
   */
  untested?: boolean;
  /**
   * The card was signed off in its current start (`CardDetail.signedOffBefore`): Mockup and Spec offer no Back to Refine
   * and no Back to Mockup (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md). Missing reads as not signed off.
   */
  signedOff?: boolean;
}

/** A step or its read-back runs now. */
const stepRunning = (input: LaneActionInput): boolean =>
  input.step?.state === "running" || input.step?.state === "reading";

/**
 * Why a talk lane's move is greyed while its session is busy: a question or permission waits for you, which you answer
 * first, or the session is still working, which you wait for. A pending item wins: the turn that asked is still running
 * while it waits.
 */
function busyReason(input: Pick<LaneActionInput, "pending" | "turnRunning">, who: string): string | null {
  if (input.pending) return `Answer the ${who} first`;
  if (input.turnRunning) return `Wait for the ${who} to finish`;
  return null;
}

/**
 * Why Pick a version is greyed, or null when it's enabled: the designer's busy reasons. The panel and Home show no Pick
 * on a paused or waiting card, as its lane bar shows no Good (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md).
 */
export function pickVersionReason(input: Pick<LaneActionInput, "pending" | "turnRunning">): string | null {
  return busyReason(input, "designer");
}

/** Why Keep is greyed, first match winning, or null when it's enabled: the server's own refusals, said first. */
function keepReason(input: LaneActionInput): string | null {
  const busy = busyReason(input, "designer");
  if (busy) return busy;
  const mockup = input.mockup ?? null;
  if (!mockup?.current) return "Keep needs a mockup: the designer hasn't named one yet.";
  if (mockup.current.kind === "versions") return PICK_FIRST;
  if (mockup.current.kind === "pages" && mockup.files.length === 0) return "There's nothing to keep: the mockup's folder is empty.";
  return null;
}

/**
 * Why Sign off is greyed, or null when it is enabled. A waiting question or permission comes first, over every review
 * reason. A running turn with nothing waiting keeps the review reasons.
 */
function signOffReason(input: LaneActionInput): string | null {
  if (input.pending) return busyReason(input, "spec writer");
  const review = input.spec?.review ?? "none";
  if (review === "fresh" || review === "skipped") return input.turnRunning ? "Wait for the spec writer to finish" : null;
  if (review === "none") return "Run the review first";
  if (review === "stale") return "Review the changed spec again first";
  if (review === "unfinished") return "Finish the review first";
  return "Wait for the review";
}

/** Why Review and Review & sign off are greyed, first match winning: a waiting question, then a running turn. */
function reviewReason(input: LaneActionInput): string | null {
  const busy = busyReason(input, "spec writer");
  if (busy) return busy;
  const review = input.spec?.review ?? "none";
  if (!input.spec?.hasText) return "Wait for the spec writer to write the spec";
  if (review === "running" || review === "applying") return "Wait for the review";
  if (review === "unfinished") return "Finish the review first";
  if (review === "fresh") return "Already reviewed";
  return null;
}

/**
 * Why Back to Refine or Back to Mockup is greyed before sign-off, first match winning: the review, whose own turn and
 * whose applying count as running turns too, or one that stopped half applied, which the server refuses as well; then the
 * lane's busy session.
 */
function goBackReason(input: LaneActionInput): string | null {
  const review = input.spec?.review;
  const spec = input.lane === "spec";
  // A question the spec writer asks while it applies the review still waits for you first.
  if (spec && !input.pending && (review === "running" || review === "applying")) return "Wait for the review";
  if (spec && !input.pending && !input.turnRunning && review === "unfinished") return "Finish the review first";
  return busyReason(input, spec ? "spec writer" : "designer");
}

/** Land on main's reasons, first match winning; `uncommitted` false leaves out the last, for Discard them and land. */
function landReason(input: LaneActionInput, uncommitted: boolean): string | null {
  const plan = input.shipPlan;
  if (input.landing) return "Landing…";
  // A step or its read-back runs in Ship before the landing: the server refuses Land on main until it ends.
  if (stepRunning(input)) return `Wait for “${input.step!.name}” to finish.`;
  if (input.queuePlace != null) return QUEUED_TO_LAND;
  if (!plan) return "Reading what landing will do…";
  if (plan.unpushed > 0) return `Your local main has ${plan.unpushed} commits that aren't on origin. Push them first.`;
  if (plan.checkoutBlocks) return "Your checkout has main checked out with uncommitted changes. Commit or stash them first.";
  if (uncommitted && plan.uncommitted.length > 0) return "Uncommitted work in the card's worktree won't land.";
  return null;
}

/**
 * Try it's first reason, shared by Send back, Accept & land on main and Accept. The spec keeper's questions are asked
 * in Check, so none waits here (docs/specs/2026-11-28-keeper-questions-in-check.md).
 */
function tryItReason(input: LaneActionInput): string | null {
  if (input.seeding) return "The seeder is preparing the test data. Wait for it, or Stop it to try the app as it is.";
  if (stepRunning(input)) return `Wait for “${input.step!.name}” to finish.`;
  if (input.turnRunning) return "The spec keeper is working. Wait for it to finish.";
  return null;
}

type Rule = { offered: boolean; enabled: boolean; reason: string | null };

const greyed = (reason: string | null): Rule => ({ offered: true, enabled: reason === null, reason });

function rule(id: LaneActionId, input: LaneActionInput): Rule {
  const last = input.lastChat;
  switch (id) {
    case "start": {
      const left = waitsLeft(input.waitsFor);
      if (left.length > 0) return greyed(startWaitReason(left.map((link) => link.title!)));
      return greyed(input.ideaFilled === false ? "The idea needs a title and a text." : null);
    }
    case "good":
    case "skip-mockup":
      return greyed(busyReason(input, "product owner") ?? (input.hasBrief === false ? NO_BRIEF : null));
    case "keep":
      return greyed(keepReason(input));
    case "dont-keep":
      return greyed(busyReason(input, "designer")
        ?? (input.mockup?.current?.kind === "versions" ? PICK_FIRST : null));
    case "review":
    case "review-signoff":
      return greyed(reviewReason(input));
    case "signoff":
      return greyed(signOffReason(input));
    case "back-to-spec":
      // A card a sign-off paused offers it with nothing to wait for; otherwise only on the error line that carries it.
      if (input.paused && input.pausedAtSignoff) return { offered: true, enabled: true, reason: null };
      return {
        ...greyed(input.turnRunning ? "Wait for the running turn to finish" : null),
        offered: last?.kind === "error" && last.actions.includes(id),
      };
    case "retry":
    case "back-to-build":
    case "move-on":
    case "park":
    case "narrow":
    case "drop": {
      const listed = last?.kind === "error" && last.actions.includes(id);
      return { ...greyed(input.turnRunning ? "Wait for the running turn to finish" : null), offered: listed };
    }
    case "back-to-refine":
      // Before sign-off it takes the card back from Mockup or Spec; in Build and Check it's a severe verdict's way out.
      if (input.lane === "mockup" || input.lane === "spec") return { ...greyed(goBackReason(input)), offered: !input.signedOff };
      return {
        ...greyed(input.turnRunning ? "Wait for the running turn to finish" : null),
        offered: last?.kind === "error" && last.actions.includes(id),
      };
    case "back-to-mockup":
      return { ...greyed(goBackReason(input)), offered: !input.signedOff && !!input.mockup };
    case "send-back": {
      const reason = tryItReason(input);
      if (reason) return greyed(reason);
      return { offered: true, enabled: input.hasFeedback, reason: null };
    }
    case "accept":
      return greyed(tryItReason(input) ?? (input.sendBack ? "Send your feedback, or edit it away first." : null));
    case "accept-land":
      // Accept's reasons first, then the box's: one press lands on main with no way back, so a mis-click mustn't also
      // drop the words you meant to send. Home passes no feedback, so the box never greys it there.
      return greyed(tryItReason(input)
        ?? (input.sendBack ? "Send your feedback, or edit it away first." : null)
        ?? (input.hasFeedback ? "Send your feedback, or clear it first." : null));
    case "land":
      return greyed(landReason(input, true));
    case "prepare-and-land":
      // Home's confirm row has no line, so the plan says it there; where there is a line, the line decides.
      return {
        ...greyed(landReason(input, true)),
        offered: last ? last.kind === "error" && last.actions.includes(id) : !!input.shipPlan?.prepare,
      };
    case "discard-and-land":
      return { ...greyed(landReason(input, false)), offered: (input.shipPlan?.uncommitted.length ?? 0) > 0 };
    case "leave-queue":
      return { offered: input.queuePlace != null, enabled: true, reason: null };
    case "back-to-tryit":
      return greyed(input.landing ? "The card is landing."
        : stepRunning(input) ? `Wait for “${input.step!.name}” to finish.` : null);
    case "run-step":
    case "mark-done":
      return stepRule(id, input);
    case "stop":
      // Try it's Stop ends the seeder, and a step or its read-back: the feedback reader's pick has none, and a waiting
      // Try it card offers none unless a step's turn waits (docs/specs/2026-12-03-test-data-for-try-it.md, While it runs).
      if (input.lane === "tryit") {
        return { offered: (!!input.seeding && !input.waiting) || stepRunning(input), enabled: true, reason: null };
      }
      // Ship's Stop also ends a landing, from its start until its push starts
      // (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md, The rule).
      if (input.lane === "ship") {
        return { offered: input.turnRunning || !!input.waiting || (input.landing && !input.pushing), enabled: true, reason: null };
      }
      return { offered: input.turnRunning || !!input.waiting, enabled: true, reason: null };
    case "pause":
      return { ...greyed(input.landing ? PAUSE_WHILE_LANDING : null), offered: !input.paused };
    case "resume":
      return { offered: !!input.paused, enabled: true, reason: null };
  }
}

/**
 * Run the step and Mark it done: offered while a step is owed. Both wait while a turn runs, while the step or its
 * read-back runs, and while the card lands or is queued. Run the step is greyed before the landing when only steps that
 * run after it are left.
 */
function stepRule(id: "run-step" | "mark-done", input: LaneActionInput): Rule {
  const step = input.step;
  if (!step) return { offered: false, enabled: false, reason: null };
  if (stepRunning(input)) return greyed(`Wait for “${step.name}” to finish.`);
  if (input.landing) return greyed("Landing…");
  if (input.queuePlace != null) return greyed(QUEUED_TO_LAND);
  if (input.seeding) return greyed("The seeder is preparing the test data. Wait for it, or Stop it first.");
  if (input.turnRunning) return greyed("Wait for the running turn to finish");
  if (id === "run-step" && step.when === "after" && !step.landed) return greyed(runsAfterLandingReason(step.name));
  return greyed(null);
}

/** The actions a landed card that still owes a step offers in Ship: an error line's Retry, and Stop while a step runs. */
const LANDED_SHIP: ReadonlySet<LaneActionId> = new Set<LaneActionId>(["run-step", "mark-done", "retry", "stop", "pause", "resume"]);

/** Refine's Good for each route the product owner can recommend. */
const ROUTE_ACTION: Record<"mockup" | "spec", LaneActionId> = { mockup: "good", spec: "skip-mockup" };

/**
 * What the line under the buttons says about the recommended Good, so its button keeps its short words and Refine's
 * buttons fit on one row (docs/changelog/2026-12-23-shorter-good-buttons.md).
 */
const ROUTE_NOTE: Record<"mockup" | "spec", string> = {
  mockup: "Recommended: on to Mockup.", spec: "Recommended: skip to Spec.",
};

/** What the label of a recommended way out gets, as a session's recommended option has it. */
export const RECOMMENDED_SUFFIX = " (Recommended)";

/**
 * The actions on offer for a card, in LANE_ACTIONS order, each with its label, whether it's enabled, and why not. In
 * Refine with a route, the recommended Good comes first and is the primary button, with a `note` for the line under the
 * buttons, and the other Good isn't. On a
 * plan's wait, Park comes first and is the main button, or Retry is once the card the wait names is on main: the line,
 * the lane bar and Home all read this one order (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The
 * actions). In Try it the main button is Send back
 * while the feedback box has text, else Accept & land on main, beside Run the step only while what's owed runs after
 * the landing; plain Accept never is. On an error line that names a `recommended` way out, that action comes first and
 * is the only main button (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Lane actions).
 */
export function laneActions(input: LaneActionInput): LaneActionState[] {
  const last = input.lastChat;
  const all: readonly LaneActionId[] = LANE_ACTIONS[input.lane];
  // A paused card offers only Resume, and Back to Spec when a sign-off paused it. A waiting card offers only Stop
  // and Pause: everything else waits for the turn it's waiting to run.
  const landedShip = input.lane === "ship" && (!!input.step?.landed || !!input.landed);
  const ids = input.paused
    ? all.filter((id) => id === "resume" || (id === "back-to-spec" && !!input.pausedAtSignoff))
    : input.waiting
      ? all.filter((id) => id === "stop" || id === "pause")
      : landedShip
        ? all.filter((id) => LANDED_SHIP.has(id))
        : all;
  // A plan's wait whose named card is on main now: Retry plans it, since every planner turn first brings in the latest
  // main (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md).
  const waitedCard = last?.kind === "error" ? last.wait?.card : null;
  const waitLanded = !!waitedCard && waitedCard.title !== null && !stillWaits(waitedCard);
  const routed = input.lane === "refine" && input.route ? ROUTE_ACTION[input.route] : null;
  // The keeper's way out, on the severe line that lists it.
  const wayOut = last?.kind === "error" && last.recommended && last.actions.includes(last.recommended)
    && ids.includes(last.recommended) ? last.recommended : null;
  const recommended = wayOut ?? (routed && ids.includes(routed) ? routed : null);
  const ordered = recommended ? [recommended, ...ids.filter((id) => id !== recommended)] : ids;
  return ordered.flatMap((id) => {
    const { offered, enabled, reason } = rule(id, input);
    if (!offered) return [];
    const confirm = confirmLine(id, input);
    const label = id === wayOut ? `${LANE_ACTION_LABEL[id]}${RECOMMENDED_SUFFIX}` : LANE_ACTION_LABEL[id];
    const note = id === routed && id === recommended && enabled ? ROUTE_NOTE[input.route!] : null;
    const primary = wayOut
      ? id === wayOut
      : recommended && (id === "good" || id === "skip-mockup")
        ? id === recommended
        // Park is the main button on a plan's wait, the one line that carries it, until the card it names is on main.
        : PRIMARY.has(id) || (id === "park" && last?.kind === "error" && !!last.wait && !waitLanded)
          || (id === "retry" && waitLanded)
          // Run the step is the main action in Try it, and in Ship once the card has landed; before that, Land on main is.
          || (id === "run-step" && (input.lane === "tryit" || !!input.step?.landed))
          || (id === "send-back" && input.hasFeedback)
          || (id === "accept-land" && !input.hasFeedback && (!input.step || input.step.when === "after"));
    return [{ id, label, primary, enabled, reason, ...(note ? { note } : {}), ...(confirm ? { confirm } : {}) }];
  });
}
