// For you: which cards wait for you, and what each one wants (docs/specs/2026-11-27-for-you.md). Plain code from what
// the card already stores; the one line is the hive's own sentence, never a reading of a session's prose.
import {
  briefDifferences, laneActions, notSettled, planWaitNow, runStepQuestion, turnStatusLine, waitedOnMain, waitsOver, whatYouGet,
} from "@hive/shared";
import type {
  AppProcess, Brief, CardState, ChatItem, ForYouApp, ForYouKind, ForYouSays, ForYouWhatYouGet, Lane, LaneActionId,
  LaneActionInput, LaneActionState, OnceProcess, OwedStep, PendingItem, Question, ReviewState, SetupReport, SpecRetelling,
  StartCommand, TurnStatus, WaitLink,
} from "@hive/shared";
import { portFromUrl } from "../preview/apps";

/**
 * A card waits for you when nothing runs on it and it's under way (Refine through Ship). So does an idea that waited
 * for cards that are all on main now: it's ready to start
 * (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Ready, on Home).
 */
export function waitsForYou(card: { lane: Lane; state: CardState; paused?: unknown }, links: readonly WaitLink[] = []): boolean {
  // A paused card asks nothing of you until you resume it (docs/specs/2026-12-04-pause-a-card.md, While paused).
  if (card.paused) return false;
  if (card.state !== "needs-you" || card.lane === "done") return false;
  if (card.lane === "ideas") return waitsOver(links);
  return true;
}

export interface WaitInput {
  lane: Lane;
  /** The card's open question or permission. */
  pending: PendingItem | null;
  /** The last line of the current lane's chat, from this visit to the lane (spec: an earlier visit's doesn't count). */
  lastChat: ChatItem | undefined;
  /** The spec's review state, for a card in Spec. */
  review: ReviewState | null;
  /**
   * What the talk lane's session said as its turn ended (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md). Its
   * `waitingFor` is the session's own words, but a tool field, as a question's text is: never a reading of chat prose.
   * Missing reads as none.
   */
  turnStatus?: TurnStatus | null;
  /** What an idea waits for, read in Ideas: a ready idea names the one card that landed, or counts several. Missing reads as none. */
  waitsFor?: readonly WaitLink[];
  /**
   * The step outside the repo Run the step acts on, in Try it and Ship, and the commit a card landed as while it still
   * owes one (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Home). Missing reads as none.
   */
  owed?: OwedStep | null;
  landedCommit?: string | null;
  /**
   * The number of mockup versions that wait for Pick a version, read in Mockup (shared `versionCount`): a ready
   * designer turn names them (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md). Missing reads as none.
   */
  versions?: number;
  /**
   * A Spec entry's retelling and differences from the brief (`entrySays`): a fresh review's line names the differences
   * you didn't settle (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md, Home). Missing reads as none.
   */
  says?: ForYouSays | null;
}

/** A talk lane's Home line when its session said ready: what's ready, then the next step. */
const READY_TEXT: Partial<Record<Lane, string>> = {
  refine: "Brief ready. Say Good, or reply to the product owner.",
  mockup: "Mockup ready. Say Good, or reply to the designer.",
  spec: "Spec ready. Press Review, or reply to the spec writer.",
};

/**
 * A talk lane's own line: `ready` for a session that said so, its words for one that waits, and today's line when it
 * said neither. In Mockup, `versions` that wait for a pick make a ready turn say so, since Good waits for the pick.
 */
function talkLine(
  lane: Lane, status: TurnStatus | null | undefined, fallback: string, versions?: number,
): { kind: ForYouKind; text: string } {
  if (status?.status === "ready") {
    if (lane === "mockup" && versions) return { kind: "ready", text: `${versions} versions ready. Pick one, or reply to the designer.` };
    return { kind: "ready", text: READY_TEXT[lane] ?? fallback };
  }
  return { kind: "your-turn", text: (status && turnStatusLine(lane, status, versions)) ?? fallback };
}

/**
 * The one line an open question gets: its first question, then "(and N more)". For you's entries and a project chat's
 * notification both use it (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md).
 */
export function questionLine(questions: Question[]): string {
  const first = questions[0]?.question ?? "A question is waiting.";
  const more = questions.length - 1;
  return more > 0 ? `${first} (and ${more} more)` : first;
}

/** What a waiting card wants: the first match of the spec's table wins. */
export function whatItWants(input: WaitInput): { kind: ForYouKind; text: string } {
  const { lane, pending, lastChat, review, turnStatus } = input;
  // A question you talk over stays open where its turn waits for your words, so its line says what it waits for.
  if (pending?.kind === "question" && pending.talking) {
    return { kind: "question", text: `Not answered, to talk it over: ${questionLine(pending.questions)}` };
  }
  if (pending?.kind === "question") return { kind: "question", text: questionLine(pending.questions) };
  if (pending?.kind === "permission") return { kind: "permission", text: `Allow ${pending.toolName}?` };
  // A plan that has to wait says so in its own words, ahead of a plain stuck line, as they read now: a card it names that
  // landed since reads as on main (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, On Home).
  if (lastChat?.kind === "error" && lastChat.wait) return { kind: "plan-waits", text: planWaitNow(lastChat.message, lastChat.wait) };
  if (lastChat?.kind === "error") return { kind: "stuck", text: lastChat.message };
  switch (lane) {
    case "refine":
      return talkLine(lane, turnStatus, "Reply to the product owner, or say Good.");
    case "mockup":
      return talkLine(lane, turnStatus, "Reply to the designer, or say Good.", input.versions);
    case "spec":
      // The review's state says more than the writer's status does, so its two lines stay as they are.
      if (review === "fresh") return { kind: "sign-off", text: reviewedLine(input.says ?? null) };
      if (review === "stale") {
        return { kind: "review-again", text: "The spec changed since its review. Press Review again, or reply." };
      }
      return talkLine(lane, turnStatus, "Reply to the spec writer, or press Review when the spec is ready.");
    case "tryit": {
      const owed = input.owed;
      if (owed && owed.when !== "after") {
        return {
          kind: "your-yes",
          text: owed.when === "yes" ? `“${owed.name}” waits for your yes.` : `“${owed.name}” is still owed.`,
        };
      }
      return { kind: "try-it", text: "Ready to test." };
    }
    case "ship": {
      const owed = input.owed;
      if (owed && input.landedCommit) {
        return { kind: "still-owed", text: `Landed on main as ${input.landedCommit.slice(0, 7)}. Still owed: “${owed.name}”.` };
      }
      if (owed) {
        return {
          kind: "land",
          text: owed.when === "after"
            ? `Ready to land on main. “${owed.name}” runs after the landing.`
            : `Ready to land on main. Still owed: “${owed.name}”.`,
        };
      }
      return { kind: "land", text: "Ready to land on main." };
    }
    case "ideas": {
      const links = input.waitsFor ?? [];
      const title = links[0]?.title ?? null;
      const landed = links.length > 1 ? waitedOnMain(links.length)
        : title === null ? "The card it waited for is on main" : `“${title}” is on main`;
      return { kind: "ready", text: `${landed}. Start it when you're ready.` };
    }
    default:
      return { kind: "waiting", text: "Nothing is running. Open the card to carry on." };
  }
}

/**
 * The lane actions an entry offers outside Ship: those you press without the card page's forms or its Ship plan. Send
 * back is left off, since its feedback box is on the card page.
 */
const ENTRY_ACTIONS: ReadonlySet<LaneActionId> = new Set<LaneActionId>([
  "start", "good", "skip-mockup", "keep", "dont-keep", "review", "review-signoff", "signoff", "retry", "back-to-spec",
  "back-to-build", "move-on", "accept-land", "accept", "pause",
  // Back to Refine is a way out of a severe verdict, and goes back a lane before sign-off, as Back to Mockup does
  // (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md). Narrow the scope needs words and Drop's question lists the ideas
  // that go, so both stay on the card page, as Send back does (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
  "back-to-refine", "back-to-mockup",
  // Steps outside the repo (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Home).
  "run-step", "mark-done",
  // Park is a lane action only on a plan's wait line, where Home offers it first
  // (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md).
  "park",
]);

/**
 * A Ship entry's actions. Prepare again & land and Discard them and land come with Land on main's confirm row, and Retry is left off: it lands
 * again without asking, while Land on main in the same entry confirms first. A landed card's Retry lands nothing, and
 * it has no Land on main, so its entry offers Retry (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md).
 */
const SHIP_ACTIONS: ReadonlySet<LaneActionId> = new Set<LaneActionId>([
  "land", "run-step", "mark-done", "back-to-tryit", "back-to-build", "pause",
]);

/**
 * The lane actions a For you entry offers (docs/specs/2026-11-28-for-you-actions.md, What For you offers). None for a
 * question or permission, since every action waits on the answer. A card in Try it offers Accept & land on main and
 * Accept, and a failed Send back pick its error line's actions, but never Send back, whose feedback box is on the card
 * page (docs/specs/2026-11-29-accept-and-the-app-s-link-on-for-you.md). Ship's Land on main is always enabled: the list
 * never reads the plan, and the button only opens the confirm row that does. Stop never shows: a listed card isn't
 * working, apart from a question asked mid-turn. Pause ends every entry, a question's and a permission's included
 * (docs/specs/2026-12-04-pause-a-card.md).
 */
export function forYouActions(kind: ForYouKind, input: LaneActionInput, goesTo: string | null = null): LaneActionState[] {
  if (kind === "question" || kind === "permission") return laneActions(input).filter((action) => action.id === "pause");
  // On Home, Run the step asks first, naming the step and where it goes; the card page's list has no such confirm.
  const actions = laneActions(input).map((action) =>
    action.id === "run-step" && input.step ? { ...action, confirm: runStepQuestion(input.step.name, goesTo ?? "its place") } : action);
  if (input.lane === "ship") {
    const landed = !!input.landed || !!input.step?.landed;
    return actions
      .filter((action) => SHIP_ACTIONS.has(action.id) || (landed && action.id === "retry"))
      .map((action) => (action.id === "land" ? { ...action, enabled: true, reason: null } : action));
  }
  return actions.filter((action) => ENTRY_ACTIONS.has(action.id));
}

/**
 * The setup's entry a person opens to try the app: the first marked `open` that has an address, or else the last with an
 * address, which covers setups stored before the mark existed. Null when no entry has an address (a CLI, a worker).
 */
export function openStart(start: StartCommand[]): StartCommand | null {
  return start.find((s) => s.open && s.url !== null) ?? start.findLast((s) => s.url !== null) ?? null;
}

/**
 * A Try it entry's link to the running app, or the line that says why there's none
 * (docs/specs/2026-11-29-accept-and-the-app-s-link-on-for-you.md, The link or the line): the first match wins. The
 * setup's status comes before `openStart`, since a running, missing or failed setup is stored with no start entries.
 * The process is found by `what` and port, as the runner tells processes apart.
 */
export function entryApp(
  card: { appStopped: boolean; setup: SetupReport | null }, processes: AppProcess[],
): ForYouApp | null {
  if (card.appStopped) return { line: "App stopped" };
  if (card.setup?.status === "running") return { line: "App starting…" };
  if (!card.setup || card.setup.status === "failed") return { line: "App didn't start" };
  const open = openStart(card.setup.start);
  if (!open) return null;
  const port = open.port ?? portFromUrl(open.url);
  const proc = processes.find((p) => p.what === open.what && p.port === port);
  if (!proc || proc.state === "starting") return { line: "App starting…" };
  if (proc.state === "running") return { url: proc.url ?? open.url! };
  return { line: "App didn't start" };
}

/** Home's word for each state of the run-once, after its `what` (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md). */
const ONCE_WORD: Record<OnceProcess["state"], string> = {
  waiting: "waiting", running: "running…", done: "done", failed: "failed", stopped: "stopped", idle: "not run",
};

/** What Home says when another card of the project has run its command since this one did. */
export const ONCE_OUT_OF_DATE = "Another card's command has run since. Run again before you test.";

/**
 * A Try it entry's run-once line: `<what>: <word>`, or that another card's command has run since, red (`alert`) when
 * it failed or is out of date. Null without a run-once, and while the setup isn't done, where the app line already
 * speaks for the card. No record in the runner (a hive restart) reads as not run.
 */
export function entryOnce(
  card: { setup: SetupReport | null }, once: OnceProcess | null,
): { line: string; alert: boolean } | null {
  const command = card.setup?.status === "done" ? card.setup.once : null;
  if (!command) return null;
  if (once?.outOfDate) return { line: ONCE_OUT_OF_DATE, alert: true };
  const state = once?.state ?? "idle";
  return { line: `${command.what}: ${ONCE_WORD[state]}`, alert: state === "failed" };
}

/** A fresh review's Home line: the differences from the brief you didn't settle, or today's line when there are none. */
function reviewedLine(says: ForYouSays | null): string {
  const open = says ? notSettled(says.differences) : 0;
  if (typeof open !== "number") return "Reviewed. The spec doesn't list its differences from the brief.";
  if (open === 1) return "Reviewed. 1 difference from the brief isn't settled.";
  if (open > 1) return `Reviewed. ${open} differences from the brief aren't settled.`;
  return "Reviewed. Sign off, or reply to the spec writer.";
}

/**
 * What the spec really says, for a Spec entry with a written spec and no open amendment: the reviewer's retelling and
 * the spec's differences from the brief (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md, Home). Null
 * in every other lane, without spec text, and while an amendment is open, which shows neither.
 */
export function entrySays(
  lane: Lane, spec: { text: string | null; retelling?: SpecRetelling | null } | null, amendmentOpen: boolean,
): ForYouSays | null {
  if (lane !== "spec" || amendmentOpen || spec?.text == null) return null;
  return { retelling: spec.retelling ?? null, differences: briefDifferences(spec.text) };
}

/**
 * What a Refine or Spec entry shows the card will deliver, or the line that says there's none yet
 * (docs/specs/2026-12-01-what-you-get-on-home-s-refine-and-spec-e.md, The server): a Spec card's What you get from its
 * Outcome, cut out with the Spec view's own chapter reader, and a Refine card's What done looks like from its brief,
 * blanks left out. Null in every other lane.
 */
export function entryWhatYouGet(
  lane: Lane, brief: Brief | null, spec: { text: string | null } | null,
): ForYouWhatYouGet | null {
  if (lane === "spec") {
    if (spec?.text == null) return { line: "No spec yet" };
    const markdown = whatYouGet(spec.text);
    return markdown === null ? { line: "Nothing under What you get yet" } : { from: "spec", markdown };
  }
  if (lane === "refine") {
    if (!brief) return { line: "No brief yet" };
    const bullets = brief.whatDoneLooksLike.filter((bullet) => bullet.trim() !== "");
    return bullets.length === 0 ? { line: "Nothing under What done looks like yet" } : { from: "brief", bullets };
  }
  return null;
}
