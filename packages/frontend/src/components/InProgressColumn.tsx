import { useCallback, useId, useLayoutEffect, useMemo, useRef } from "react";
import type { NextIdea } from "@hive/shared";
import { useCardsInProgress, type CardsInProgress, type ProgressGroup } from "./cardsInProgress";
import { FolderHead } from "./FolderHead";
import { FolderRow } from "./FolderRow";
import { useFoldedProjects } from "./foldedProjects";
import { useHomeFolder, type FolderUnit } from "./homeFolder";
import { HomeProjectHeading } from "./HomeProjectHeading";
import { MiniTile } from "./MiniTile";
import { NextIdeaLine } from "./NextIdeaLine";
import { unitOrderToProjectIds } from "./projectFolders";
import { useProjectReorder } from "./useProjectReorder";
import styles from "./InProgressColumn.module.css";

/**
 * What the column moves: a project's group, or at the top level a folder with its shown projects' groups. At the top
 * level each item's band is its kind, so a folder moves among the folders and a project among the loose projects.
 */
type ColumnItem =
  | { kind: "project"; key: string; name: string; band?: "project"; group: ProgressGroup }
  | { kind: "folder"; key: string; name: string; band: "folder"; unit: FolderUnit; groups: ProgressGroup[] };

const inProgressOf = (groups: ProgressGroup[]) => groups.reduce((sum, group) => sum + group.cards.length, 0);

/**
 * Home's In progress column (docs/specs/2026-11-29-cards-in-progress-beside-for-you.md): every project shown, each under
 * a heading with Chat and Ideas (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md), with its cards from
 * Refine through Ship in lane order. A heading's grip moves its project, with the pointer or the keys
 * (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Project order): the column folds to its headings while a move is on.
 * A heading's chevron folds its own project to the heading until you unfold it, kept in this browser
 * (docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md).
 *
 * A folder of projects is one row, whose grip moves all its projects, and a click on it opens Home for that folder
 * alone at `/?folder=<name>`: Back to Home, then the folder's projects
 * (docs/specs/2026-12-06-project-folders-on-home.md). Home hands it the board it reads; without one it reads its own.
 *
 * Under each heading, the project's next idea in Next, when it has one (docs/changelog/2026-12-12-up-next.md).
 *
 * The folder rows come first, then one hairline, then the loose projects, and the chevron folds a project's Next line
 * away with its cards (docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md).
 */
export function InProgressColumn({ board, ...props }: ColumnProps & { board?: CardsInProgress }) {
  return board ? <Column board={board} {...props} /> : <OwnBoard {...props} />;
}

interface ColumnProps {
  next?: ReadonlyMap<string, NextIdea>;
  /** The cards Home already lists because they wait for you: a tile here would only repeat them. */
  waiting?: ReadonlySet<string>;
  /** Inside a column that sticks and scrolls by itself, as beside one card at a time. */
  inside?: boolean;
}

function OwnBoard(props: ColumnProps) {
  return <Column board={useCardsInProgress()} {...props} />;
}

const NONE: ReadonlySet<string> = new Set();

function Column({ board, next, waiting = NONE, inside = false }: ColumnProps & { board: CardsInProgress }) {
  const { groups, loaded, error, reorder, saveError } = board;
  const count = groups.reduce((sum, group) => sum + group.cards.filter((card) => !waiting.has(card.id)).length, 0);
  const home = useHomeFolder(board);
  const folds = useFoldedProjects();
  const id = useId();
  const folderHeadId = `${id}-folder`;
  const folder = home.folder;

  const items = useMemo((): ColumnItem[] => {
    const groupOf = new Map(groups.map((group) => [group.project.id, group]));
    const projectItem = (projectId: string, band?: "project"): ColumnItem[] => {
      const group = groupOf.get(projectId);
      return group ? [{ kind: "project", key: projectId, name: group.project.name, band, group }] : [];
    };
    if (folder) return folder.shownIds.flatMap((projectId) => projectItem(projectId));
    return home.shown.flatMap((unit): ColumnItem[] =>
      unit.kind === "project"
        ? projectItem(unit.key, "project")
        : [
            {
              kind: "folder",
              key: unit.key,
              name: `the ${unit.folder.name} folder`,
              band: "folder",
              unit,
              groups: unit.shownIds.flatMap((projectId) => groupOf.get(projectId) ?? []),
            },
          ],
    );
  }, [groups, folder, home.shown]);

  // Inside a folder a drop orders its shown projects; at the top level it rewrites every project's place, so a
  // folder's projects end up side by side.
  const onReorder = useCallback(
    (keys: string[]) => reorder(folder ? keys : unitOrderToProjectIds(home.units, keys)),
    [reorder, folder, home.units],
  );
  const move = useProjectReorder(items, onReorder);

  // Going in or out of a folder: the column scrolls to its top. Going in, the focus goes to Back to Home; coming out,
  // to the row of the folder just left, unless it's somewhere outside the column, such as the header.
  const aside = useRef<HTMLElement | null>(null);
  const reorderRef = move.columnProps.ref;
  const columnRef = useCallback(
    (element: HTMLElement | null) => {
      aside.current = element;
      reorderRef(element);
    },
    [reorderRef],
  );
  const folderKey = folder?.key ?? null;
  const shownKey = useRef<string | null | undefined>(undefined);
  useLayoutEffect(() => {
    if (!loaded) return;
    const was = shownKey.current;
    shownKey.current = folderKey;
    const element = aside.current;
    if (was === undefined || was === folderKey || !element) return;
    element.scrollTop = 0;
    const active = document.activeElement;
    if (active && active !== document.body && !element.contains(active)) return;
    if (folderKey) element.querySelector<HTMLElement>("[data-folder-back]")?.focus();
    else if (was) {
      const rows = Array.from(element.querySelectorAll<HTMLElement>("[data-folder-key]"));
      rows.find((row) => row.dataset.folderKey === was)?.focus();
    }
  }, [loaded, folderKey]);

  const projectSection = ({ project, cards: all, ideas, chats }: ProgressGroup) => {
    const grip = move.grip(project.id);
    const cards = all.filter((card) => !waiting.has(card.id));
    return (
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
          grip={grip && folder ? { ...grip, title: `Drag to change the order of projects in ${folder.folder.name}` } : grip}
          fold={{
            folded: folds.isFolded(project.id),
            onToggle: () => folds.toggle(project.id),
            controls: `${id}-cards-${project.id}`,
          }}
        />
        {/* What the chevron folds away, the Next line with the tiles or the line saying there are none, carries the id it
            controls. */}
        <div id={`${id}-cards-${project.id}`} className={styles.foldable} hidden={folds.isFolded(project.id)}>
          {next?.get(project.id) ? <NextIdeaLine idea={next.get(project.id)!} /> : null}
          {all.length === 0 ? (
            <p className={styles.none}>Nothing in progress.</p>
          ) : cards.length === 0 ? null : (
            <ul className={styles.tiles}>
              {cards.map((card) => (
                <li key={card.id}>
                  <MiniTile card={card} mark={project} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    );
  };

  const folderSection = (item: Extract<ColumnItem, { kind: "folder" }>) => (
    <section
      key={item.key}
      ref={move.sectionRef(item.key)}
      className={styles.project}
      aria-label={item.unit.folder.name}
      data-slot={move.slotId === item.key || undefined}
      data-lifted={move.liftedId === item.key || undefined}
    >
      <FolderRow
        name={item.unit.folder.name}
        address={item.unit.folder.address}
        folderKey={item.key}
        projects={item.groups.length}
        inProgress={inProgressOf(item.groups)}
        needsYou={home.needsYouIn(item.unit.shownIds)}
        replied={home.repliedIn(item.unit.shownIds)}
        grip={move.grip(item.key)}
      />
    </section>
  );

  return (
    <aside {...move.columnProps} ref={columnRef} className={styles.column} data-inside={inside || undefined} aria-labelledby={folder ? folderHeadId : id}>
      {folder ? (
        <FolderHead
          name={folder.folder.name}
          headingId={folderHeadId}
          projects={items.length}
          inProgress={inProgressOf(items.flatMap((item) => (item.kind === "project" ? [item.group] : [])))}
          outside={home.outside}
        />
      ) : (
        <div className={styles.heading}>
          <h2 id={id} className={styles.title}>
            In progress
          </h2>
          {loaded && count > 0 ? <span className={styles.count}>{count}</span> : null}
        </div>
      )}
      {saveError ? (
        <p role="alert" className={styles.saveError}>
          Couldn't save the order: {saveError}. The projects are back where they were.
        </p>
      ) : null}
      {/* A later load that failed keeps the cards the column has, which the events still update. */}
      {loaded && error ? <p className={styles.note}>Couldn't load the cards in progress.</p> : null}
      {!loaded || (error && move.items.length === 0) ? null : move.items.length === 0 ? (
        <p className={styles.note}>No cards in progress.</p>
      ) : (
        // One hairline between the folder rows and the loose projects. It's no section, so the move's slides skip it,
        // and its own key keeps each section mounted as it is.
        move.items.flatMap((item, index) =>
          item.kind === "folder"
            ? [folderSection(item)]
            : move.items[index - 1]?.kind === "folder"
              ? [<hr key="divider" className={styles.divider} />, projectSection(item.group)]
              : [projectSection(item.group)],
        )
      )}
      {move.copy ? (
        <div ref={move.copyRef} className={styles.lifted} aria-hidden="true" inert>
          {move.copy.kind === "project" ? (
            <HomeProjectHeading
              project={move.copy.group.project}
              chats={move.copy.group.chats}
              ideas={move.copy.group.ideas}
              grip={{ lifted: true }}
              fold={{ folded: folds.isFolded(move.copy.group.project.id), onToggle: () => {} }}
            />
          ) : (
            <FolderRow
              name={move.copy.unit.folder.name}
              address={move.copy.unit.folder.address}
              folderKey={move.copy.key}
              projects={move.copy.groups.length}
              inProgress={inProgressOf(move.copy.groups)}
              needsYou={home.needsYouIn(move.copy.unit.shownIds)}
              replied={home.repliedIn(move.copy.unit.shownIds)}
              grip={{ lifted: true }}
            />
          )}
        </div>
      ) : null}
      {move.items.length > 1 ? (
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
