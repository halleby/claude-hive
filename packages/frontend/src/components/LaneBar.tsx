import type { ReactNode } from "react";
import { routeSkip, turnStatusLine, type CardDetail, type LaneActionState, type ReviewState } from "@hive/shared";
import { ConfirmRow } from "./ConfirmRow";
import { Icon } from "./ui/Icon";
import { LaneActionButtons } from "./LaneActionButtons";
import { pausedBarNote } from "./waitWords";
import { PausedSince } from "./PausedSince";
import { greyedReason, useLaneActionPress, useStillAsking, type LaneActionCalls } from "./laneActions";
import styles from "./LaneBar.module.css";

export const REVIEW_TEXT: Record<ReviewState, string> = {
  none: "No review yet",
  running: "Review running…",
  applying: "Applying the review…",
  unfinished: "Review not finished: retry",
  fresh: "Reviewed: you can sign off",
  stale: "Changed since the review",
  skipped: "Review skipped by the spec writer: you can sign off",
};

const SIGNOFF_NOTE = " · signs off by itself if it asks you nothing";
const ANSWERS_NOTE = " · signs off by itself once it's applied";

/**
 * Spec's review state, the one state line a lane bar carries: where the review stands, and whether it signs the card
 * off by itself. Drawn only once there's a spec. While Pause before the planner is on, a sign-off the hive makes by
 * itself says it then pauses (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md): "the developer" on a route
 * that leaves out Plan.
 */
function reviewText(detail: CardDetail): string | null {
  const spec = detail.spec;
  if (!spec) return null;
  const requested =
    spec.signoffAfterReview &&
    (spec.review === "running" || spec.review === "applying") &&
    detail.pending?.kind !== "question";
  const role = routeSkip(detail.route).includes("plan") ? "developer" : "planner";
  const pause = detail.pauseBeforePlanner === true;
  const amendment = detail.amendment;
  const note = requested
    ? (spec.signoffAfterAnswers ? ANSWERS_NOTE : SIGNOFF_NOTE) + (pause ? `, then pauses before the ${role}` : "")
    : pause && amendment && amendment.signedOff === null && !amendment.takenOver
      ? ` · pauses before the ${role} when the amendment signs off`
      : "";
  return REVIEW_TEXT[spec.review] + note;
}

/**
 * The lane's status line while its session waits on you: "Brief ready", or what it's waiting for
 * (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, The card page). Null while a turn runs, something is
 * pending, the card isn't yours to move, or the session said neither.
 */
export function turnStatusText(detail: CardDetail): string | null {
  if (detail.turnRunning || detail.pending !== null || detail.state !== "needs-you") return null;
  return turnStatusLine(detail.lane, detail.turnStatus);
}

/** `turnStatusText` as a state line: "Spec ready" with the done circle, or what it waits for, with the hand. */
function TurnStatusParts({ detail, line }: { detail: CardDetail; line: string }) {
  return (
    <>
      <Icon name={detail.turnStatus?.status === "ready" ? "lanes.done" : "badges.needs-you"} size="md" className={styles.stateIcon} />
      {line}
    </>
  );
}

export function TurnStatusLine({ detail }: { detail: CardDetail }) {
  const line = turnStatusText(detail);
  if (!line) return null;
  return (
    <p className={styles.state} data-turn-status={detail.turnStatus?.status} role="status">
      <TurnStatusParts detail={detail} line={line} />
    </p>
  );
}

/**
 * Spec's two state lines as one status region: the writer's turn status and the review's state, joined with " · ".
 * Each part is drawn only when it applies; with neither, nothing is drawn.
 */
export function SpecStateLine({ detail }: { detail: CardDetail }) {
  const turn = turnStatusText(detail);
  const review = detail.spec?.text != null ? reviewText(detail) : null;
  if (!turn && !review) return null;
  return (
    <p className={styles.specState} role="status">
      {turn ? (
        <span className={styles.specTurn} data-turn-status={detail.turnStatus?.status}>
          <TurnStatusParts detail={detail} line={turn} />
        </span>
      ) : null}
      {turn && review ? " · " : null}
      {review ? <span data-review={detail.spec?.review}>{review}</span> : null}
    </p>
  );
}

interface Props {
  cardId: string;
  /** The lane view's one list, as `laneActionsFor` gave it: the bar shows every action in it, Stop included. */
  actions: readonly LaneActionState[];
  /** The view's own calls, for actions that need what you typed (Start, Send back). */
  calls?: LaneActionCalls;
  /** Called after an action succeeds, so the page can load the card again. */
  onMoved: () => void;
  /** A state line before the buttons: only Spec's review state. */
  state?: ReactNode;
  /** A question or permission waits: the buttons go quiet (none primary), and keep their confirmations. */
  quiet?: boolean;
  /**
   * The card, for the paused line: "Paused since 14:02 ·" and why nothing runs, before Resume
   * (docs/specs/2026-12-04-pause-a-card.md). Left out, the bar draws no paused line.
   */
  paused?: CardDetail | null;
  /** A line of its own under the buttons, at their end, before the reason line: Spec's pause switch. */
  control?: ReactNode;
}

/**
 * The lane bar, at the top of the right column (docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md):
 * every lane action on offer, the reason line, and its own error line. It holds buttons, Spec's review state, its pause
 * switch and the reason, never a prompt. With nothing to show it isn't drawn.
 */
export function LaneBar({ cardId, actions, calls, onMoved, state, quiet = false, paused = null, control }: Props) {
  const { press, busy, error, confirming, confirm, cancel } = useLaneActionPress(cardId, { calls, onMoved });
  const asking = useStillAsking(actions, confirming, cancel);
  const pausedNote = paused ? pausedBarNote(paused) : null;
  if (actions.length === 0 && !state && !pausedNote) return null;
  const reason = greyedReason(actions);
  return (
    <div
      className={styles.bar}
      role="group"
      aria-label="Lane actions"
      data-state={state ? true : undefined}
      data-quiet={quiet || undefined}
    >
      <div className={styles.row}>
        {state}
        {pausedNote && paused?.paused ? (
          <p className={styles.state} data-paused role="status">
            <PausedSince since={paused.paused.since} /> · {pausedNote}
          </p>
        ) : null}
        <LaneActionButtons actions={actions} press={press} busy={busy} compact quiet={quiet} />
      </div>
      {control ? <div className={styles.control}>{control}</div> : null}
      {asking ? <ConfirmRow action={asking} busy={busy} onConfirm={() => void confirm()} onCancel={cancel} /> : null}
      {reason ? <p className={styles.reason}>{reason}</p> : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
