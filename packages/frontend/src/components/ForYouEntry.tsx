import { useState } from "react";
import { Link } from "react-router";
import { LANES, type ForYouApp, type ForYouItem, type ForYouKind, type LaneActionState } from "@hive/shared";
import { ago } from "./ago";
import { Badge } from "./ui/Badge";
import { Button, ButtonLink } from "./ui/Button";
import { ProjectDot } from "./ui/ProjectDot";
import { useForYou } from "./forYou";
import { FROM_FOR_YOU } from "./fromForYou";
import { LANE_ACTION_CALLS, type LaneActionCall } from "./laneActions";
import { LandConfirm } from "./LandConfirm";
import { usePhoneWidth } from "./phone";
import { useRemote } from "./remote";
import { OPEN_MOCKUP, openMockupHref } from "./mockupLink";
import { PendingCard } from "./PendingCard";
import styles from "./ForYouEntry.module.css";

const KIND_LABEL: Partial<Record<ForYouKind, string>> = {
  question: "question",
  permission: "permission",
  stuck: "stuck",
  "your-turn": "your turn",
  "sign-off": "sign off",
  "review-again": "review again",
  land: "land on main",
};

export function tagText(item: ForYouItem): string {
  const lane = LANES.find((l) => l.id === item.card.lane)?.name ?? item.card.lane;
  const label = KIND_LABEL[item.kind];
  return label ? `${lane} · ${label}` : lane;
}

function linkLabel(kind: ForYouKind): string {
  if (kind === "your-turn" || kind === "sign-off" || kind === "review-again") return "Open the chat";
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
  const actions = item.actions;

  async function press(action: LaneActionState) {
    if (action.id === "land") {
      setConfirming(true);
      return;
    }
    setBusy(true);
    try {
      await LANE_ACTION_CALLS[action.id as LaneActionCall](item.card.id);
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
  return (
    <article className={styles.entry} data-kind={item.kind} data-state={state}>
      <div className={styles.top}>
        <Badge tone={state} className={styles.tag}>
          {tagText(item)}
        </Badge>
        {phone && showProject ? (
          <span className={styles.project}>
            <ProjectDot color={item.projectColor} className={styles.dot} />
            {item.projectName}
          </span>
        ) : null}
        <span className={styles.title}>
          {/* On a phone the project sits on the top line, or in By project's heading, so the title goes alone. */}
          {phone ? null : (
            <>
              <ProjectDot color={item.projectColor} className={styles.dot} />
              {item.projectName} ·{" "}
            </>
          )}
          {/* The card page reads the state, and takes you back here after a lane action. */}
          <Link to={cardPath} state={FROM_FOR_YOU} className={styles.titleLink}>
            {item.card.title}
          </Link>
        </span>
        <span className={styles.ago}>{ago(item.since, nowMs)}</span>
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
              {linkLabel(item.kind)}
            </ButtonLink>
          </div>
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
