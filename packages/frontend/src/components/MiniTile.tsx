import { Link, useLocation } from "react-router";
import { LANES, ordinal, type CardSummary, type ProjectSummary } from "@hive/shared";
import { cardBadge, queueLabel, STATE_ICON, stubStateOf } from "./cardBadge";
import { fromHome } from "./fromForYou";
import { limitWaitLine, pausedDay, pausedTime, restartWaitLine } from "./waitWords";
import { WaitText } from "./ActivityLine";
import { PausedSince } from "./PausedSince";
import { Icon } from "./ui/Icon";
import { usePhoneWidth } from "./phone";
import { LaneSteps } from "./LaneSteps";
import { Badge } from "./ui/Badge";
import { PhoneHeld } from "./PhoneHeld";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./MiniTile.module.css";

interface Props {
  card: CardSummary;
  /**
   * Its project's colour and icon. On a desktop a mini tile doesn't draw them: the project's mark is by its name, in
   * the heading the tile sits under. On a phone the small mark goes before the tile's project name, when it's given.
   */
  mark?: Pick<ProjectSummary, "color" | "icon">;
  /** On a phone, the project shows small on the tile's first line, when its name is given. */
  projectName?: string;
  /** False in By project, where the heading above says the project. */
  showProject?: boolean;
  /**
   * The phone's By project: a flat row of two lines in the project's panel, the title on one, then the lane, its state
   * in words and a short track (docs/changelog/2026-12-25-phone-projects-in-one-panel.md).
   */
  row?: boolean;
}

/**
 * A card in progress in For you's In progress column (docs/specs/2026-11-29-cards-in-progress-beside-for-you.md).
 * The whole tile is one link with For you's location state, so the card page goes back to For you after a lane action
 * as it does from an entry. With nothing to press inside it, it's one Tab stop, and Cmd-click opens a new tab. Its
 * title, then its lane and the coupon track as a slim bar at every width
 * (docs/changelog/2026-12-15-slim-bar-in-homes-in-progress-column.md). The bar has no icons: its own segment is the
 * lamp when the card needs you while Card state ticks Lit track, the default, and on the desktop the lane's line says
 * the state in words, "Build · Working", unless Pill is ticked. The other ticked marks draw their own (global.css,
 * data-card-mark).
 */
export function MiniTile({ card, mark, projectName, showProject = true, row = false }: Props) {
  const phone = usePhoneWidth();
  const location = useLocation();
  const laneName = LANES.find((lane) => lane.id === card.lane)?.name ?? card.lane;
  const badge = cardBadge(card);
  const stateIcon = badge ? STATE_ICON[badge.tone] : undefined;
  const queued = queueLabel(card);
  const waitLine = limitWaitLine(card.waiting) ?? restartWaitLine(card.waiting);
  const waitIcon = card.waiting?.kind === "restart" ? "badges.restart-wait" : "badges.limit-wait";
  // Read as one sentence: "Title, Ship, working, queued 2nd". The strip is aria-hidden.
  const label = [card.title, laneName, badge?.label.toLowerCase(), card.paused ? `since ${pausedTime(card.paused.since)}` : null, card.queuePlace == null ? null : `queued ${ordinal(card.queuePlace)}`, waitLine, card.holdsPhone ? "holds the phone" : null]
    .filter(Boolean)
    .join(", ");

  return (
    <Link
      to={`/cards/${card.id}`}
      state={fromHome(location.pathname + location.search)}
      className={styles.tile}
      data-state={badge?.tone}
      data-row={row || undefined}
      aria-label={label}
    >
      {phone && showProject && projectName ? (
        <span className={styles.project}>
          {/* The project's mark on a card: when Card state ticks Project mark. Its name always shows. */}
          {mark ? (
            <span className={styles.projectMark} data-card-mark="project">
              <ProjectMark size="sm" color={mark.color} icon={mark.icon} />
            </span>
          ) : null}
          {projectName}
        </span>
      ) : null}
      <span className={styles.head}>
        {stateIcon ? (
          <span className={styles.stateIcon} data-card-mark="icon">
            <Icon name={stateIcon} size="md" />
          </span>
        ) : null}
        <span className={styles.title} title={card.title}>
          {card.title}
        </span>
        {card.holdsPhone ? <PhoneHeld className={styles.phoneHeld} /> : null}
      </span>
      <span className={styles.meta}>
        <span className={styles.lane}>
          {laneName}
          {/* The state's word, since the slim bar has no icons: "Build · Working". The dot is the span's own text, so
              Pill ticked hides both. A phone keeps the lane alone, since its headings say the state, but in By project. */}
          {row && card.paused ? (
            ` · Paused since ${pausedDay(card.paused.since)}`
          ) : (!phone || row) && badge ? <span className={styles.state}>{` · ${badge.label}`}</span> : null}
        </span>
        <LaneSteps current={card.lane} compact slim state={stubStateOf(card)} hint={queued} skipped={card.skipped ?? []} />
      </span>
      {/* On its own line, so it never shortens the track: shown when Card state ticks Pill, and taking no room
          otherwise (global.css, data-card-mark). */}
      {badge ? (
        <Badge size="sm" tone={badge.tone} data-card-mark="pill" className={styles.pill}>
          {badge.label}
        </Badge>
      ) : null}
      {queued ? <span className={styles.queued}>{queued}</span> : null}
      {card.paused && !row ? <PausedSince since={card.paused.since} /> : null}
      {waitLine ? (
        <span className={styles.waiting}>
          <Icon name={waitIcon} size="sm" className={styles.waitingIcon} />
          <span>
            <WaitText text={waitLine} />
          </span>
        </span>
      ) : null}
    </Link>
  );
}
