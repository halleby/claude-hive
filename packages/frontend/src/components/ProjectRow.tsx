import { useEffect, useId, useState, type DragEvent } from "react";
import { LANES, waitingChain, type BoardResponse, type CardSummary, type Lane, type ProjectChatSummary, type ProjectSummary } from "@hive/shared";
import { AddIdea } from "./AddIdea";
import { CardTile } from "./CardTile";
import { Button } from "./ui/Button";
import { ProjectHeading } from "./ProjectHeading";
import styles from "./ProjectRow.module.css";

interface Props {
  project: ProjectSummary;
  cards: CardSummary[];
  /** The card being dragged, if any. */
  dragging: CardSummary | null;
  onDragStart: (card: CardSummary, event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onDrop: (card: CardSummary, lane: Lane) => void;
  onOpen: (card: CardSummary) => void;
  /** Start an idea: the same move to Refine as dropping it there. */
  onStart: (card: CardSummary) => Promise<void>;
  /** A card was deleted from its tile. */
  onDeleted?: (card: CardSummary) => void;
  onBoard: (board: BoardResponse) => void;
  /** The project's chats, for its heading's Chat button. */
  chats?: ProjectChatSummary[];
  /** Open a path: the Chat button's page. */
  onChat?: (path: string) => void;
  /** Board's Compact By lane: smaller tiles, and Done as a count that opens the landed cards under the row. */
  compact?: boolean;
}

/**
 * The project's landed cards, newest first (docs/changelog/2026-12-06-done-shows-the-latest-landed-card.md): by when each
 * entered Done, then the cards from before that was recorded, newest first in the board's order, which is oldest first.
 */
export function newestLanded(cards: CardSummary[]): CardSummary[] {
  return cards
    .filter((card) => card.lane === "done")
    .reverse()
    .sort((a, b) => (b.landedAt ?? "").localeCompare(a.landedAt ?? ""));
}

/**
 * One project's row on the Board By lane: its heading, then a cell per lane. Done shows only the newest landed card, with
 * "+N" after it for the rest, which opens them in the cell under it; Compact's Done is "N landed", which opens them all
 * under the row.
 */
export function ProjectRow({
  project,
  cards,
  dragging,
  onDragStart,
  onDragEnd,
  onDrop,
  onOpen,
  onStart,
  onBoard,
  onDeleted,
  chats,
  onChat,
  compact = false,
}: Props) {
  const [landedOpen, setLandedOpen] = useState(false);
  const stripId = useId();
  const landed = cards.filter((card) => card.lane === "done");
  const [newest, ...older] = newestLanded(cards);
  // Compact's landed cards open in a strip under the row: its lanes always fit the window. The full layout's open in the
  // Done cell, under "+N", since its board scrolls sideways and a strip from the row's start would open out of view.
  const showStrip = compact && landedOpen && landed.length > 0;
  // A list never opens by itself: a switch of layout closes it, and so does having nothing left to list, so the next
  // landing doesn't bring it back open.
  const listed = compact ? landed.length : older.length;
  useEffect(() => setLandedOpen(false), [compact]);
  useEffect(() => {
    if (listed === 0) setLandedOpen(false);
  }, [listed]);
  const canDropOn = (lane: Lane) => lane === "refine" && dragging !== null && dragging.projectId === project.id;

  return (
    <div className={styles.row} data-compact={compact || undefined} data-landed-open={showStrip || undefined}>
      <div className={styles.project}>
        <ProjectHeading project={project} onBoard={onBoard} compact={compact} chats={chats} onChat={onChat} />
      </div>
      {LANES.map((lane) => {
        const laneCards = cards.filter((card) => card.lane === lane.id);
        return (
          <div
            key={lane.id}
            className={styles.cell}
            data-hands-off={!lane.withYou || undefined}
            data-droppable={canDropOn(lane.id) || undefined}
            aria-label={`${project.name}, ${lane.name}`}
            role="group"
            onDragOver={(event) => {
              if (canDropOn(lane.id)) event.preventDefault();
            }}
            onDrop={(event) => {
              if (!canDropOn(lane.id) || !dragging) return;
              event.preventDefault();
              onDrop(dragging, lane.id);
            }}
          >
            {compact && lane.id === "done" ? (
              landed.length > 0 ? (
                <Button
                  size="sm"
                  className={styles.landedToggle}
                  aria-label={`${landed.length} landed`}
                  aria-expanded={landedOpen}
                  aria-controls={stripId}
                  onClick={() => setLandedOpen((open) => !open)}
                >
                  <span className={styles.landedCount}>{landed.length}</span> landed
                </Button>
              ) : null
            ) : lane.id === "done" ? (
              newest ? (
                <>
                  <CardTile card={newest} onOpen={onOpen} onDeleted={onDeleted} chain={waitingChain(newest.id, cards)} />
                  {older.length > 0 ? (
                    <Button
                      size="sm"
                      className={styles.landedToggle}
                      aria-label={`${older.length} more landed`}
                      title={landedOpen ? "Hide the other landed cards" : "Show the other landed cards"}
                      aria-expanded={landedOpen}
                      aria-controls={stripId}
                      onClick={() => setLandedOpen((open) => !open)}
                    >
                      <span className={styles.landedCount}>+{older.length}</span>
                    </Button>
                  ) : null}
                  {landedOpen && older.length > 0 ? (
                    <div id={stripId} role="group" aria-label={`${project.name}, landed`} className={styles.landedList}>
                      {older.map((card) => (
                        <CardTile key={card.id} card={card} onOpen={onOpen} onDeleted={onDeleted} chain={waitingChain(card.id, cards)} />
                      ))}
                    </div>
                  ) : null}
                </>
              ) : null
            ) : (
              laneCards.map((card) => (
                <CardTile
                  key={card.id}
                  card={card}
                  compact={compact}
                  onOpen={onOpen}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                  onDeleted={onDeleted}
                  onStart={onStart}
                  chain={waitingChain(card.id, cards)}
                />
              ))
            )}
            {lane.id === "ideas" ? <AddIdea project={project} /> : null}
          </div>
        );
      })}
      {showStrip ? (
        <div id={stripId} role="group" aria-label={`${project.name}, landed`} className={styles.landed}>
          {landed.map((card) => (
            <CardTile key={card.id} card={card} compact onOpen={onOpen} onDeleted={onDeleted} chain={waitingChain(card.id, cards)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
