import { Link } from "react-router";
import { LANES, ordinal, type CardSummary, type ProjectColor } from "@hive/shared";
import { cardBadge, queueLabel } from "./cardBadge";
import { FROM_FOR_YOU } from "./fromForYou";
import { limitWaitLine, restartWaitLine } from "./waitWords";
import { WaitText } from "./ActivityLine";
import { Icon } from "./ui/Icon";
import { usePhoneWidth } from "./phone";
import { LaneSteps } from "./LaneSteps";
import { Badge } from "./ui/Badge";
import { ProjectDot } from "./ui/ProjectDot";
import styles from "./MiniTile.module.css";

interface Props {
  card: CardSummary;
  /**
   * Its project's color. On a desktop a mini tile doesn't draw it: the project's color is the 7px dot by its name, in
   * the heading the tile sits under. On a phone it's the dot of the tile's project mark, when the name is given.
   */
  projectColor?: ProjectColor;
  /** On a phone, the project shows small on the tile's first line, when its name is given. */
  projectName?: string;
  /** False in By project, where the heading above says the project. */
  showProject?: boolean;
}

/**
 * A card in progress in For you's In progress column (docs/specs/2026-11-29-cards-in-progress-beside-for-you.md).
 * The whole tile is one link with For you's location state, so the card page goes back to For you after a lane action
 * as it does from an entry. With nothing to press inside it, it's one Tab stop, and Cmd-click opens a new tab.
 */
export function MiniTile({ card, projectColor, projectName, showProject = true }: Props) {
  const phone = usePhoneWidth();
  const laneName = LANES.find((lane) => lane.id === card.lane)?.name ?? card.lane;
  const badge = cardBadge(card);
  const queued = queueLabel(card);
  const waitLine = limitWaitLine(card.waiting) ?? restartWaitLine(card.waiting);
  const waitIcon = card.waiting?.kind === "restart" ? "badges.restart-wait" : "badges.limit-wait";
  // Read as one sentence: "Title, Ship, working, queued 2nd". The strip is aria-hidden.
  const label = [card.title, laneName, badge?.label.toLowerCase(), card.queuePlace == null ? null : `queued ${ordinal(card.queuePlace)}`, waitLine]
    .filter(Boolean)
    .join(", ");

  return (
    <Link
      to={`/cards/${card.id}`}
      state={FROM_FOR_YOU}
      className={styles.tile}
      data-state={badge?.tone}
      aria-label={label}
    >
      {phone && showProject && projectName ? (
        <span className={styles.project}>
          {projectColor ? <ProjectDot color={projectColor} className={styles.dot} /> : null}
          {projectName}
        </span>
      ) : null}
      <span className={styles.title} title={card.title}>
        {card.title}
      </span>
      <span className={styles.meta}>
        <span className={styles.lane}>{laneName}</span>
        <LaneSteps current={card.lane} compact />
        {badge ? (
          <Badge size="sm" tone={badge.tone}>
            {badge.label}
          </Badge>
        ) : null}
      </span>
      {queued ? <span className={styles.queued}>{queued}</span> : null}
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
