import { Link, useLocation } from "react-router";
import type { CardSummary, NextIdea, ProjectChatSummary, ProjectSummary } from "@hive/shared";
import { ago } from "./ago";
import type { ProgressGroup } from "./cardsInProgress";
import { fromHome } from "./fromForYou";
import { MiniTile } from "./MiniTile";
import { UnreadDot } from "./ui/UnreadDot";
import styles from "./ProjectLedger.module.css";

/** What stands beside a project's name on a quiet Home, in the order it's drawn. */
const COLUMNS = ["now", "landed", "chats"] as const;
type ColumnId = (typeof COLUMNS)[number];

export interface LedgerColumn {
  id: ColumnId;
  /** What stands over it: a column with only next ideas is "Next". */
  name: string;
}

/** How many landed cards, and how many chats, a row names: the newest, so a row stays about as tall as its name. */
const NEWEST = 3;

/** One row: a project, or a folder with all its projects. */
export interface LedgerRow {
  name: string;
  /** The row's projects: one, or a folder's. */
  groups: readonly ProgressGroup[];
  /** A folder's own row says its counts and opens for the rest, so it names only what landed. */
  folder?: boolean;
}

interface RowParts {
  progress: { card: CardSummary; project: ProjectSummary }[];
  next: NextIdea[];
  landed: CardSummary[];
  chats: ProjectChatSummary[];
}

const newest = <T,>(list: T[], at: (item: T) => string): T[] =>
  list.sort((a, b) => at(b).localeCompare(at(a))).slice(0, NEWEST);

function partsOf({ groups, folder }: LedgerRow, next: ReadonlyMap<string, NextIdea> | undefined): RowParts {
  const landed = newest(groups.flatMap((group) => group.landed), (card) => card.landedAt ?? "");
  if (folder) return { progress: [], next: [], landed, chats: [] };
  return {
    progress: groups.flatMap(({ cards, project }) => cards.map((card) => ({ card, project }))),
    next: groups.flatMap(({ project }) => next?.get(project.id) ?? []),
    landed,
    chats: newest(groups.flatMap((group) => group.chats), (chat) => chat.updatedAt),
  };
}

/** A column's name over these parts, or null when none of them has anything in it. */
function columnName(column: ColumnId, parts: readonly RowParts[]): string | null {
  const some = (part: keyof RowParts) => parts.some((of) => of[part].length > 0);
  if (column === "landed") return some("landed") ? "Landed" : null;
  if (column === "chats") return some("chats") ? "Chats" : null;
  if (some("progress")) return some("next") ? "In progress and next" : "In progress";
  return some("next") ? "Next" : null;
}

/** The columns at least one row has something in: an empty one isn't drawn, so nothing says there is nothing. */
export function ledgerColumns(rows: readonly LedgerRow[], next: ReadonlyMap<string, NextIdea> | undefined): LedgerColumn[] {
  const parts = rows.map((row) => partsOf(row, next));
  return COLUMNS.flatMap((id) => {
    const name = columnName(id, parts);
    return name ? [{ id, name }] : [];
  });
}

/** The columns' names, once, over the rows. A narrow window leaves them out, and each cell says its own. */
export function LedgerHeads({ columns }: { columns: readonly LedgerColumn[] }) {
  return columns.map((column) => (
    <span key={column.id} className={styles.head} data-column={column.id} aria-hidden="true">
      {column.name}
    </span>
  ));
}

/**
 * What a project has, beside its name while nothing on Home waits for you
 * (docs/changelog/2026-12-26-quiet-home-shows-the-projects.md): its cards in progress over its next idea with
 * the ranker's reason, what landed last, and its latest chats, each in its column. A cell with nothing in it is empty.
 */
export function LedgerCells({ row, columns, next, nowMs }: {
  row: LedgerRow;
  columns: readonly LedgerColumn[];
  next?: ReadonlyMap<string, NextIdea>;
  nowMs: number;
}) {
  const { pathname, search } = useLocation();
  const parts = partsOf(row, next);
  const home = fromHome(pathname + search);

  const now = (says: string, mine: string) => (
    <>
      {parts.progress.length > 0 ? (
        <ul className={styles.tiles} aria-label={`${row.name}, in progress`}>
          {parts.progress.map(({ card, project }) => (
            <li key={card.id}>
              <MiniTile card={card} mark={project} />
            </li>
          ))}
        </ul>
      ) : null}
      {parts.next.map((idea) => (
        <p key={idea.cardId} className={styles.idea}>
          <span>
            {/* Drawn where the name over it doesn't say it alone, and always read out, since those names aren't */}
            <span className={styles.label} data-headed={says === "Next" || undefined} data-named={mine === "Next" || undefined}>
              Next:{" "}
            </span>
            <Link to={`/cards/${idea.cardId}`} state={home} className={styles.ideaTitle}>
              {idea.title}
            </Link>
          </span>
          {idea.reason ? <span className={styles.reason}>{idea.reason}</span> : null}
        </p>
      ))}
    </>
  );

  const list = (column: "landed" | "chats") => {
    const lines =
      column === "landed"
        ? parts.landed.map((card) => ({ id: card.id, to: `/cards/${card.id}`, title: card.title, at: card.landedAt, unread: false }))
        : parts.chats.map((chat) => ({
            id: chat.id, to: `/projects/${chat.projectId}/chat/${chat.id}`, title: chat.title, at: chat.updatedAt, unread: !!chat.unread,
          }));
    return (
      <ul className={styles.lines} aria-label={`${row.name}, ${column === "landed" ? "landed" : "chats"}`}>
        {lines.map((line) => (
          <li key={line.id}>
            <Link to={line.to} state={column === "landed" ? home : undefined} className={styles.line}>
              <span className={styles.title} title={line.title}>
                {line.title}
              </span>
              {line.unread ? <UnreadDot /> : null}
              {line.at ? <span className={styles.when}>{ago(line.at, nowMs)}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    );
  };

  return columns.map((column) => {
    const mine = columnName(column.id, [parts]);
    return (
      <div key={column.id} className={styles.cell} data-column={column.id} data-empty={mine === null || undefined}>
        {mine === null ? null : (
          <>
            <span className={styles.cellName} aria-hidden="true">
              {mine}
            </span>
            {column.id === "now" ? now(column.name, mine) : list(column.id)}
          </>
        )}
      </div>
    );
  });
}
