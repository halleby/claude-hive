import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { routeSkip, turnStatusLine, versionCount, type CardDetail, type LaneActionState, type ReviewState } from "@hive/shared";
import { useBindBarPress } from "./barCommands";
import { ConfirmRow } from "./ConfirmRow";
import { NarrowRow } from "./NarrowRow";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { LaneActionButtons } from "./LaneActionButtons";
import { usePhoneWidth } from "./phone";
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
  if (detail.turnRunning || detail.pending !== null || (detail.state !== "needs-you" && detail.state !== "stopped")) return null;
  return turnStatusLine(detail.lane, detail.turnStatus, versionCount(detail.mockup));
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
      {turn && review ? <span>·</span> : null}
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
  /** A state line under the buttons: the turn's status, and Spec's review state. */
  state?: ReactNode;
  /** A question or permission waits: the buttons go quiet (none primary), and keep their confirmations. */
  quiet?: boolean;
  /**
   * The card, for the paused line: "Paused since 14:02 ·" and why nothing runs, under Resume
   * (docs/specs/2026-12-04-pause-a-card.md). Left out, the bar draws no paused line.
   */
  paused?: CardDetail | null;
  /** At the end of the line under the buttons: Spec's pause switch. On a phone it is behind More. */
  control?: ReactNode;
  /** What the switch does while it's on, as a state line on a phone, where the switch itself is behind More. */
  controlNote?: string;
}

/**
 * The bar's order in every lane: the main action first, at the text's edge, then the others, and Pause last, at the
 * row's end. So the button you came for is always in the same place.
 */
export function barOrder(actions: readonly LaneActionState[]): LaneActionState[] {
  const rank = (action: LaneActionState) => (action.id === "pause" ? 2 : action.primary ? 0 : 1);
  return [...actions].sort((a, b) => rank(a) - rank(b));
}

/** How long the phone's pinned buttons ignore a press after they change, in milliseconds. */
const PINNED_SETTLE_MS = 700;

/**
 * Whether the phone's pinned buttons changed a moment ago: Stop gives way to Accept & land on main in the same spot
 * when a turn ends, so a tap meant for the one before it must not press the one that took its place.
 */
function useJustChanged(ids: string): () => boolean {
  const seen = useRef({ ids, at: -Infinity });
  useLayoutEffect(() => {
    if (seen.current.ids !== ids) seen.current = { ids, at: Date.now() };
  }, [ids]);
  return () => Date.now() - seen.current.at < PINNED_SETTLE_MS;
}

/** Whether an action is a way back: Back to Refine, Back to Mockup, Back to Spec, Back to Build, Back to Try it. */
const isWayBack = (action: LaneActionState) => action.id.startsWith("back-to-");

/**
 * Whether the bar's one row of buttons, drawn whole, runs onto a second line in the room it has: read from where the
 * buttons stand, so it is false where nothing is laid out (a test's page). It is measured once for the buttons (`key`)
 * and the bar's width, and kept until either changes. While it isn't `known`, the bar draws the row whole, in one row,
 * so the measuring reads every button; that render never reaches the screen, since the answer lands before the paint.
 * `allowed` is false where the row is never one measured row: a phone's pinned buttons, and Spec's two rows.
 */
function useRowWraps(root: RefObject<HTMLDivElement | null>, key: string, allowed: boolean): { known: boolean; wraps: boolean } {
  const [found, setFound] = useState<{ key: string; wraps: boolean } | null>(null);
  const width = useRef(0);
  const known = allowed && found?.key === key;
  useLayoutEffect(() => {
    if (known || !allowed) return;
    const row = root.current?.querySelector<HTMLElement>("[data-lane-buttons]");
    const buttons = row ? (Array.from(row.children) as HTMLElement[]) : [];
    const first = buttons[0];
    width.current = root.current?.clientWidth ?? 0;
    setFound({ key, wraps: first !== undefined && buttons.some((button) => button.offsetTop > first.offsetTop + first.offsetHeight / 2) });
  }, [root, key, known, allowed]);
  useEffect(() => {
    const bar = root.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (bar.clientWidth === width.current) return;
      width.current = bar.clientWidth;
      setFound(null);
    });
    observer.observe(bar);
    return () => observer.disconnect();
    // Keyed by the buttons too: a bar that had nothing to draw has no element to watch until it has some.
  }, [root, key]);
  return { known, wraps: known && found?.wraps === true };
}

/**
 * The lane bar, at the top of the right column (docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md):
 * one row of buttons (two in Spec, once it offers Sign off and Back to Mockup), then one line under it for what stands behind them: the state, the paused line, the reason a
 * button is greyed, and Spec's pause switch at its end. It never holds a prompt, and with nothing to show it isn't
 * drawn.
 *
 * While a question or permission waits, the bar draws only what you can press, with Stop and Pause, at every width: a
 * row of greyed buttons beside the question says nothing the question doesn't. When the one row would run onto a second
 * line, Spec takes its two rows from the first way back, and any other lane puts its ways back behind More, once it has
 * four actions or more.
 *
 * On a phone the buttons are pinned to the bottom of the window: the main one, or Stop while a turn runs, and the rest
 * behind More once there are three. Pause is in the card's ⋯ there. While a question waits, only a button you can
 * press is pinned, so the question is all there is to answer. Buttons that just changed ignore a press for a moment.
 * Spec's pause switch is behind More there too, and while it's on the state line says what it will do.
 */
export function LaneBar({ cardId, actions, calls, onMoved, state, quiet = false, paused = null, control, controlNote }: Props) {
  const { press, busy, error, confirming, confirm, cancel } = useLaneActionPress(cardId, { calls, onMoved });
  // The last press from a box's `/` list, until one of the buttons is pressed: what it asks where its button goes ahead
  // at once, and a number, so each such press draws its own confirm row, which takes the focus out of the box.
  const [listed, setListed] = useState<{ id: LaneActionState["id"]; question: string | null; press: number } | null>(null);
  const question = listed?.question;
  const asks = question
    ? actions.map((action) => (action.id === listed?.id && !action.confirm ? { ...action, confirm: question } : action))
    : actions;
  const asking = useStillAsking(asks, confirming, cancel);
  const root = useRef<HTMLDivElement>(null);
  // Narrow the scope asks for words, so it opens a box where the other actions open a confirm row. A live update that
  // takes the action away closes the box.
  const [narrowing, setNarrowing] = useState(false);
  const narrowOffered = actions.some((action) => action.id === "narrow" && action.enabled);
  const narrowOpen = narrowing && narrowOffered;
  const closeNarrow = useCallback(() => setNarrowing(false), []);
  const pressAction = (action: LaneActionState) => {
    if (action.id === "narrow") {
      cancel();
      setNarrowing(true);
      return undefined;
    }
    setNarrowing(false);
    setListed(null);
    return press(action);
  };
  const phone = usePhoneWidth();
  useBindBarPress((action, question) => {
    setNarrowing(false);
    setListed((was) => ({ id: action.id, question, press: (was?.press ?? 0) + 1 }));
    // What it asks, and why it failed, show here. On a phone the pinned bar steps aside while a box has the focus, so
    // the box gives it up; on a wider window the bar may be out of view.
    if (phone) (document.activeElement as HTMLElement | null)?.blur?.();
    else root.current?.scrollIntoView?.({ block: "nearest" });
    void press(question ? { ...action, confirm: question } : action);
  }, busy);
  const [more, setMore] = useState(false);
  const pausedNote = paused ? pausedBarNote(paused) : null;
  // While a question or permission waits, only what can be pressed is drawn: on a phone without Pause, which is in the
  // card's ⋯ there; on a wider window with Stop and Pause, greyed or not, so they keep their place.
  const all = barOrder(actions).filter((action) =>
    phone
      ? action.id !== "pause" && (!quiet || action.enabled)
      : !quiet || action.enabled || action.id === "stop" || action.id === "pause",
  );
  const justChanged = useJustChanged(all.map((action) => action.id).join(" "));
  // With Sign off's three and the two ways back, Spec has more than one row holds: the ways back start a second one.
  const twoRows = !phone && all.some((action) => action.id === "signoff") && all.findIndex((action) => action.id === "back-to-mockup") > 0;
  // A wider window's one row: whether it runs onto a second line, measured while every button is drawn in it.
  const rowKey = all.map((action) => `${action.id}:${action.label}`).join("|");
  const { known, wraps } = useRowWraps(root, rowKey, !phone && !twoRows);
  // More is open for the buttons it was pressed on; while the row is measured again, it is drawn whole.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const opened = known && openedFor === rowKey;
  // The ways back that step behind More there. The main button never does: a stopped card's way on may be one.
  const backs = all.filter((action) => isWayBack(action) && !(action.primary && !quiet));
  const firstBack = all.findIndex(isWayBack);
  // Spec has its own answer to a row that doesn't fit: its two rows, the second from its first way back.
  const splitAt = wraps && firstBack > 0 && all.some((action) => action.id === "signoff") ? all[firstBack]!.id : undefined;
  const wide = wraps && splitAt === undefined && all.length >= 4 && backs.length > 0;
  if (actions.length === 0 && !state && !pausedNote) return null;
  // A waiting question hides the greyed buttons, so the reason is only for a button that is still drawn.
  const reason = quiet ? greyedReason(all) : greyedReason(actions);
  // Which Good the product owner recommends; while a question waits, nothing is to press yet.
  const note = quiet ? null : actions.find((action) => action.note)?.note ?? null;
  // The pause switch is one more thing behind More on a phone, so it never takes a row of the pinned buttons.
  const folds = phone && all.length > 0 && (all.length > 2 || control != null);
  const secondRow = twoRows ? "back-to-mockup" : splitAt;
  const shown = folds && !more
    ? [all.find((action) => action.id === "stop") ?? all[0]!]
    : wide && !opened
      ? all.filter((action) => !backs.includes(action))
      : all;
  return (
    <div ref={root} className={styles.bar} role="group" aria-label="Lane actions" data-quiet={quiet || undefined}>
      {shown.length > 0 || asking || narrowOpen || error ? (
        <div className={styles.dock}>
          <div className={styles.row}>
            <LaneActionButtons
              actions={shown}
              press={(action) => (phone && justChanged() ? undefined : pressAction(action))}
              busy={busy}
              compact
              quiet={quiet}
              secondRow={secondRow}
              extra={
                wide ? (
                  <Button compact variant="ghost" aria-expanded={opened} onClick={() => setOpenedFor(opened ? null : rowKey)}>
                    {opened ? "Less" : "More"}
                  </Button>
                ) : undefined
              }
            />
            {folds ? (
              <Button compact className={styles.more} aria-expanded={more} onClick={() => setMore(!more)}>
                {more ? "Less" : "More"}
              </Button>
            ) : null}
          </div>
          {phone && control && more ? <div className={styles.control}>{control}</div> : null}
          {narrowOpen ? <NarrowRow cardId={cardId} onMoved={onMoved} onCancel={closeNarrow} /> : null}
          {asking ? (
            <ConfirmRow
              key={listed?.press ?? 0}
              action={asking}
              busy={busy}
              takeFocus={listed !== null}
              onConfirm={() => void confirm()}
              onCancel={cancel}
            />
          ) : null}
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
      {state || pausedNote || note || reason || (control && !phone) || (phone && controlNote) ? (
        <div className={styles.foot}>
          <div className={styles.notes}>
            {state}
            {pausedNote && paused?.paused ? (
              <p className={styles.state} data-paused role="status">
                <PausedSince since={paused.paused.since} /> · {pausedNote}
              </p>
            ) : null}
            {phone && controlNote ? <p className={styles.state}>{controlNote}</p> : null}
            {note ? <p className={styles.reason}>{note}</p> : null}
            {reason ? <p className={styles.reason}>{reason}</p> : null}
          </div>
          {control && !phone ? <div className={styles.control}>{control}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
