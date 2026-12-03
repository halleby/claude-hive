import { useCallback, useState } from "react";
import { Link } from "react-router";
import {
  LANES, leavesOutLine, routeSkip, type ForYouApp, type ForYouItem, type ForYouKind, type ForYouWhatYouGet, type LaneActionState,
} from "@hive/shared";
import { api } from "../api/client";
import { ago } from "./ago";
import { Badge } from "./ui/Badge";
import { Button, ButtonLink } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { ProjectDot } from "./ui/ProjectDot";
import { LaneSteps } from "./LaneSteps";
import { STATE_ICON } from "./cardBadge";
import { useForYou } from "./forYou";
import { FROM_FOR_YOU } from "./fromForYou";
import { LANE_ACTION_CALLS, useStillAsking, type LaneActionCall } from "./laneActions";
import { ConfirmRow } from "./ConfirmRow";
import { LandConfirm } from "./LandConfirm";
import { usePhoneWidth } from "./phone";
import { useRemote } from "./remote";
import { OPEN_MOCKUP, openMockupHref } from "./mockupLink";
import { PendingCard } from "./PendingCard";
import { Markdown } from "./ui/Markdown";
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
};

export function tagText(item: ForYouItem): string {
  const lane = LANES.find((l) => l.id === item.card.lane)?.name ?? item.card.lane;
  const label = KIND_LABEL[item.kind];
  return label ? `${lane} · ${label}` : lane;
}

function linkLabel(item: ForYouItem): string {
  const { kind } = item;
  // A ready idea has no chat: the link opens its card.
  if (item.card.lane === "ideas") return "Open the card";
  if (kind === "your-turn" || kind === "ready" || kind === "sign-off" || kind === "review-again") return "Open the chat";
  return "Open the card";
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
function MockupLine({ cardId, mockup }: { cardId: string; mockup: ForYouItem["mockup"] }) {
  const href = openMockupHref(cardId, mockup);
  if (!href) return <p className={styles.appLine}>No mockup yet</p>;
  return (
    <p className={styles.app}>
      <a href={href} target="_blank" rel="noopener">
        {OPEN_MOCKUP}
      </a>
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

/** A ready idea's text, in the same grey panel: the entry is where you decide to Start it. */
function TheIdea({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <section className={styles.whatYouGet} aria-label="The idea">
      <h3 className={styles.whatYouGetLabel}>The idea</h3>
      <p className={styles.ideaText}>{text}</p>
    </section>
  );
}

export function ForYouEntry({
  item,
  nowMs,
  showProject = true,
}: {
  item: ForYouItem;
  nowMs: number;
  /** On a phone, the card's project shows small on the top line; By project leaves it out, its heading says it. */
  showProject?: boolean;
}) {
  const phone = usePhoneWidth();
  // The entry is keyed by card, so it outlives one question: an error counts only for the item it was about.
  const about = item.pending?.id ?? item.kind;
  const [failed, setFailed] = useState<{ about: string; message: string } | null>(null);
  const error = failed?.about === about ? failed.message : null;
  const setError = (message: string) => setFailed({ about, message });
  const { reload } = useForYou();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // An action whose session says to wait asks first, in the same row the card page draws.
  const [asking, setAsking] = useState<LaneActionState | null>(null);
  const dropAsking = useCallback(() => setAsking(null), []);
  const actions = item.actions;
  const asked = useStillAsking(actions, asking, dropAsking);

  async function press(action: LaneActionState, confirmed = false) {
    if (action.id === "land") {
      setConfirming(true);
      return;
    }
    if (action.confirm && !confirmed) {
      setAsking(action);
      return;
    }
    setAsking(null);
    setBusy(true);
    try {
      // Start has no lane-action call of its own: it's the idea's move to Refine, as on the Ideas page.
      if (action.id === "start") await api.moveCard(item.card.id, { lane: "refine" });
      else await LANE_ACTION_CALLS[action.id as LaneActionCall](item.card.id);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action.label.toLowerCase()}.`);
    } finally {
      setBusy(false);
    }
  }

  const cardPath = `/cards/${item.card.id}`;
  const answered = item.kind === "question" || item.kind === "permission";
  // Every entry waits for you, a stuck card too: until a stopped state exists it is needs-you, as its tile shows it.
  const state = "needs-you";
  // The project's dot by its name on an entry: Pill, rail and dot only (global.css, data-card-mark). Home's project
  // headings always carry it.
  const dot = (
    <span className={styles.dotMark} data-card-mark="dot">
      <ProjectDot color={item.projectColor} className={styles.dot} />
    </span>
  );
  return (
    <article className={styles.entry} data-kind={item.kind} data-state={state}>
      <div className={styles.top}>
        {phone && showProject ? (
          <span className={styles.project}>
            {dot}
            {item.projectName}
          </span>
        ) : null}
        <span className={styles.title}>
          {/* Icon by title, and Rail and icon (Settings' Card state): the hand before the title; under the coupon track
              too for a ready idea, which has no track to light. */}
          <span className={styles.stateIcon} data-card-mark="icon" data-untracked={item.card.lane === "ideas" || undefined}>
            <Icon name={STATE_ICON[state]!} size="md" />
          </span>
          {/* On a phone the project sits on the top line, or in By project's heading, so the title goes alone. */}
          {phone ? null : (
            <>
              {dot}
              {item.projectName} ·{" "}
            </>
          )}
          {/* The card page reads the state, and takes you back here after a lane action. */}
          <Link to={cardPath} state={FROM_FOR_YOU} className={styles.titleLink} title={item.card.title}>
            {item.card.title}
          </Link>
        </span>
        <span className={styles.ago}>{ago(item.since, nowMs)}</span>
      </div>
      {/* Where the card is, and what it wants there: the coupon track, its own stub lit, beside the lane and the kind.
          An idea that's ready has no track: it hasn't started, and the tag says "Ideas · ready". Outlined pill and
          Pill, rail and dot draw the tag as the entry's pill instead. */}
      <div className={styles.where}>
        {item.card.lane !== "ideas" ? (
          <LaneSteps current={item.card.lane} compact state={state} skipped={item.card.skipped ?? []} />
        ) : null}
        <Badge tone={state} className={styles.tag} data-card-mark="tag">
          {tagText(item)}
        </Badge>
      </div>
      {/* The form asks the question itself, so the line would only repeat it. */}
      {answered && item.pending ? (
        <PendingCard item={item.pending} onError={setError} placement="entry" />
      ) : (
        <p className={styles.text}>{item.text}</p>
      )}
      <AppLine app={item.app} />
      {item.once ? (
        <p className={styles.appLine} data-tone={item.once.alert ? "alert" : undefined}>
          {item.once.line}
        </p>
      ) : null}
      {/* Decided on the lane, so a Mockup card with no stored mockup still says there's none yet. */}
      {item.card.lane === "mockup" ? <MockupLine cardId={item.card.id} mockup={item.mockup} /> : null}
      {item.card.lane === "refine" && leavesOutLine(routeSkip(item.card.route)) ? (
        <p className={styles.appLine}>{leavesOutLine(routeSkip(item.card.route))}</p>
      ) : null}
      <WhatYouGet value={item.whatYouGet} />
      <TheIdea text={item.idea ?? null} />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {confirming ? (
        <LandConfirm
          card={item.card}
          onClose={() => setConfirming(false)}
          onLanded={() => {
            setConfirming(false);
            reload();
          }}
        />
      ) : (
        <>
          <div className={styles.actions}>
            {actions.map((action) => (
              <Button
                key={action.id}
                compact
                icon={`laneActions.${action.id}`}
                variant={action.primary ? "primary" : "secondary"}
                disabled={busy || !action.enabled}
                title={action.reason ?? undefined}
                onClick={() => void press(action)}
              >
                {action.label}
              </Button>
            ))}
            <ButtonLink
              to={cardPath}
              // The card page reads this, and takes you back here after a lane action.
              state={FROM_FOR_YOU}
              compact
              variant={answered || actions.length > 0 ? "secondary" : "primary"}
            >
              {linkLabel(item)}
            </ButtonLink>
          </div>
          {asked ? (
            <ConfirmRow action={asked} busy={busy} onConfirm={() => void press(asked, true)} onCancel={() => setAsking(null)} />
          ) : null}
          {actions
            .filter((action) => !action.enabled && action.reason)
            .map((action) => (
              <p key={action.id} className={styles.reason}>
                {action.label}: {action.reason}
              </p>
            ))}
        </>
      )}
    </article>
  );
}
