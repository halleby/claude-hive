import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  LANES, isTalking, leavesOutLine, notSettled, routeSkip,
  type ForYouItem, type ForYouKind, type LaneActionState,
} from "@hive/shared";
import { api } from "../api/client";
import { buildAnswers, isComplete, pickOption, type QuestionInput } from "./answers";
import { ConfirmRow } from "./ConfirmRow";
import { ResultWhat } from "./ResultParts";
import { AppLine, EntryFold, MockupLine, TheIdea, TheResult, WhatYouGet, whatYouGetLabel } from "./EntryParts";
import { EntryShell, type PaneFoot } from "./EntryShell";
import { useForYou } from "./forYou";
import { fromHome } from "./fromForYou";
import { hiveCommandsOf } from "./hiveCommands";
import { bareLabel, carriesOn, frontOf, mainAction, receiptOf } from "./homeFront";
import { HomeTryGuide } from "./HomeTryGuide";
import { greyedReason, LANE_ACTION_CALLS, useStillAsking, type LaneActionCall } from "./laneActions";
import { LandConfirm } from "./LandConfirm";
import { PauseSwitch } from "./PauseSwitch";
import { NO_ANSWER, PendingCard } from "./PendingCard";
import { usePhoneWidth } from "./phone";
import { useRemote } from "./remote";
import { countWords, SpecSays } from "./SpecSays";
import { Button, ButtonAnchor } from "./ui/Button";
import styles from "./ForYouEntry.module.css";

export { opensEntry } from "./EntryShell";
export { mainAction } from "./homeFront";

const KIND_LABEL: Partial<Record<ForYouKind, string>> = {
  question: "question",
  permission: "permission",
  stuck: "stuck",
  "your-turn": "your turn",
  ready: "ready",
  "sign-off": "sign off",
  "review-again": "review again",
  land: "land on main",
  "plan-waits": "waits",
  "your-yes": "your yes",
  "still-owed": "still owed",
};

export function tagText(item: ForYouItem): string {
  const lane = LANES.find((l) => l.id === item.card.lane)?.name ?? item.card.lane;
  const label = KIND_LABEL[item.kind];
  return label ? `${lane} · ${label}` : lane;
}

/** Two quick taps on the recommended answer only pick it: the press that sends is one you mean. */
const SEND_AFTER_MS = 400;

const message = (err: unknown, fallback: string): string => (err instanceof Error ? err.message : fallback);

/**
 * A card on Home (docs/changelog/2026-12-25-home-that-leads.md). Closed, it says what it wants and holds the one button
 * that fits it. Open, what you decide comes first, then what helps you decide, then folds, then the quiet row with the
 * other actions. Its main button is the only filled one.
 */
export function ForYouEntry({
  item,
  nowMs,
  open,
  onOpenChange,
  showProject = true,
  pane,
  onDone,
}: {
  item: ForYouItem;
  nowMs: number;
  /** The entry shows its body: Home holds which entries are open (useOpenEntries), so they outlive a re-mount. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Left out in the phone's By project, whose heading says it. */
  showProject?: boolean;
  /** One card at a time: always open, with its buttons and Later at its foot. */
  pane?: PaneFoot;
  /** What a press did, once the hive took it: Home shows it in the card's place when the card is gone. */
  onDone?: (receipt: string) => void;
}) {
  const phone = usePhoneWidth();
  const { remote } = useRemote();
  const location = useLocation();
  const navigate = useNavigate();
  // The card page reads this, and takes you back to this Home address, folder and all, after a lane action.
  const fromHere = fromHome(location.pathname + location.search);
  // The entry is keyed by card, so it outlives one question: an error counts only for the item it was about.
  const about = item.pending?.id ?? item.kind;
  const [failed, setFailed] = useState<{ about: string; message: string } | null>(null);
  const error = failed?.about === about ? failed.message : null;
  const setError = (text: string) => {
    setFailed({ about, message: text });
    // The error line is in the body.
    onOpenChange(true);
  };
  const { reload } = useForYou();
  const [busy, setBusy] = useState(false);
  // The same, read before the next render: two quick presses are one.
  const running = useRef(false);
  // Land on main's confirm row, or Try it's Accept & land on main, which asks in the same one.
  const [confirming, setConfirming] = useState<"land" | "accept-land" | null>(null);
  // An action whose session says to wait asks first, in the same row the card page draws.
  const [asking, setAsking] = useState<LaneActionState | null>(null);
  const dropAsking = useCallback(() => setAsking(null), []);
  const actions = item.actions;
  const asked = useStillAsking(actions, asking, dropAsking);

  // The answer so far, for the closed front and the open question alike; a new question starts afresh.
  const [answer, setAnswer] = useState<{ about: string; input: QuestionInput }>({ about, input: NO_ANSWER });
  const input = answer.about === about ? answer.input : NO_ANSWER;
  const setInput = useCallback(
    (next: React.SetStateAction<QuestionInput>) =>
      setAnswer((prev) => {
        const was = prev.about === about ? prev.input : NO_ANSWER;
        return { about, input: typeof next === "function" ? next(was) : next };
      }),
    [about],
  );
  const [uploading, setUploading] = useState(false);
  const pickedAt = useRef(0);
  // The front's pick turns its button into Send, another button: the focus goes with it.
  const focusSend = useRef(false);
  const sendRef = useCallback((button: HTMLButtonElement | null) => {
    if (button && focusSend.current) button.focus();
    focusSend.current = false;
  }, []);
  // Where Send stands on a phone and in the pane, once it's drawn.
  const [sendPlace, setSendPlace] = useState<HTMLElement | null>(null);

  const shown = open || pane !== undefined;
  // The card moved on: Land on main's confirm row goes with the action it asks about.
  const canLand = confirming === null || actions.some((action) => action.id === confirming);
  useEffect(() => {
    if (!canLand) setConfirming(null);
  }, [canLand]);

  // Closing the entry cancels its confirm row or Land on main panel, as Cancel does: both listen for Escape on window.
  const wasShown = useRef(shown);
  useEffect(() => {
    if (wasShown.current && !shown) {
      setAsking(null);
      setConfirming(null);
    }
    wasShown.current = shown;
  }, [shown]);

  // The question stood in the buttons' place, so the button that asked it is gone: a cancel puts the focus on Details, or
  // on the title in the pane, unless the question gave it back itself.
  const decide = useRef<HTMLDivElement>(null);
  const cancelled = useRef(false);
  const cancelAsked = () => {
    cancelled.current = true;
    setAsking(null);
    setConfirming(null);
  };
  useEffect(() => {
    if (!cancelled.current) return;
    cancelled.current = false;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    decide.current?.closest("article")?.querySelector<HTMLElement>("[data-entry-toggle], [data-entry-title]")?.focus({ preventScroll: true });
  }, [asking, confirming]);

  async function run(call: () => Promise<unknown>, receipt: string, fallback: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await call();
      onDone?.(receipt);
      void reload();
    } catch (err) {
      setError(message(err, fallback));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function press(action: LaneActionState, confirmed = false) {
    if (running.current) return;
    if (action.id === "land" || action.id === "accept-land") {
      setConfirming(action.id);
      return;
    }
    if (action.confirm && !confirmed) {
      setAsking(action);
      return;
    }
    setAsking(null);
    await run(
      // Start has no lane-action call of its own: it's the idea's move to Refine, as on the Ideas page.
      () => (action.id === "start" ? api.moveCard(item.card.id, { lane: "refine" }) : LANE_ACTION_CALLS[action.id as LaneActionCall](item.card.id)),
      receiptOf(action.id, item),
      `Could not ${action.label.toLowerCase()}.`,
    );
  }

  const cardPath = `/cards/${item.card.id}`;
  const pending = item.pending;
  const answered = (item.kind === "question" || item.kind === "permission") && pending !== null;
  // Every entry waits for you, and a stopped card's entry says so with its own state, as its tile shows it.
  const state = item.card.state === "stopped" ? "stopped" : "needs-you";
  const main = mainAction(item);
  const front = frontOf(item, phone || remote);
  // The row keeps its main action when the entry opens; the quiet row has the others.
  const others = actions.filter((action) => action !== main);
  const developer = routeSkip(item.card.route).includes("plan");
  const hasSignoff = actions.some((action) => action.id === "signoff");
  const differences = item.says?.differences ?? null;
  const unsettled = differences ? notSettled(differences) : 0;
  const openPoints = typeof unsettled === "number" ? unsettled : 0;

  // What the main action goes ahead with, so it's never pressed blind: which Good is recommended, the lanes a Refine
  // card's route leaves out, and a sign-off that pauses (the open entry has its switch).
  const notes = [
    main?.note ?? null,
    // Wider than a phone the closed row says which answer is recommended in words, as a Refine card's Good does, so no
    // label floats over its button and the button keeps its place in the column.
    !phone && !shown && front?.act === "pick" ? `Recommended: ${front.label}.` : null,
    item.card.lane === "refine" ? leavesOutLine(routeSkip(item.card.route)) : null,
    hasSignoff && !shown && item.card.pauseBeforePlanner === true ? `Pauses before the ${developer ? "developer" : "planner"}.` : null,
  ].filter((note): note is string => !!note);

  // The one question the front can answer: picked, by the front or in the open entry, it's one press from sent.
  const only = pending?.kind === "question" && pending.questions.length === 1 && !pending.offersSignoff && !isTalking(pending) ? pending : null;
  const ready = only ? buildAnswers(only.questions, input) : {};
  const readyWords = only ? ready[only.questions[0]!.question] : undefined;
  const picked = only ? (input.picks[only.questions[0]!.question] ?? []) : [];

  const openIt = (label: string) => (
    <Button
      compact
      aria-label={`${label} “${item.card.title}”`}
      aria-expanded={false}
      onClick={(event) => {
        // The button goes as the entry opens: the focus moves to the toggle, which stays.
        event.currentTarget.closest("article")?.querySelector<HTMLElement>("[data-entry-toggle]")?.focus();
        onOpenChange(true);
      }}
    >
      {label}
    </Button>
  );
  const actionButton = (action: LaneActionState, filled: boolean) => (
    <Button
      compact
      variant={filled ? "primary" : "secondary"}
      // A phone's button has its words alone, so the longest fits.
      icon={phone ? undefined : `laneActions.${action.id}`}
      disabled={busy}
      data-main={filled || undefined}
      onClick={() => void press(action)}
    >
      {action.id === "signoff" && shown && openPoints > 0 ? "Sign off as it is" : action.label}
    </Button>
  );

  function closedFront() {
    if (only && readyWords !== undefined) {
      return (
        <Button
          ref={sendRef}
          compact
          variant="primary"
          disabled={busy || uploading}
          // Enter still held from the pick presses this button again and again: only a new press sends.
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.repeat) event.preventDefault();
          }}
          onClick={() => {
            if (Date.now() - pickedAt.current < SEND_AFTER_MS) return;
            void run(() => api.answer(only.id, { answers: ready }), carriesOn(item.card.lane), "Could not send the answer.");
          }}
        >
          {picked.length === 1 ? `Send “${bareLabel(picked[0]!)}”` : "Send your answer"}
        </Button>
      );
    }
    if (!front) return null;
    if (front.act === "open") return openIt(front.label);
    if (front.act === "app") {
      return (
        <ButtonAnchor compact href={front.url} target="_blank" rel="noreferrer">
          Open the app ↗
        </ButtonAnchor>
      );
    }
    if (front.act === "action") return actionButton(front.action, false);
    return (
      <>
        {phone ? <small className={styles.recommended}>Recommended</small> : null}
        <Button
          compact
          onClick={() => {
            pickedAt.current = Date.now();
            focusSend.current = true;
            setInput((prev) => pickOption(prev, only!.questions[0]!, front.option));
          }}
        >
          {front.label}
        </Button>
      </>
    );
  }

  // On a phone and in the pane a question's Send stands at the foot, under your thumb; in the desktop's list it stays
  // under the options.
  const sendAtFoot = phone || pane !== undefined;
  const asksHere = answered && pending.kind === "question" && !isTalking(pending);
  // Workbench's sheet: a greyed Send says why, in front of it. The question card greys it until every question has an
  // answer; while an image uploads, the card's own line says to wait.
  const sendWaits =
    pane?.ruler === true && !phone && asksHere && !uploading && !isComplete(pending.questions, buildAnswers(pending.questions, input));
  const action = shown ? (
    asksHere ? (
      sendAtFoot ? (
        <>
          {sendWaits ? (
            <p className={styles.footReason}>
              {pending.questions.length === 1 ? "Pick an answer, or write one." : "Answer every question first."}
            </p>
          ) : null}
          <div ref={setSendPlace} className={styles.sendPlace} />
        </>
      ) : null
    ) : answered || !main ? null : (
      actionButton(main, true)
    )
  ) : (
    closedFront()
  );

  const confirm = confirming ? (
    <LandConfirm
      card={item.card}
      mode={confirming}
      takeFocus
      onClose={cancelAsked}
      onLanded={() => {
        setConfirming(null);
        onDone?.(receiptOf(confirming, item));
        void reload();
      }}
    />
  ) : asked ? (
    <ConfirmRow action={asked} busy={busy} takeFocus onConfirm={() => void press(asked, true)} onCancel={cancelAsked} />
  ) : null;

  const whatYouGet = item.whatYouGet;
  const get = whatYouGet && !("line" in whatYouGet) ? whatYouGet : null;
  const getFold = get ? (
    <EntryFold title={whatYouGetLabel(get)}>
      <WhatYouGet value={get} bare />
    </EntryFold>
  ) : null;
  const says = item.says;
  const saysPart = (only: "retelling" | "differences") =>
    says ? (
      <SpecSays
        retelling={says.retelling}
        differences={says.differences}
        place="home"
        only={only}
        partClassName={styles.whatYouGet}
        headClassName={styles.whatYouGetLabel}
      />
    ) : null;
  // A point that isn't settled, or a list that doesn't read, is what you decide; settled ones only help.
  const decideDifferences = !answered && says !== null && says !== undefined && (typeof unsettled !== "number" || unsettled > 0);
  // Spec's What you get helps you settle a difference; without one, reading it is the decision.
  const beside = decideDifferences && get !== null;
  const reason = greyedReason(actions);
  // In Try it you test first: a result with nothing to press or look at waits in a fold under the guide.
  const resultLater = item.kind === "try-it" && !!item.result && !item.result.owed && item.result.prepared === null;

  return (
    <EntryShell
      kind={item.kind}
      state={state}
      project={{ name: item.projectName, color: item.projectColor, icon: item.projectIcon }}
      showProject={showProject}
      tag={tagText(item)}
      title={item.card.title}
      to={cardPath}
      linkState={fromHere}
      since={item.since}
      nowMs={nowMs}
      // Open, the form asks the question itself.
      line={answered && shown ? null : item.text}
      notes={notes}
      track={item.card.lane === "ideas" ? null : { lane: item.card.lane, skipped: item.card.skipped ?? [] }}
      holdsPhone={item.card.holdsPhone}
      open={open}
      onOpenChange={onOpenChange}
      toggleName={`Details for “${item.card.title}”`}
      action={action}
      asking={confirm}
      pane={pane}
    >
      <div ref={decide} className={styles.decide}>
        {answered ? (
          <PendingCard
            item={pending}
            onError={setError}
            placement="entry"
            files={{ cardId: item.card.id }}
            commands={{
              hive: hiveCommandsOf(actions, (pressed) => void press(pressed), busy),
              // Only a question you talk over has a box here, and its turn takes no command of Claude Code's.
              claude: null,
              cards: { cardId: item.card.id },
            }}
            held={{ input, setInput, onBusy: setUploading, into: sendAtFoot ? sendPlace : undefined }}
            // Chat about this closes the question, and the card page opens on the box you write in.
            answer={async (id, body) => {
              await api.answer(id, body);
              if ("talk" in body) void navigate(cardPath, { state: { ...fromHere, talk: true } });
              else onDone?.(carriesOn(item.card.lane));
            }}
          />
        ) : null}
        <AppLine app={item.app} />
        {item.once ? (
          <p className={styles.appLine} data-tone={item.once.alert ? "alert" : undefined}>
            {item.once.line}
          </p>
        ) : null}
        {/* Decided on the lane, so a Mockup card with no stored mockup still says there's none yet. */}
        {item.card.lane === "mockup" ? <MockupLine cardId={item.card.id} mockup={item.mockup} pending={pending !== null} /> : null}
        {decideDifferences ? saysPart("differences") : null}
        {!answered && !beside ? <WhatYouGet value={whatYouGet} /> : null}
        {resultLater ? null : <TheResult cardId={item.card.id} result={item.result} />}
        <TheIdea text={item.idea ?? null} />
      </div>
      {beside ? (
        <div className={styles.know}>
          <WhatYouGet value={whatYouGet} />
        </div>
      ) : null}
      {item.kind === "try-it" ? (
        <HomeTryGuide cardId={item.card.id} open={shown} visit={item.since} cardPath={cardPath} linkState={fromHere} />
      ) : null}
      {resultLater && item.result ? (
        <EntryFold title="The result" summary={item.result.what}>
          <ResultWhat what={item.result.what} goesTo={item.result.goesTo} />
        </EntryFold>
      ) : null}
      {answered ? (get ? getFold : <WhatYouGet value={whatYouGet} />) : null}
      {says ? (
        <>
          <EntryFold title="The reviewer's retelling" summary="From the spec alone">
            {saysPart("retelling")}
          </EntryFold>
          {decideDifferences ? null : (
            <EntryFold title="Differences from the brief" summary={countWords(says.differences)}>
              {saysPart("differences")}
            </EntryFold>
          )}
        </>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.quiet}>
        {/* While the main action asks its question, that is the one thing to press */}
        {(confirm ? [] : others).map((other) => (
          <Button
            key={other.id}
            compact
            variant="ghost"
            disabled={busy || !other.enabled}
            title={other.reason ?? undefined}
            onClick={() => void press(other)}
          >
            {other.label}
          </Button>
        ))}
        <Link to={cardPath} state={fromHere} className={styles.openCard}>
          Open the card
        </Link>
        {/* Spec's Pause before the planner, wherever Sign off is offered (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). */}
        {hasSignoff ? (
          <PauseSwitch compact cardId={item.card.id} on={item.card.pauseBeforePlanner === true} developer={developer} className={styles.pause} />
        ) : null}
      </div>
      {/* One reason, the main action's, as the card page shows it */}
      {reason ? <p className={styles.reason}>{reason}</p> : null}
    </EntryShell>
  );
}
