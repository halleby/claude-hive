// Up next's pure parts (docs/changelog/2026-12-12-up-next.md): the ranker's message, the order the page shows, and
// which ideas Auto mode starts. The UpNext class (index.ts) reads the board and the repos, and runs the ranker.
import type { UpNextIdea } from "@hive/shared";

/** One project as Up next reads it from the board: hive.upNextBoard(). */
export interface UpNextProject {
  id: string;
  name: string;
  path: string;
  /** The ideas that can start: nothing they wait for is still off main. Oldest first. */
  ready: { id: string; title: string; text: string; parked: boolean }[];
  /** The ideas that still wait, each with the titles of the cards it waits for that aren't on main. */
  waiting: { title: string; waitsFor: string[] }[];
  /** The titles of the project's cards from Refine through Ship, a paused one included. */
  inProgress: string[];
}

export interface UpNextBoard {
  /** Every project, in board order. */
  projects: UpNextProject[];
}

/** What the ranker reads from a repo, beside what the hive knows: the person's notes and main's last commits. */
export interface RepoNotes {
  /** `TODO.md`, `docs/TODO.md` and `docs/CLAUDE_TODO.md`, each null when the repo has none. */
  files: { path: string; text: string | null }[];
  /** The subjects of main's last commits, newest first. */
  commits: string[];
}

/** The notes files the ranker reads, in this order. */
export const NOTE_FILES = ["TODO.md", "docs/TODO.md", "docs/CLAUDE_TODO.md"] as const;

/** How many of main's commits the ranker reads. */
export const COMMIT_COUNT = 10;

/** A notes file longer than this is cut, so one huge file can't crowd out the rest. */
export const NOTE_MAX_CHARS = 12_000;

/** The order as stored, in the `upNext` setting. */
export interface StoredOrder {
  /** The ranked ideas, by card id, first to start at the top. */
  order: { cardId: string; reason: string }[];
  rankedAt: string | null;
  /** The hash of the message the order was ranked from: the same message starts no new ranking. */
  basis: string | null;
  /** Why the last ranking failed; null when it went well. */
  line: string | null;
}

/** The ranker's message, and the card id behind each short id it gives the ranker. */
export interface RankMessage {
  text: string;
  ids: Map<string, string>;
}

/** A notes file cut to NOTE_MAX_CHARS, with a line that says it was cut. */
function cut(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= NOTE_MAX_CHARS) return trimmed;
  return `${trimmed.slice(0, NOTE_MAX_CHARS)}\n(cut here: the file goes on)`;
}

/** Indents every line of a block by two spaces, so a text can't start a line of the message's own. */
const indent = (text: string) => text.trim().split(/\r?\n/).map((line) => `  ${line}`).join("\n");

/**
 * The ranker's message. Each idea that can start gets a short id (`i1`, `i2`, …, in board order), which the ranker
 * reports back: shorter than a card id, and the ranker can't confuse it with anything else in the message. Only a
 * project with an idea that can start gets its in-progress cards, notes and commits; every project's waiting ideas come
 * along, since an idea in one project can unblock ideas in another.
 */
export function rankMessage(board: UpNextBoard, notes: ReadonlyMap<string, RepoNotes>): RankMessage {
  const ids = new Map<string, string>();
  const lines: string[] = [
    "Rank the ideas that can start, for Up next. Report every one of them under its id, the one to start first at the top.",
    "",
  ];
  let n = 0;
  for (const project of board.projects) {
    if (project.ready.length === 0) continue;
    lines.push(`## Project ${project.name}`, "");
    lines.push(project.inProgress.length
      ? `In progress: ${project.inProgress.map((title) => `"${title}"`).join(", ")}.`
      : "In progress: nothing.");
    lines.push("", "Ideas that can start:");
    for (const idea of project.ready) {
      const id = `i${++n}`;
      ids.set(id, idea.id);
      lines.push(`- id ${id}: "${idea.title}"${idea.parked ? " (parked once: started, then sent back to Ideas)" : ""}`);
      if (idea.text.trim()) lines.push(indent(idea.text));
    }
    if (project.waiting.length) {
      lines.push("", "Ideas that still wait:");
      for (const idea of project.waiting) {
        lines.push(`- "${idea.title}" waits for ${idea.waitsFor.map((title) => `"${title}"`).join(", ")}`);
      }
    }
    const repo = notes.get(project.id);
    if (repo?.commits.length) {
      lines.push("", "Last commits on main, newest first:", ...repo.commits.map((subject) => `- ${subject}`));
    }
    for (const file of repo?.files ?? []) {
      if (file.text === null || !file.text.trim()) continue;
      lines.push("", `${file.path}:`, "<<<", cut(file.text), ">>>");
    }
    lines.push("");
  }
  const elsewhere = board.projects.filter((project) => project.ready.length === 0 && project.waiting.length > 0);
  if (elsewhere.length) {
    lines.push("## Ideas that wait in projects with no idea that can start", "");
    for (const project of elsewhere) {
      for (const idea of project.waiting) {
        lines.push(`- ${project.name}: "${idea.title}" waits for ${idea.waitsFor.map((title) => `"${title}"`).join(", ")}`);
      }
    }
    lines.push("");
  }
  return { text: lines.join("\n").trimEnd() + "\n", ids };
}

/**
 * The ranker's order, as card ids: an id it doesn't know or names twice is dropped. Ideas it left out aren't added
 * here; the view lists them as not ranked yet.
 */
export function orderFromReport(
  report: readonly { id: string; reason: string }[], ids: ReadonlyMap<string, string>,
): StoredOrder["order"] {
  const seen = new Set<string>();
  const order: StoredOrder["order"] = [];
  for (const entry of report) {
    const cardId = ids.get(entry.id);
    if (!cardId || seen.has(cardId)) continue;
    seen.add(cardId);
    order.push({ cardId, reason: oneLine(entry.reason) });
  }
  return order;
}

/** A reason on one line, at most 160 characters, as Home shows it. */
function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= 160 ? flat : `${flat.slice(0, 159).trimEnd()}…`;
}

/**
 * Every idea that can start, as the page shows it: the ranked ones in the stored order, then the rest in board order,
 * oldest first, with no reason. A ranked idea that can't start any more drops out.
 */
export function orderView(stored: StoredOrder | null, board: UpNextBoard): UpNextIdea[] {
  const ready = new Map<string, UpNextIdea>();
  for (const project of board.projects) {
    for (const idea of project.ready) {
      ready.set(idea.id, { cardId: idea.id, projectId: project.id, title: idea.title, reason: null });
    }
  }
  const out: UpNextIdea[] = [];
  for (const entry of stored?.order ?? []) {
    const idea = ready.get(entry.cardId);
    if (!idea) continue;
    out.push({ ...idea, reason: entry.reason });
    ready.delete(entry.cardId);
  }
  return [...out, ...ready.values()];
}

/**
 * The ideas Auto mode starts now: for each project with no card in progress, its first ranked idea that was never
 * parked. A parked idea waits for your Start; an idea not ranked yet waits for its ranking. `skip` holds the projects
 * already starting one, and the ideas whose start failed.
 */
export function autoPicks(view: readonly UpNextIdea[], board: UpNextBoard, skip: ReadonlySet<string>): string[] {
  const picks: string[] = [];
  for (const project of board.projects) {
    if (project.inProgress.length > 0 || skip.has(project.id)) continue;
    const parked = new Set(project.ready.filter((idea) => idea.parked).map((idea) => idea.id));
    const first = view.find((idea) =>
      idea.projectId === project.id && idea.reason !== null && !skip.has(idea.cardId) && !parked.has(idea.cardId));
    if (first) picks.push(first.cardId);
  }
  return picks;
}
