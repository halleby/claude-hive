import { Fragment, useCallback, useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  LANES, isTalking, leavesOutLine, pickVersionReason, routeSkip, type ForYouApp, type ForYouItem, type ForYouKind, type ForYouWhatYouGet, type LaneActionState,
} from "@hive/shared";
import { api, resultHref } from "../api/client";
import { ResultWhat } from "./ResultParts";
import { ago } from "./ago";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { SpecSays } from "./SpecSays";
import { ProjectMark } from "./ui/ProjectMark";
import { LaneSteps } from "./LaneSteps";
import { STATE_ICON } from "./cardBadge";
import { useForYou } from "./forYou";
import { fromHome } from "./fromForYou";
import { greyedReason, LANE_ACTION_CALLS, useStillAsking, type LaneActionCall } from "./laneActions";
import { ConfirmRow } from "./ConfirmRow";
import { hiveCommandsOf } from "./hiveCommands";
import { LandConfirm } from "./LandConfirm";
import { usePhoneWidth } from "./phone";
import { useRemote } from "./remote";
import { openMockupHref } from "./mockupLink";
import { VersionList } from "./MockupPanel";
import { OpenMockupLink } from "./OpenMockupLink";
import { PauseSwitch } from "./PauseSwitch";
import { PendingCard } from "./PendingCard";
import { Markdown } from "./ui/Markdown";
import { YourWords } from "./YourWords";
import styles from "./ForYouEntry.module.css";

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

/** A Try it entry's link to the running app, or the line that says why there's none; nothing for other entries. */
function AppLine({ app }: { app: ForYouApp | null }) {
  const { remote } = useRemote();
  if (!app) return null;
  if ("url" in app) {
    if (remote) {
      // A phone can't reach the card's app: say where it runs.
      let host = app.url;
      try {
        host = new URL(app.url).host;
      } catch {
        // Not an address: show it as it is.
      }
      return <p className={styles.appLine}>The app runs on your desktop, at {host}.</p>;
    }
    return (
      <p className={styles.app}>
        <a href={app.url} target="_blank" rel="noreferrer">
          {app.url}
        </a>
      </p>
    );
  }
  return <p className={styles.appLine}>{app.line}</p>;
}

/**
 * A Mockup entry's link to the designer's current mockup, built as the card page's Mockup panel builds it, or the line
 * that says there's none yet (docs/specs/2026-11-30-mockup-entry-on-for-you-links-to-the-moc.md).
 */
function MockupLine({ cardId, mockup, pending }: { cardId: string; mockup: ForYouItem["mockup"]; pending: boolean }) {
  if (mockup?.current?.kind === "versions") {
    // One link to the viewer, then a Pick per version (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md).
    // A card on Home is never paused or waiting for Claude's API.
    return (
      <>
        <p className={styles.app}>
          <OpenMockupLink cardId={cardId} mockup={mockup} />
        </p>
        <VersionList cardId={cardId} mockup={mockup} pick={{ reason: pickVersionReason({ pending, turnRunning: false }) }} />
      </>
    );
  }
  if (!openMockupHref(cardId, mockup)) return <p className={styles.appLine}>No mockup yet</p>;
  return (
    <p className={styles.app}>
      <OpenMockupLink cardId={cardId} mockup={mockup} />
    </p>
  );
}

/**
 * What a Refine or Spec card will deliver, open in a grey panel: the spec's What you get, drawn as the Spec view draws
 * its Outcome, or the brief's What done looks like, listed as the brief does; or the muted line that says there's none
 * yet. Nothing for other entries (docs/specs/2026-12-01-what-you-get-on-home-s-refine-and-spec-e.md).
 */
function WhatYouGet({ value }: { value: ForYouWhatYouGet | null }) {
  if (!value) return null;
  if ("line" in value) return <p className={styles.appLine}>{value.line}</p>;
  const label = value.from === "spec" ? "What you get" : "What done looks like";
  return (
    <section className={styles.whatYouGet} aria-label={label}>
      <h3 className={styles.whatYouGetLabel}>{label}</h3>
      {/* The page look, as SpecView: the chat variant's line breaks would cut a hard-wrapped bullet. */}
      {value.from === "spec" ? (
        <Markdown>{value.markdown}</Markdown>
      ) : (
        <ul className={styles.whatYouGetList}>
          {value.bullets.map((bullet, i) => (
            <li key={i}>{bullet}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * What the card delivers and the step still owed, in the same grey panel, with Open the draft for a prepared .html file
 * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Home).
 */
function TheResult({ cardId, result }: { cardId: string; result: ForYouItem["result"] }) {
  if (!result) return null;
  const draft = result.prepared !== null && /.html?$/i.test(result.prepared) ? result.prepared : null;
  return (
    <section className={styles.whatYouGet} aria-label="The result">
      <h3 className={styles.whatYouGetLabel}>The result</h3>
      <ResultWhat what={result.what} goesTo={result.goesTo} />
      {result.owed ? <p className={styles.ideaText}>Still owed: “{result.owed.name}”.</p> : null}
      {draft ? (
        <p className={styles.app}>
          <a href={resultHref(cardId, draft)} target="_blank" rel="noopener">
            Open the draft ↗
          </a>
        </p>
      ) : null}
    </section>
  );
}

/** A ready idea's text, in the same grey panel: the entry is where you decide to Start it. */
function TheIdea({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <section className={styles.whatYouGet} aria-label="The idea">
      <h3 className={styles.whatYouGetLabel}>The idea</h3>
      <YourWords text={text} caption={{ who: "You", lane: "ideas" }}>
        {(words) => <p className={styles.ideaText}>{words}</p>}
      </YourWords>
    </section>
  );
}

/** The kinds whose collapsed row has no lane action: the answer, or the card page, comes first. */
const NO_MAIN_ACTION: ReadonlySet<ForYouKind> = new Set<ForYouKind>(["question", "permission", "stuck", "waiting"]);

/**
 * What the row's one button says for those kinds: "Answer" for a question or a permission, "Reply" for a question you
 * talk over, "See why" for a card that stopped. It opens the entry, where the question, the talk box or the reason is; it
 * isn't a lane action.
 */
export function openLabel(item: ForYouItem): "Answer" | "Reply" | "See why" | null {
  if (item.kind === "question" && isTalking(item.pending)) return "Reply";
  if (item.kind === "question" || item.kind === "permission") return "Answer";
  if (item.kind === "stuck" || item.kind === "waiting") return "See why";
  return null;
}

/**
 * The button an entry shows on its row, collapsed and open alike (docs/specs/2026-12-04-collapsed-entries-on-home.md, The main action):
 * none for a question, a permission, a stuck card or one with nothing running; otherwise the first enabled primary
 * action, or else Try it's enabled Accept, as when a step is owed but can't run now, or Spec's enabled Review & sign
 * off, while Sign off still waits for a review. A greyed action never shows on the row: its reason is in the open entry.
 */
export function mainAction(item: ForYouItem): LaneActionState | null {
  if (NO_MAIN_ACTION.has(item.kind)) return null;
  const primary = item.actions.find((action) => action.primary && action.enabled);
  if (primary) return primary;
  const next = item.card.lane === "tryit" ? "accept" : item.card.lane === "spec" ? "review-signoff" : null;
  return item.actions.find((action) => action.id === next && action.enabled) ?? null;
}

/** What a click inside these doesn't open or close the entry for: they do something of their own. */
const OWN_CLICK = "a, button, input, textarea, select, label";

/**
 * Whether a click on an entry's head opens or closes it: anywhere on it, but not one meant for a link or a button in it,
 * and not the end of a text selection.
 */
export function opensEntry(event: MouseEvent<HTMLDivElement>): boolean {
  if (event.target instanceof Element && event.target.closest(OWN_CLICK)) return false;
  const selection = window.getSelection();
  return !(selection && !selection.isCollapsed && selection.toString() !== "");
}

export function ForYouEntry({
  item,
  nowMs,
  open,
  onOpenChange,
  showProject = true,
}: {
  item: ForYouItem;
  nowMs: number;
  /** The entry shows its body: Home holds which entries are open (useOpenEntries), so they outlive a re-mount. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** On a phone, the card's project shows small on the top line; By project leaves it out, its heading says it. */
  showProject?: boolean;
}) {
  const phone = usePhoneWidth();
  const location = useLocation();
  const navigate = useNavigate();
  // The card page reads this, and takes you back to this Home address, folder and all, after a lane action.
  const fromHere = fromHome(location.pathname + location.search);
  const bodyId = useId();
  // The entry is keyed by card, so it outlives one question: an error counts only for the item it was about.
  const about = item.pending?.id ?? item.kind;
  const [failed, setFailed] = useState<{ about: string; message: string } | null>(null);
  const error = failed?.about === about ? failed.message : null;
  const setError = (message: string) => setFailed({ about, message });
  const { reload } = useForYou();
  const [busy, setBusy] = useState(false);
  // The same, read before the next render: two quick presses are one.
  const running = useRef(false);
  // Land on main's confirm row, or Try it's Accept & land on main, which asks in the same one.
  const [confirming, setConfirming] = useState<"land" | "accept-land" | null>(null);
  // An action whose session says to wait asks first, in the same row the card page draws.
  const [asking, setAsking] = useState<LaneActionState | null>(null);
  // The confirm row or Land on main panel was opened from the row's button: it takes focus, so a second Enter presses
  // nothing.
  const [fromRow, setFromRow] = useState(false);
  const dropAsking = useCallback(() => setAsking(null), []);
  const actions = item.actions;
  const asked = useStillAsking(actions, asking, dropAsking);

  // The card moved on: Land on main's confirm row goes with the action it asks about.
  const canLand = confirming === null || actions.some((action) => action.id === confirming);
  useEffect(() => {
    if (!canLand) setConfirming(null);
  }, [canLand]);

  // Closing the entry cancels its confirm row or Land on main panel, as Cancel does: both listen for Escape on window.
  useEffect(() => {
    if (open) return;
    setAsking(null);
    setConfirming(null);
  }, [open]);

  async function press(action: LaneActionState, confirmed = false, row = false) {
    if (running.current) return;
    if (action.id === "land" || action.id === "accept-land") {
      setFromRow(row);
      setConfirming(action.id);
      onOpenChange(true);
      return;
    }
    if (action.confirm && !confirmed) {
      setFromRow(row);
      setAsking(action);
      onOpenChange(true);
      return;
    }
    setAsking(null);
    running.current = true;
    setBusy(true);
    try {
      // Start has no lane-action call of its own: it's the idea's move to Refine, as on the Ideas page.
      if (action.id === "start") await api.moveCard(item.card.id, { lane: "refine" });
      else await LANE_ACTION_CALLS[action.id as LaneActionCall](item.card.id);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action.label.toLowerCase()}.`);
      // The error line is in the body: a failed press from the row opens the entry to show it.
      onOpenChange(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const toggle = useRef<HTMLButtonElement>(null);
  const cardPath = `/cards/${item.card.id}`;
  const answered = item.kind === "question" || item.kind === "permission";
  // Every entry waits for you, and a stopped card's entry says so with its own state, as its tile shows it.
  const state = item.card.state === "stopped" ? "stopped" : "needs-you";
  const main = mainAction(item);
  const leavesOut = item.card.lane === "refine" ? leavesOutLine(routeSkip(item.card.route)) : null;
  // The row keeps its main action when the entry opens, so the button never moves; the body's row has the others.
  const others = actions.filter((action) => action !== main);
  // Its own question is open in the body: the button waits for that answer.
  const asks = main !== null && (confirming !== null ? confirming === main.id : asked?.id === main.id);
  // On a phone the main action comes after what the entry wants, so an open entry keeps that line, in full, and the
  // button stays under it.
  const lineInHead = !open || (phone && main !== null);
  // The project's mark by its name on an entry: when Card state ticks Project mark (global.css, data-card-mark).
  // Home's project headings always carry it.
  const projectMark = (
    <span className={styles.projectMark} data-card-mark="project">
      <ProjectMark size="sm" color={item.projectColor} icon={item.projectIcon} />
    </span>
  );
  // Spec's Pause before the planner, wherever Sign off is offered: right after it, or on a phone a row of its own under
  // it (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Where it shows).
  const hasSignoff = actions.some((action) => action.id === "signoff");
  // Only in the opened entry: on the closed row it squeezed the one action.
  const pauseSwitch = hasSignoff && open ? (
    <PauseSwitch
      compact
      cardId={item.card.id}
      on={item.card.pauseBeforePlanner === true}
      developer={routeSkip(item.card.route).includes("plan")}
      className={phone ? styles.pauseRow : styles.pauseInline}
    />
  ) : null;
  // A closed row says in words that its Sign off pauses, so a pause is never a surprise.
  const pauses =
    hasSignoff && !open && item.card.pauseBeforePlanner === true
      ? `Pauses before the ${routeSkip(item.card.route).includes("plan") ? "developer" : "planner"}.`
      : null;
  const openText = open ? null : openLabel(item);
  const reason = greyedReason(actions);
  const line = lineInHead ? (
    <p className={styles.line} title={item.text}>
      {item.text}
    </p>
  ) : null;
  // What the main action goes ahead with: an open entry shows Sign off's pause switch and a closed one says that it's
  // on; and a Refine card's route says what it leaves out, so neither is pressed blind.
  const notes = (
    <>
      {main?.note ? <span className={styles.leavesOut}>{main.note}</span> : null}
      {leavesOut ? <span className={styles.leavesOut}>{leavesOut}</span> : null}
      {pauses ? <span className={styles.leavesOut}>{pauses}</span> : null}
    </>
  );
  // A question or a stopped card has no main action: its button opens the entry.
  const rowButton = openText ? (
    <Button
      compact
      aria-expanded={false}
      aria-controls={bodyId}
      aria-label={`${openText} “${item.card.title}”`}
      onClick={() => {
        onOpenChange(true);
        // The button goes as the entry opens: the keyboard carries on from the entry's own toggle.
        toggle.current?.focus();
      }}
    >
      {openText}
    </Button>
  ) : main ? (
    <>
      <Button
        compact
        // A phone's button stands beside the entry's words: its own words alone, so the longest fits.
        icon={phone ? undefined : `laneActions.${main.id}`}
        disabled={busy || asks}
        onClick={() => void press(main, false, true)}
      >
        {main.label}
      </Button>
      {main.id === "signoff" ? pauseSwitch : null}
    </>
  ) : null;
  const actionsRow = others.length > 0 ? (
    <div className={styles.actions}>
      {others.map((action) => (
        <Fragment key={action.id}>
          <Button
            compact
            icon={`laneActions.${action.id}`}
            disabled={busy || !action.enabled}
            title={action.reason ?? undefined}
            onClick={() => void press(action)}
          >
            {action.label}
          </Button>
          {action.id === "signoff" && !phone ? pauseSwitch : null}
        </Fragment>
      ))}
      {phone && main?.id !== "signoff" ? pauseSwitch : null}
    </div>
  ) : null;
  return (
    <article className={styles.entry} data-kind={item.kind} data-state={state} data-open={open}>
      {/* The entry's one toggle, for keyboards and screen readers: a click on the head does the same. */}
      <button
        ref={toggle}
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={bodyId}
        aria-label={`Details for “${item.card.title}”`}
        title={open ? "Close this entry" : "Open this entry"}
        onClick={() => onOpenChange(!open)}
      />
      {/* What a collapsed entry shows, and the top of an open one. Every card-state mark sits here, so each mix of Card
          state marks draws as before in both states. */}
      <div className={styles.head} onClick={(event) => (opensEntry(event) ? onOpenChange(!open) : undefined)}>
        {phone && showProject ? (
          <span className={styles.project}>
            {projectMark}
            {item.projectName}
          </span>
        ) : null}
        <span className={styles.title}>
          {/* Icon by title (Settings' Card state): the hand before the title; under Lit track too for a ready idea,
              which has no track to light. */}
          <span className={styles.stateIcon} data-card-mark="icon" data-untracked={item.card.lane === "ideas" || undefined}>
            <Icon name={STATE_ICON[state]!} size="md" />
          </span>
          {/* On a phone the project sits on the top line, or in By project's heading, so the title goes alone. */}
          {phone ? null : (
            <>
              {projectMark}
              {item.projectName} ·{" "}
            </>
          )}
          <Link to={cardPath} state={fromHere} className={styles.titleLink} title={item.card.title}>
            {item.card.title}
          </Link>
        </span>
        <span className={styles.ago}>{ago(item.since, nowMs)}</span>
        {/* Where the card is, what it wants there, and one line of it: the coupon track, its own stub lit, then the lane
            and the kind, then the line, cut: the open entry's body says it in full. An idea that's ready has no track:
            it hasn't started, and the tag says "Ideas · ready". With Pill ticked in Card state, the tag is drawn as the
            entry's pill. */}
        <div className={styles.where}>
          {item.card.lane !== "ideas" ? (
            <LaneSteps current={item.card.lane} compact slim={phone} state={state} skipped={item.card.skipped ?? []} />
          ) : null}
          <Badge tone={state} className={styles.tag} data-card-mark="tag">
            {tagText(item)}
          </Badge>
          {phone ? null : line}
        </div>
        {/* The desktop's last column: the main action, and its notes under it. On a phone, the foot: what the entry says
            and the notes, then the button at the right end, in the same place on every entry. */}
        {phone ? (
          line || main?.note || leavesOut || pauses || rowButton ? (
            <div className={styles.foot}>
              <div className={styles.says}>
                {line}
                {notes}
              </div>
              {rowButton ? <div className={styles.main}>{rowButton}</div> : null}
            </div>
          ) : null
        ) : rowButton || leavesOut || pauses ? (
          <div className={styles.main}>
            {rowButton}
            {notes}
          </div>
        ) : null}
      </div>
      <div id={bodyId} className={styles.body} hidden={!open}>
        {/* The form asks the question itself, so the line would only repeat it. */}
        {answered && item.pending ? (
          <PendingCard
            item={item.pending}
            onError={setError}
            placement="entry"
            files={{ cardId: item.card.id }}
            commands={{
              hive: hiveCommandsOf(actions, (action) => void press(action, false, true), busy),
              // Only a question you talk over has a box here, and its turn takes no command of Claude Code's.
              claude: null,
              cards: { cardId: item.card.id },
            }}
            // Chat about this closes the question, and the card page opens on the box you write in.
            answer={async (id, body) => {
              await api.answer(id, body);
              if ("talk" in body) void navigate(cardPath, { state: { ...fromHere, talk: true } });
            }}
          />
        ) : (
          lineInHead && open ? null : <p className={styles.text}>{item.text}</p>
        )}
        <AppLine app={item.app} />
        {item.once ? (
          <p className={styles.appLine} data-tone={item.once.alert ? "alert" : undefined}>
            {item.once.line}
          </p>
        ) : null}
        {/* Decided on the lane, so a Mockup card with no stored mockup still says there's none yet. */}
        {item.card.lane === "mockup" ? <MockupLine cardId={item.card.id} mockup={item.mockup} pending={item.pending !== null} /> : null}
        {item.says ? (
          <SpecSays
            retelling={item.says.retelling}
            differences={item.says.differences}
            place="home"
            partClassName={styles.whatYouGet}
            headClassName={styles.whatYouGetLabel}
          />
        ) : null}
        <WhatYouGet value={item.whatYouGet} />
        <TheResult cardId={item.card.id} result={item.result} />
        <TheIdea text={item.idea ?? null} />
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {confirming ? (
          <LandConfirm
            card={item.card}
            mode={confirming}
            takeFocus={fromRow}
            onClose={() => setConfirming(null)}
            onLanded={() => {
              setConfirming(null);
              reload();
            }}
          />
        ) : (
          <>
            {actionsRow}
            {asked ? (
              <ConfirmRow
                action={asked}
                busy={busy}
                takeFocus={fromRow}
                onConfirm={() => void press(asked, true)}
                onCancel={() => setAsking(null)}
              />
            ) : null}
            {/* One reason, the main action's, as the card page shows it */}
            {reason ? <p className={styles.reason}>{reason}</p> : null}
          </>
        )}
      </div>
    </article>
  );
}
