import { useId, useState } from "react";
import { Link } from "react-router";
import type { BoardResponse, CardSummary, ProjectSummary } from "@hive/shared";
import { LANES } from "@hive/shared";
import { ago } from "./ago";
import { byLane, cardBadge, droppedCount, inProgress, landedCount, queueLabel, stubStateOf } from "./cardBadge";
import { LaneSteps } from "./LaneSteps";
import { usePhoneWidth, useStackedWidth } from "./phone";
import { TrustWarning } from "./TrustWarning";
import { Icon } from "./ui/Icon";
import { MarkSlot } from "./ui/MarkSlot";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./BoardProject.module.css";

interface Props {
  project: ProjectSummary;
  /** The project's own cards, every lane. */
  cards: CardSummary[];
  /** When each card that waits for you began to wait, by card id: Home's own times. */
  since: ReadonlyMap<string, string>;
  nowMs: number;
  onBoard: (board: BoardResponse) => void;
}

/** A row on the Board: a card on its way, and an idea that needs you since the cards it waited for are on main. */
const hasRow = (card: CardSummary) => inProgress(card) || (card.lane === "ideas" && cardBadge(card) !== null);

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "12 min" of "12 min ago": the line has no room for more. */
const waited = (since: string | undefined, nowMs: number) => (since ? ago(since, nowMs).replace(/ ago$/, "") : null);

/**
 * One project on the Board (docs/changelog/2026-12-25-board-as-an-overview.md): its name, which opens the project's page, and what it holds, then a line
 * for each card on its way, the furthest first: its title, its journey through the lanes and its state in words. The
 * line is one link to the card, and nothing on it acts: Home is where you act. The landed cards open as a list.
 */
export function BoardProject({ project, cards, since, nowMs, onBoard }: Props) {
  const phone = usePhoneWidth();
  const stackedWidth = useStackedWidth();
  // Under 60rem ten lane names don't fit over the tracks: each line says its lane, with its track under the title.
  const stacked = phone || stackedWidth;
  const id = useId();
  const [showLanded, setShowLanded] = useState(false);
  const rows = byLane(cards.filter(hasRow)).reverse();
  const ideas = cards.filter((card) => card.lane === "ideas").length;
  const going = cards.filter(inProgress).length;
  const done = cards.filter((card) => card.lane === "done").sort((a, b) => (b.landedAt ?? "").localeCompare(a.landedAt ?? ""));
  const landed = landedCount(cards);
  const dropped = droppedCount(cards);

  return (
    <section className={styles.project} aria-labelledby={`${id}-name`}>
      <div className={styles.head}>
        <h2 id={`${id}-name`} className={styles.name} title={project.path}>
          <Link to={`/projects/${project.id}`} className={styles.open}>
            <MarkSlot size="lg">
              <ProjectMark color={project.color} icon={project.icon} />
            </MarkSlot>
            <span>{project.name}</span>
          </Link>
        </h2>
        <p className={styles.counts}>
          {ideas > 0 ? (
            <Link to={`/projects/${project.id}/ideas`} className={styles.count}>
              {count(ideas, "idea", "ideas")}
            </Link>
          ) : null}
          <span>{going === 0 ? "Nothing in progress" : `${going} in progress`}</span>
          {done.length > 0 ? (
            <button
              type="button"
              className={styles.count}
              aria-expanded={showLanded}
              aria-controls={`${id}-landed`}
              onClick={() => setShowLanded((shown) => !shown)}
            >
              {[landed > 0 ? `${landed} landed` : null, dropped > 0 ? `${dropped} dropped` : null].filter(Boolean).join(", ")}
              <Icon name="controls.fold" size="sm" className={styles.chevron} />
            </button>
          ) : null}
        </p>
      </div>
      <TrustWarning project={project} onBoard={onBoard} />
      {rows.length > 0 ? (
        <ul className={styles.rows}>
          {rows.map((card) => {
            const badge = cardBadge(card);
            const lane = LANES.find((l) => l.id === card.lane)?.name ?? card.lane;
            const waits = badge?.tone === "needs-you" || badge?.tone === "stopped";
            const queued = queueLabel(card);
            const time = waits ? waited(since.get(card.id), nowMs) : null;
            const words = queued ?? [badge?.label, time].filter(Boolean).join(" · ");
            return (
              <li key={card.id}>
                <Link
                  to={`/cards/${card.id}`}
                  className={styles.row}
                  data-state={badge?.tone}
                  // The track is drawn for the eye: the lane is said in the name.
                  aria-label={`${card.title}, ${lane}, ${words}`}
                >
                  <span className={styles.title} title={card.title}>
                    {card.title}
                  </span>
                  <span className={styles.track}>
                    <LaneSteps current={card.lane} compact slim={stacked} line={!stacked} state={stubStateOf(card)} hint={queued} skipped={card.skipped ?? []} />
                  </span>
                  <span className={styles.state}>
                    {stacked ? `${lane} · ${queued ?? badge?.label}` : words}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      <ul id={`${id}-landed`} className={styles.rows} hidden={!showLanded} aria-label={`${project.name}, landed`}>
        {done.map((card) => (
          <li key={card.id}>
            <Link to={`/cards/${card.id}`} className={styles.row} data-landed>
              <span className={styles.title} title={card.title}>
                {card.title}
              </span>
              <span className={styles.state}>
                {[card.dropped ? "Dropped" : "Landed", card.landedAt ? ago(card.landedAt, nowMs) : null].filter(Boolean).join(" · ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
