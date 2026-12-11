import { Link, useLocation } from "react-router";
import { LANES, ordinal, type CardSummary, type ProjectSummary } from "@hive/shared";
import { cardBadge, queueLabel, STATE_ICON, stubStateOf } from "./cardBadge";
import { fromHome } from "./fromForYou";
import { limitWaitLine, pausedTime, restartWaitLine } from "./waitWords";
import { WaitText } from "./ActivityLine";
import { PausedSince } from "./PausedSince";
import { Icon } from "./ui/Icon";
import { usePhoneWidth } from "./phone";
import { LaneSteps } from "./LaneSteps";
import { Badge } from "./ui/Badge";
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
}

/**
 * A card in progress in For you's In progress column (docs/specs/2026-11-29-cards-in-progress-beside-for-you.md).
 * The whole tile is one link with For you's location state, so the card page goes back to For you after a lane action
 * as it does from an entry. With nothing to press inside it, it's one Tab stop, and Cmd-click opens a new tab. Its
 * title, then its lane and the coupon track in miniature, whose own stub carries the state while Card state ticks
 * Lit track, the default; the other ticked marks draw their own (global.css, data-card-mark).
 */
export function MiniTile({ card, mark, projectName, showProject = true }: Props) {
  const phone = usePhoneWidth();
  const location = useLocation();
  const laneName = LANES.find((lane) => lane.id === card.lane)?.name ?? card.lane;
  const badge = cardBadge(card);
  const stateIcon = badge ? STATE_ICON[badge.tone] : undefined;
  const queued = queueLabel(card);
  const waitLine = limitWaitLine(card.waiting) ?? restartWaitLine(card.waiting);
  const waitIcon = card.waiting?.kind === "restart" ? "badges.restart-wait" : "badges.limit-wait";
  // Read as one sentence: "Title, Ship, working, queued 2nd". The strip is aria-hidden.
  const label = [card.title, laneName, badge?.label.toLowerCase(), card.paused ? `since ${pausedTime(card.paused.since)}` : null, card.queuePlace == null ? null : `queued ${ordinal(card.queuePlace)}`, waitLine]
    .filter(Boolean)
    .join(", ");

  return (
    <Link
      to={`/cards/${card.id}`}
      state={fromHome(location.pathname + location.search)}
      className={styles.tile}
      data-state={badge?.tone}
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
      </span>
      <span className={styles.meta}>
        <span className={styles.lane}>{laneName}</span>
        <LaneSteps current={card.lane} compact slim={phone} state={stubStateOf(card)} hint={queued} skipped={card.skipped ?? []} />
      </span>
      {/* On its own line, so it never shortens the track: shown when Card state ticks Pill, and taking no room
          otherwise (global.css, data-card-mark). */}
      {badge ? (
        <Badge size="sm" tone={badge.tone} data-card-mark="pill" className={styles.pill}>
          {badge.label}
        </Badge>
      ) : null}
      {queued ? <span className={styles.queued}>{queued}</span> : null}
      {card.paused ? <PausedSince since={card.paused.since} /> : null}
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
