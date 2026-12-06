import { useId } from "react";
import { useCardsInProgress } from "./cardsInProgress";
import { useFoldedProjects } from "./foldedProjects";
import { HomeProjectHeading } from "./HomeProjectHeading";
import { MiniTile } from "./MiniTile";
import { useProjectReorder } from "./useProjectReorder";
import styles from "./InProgressColumn.module.css";

/**
 * Home's In progress column (docs/specs/2026-11-29-cards-in-progress-beside-for-you.md): every project shown, each under
 * a heading with Chat and Ideas (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md), with its cards from
 * Refine through Ship in lane order. It loads its own data, so the board is read only while Home is open, and keeps
 * loading while a narrow window hides it. A heading's grip moves its project, with the pointer or the keys
 * (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Project order): the column folds to its headings while a move is on.
 * A heading's chevron folds its own project to the heading until you unfold it, kept in this browser
 * (docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md).
 */
export function InProgressColumn() {
  const { groups, count, loaded, error, reorder, saveError } = useCardsInProgress();
  const move = useProjectReorder(groups, reorder);
  const folds = useFoldedProjects();
  const id = useId();

  return (
    <aside {...move.columnProps} className={styles.column} aria-labelledby={id}>
      <div className={styles.heading}>
        <h2 id={id} className={styles.title}>
          In progress
        </h2>
        {loaded && !error && count > 0 ? <span className={styles.count}>{count}</span> : null}
      </div>
      {saveError ? (
        <p role="alert" className={styles.saveError}>
          Couldn't save the order: {saveError}. The projects are back where they were.
        </p>
      ) : null}
      {!loaded ? null : error ? (
        <p className={styles.note}>Couldn't load the cards in progress.</p>
      ) : move.groups.length === 0 ? (
        <p className={styles.note}>No cards in progress.</p>
      ) : (
        move.groups.map(({ project, cards, ideas, chats }) => (
          <section
            key={project.id}
            ref={move.sectionRef(project.id)}
            className={styles.project}
            aria-label={project.name}
            data-slot={move.slotId === project.id || undefined}
            data-lifted={move.liftedId === project.id || undefined}
          >
            <HomeProjectHeading
              project={project}
              chats={chats}
              ideas={ideas}
              grip={move.grip(project.id)}
              fold={{
                folded: folds.isFolded(project.id),
                onToggle: () => folds.toggle(project.id),
                controls: `${id}-cards-${project.id}`,
              }}
            />
            {/* What the chevron folds away, the tiles or the line saying there are none, carries the id it controls. */}
            {cards.length === 0 ? (
              <p id={`${id}-cards-${project.id}`} className={styles.none} hidden={folds.isFolded(project.id)}>
                Nothing in progress.
              </p>
            ) : (
              <ul id={`${id}-cards-${project.id}`} className={styles.tiles} hidden={folds.isFolded(project.id)}>
                {cards.map((card) => (
                  <li key={card.id}>
                    <MiniTile card={card} mark={project} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}
      {move.copy ? (
        <div ref={move.copyRef} className={styles.lifted} aria-hidden="true" inert>
          <HomeProjectHeading
            project={move.copy.project}
            chats={move.copy.chats}
            ideas={move.copy.ideas}
            grip={{ lifted: true }}
            fold={{ folded: folds.isFolded(move.copy.project.id), onToggle: () => {} }}
          />
        </div>
      ) : null}
      {move.groups.length > 1 ? (
        <>
          <p id={move.helpId} className={styles.hidden}>
            {move.help}
          </p>
          <p className={styles.hidden} aria-live="polite">
            {move.announcement}
          </p>
        </>
      ) : null}
    </aside>
  );
}
