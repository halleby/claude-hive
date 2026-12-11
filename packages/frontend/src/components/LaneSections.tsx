import { LANES, deletedWith, type CardSummary, type ProjectSummary } from "@hive/shared";
import { CardTile } from "./CardTile";
import { newestLanded } from "./ProjectRow";
import { FoldPanel } from "./ui/FoldPanel";
import { Icon } from "./ui/Icon";
import styles from "./LaneSections.module.css";

interface Props {
  /** The projects the Projects filter shows, in their own order. */
  projects: ProjectSummary[];
  /** Their cards. */
  cards: CardSummary[];
  /** Every card and every project, hidden ones too, for what a delete takes with it. */
  allCards: CardSummary[];
  allProjects: ProjectSummary[];
  onOpen: (card: CardSummary) => void;
  onStart: (card: CardSummary) => Promise<void>;
  onDeleted: (card: CardSummary) => void;
}

/**
 * The Board's By lane on a phone: the lanes one under another, each with its cards in project order and each card with
 * its project's name. Ideas and Done hold the most and ask the least, so they start folded; a lane with no card isn't
 * drawn.
 */
export function LaneSections({ projects, cards, allCards, allProjects, onOpen, onStart, onDeleted }: Props) {
  const tiles = (list: CardSummary[]) =>
    list.map((card) => (
      <CardTile
        key={card.id}
        card={card}
        project={projects.find((project) => project.id === card.projectId)}
        onOpen={onOpen}
        onStart={onStart}
        onDeleted={onDeleted}
        deletedWith={deletedWith(card.id, allCards, allProjects)}
      />
    ));

  return (
    <div className={styles.lanes}>
      {LANES.map((lane) => {
        const held =
          lane.id === "done"
            ? newestLanded(cards)
            : projects.flatMap((project) => cards.filter((card) => card.lane === lane.id && card.projectId === project.id));
        if (held.length === 0) return null;
        if (lane.id === "ideas" || lane.id === "done") {
          return (
            <FoldPanel key={lane.id} id={`board:${lane.id}`} title={lane.name} summary={[[held.length]]}>
              <div className={styles.tiles}>{tiles(held)}</div>
            </FoldPanel>
          );
        }
        return (
          <section key={lane.id} className={styles.lane}>
            <h2 className={styles.name}>
              <Icon name={`lanes.${lane.id}`} size="lg" className={styles.icon} />
              {lane.name}{" "}
              <span className={styles.count}>{held.length}</span>
            </h2>
            <div className={styles.tiles}>{tiles(held)}</div>
          </section>
        );
      })}
    </div>
  );
}
