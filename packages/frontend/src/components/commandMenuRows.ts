/**
 * The command menu's rows and its matcher, with no React in them: what the menu offers for the words in its field,
 * in the order it lists them. `CommandMenu.tsx` draws the answer and runs the picked row.
 */
import { LANES, type BoardResponse, type CardSummary, type ProjectSummary } from "@hive/shared";
import type { IconName } from "../icons/icons";
import { cardBadge, inProgress } from "./cardBadge";
import { DESK_LAYOUTS, type DeskLayout } from "./deskLayout";
import type { ThemeChoice } from "./theme";

/** The most cards one list shows. The rest take more words to reach. */
export const CARD_LIMIT = 30;
/** The most cards an empty field shows under Needs you. */
export const NEEDS_YOU_LIMIT = 8;
/** The id of the last row, which opens New idea with the field's words as its title. */
export const TYPED_IDEA = "new-idea:typed";

/** The pages the menu jumps to, in its order. */
export const MENU_PAGES: readonly { label: string; to: string; icon: IconName }[] = [
  { label: "Home", to: "/", icon: "navigation.home" },
  { label: "Board", to: "/board", icon: "navigation.board" },
  { label: "Next", to: "/next", icon: "navigation.next" },
  { label: "Projects", to: "/projects", icon: "navigation.projects" },
  { label: "Usage", to: "/usage", icon: "navigation.usage" },
  { label: "Computer", to: "/computer", icon: "navigation.computer" },
  { label: "Settings", to: "/settings", icon: "navigation.settings" },
  { label: "Role prompts", to: "/roles", icon: "navigation.role-prompts" },
  { label: "Stats", to: "/stats", icon: "navigation.stats" },
  { label: "Bin", to: "/bin", icon: "navigation.bin" },
];

/** The themes in Settings' order, with the names it shows. */
export const MENU_THEMES: readonly { choice: ThemeChoice; label: string }[] = [
  { choice: "light", label: "Light" },
  { choice: "dark", label: "Dark" },
  { choice: "system", label: "Match system" },
];

interface Base {
  /** The row's own id, the same for the same thing whatever the field says. */
  id: string;
  label: string;
}

export interface CardRow extends Base {
  kind: "card";
  card: CardSummary;
  /** Null for a card whose project the board didn't send. */
  project: ProjectSummary | null;
  /** The lane with the state in words: "Build · Working", "Ideas", "Done" or "Dropped". */
  where: string;
  /** Set for a card that needs you or has stopped: its words take the state's ink. */
  tone: "needs-you" | "stopped" | null;
  to: string;
}

export interface ProjectRow extends Base {
  kind: "project";
  project: ProjectSummary;
  to: string;
}

export interface PageRow extends Base {
  kind: "page";
  icon: IconName;
  to: string;
}

export interface NewIdeaRow extends Base {
  kind: "new-idea";
  /** The field's words, for the row that opens New idea with them as its title. */
  title: string | null;
}

export interface HoldRow extends Base {
  kind: "pause" | "resume";
  card: CardSummary;
}

export interface LayoutRow extends Base {
  kind: "layout";
  layout: DeskLayout;
  current: boolean;
}

export interface ThemeRow extends Base {
  kind: "theme";
  choice: ThemeChoice;
  current: boolean;
}

export interface RestartRow extends Base {
  kind: "restart";
}

export type MenuRow = CardRow | ProjectRow | PageRow | NewIdeaRow | HoldRow | LayoutRow | ThemeRow | RestartRow;

export type MenuGroupId = "needs-you" | "cards" | "projects" | "pages" | "actions";

export interface MenuGroup {
  id: MenuGroupId;
  label: string;
  rows: MenuRow[];
}

export interface MenuInput {
  /** The board as the menu read it when it opened; null until it answers, and when it failed. */
  board: BoardResponse | null;
  /** Phone width: the desktop's layouts aren't offered. */
  phone: boolean;
  /** Whether Restart and update is offered: it is on, and this isn't a paired phone. */
  restart: boolean;
  /**
   * Whether the page has the header, which draws New idea's form and Restart and update's panel. False on the mockup's
   * page, which has a bar of its own: the rows that open them are left out there, since nothing would open. Missing
   * reads as true.
   */
  header?: boolean;
  layout: DeskLayout;
  theme: ThemeChoice;
}

export interface MenuResult {
  /** The groups that have a row, in the menu's order. */
  groups: MenuGroup[];
  /**
   * How many cards the words match, and how many of them the list shows; with an empty field, how many cards need you
   * and how many of them it lists. Equal unless the limit cut the list.
   */
  cardsMatched: number;
  cardsShown: number;
}

/** The field's words: split on spaces, in lower case. */
export function queryWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Whether every word is found in `text`, case ignored. */
export function matches(text: string, words: readonly string[]): boolean {
  const lower = text.toLowerCase();
  return words.every((word) => lower.includes(word));
}

/**
 * How well the words fit a label: 0 when every word starts the label (or the words as typed do), 1 when every word
 * starts one of the label's words, 2 for the rest. Lower comes first.
 */
export function rankOf(label: string, words: readonly string[]): 0 | 1 | 2 {
  const lower = label.toLowerCase();
  if (words.every((word) => lower.startsWith(word)) || lower.startsWith(words.join(" "))) return 0;
  const parts = lower.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.every((word) => parts.some((part) => part.startsWith(word))) ? 1 : 2;
}

/**
 * The rows that match, the best fit first; rows that fit equally keep `order`, then the order they came in. A row
 * `always` names is listed whatever the words say: its own rule already matched it.
 */
function ranked<Row extends MenuRow>(
  rows: readonly Row[],
  words: readonly string[],
  search: (row: Row) => string,
  { order = () => 0, always = () => false }: { order?: (row: Row) => number; always?: (row: Row) => boolean } = {},
): Row[] {
  return rows
    .filter((row) => always(row) || matches(search(row), words))
    .map((row, index) => ({ row, index, rank: rankOf(row.label, words), order: order(row) }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order || a.index - b.index)
    .map((entry) => entry.row);
}

const laneName = (card: CardSummary) => LANES.find((lane) => lane.id === card.lane)?.name ?? card.lane;

/** Where a card is, with its state in words: "Build · Working", "Ideas", "Done", and "Dropped" for a Dropped card. */
export function cardWhere(card: CardSummary): string {
  const badge = cardBadge(card);
  if (badge?.tone === "dropped") return badge.label;
  return badge ? `${laneName(card)} · ${badge.label}` : laneName(card);
}

const waitsForYou = (card: CardSummary) => {
  const tone = cardBadge(card)?.tone;
  return tone === "needs-you" || tone === "stopped";
};

/** Among cards that fit equally: those that need you or have stopped, then those in progress, ideas, then landed. */
function cardOrder(card: CardSummary): number {
  if (waitsForYou(card)) return 0;
  if (inProgress(card)) return 1;
  return card.lane === "ideas" ? 2 : 3;
}

function cardRow(card: CardSummary, projects: ReadonlyMap<string, ProjectSummary>): CardRow {
  const tone = cardBadge(card)?.tone;
  return {
    kind: "card",
    id: `card:${card.id}`,
    label: card.title,
    card,
    project: projects.get(card.projectId) ?? null,
    where: cardWhere(card),
    tone: tone === "needs-you" || tone === "stopped" ? tone : null,
    to: `/cards/${card.id}`,
  };
}

const cardSearch = (row: CardRow) => `${row.card.title} ${row.project?.name ?? ""} ${laneName(row.card)} ${row.where}`;

function projectRows(project: ProjectSummary): ProjectRow[] {
  return [
    { kind: "project", id: `project:${project.id}`, label: project.name, project, to: `/projects/${project.id}` },
    { kind: "project", id: `chat:${project.id}`, label: `Chat · ${project.name}`, project, to: `/projects/${project.id}/chat` },
    { kind: "project", id: `ideas:${project.id}`, label: `Ideas · ${project.name}`, project, to: `/projects/${project.id}/ideas` },
  ];
}

const pageRows = (): PageRow[] =>
  MENU_PAGES.map((page) => ({ kind: "page", id: `page:${page.to}`, label: page.label, icon: page.icon, to: page.to }));

const paused = (card: CardSummary) => !!card.paused || card.state === "paused";

/** Pause is offered for a card from Refine through Ship that isn't paused, queued to land or landing. */
export function canPause(card: CardSummary): boolean {
  return inProgress(card) && !paused(card) && card.queuePlace == null && card.landing !== true;
}

/** Resume is offered for a paused card. */
export function canResume(card: CardSummary): boolean {
  return inProgress(card) && paused(card);
}

/**
 * Pause and Resume, one row per card. They show only when the field's first word starts "pause" or "resume"; the words
 * after it narrow the cards by title.
 */
export function holdRows(words: readonly string[], cards: readonly CardSummary[]): HoldRow[] {
  const [first, ...rest] = words;
  if (!first) return [];
  const rows: HoldRow[] = [];
  const fits = (card: CardSummary) => matches(card.title, rest);
  if ("pause".startsWith(first)) {
    for (const card of cards) {
      if (canPause(card) && fits(card)) rows.push({ kind: "pause", id: `pause:${card.id}`, label: `Pause “${card.title}”`, card });
    }
  }
  if ("resume".startsWith(first)) {
    for (const card of cards) {
      if (canResume(card) && fits(card)) rows.push({ kind: "resume", id: `resume:${card.id}`, label: `Resume “${card.title}”`, card });
    }
  }
  return rows;
}

/**
 * The actions that are always on offer, in the menu's order: New idea, the layouts, the themes, Restart and update.
 * New idea and Restart and update only where the page has the header that draws them.
 */
function standingActions(input: MenuInput): MenuRow[] {
  const header = input.header !== false;
  const rows: MenuRow[] = header ? [{ kind: "new-idea", id: "new-idea", label: "New idea", title: null }] : [];
  if (!input.phone) {
    for (const { layout, label } of DESK_LAYOUTS) {
      rows.push({ kind: "layout", id: `layout:${layout}`, label: `Layout: ${label}`, layout, current: layout === input.layout });
    }
  }
  for (const { choice, label } of MENU_THEMES) {
    rows.push({ kind: "theme", id: `theme:${choice}`, label: `Theme: ${label}`, choice, current: choice === input.theme });
  }
  if (input.restart && header) rows.push({ kind: "restart", id: "restart", label: "Restart and update" });
  return rows;
}

const group = (id: MenuGroupId, label: string, rows: MenuRow[]): MenuGroup => ({ id, label, rows });
const withRows = (groups: MenuGroup[]) => groups.filter((one) => one.rows.length > 0);

/**
 * What the menu lists for the field's words. Empty: the cards that need you, the pages and the standing actions.
 * With words: the cards, projects, pages and actions that match, each the best fit first, and a last row that opens
 * New idea with the words as its title. It searches every project the board sent.
 */
export function menuRows(query: string, input: MenuInput): MenuResult {
  const words = queryWords(query);
  const cards = input.board?.cards ?? [];
  const projects = new Map((input.board?.projects ?? []).map((project) => [project.id, project]));

  if (words.length === 0) {
    const waiting = cards.filter(waitsForYou);
    const needs = waiting.slice(0, NEEDS_YOU_LIMIT).map((card) => cardRow(card, projects));
    return {
      groups: withRows([
        group("needs-you", "Needs you", needs),
        group("pages", "Pages", pageRows()),
        group("actions", "Actions", standingActions(input)),
      ]),
      cardsMatched: waiting.length,
      cardsShown: needs.length,
    };
  }

  const found = ranked(
    cards.map((card) => cardRow(card, projects)),
    words,
    cardSearch,
    { order: (row) => cardOrder(row.card) },
  );
  const shown = found.slice(0, CARD_LIMIT);
  const standing = standingActions(input);
  const newIdea = standing.filter((row) => row.kind === "new-idea");
  // Pause and Resume come after New idea, before the layouts. Their own rule matched them, not the words.
  const hold = holdRows(words, cards);
  const actions = ranked([...newIdea, ...hold, ...standing.filter((row) => row.kind !== "new-idea")], words, (row) => row.label, {
    always: (row) => row.kind === "pause" || row.kind === "resume",
  });
  if (input.header !== false) {
    const typed = query.trim().replace(/\s+/g, " ");
    actions.push({ kind: "new-idea", id: TYPED_IDEA, label: `New idea: “${typed}”`, title: typed });
  }

  const found4 = [
    group("cards", "Cards", shown),
    group(
      "projects",
      "Projects",
      ranked([...projects.values()].flatMap(projectRows), words, (row) => row.label),
    ),
    group("pages", "Pages", ranked(pageRows(), words, (row) => row.label)),
  ];
  const actionGroup = group("actions", "Actions", actions);
  // "pau" or "res" and on asks for the action, so Pause and Resume lead and Enter runs one; a shorter first word, or
  // a word that starts no such row, lists the cards first, as a paused card's own state word would match "pause" too.
  const actionsLead = hold.length > 0 && words[0]!.length >= 3;

  return {
    groups: withRows(actionsLead ? [actionGroup, ...found4] : [...found4, actionGroup]),
    cardsMatched: found.length,
    cardsShown: shown.length,
  };
}
