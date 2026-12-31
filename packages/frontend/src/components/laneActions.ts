// The card page's and For you's side of the lane actions (docs/specs/2026-11-28-for-you-actions.md): the definition in
// packages/shared, read from the live CardDetail, the api call behind each action that takes no body, and the context
// a card-page component reports a pressed action through.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  laneActions, setupUnfinished, wayOnLine, type CardDetail, type LaneActionId, type LaneActionState, type ShipPlan, type WaitLink,
} from "@hive/shared";
import { api } from "../api/client";
import { WAIT_FOR_IMAGES } from "./useImageTray";

/** What the card page knows that the card doesn't carry: Ship's plan, once read, Try it's feedback box, and Ideas' fields. */
export interface LaneActionExtras {
  shipPlan?: ShipPlan | null;
  hasFeedback?: boolean;
  /** Ideas' title and text are both filled; left out, it reads as filled. */
  ideaFilled?: boolean;
  /**
   * The Idea panel's unsaved Waits for picks, which greys Start before you save
   * (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md). Left out, the card's own list is read.
   */
  waitsFor?: readonly WaitLink[];
  /**
   * An image in the box Send back (or Ideas' Start) sends still uploads: the action greys with "Wait for the images to
   * finish." (docs/changelog/2026-12-23-pasted-images.md).
   */
  imagesBusy?: boolean;
}

/**
 * Whether the card is landing now. `landing` is on the summary, so every card.updated event carries it and a Stop
 * clears it with no reload (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md). A working Ship card still reads
 * as landing too: `state` is working in Ship while it lands, while it waits in the queue (it has a `queuePlace` then),
 * and while its landing waits for Claude's API or the restart (it has a `waiting` then: nothing lands, and Pause stays
 * open). A stopped landing leaves the card needs you, so neither holds Stop on the bar after it.
 */
export function isLanding(detail: CardDetail): boolean {
  return !!detail.landing ||
    (detail.lane === "ship" && detail.state === "working" && detail.queuePlace == null && detail.waiting == null);
}

/** The card's lane actions as they stand now, from the live card. */
export function laneActionsFor(detail: CardDetail, extras: LaneActionExtras = {}): LaneActionState[] {
  const actions = laneActions({
    lane: detail.lane,
    turnRunning: detail.turnRunning,
    pending: detail.pending !== null,
    // The lane's way-on line skips the hive's asides (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md).
    lastChat: wayOnLine(detail.chat),
    spec: detail.spec ? { review: detail.spec.review, hasText: detail.spec.text !== null } : null,
    landing: isLanding(detail),
    pushing: !!detail.pushing,
    queuePlace: detail.queuePlace,
    shipPlan: extras.shipPlan ?? null,
    hasFeedback: extras.hasFeedback ?? false,
    ideaFilled: extras.ideaFilled,
    mockup: detail.mockup,
    signedOff: detail.signedOffBefore,
    hasBrief: detail.brief !== null,
    sendBack: detail.sendBack !== null,
    waiting: detail.waiting !== null,
    turnStatus: detail.turnStatus,
    route: detail.route?.route ?? null,
    waitsFor: extras.waitsFor !== undefined ? extras.waitsFor : detail.waitsFor,
    paused: detail.paused != null,
    branch: detail.branch,
    seeding: detail.seed?.state === "running",
    pausedAtSignoff: detail.paused?.signoff ?? false,
    step: detail.owed ? { ...detail.owed, landed: !!detail.onMain } : null,
    landed: !!detail.onMain,
    untested: setupUnfinished(detail.setup),
    title: detail.title,
    deletedWith: detail.deletedWith ?? null,
  });
  if (!extras.imagesBusy) return actions;
  // The shared definition doesn't know about uploads: the actions that send a box's words wait for them here.
  return actions.map((action) =>
    (action.id === "send-back" || action.id === "start") && action.enabled
      ? { ...action, enabled: false, reason: WAIT_FOR_IMAGES }
      : action,
  );
}

/**
 * A held confirmation as the live list has it now: the action, while it's still enabled and still asks; null once a
 * live update greyed it or the session stopped waiting, so a stale row never stays up.
 */
export function stillAsking(actions: readonly LaneActionState[], held: LaneActionState | null): LaneActionState | null {
  if (!held) return null;
  const now = actions.find((action) => action.id === held.id);
  return now?.enabled && now.confirm ? now : null;
}

/**
 * `stillAsking`, and once it finds nothing the held confirmation is dropped with `drop`, so a row a live update took
 * down doesn't come back by itself when the session waits again: only a new press asks again.
 */
export function useStillAsking(
  actions: readonly LaneActionState[], held: LaneActionState | null, drop: () => void,
): LaneActionState | null {
  const asking = stillAsking(actions, held);
  const stale = held !== null && asking === null;
  useEffect(() => {
    if (stale) drop();
  }, [stale, drop]);
  return asking;
}

/** The action with this id, if it's on offer. */
export function actionOf(actions: readonly LaneActionState[], id: LaneActionId): LaneActionState | undefined {
  return actions.find((action) => action.id === id);
}

/**
 * The one line under a place's lane-action buttons (docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md,
 * The reason line): empty while the primary action is enabled; its reason while it's greyed, or, when it's greyed only
 * for an empty box, the first other greyed action's reason; with no primary on offer, the first greyed action's reason.
 */
export function greyedReason(actions: readonly LaneActionState[]): string | null {
  const primary = actions.find((action) => action.primary);
  if (primary?.enabled) return null;
  if (primary?.reason) return primary.reason;
  return actions.find((action) => action !== primary && !action.enabled && action.reason)?.reason ?? null;
}

/**
 * The ways to land a Ship card that isn't landing: Land on main, Prepare again & land when the plan says the card's last
 * line offers it, and Discard them and land when it lists uncommitted work.
 */
export function landActions(plan: ShipPlan): LaneActionState[] {
  return laneActions({
    lane: "ship",
    turnRunning: false,
    pending: false,
    lastChat: null,
    spec: null,
    landing: false,
    shipPlan: plan,
    hasFeedback: false,
  }).filter((action) => action.id === "land" || action.id === "prepare-and-land" || action.id === "discard-and-land");
}

/**
 * The actions you press without filling anything in. Start and Send back keep their forms, Narrow the scope needs your
 * words, and Drop needs the ideas its question named, so the page gives those their own calls.
 */
export type LaneActionCall = Exclude<LaneActionId, "start" | "send-back" | "narrow" | "drop">;

/** Each such action's api call, the same route on the card page and For you. Wrapped, so a test's spy on `api` holds. */
export const LANE_ACTION_CALLS: Record<LaneActionCall, (cardId: string) => Promise<unknown>> = {
  good: (id) => api.good(id, { skipMockup: false }),
  "skip-mockup": (id) => api.good(id, { skipMockup: true }),
  keep: (id) => api.good(id, { keep: true }),
  "dont-keep": (id) => api.good(id, { keep: false }),
  review: (id) => api.review(id),
  "review-signoff": (id) => api.review(id, { signoff: true }),
  signoff: (id) => api.signoff(id),
  retry: (id) => api.retry(id),
  "back-to-spec": (id) => api.backToSpec(id),
  "back-to-refine": (id) => api.backToRefine(id),
  "back-to-mockup": (id) => api.backToMockup(id),
  "back-to-build": (id) => api.backToBuild(id),
  "move-on": (id) => api.moveOn(id),
  "accept-land": (id) => api.accept(id, { land: true }),
  accept: (id) => api.accept(id),
  land: (id) => api.land(id),
  "run-step": (id) => api.runStep(id),
  "mark-done": (id) => api.markDone(id),
  "prepare-and-land": (id) => api.land(id, false, false, false, true),
  "discard-and-land": (id) => api.land(id, true),
  "back-to-tryit": (id) => api.backToTryIt(id),
  "leave-queue": (id) => api.leaveQueue(id),
  stop: (id) => api.stop(id),
  pause: (id) => api.pause(id),
  resume: (id) => api.resume(id),
  park: (id) => api.park(id),
};

/** A place's own calls for actions that need what you typed (Start, Send back, Narrow the scope), or that do more than their api call. */
export type LaneActionCalls = Partial<Record<LaneActionId, () => Promise<unknown>>>;

/** The call behind an action: the place's own, or the shared one. Start and Send back have none of their own. */
function callFor(id: LaneActionId, cardId: string, calls: LaneActionCalls | undefined): () => Promise<unknown> {
  const own = calls?.[id];
  if (own) return own;
  if (id === "start" || id === "send-back" || id === "narrow" || id === "drop") {
    return () => Promise.reject(new Error(`${id} needs its call from the page.`));
  }
  return () => LANE_ACTION_CALLS[id](cardId);
}

/**
 * Press a lane action in one place (the lane bar, the Send row, Try it's feedback form): run its call, then reload the
 * card and report it to the page, only once the call succeeded. A refusal shows as `error` and reports nothing. `busy`
 * is true while a call pressed here runs, and the place greys all its buttons meanwhile.
 *
 * An action with `confirm` set isn't called by `press`: it's held as `confirming` (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md,
 * The confirmation). The place draws a `ConfirmRow` for it; `confirm` runs the call, `cancel` drops it.
 */
export function useLaneActionPress(
  cardId: string,
  { calls, onMoved }: { calls?: LaneActionCalls; onMoved: () => void },
): {
  press: (action: LaneActionState | LaneActionId) => Promise<void>;
  busy: boolean;
  error: string | null;
  confirming: LaneActionState | null;
  confirm: () => Promise<void>;
  cancel: () => void;
} {
  const [busy, setBusy] = useState(false);
  // A ref as well as state: a second click lands before the re-render that greys the button, and must send nothing.
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<LaneActionState | null>(null);
  const laneActionDone = useLaneActionDone();

  async function run(id: LaneActionId) {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setBusy(true);
    try {
      await callFor(id, cardId, calls)();
      onMoved();
      laneActionDone(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function press(action: LaneActionState | LaneActionId) {
    if (busyRef.current) return;
    if (typeof action !== "string" && action.confirm) {
      setError(null);
      setConfirming(action);
      return;
    }
    await run(typeof action === "string" ? action : action.id);
  }

  async function confirm() {
    const action = confirming;
    if (!action) return;
    setConfirming(null);
    await run(action.id);
  }

  const cancel = useCallback(() => setConfirming(null), []);
  return { press, busy, error, confirming, confirm, cancel };
}

/**
 * What a component calls after a lane action's call resolved, Stop included, and never after a refusal
 * (docs/specs/2026-11-28-back-to-for-you-after-a-lane-action.md). The Card page provides it and decides what follows;
 * outside it, as on For you and in a component's own tests, it does nothing.
 */
const LaneActionDone = createContext<(id: LaneActionId) => void>(() => {});
export const LaneActionDoneProvider = LaneActionDone.Provider;

/** The page's handler for a lane action that succeeded. */
export function useLaneActionDone(): (id: LaneActionId) => void {
  return useContext(LaneActionDone);
}
