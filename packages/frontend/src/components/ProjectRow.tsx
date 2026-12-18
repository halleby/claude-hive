import { useEffect, useId, useState, type DragEvent } from "react";
import { LANES, deletedWith, type BoardResponse, type CardSummary, type Lane, type ProjectChatSummary, type ProjectSummary } from "@hive/shared";
import { AddIdea } from "./AddIdea";
import { CardTile } from "./CardTile";
import { isQuiet, splitIdeas } from "./boardPlacement";
import { droppedCount, landedCount } from "./cardBadge";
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
  /**
   * Every card and every project of the board, hidden ones too: Delete asks `deletedWith` of them, so an idea of another
   * project, or of a project the filter hides, is named too. Left out, the row's own cards and project stand in.
   */
  allCards?: CardSummary[];
  allProjects?: ProjectSummary[];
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
 * under the row. Ideas shows two, with "+N" for the rest (see splitIdeas).
 *
 * A quiet project (nothing in progress, no idea that needs you) is one line: its mark, name and Chat, a toggle "2 ideas"
 * in Ideas, and its landed count as Compact draws it. The toggle opens the full row, and closes it again. What is open
 * is kept for the visit only.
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
  allCards,
  allProjects,
}: Props) {
  const [landedOpen, setLandedOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const stripId = useId();
  const ideasId = useId();
  const landed = cards.filter((card) => card.lane === "done");
  // Dropped cards are in Done and in its list, but they landed nothing: the counts leave them out.
  const landedNumber = landedCount(cards);
  const droppedNumber = droppedCount(cards);
  const droppedNote = droppedNumber > 0 ? `, ${droppedNumber} dropped` : "";
  const ideas = cards.filter((card) => card.lane === "ideas");
  const quiet = isQuiet(cards);
  // With no idea left there is no toggle to close the row with, so it is one line again.
  const oneLine = quiet && !(opened && ideas.length > 0);
  const [ideasOpen, setIdeasOpen] = useState(false);
  const { shown: shownIdeas, hidden: hiddenIdeas } = splitIdeas(ideas);
  const [newest, ...older] = newestLanded(cards);
  // A one-line row counts its landed cards as Compact does, whatever the density.
  const countDone = compact || oneLine;
  // Compact's landed cards open in a strip under the row: its lanes always fit the window. The full layout's open in the
  // Done cell, under "+N", since its board scrolls sideways and a strip from the row's start would open out of view.
  const showStrip = countDone && landedOpen && landed.length > 0;
  // A list never opens by itself: a switch of layout closes it, and so does having nothing left to list, so the next
  // landing doesn't bring it back open.
  const listed = countDone ? landed.length : older.length;
  useEffect(() => setLandedOpen(false), [countDone]);
  useEffect(() => {
    if (ideas.length === 0) setOpened(false);
  }, [ideas.length]);
  useEffect(() => {
    if (hiddenIdeas === 0) setIdeasOpen(false);
  }, [hiddenIdeas]);
  useEffect(() => {
    if (listed === 0) setLandedOpen(false);
  }, [listed]);
  const everyCard = allCards ?? cards;
  const everyProject = allProjects ?? [project];
  const tile = (card: CardSummary) => (
    <CardTile
      key={card.id}
      card={card}
      compact={compact}
      onOpen={onOpen}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDeleted={onDeleted}
      onStart={onStart}
      deletedWith={deletedWith(card.id, everyCard, everyProject)}
    />
  );
  const canDropOn = (lane: Lane) => lane === "refine" && dragging !== null && dragging.projectId === project.id;

  return (
    <div
      className={styles.row}
      data-compact={compact || undefined}
      data-quiet={oneLine || undefined}
      data-landed-open={showStrip || undefined}
    >
      <div className={styles.project}>
        <ProjectHeading project={project} onBoard={onBoard} compact={compact} quiet={oneLine} chats={chats} onChat={onChat} />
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
            {countDone && lane.id === "done" ? (
              landed.length > 0 ? (
                <Button
                  size="sm"
                  className={styles.landedToggle}
                  aria-label={`${landedNumber} landed${droppedNote}`}
                  aria-expanded={landedOpen}
                  aria-controls={stripId}
                  onClick={() => setLandedOpen((open) => !open)}
                >
                  <span className={styles.landedCount}>{landedNumber}</span> landed{droppedNote}
                </Button>
              ) : null
            ) : lane.id === "done" ? (
              newest ? (
                <>
                  <CardTile card={newest} onOpen={onOpen} onDeleted={onDeleted} deletedWith={deletedWith(newest.id, everyCard, everyProject)} />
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
                        <CardTile key={card.id} card={card} onOpen={onOpen} onDeleted={onDeleted} deletedWith={deletedWith(card.id, everyCard, everyProject)} />
                      ))}
                    </div>
                  ) : null}
                </>
              ) : null
            ) : lane.id === "ideas" ? (
              <>
                {/* A quiet project's ideas are one toggle. Opened, the toggle stays first, to close the row again. */}
                {quiet && ideas.length > 0 ? (
                  <Button
                    size="sm"
                    className={styles.ideasToggle}
                    aria-expanded={opened}
                    aria-controls={opened ? ideasId : undefined}
                    onClick={() => setOpened((open) => !open)}
                  >
                    {ideas.length} {ideas.length === 1 ? "idea" : "ideas"}
                  </Button>
                ) : null}
                {oneLine || ideas.length === 0 ? null : (
                  <div id={ideasId} className={styles.ideas}>
                    {(ideasOpen ? ideas : shownIdeas).map((card) => tile(card))}
                  </div>
                )}
                {!oneLine && hiddenIdeas > 0 ? (
                  <Button
                    size="sm"
                    className={styles.landedToggle}
                    aria-label={`${hiddenIdeas} more ${hiddenIdeas === 1 ? "idea" : "ideas"}`}
                    title={ideasOpen ? "Hide the other ideas" : "Show the other ideas"}
                    aria-expanded={ideasOpen}
                    aria-controls={ideasId}
                    onClick={() => setIdeasOpen((open) => !open)}
                  >
                    <span className={styles.landedCount}>+{hiddenIdeas}</span>
                  </Button>
                ) : null}
                {oneLine && ideas.length > 0 ? null : <AddIdea project={project} />}
              </>
            ) : (
              laneCards.map((card) => tile(card))
            )}
          </div>
        );
      })}
      {showStrip ? (
        <div id={stripId} role="group" aria-label={`${project.name}, landed`} className={styles.landed}>
          {landed.map((card) => (
            <CardTile key={card.id} card={card} compact onOpen={onOpen} onDeleted={onDeleted} deletedWith={deletedWith(card.id, everyCard, everyProject)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
