import { useState } from "react";
import { deletedWith, type BoardResponse, type CardSummary, type ProjectChatSummary, type ProjectSummary } from "@hive/shared";
import { AddIdea } from "./AddIdea";
import { CardTile } from "./CardTile";
import { byLane, droppedCount, inProgress, landedCount } from "./cardBadge";
import { ProjectHeading } from "./ProjectHeading";
import { Button } from "./ui/Button";
import styles from "./ProjectPanel.module.css";

interface Props {
  project: ProjectSummary;
  cards: CardSummary[];
  onOpen: (card: CardSummary) => void;
  /** Start an idea: the move to Refine. There's no Refine column to drop it on here. */
  onStart: (card: CardSummary) => Promise<void>;
  /** A card was deleted from its tile. */
  onDeleted?: (card: CardSummary) => void;
  onBoard: (board: BoardResponse) => void;
  /** The project's chats, for its heading's Chat button. */
  chats?: ProjectChatSummary[];
  /** Open a path: the Chat button's page. */
  onChat?: (path: string) => void;
  /**
   * Every card and every project of the board, hidden ones too, for Delete's question (`deletedWith`). Left out, the
   * panel's own cards and project stand in.
   */
  allCards?: CardSummary[];
  allProjects?: ProjectSummary[];
}

/**
 * One project on the Board By project (docs/specs/2026-11-27-board-by-project.md): the cards in progress in lane order,
 * never by state, so a card moves only when it changes lane; then the ideas, with Add an idea after them; then the landed
 * cards, folded. Tiles stand two across, and an odd last one takes the whole row.
 */
export function ProjectPanel({ project, cards, onOpen, onStart, onDeleted, onBoard, chats, onChat, allCards, allProjects }: Props) {
  const everyCard = allCards ?? cards;
  const everyProject = allProjects ?? [project];
  const [landedOpen, setLandedOpen] = useState(false);
  // Array.prototype.sort is stable, so cards in one lane keep the board's order: oldest first.
  const going = byLane(cards.filter(inProgress));
  const ideas = cards.filter((card) => card.lane === "ideas");
  // Done holds Dropped cards too: they show in the list, and a count of their own follows the landed one.
  const landed = cards.filter((card) => card.lane === "done");
  const dropped = droppedCount(cards);

  return (
    <section className={styles.panel} aria-label={project.name}>
      <ProjectHeading project={project} onBoard={onBoard} chats={chats} onChat={onChat} />

      {going.length > 0 ? (
        <div className={styles.cards}>
          {going.map((card) => (
            <CardTile key={card.id} card={card} showLane onOpen={onOpen} onDeleted={onDeleted} deletedWith={deletedWith(card.id, everyCard, everyProject)} />
          ))}
        </div>
      ) : null}

      <div className={styles.section}>
        <h3 className={styles.sectionName}>Ideas</h3>
        {ideas.length > 0 ? (
          <div className={styles.cards}>
            {ideas.map((card) => (
              <CardTile key={card.id} card={card} onOpen={onOpen} onStart={onStart} onDeleted={onDeleted} deletedWith={deletedWith(card.id, everyCard, everyProject)} />
            ))}
          </div>
        ) : null}
        <AddIdea project={project} />
      </div>

      {landed.length > 0 ? (
        <div className={styles.landed}>
          <Button
            size="sm"
            className={styles.landedToggle}
            aria-expanded={landedOpen}
            onClick={() => setLandedOpen((open) => !open)}
          >
            <span className={styles.landedCount}>{landedCount(cards)}</span> landed
            {dropped > 0 ? `, ${dropped} dropped` : null}
          </Button>
          {landedOpen ? (
            <div className={styles.cards}>
              {landed.map((card) => (
                <CardTile key={card.id} card={card} onOpen={onOpen} onDeleted={onDeleted} deletedWith={deletedWith(card.id, everyCard, everyProject)} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
