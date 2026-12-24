// Next's pure parts (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md):
// the ranker's message, the order and the suggestions the page shows, and which ideas Auto mode starts. The Next class
// (index.ts) reads the board and the repos, and runs the ranker.
import type { NextIdea, NextSuggestion } from "@hive/shared";

/** One project as Next reads it from the board: hive.nextBoard(). */
export interface NextProject {
  id: string;
  name: string;
  path: string;
  /** The ideas that can start: nothing they wait for is still off main. Oldest first. */
  ready: { id: string; title: string; text: string; parked: boolean }[];
  /** The ideas that still wait, each with the titles of the cards it waits for that aren't on main. */
  waiting: { title: string; waitsFor: string[] }[];
  /** The titles of the project's cards from Refine through Ship, a paused one included. */
  inProgress: string[];
  /** The titles of the project's landed cards, newest first, at most LANDED_COUNT. */
  landed: string[];
}

export interface NextBoard {
  /** Every project, in board order. */
  projects: NextProject[];
}

/** What the ranker reads from a repo, beside what the hive knows: the person's notes, main's last commits, the changelog. */
export interface RepoNotes {
  /** `NOTE_FILES`, then the follow-ups of `FOLLOW_UPS_DIR` as one text, each null when the repo has none. */
  files: { path: string; text: string | null }[];
  /** The subjects of main's last commits, newest first. */
  commits: string[];
  /** The Detail sections of the newest changelog entries that have one, newest first. */
  changelog: { path: string; detail: string }[];
}

/** The notes files the ranker reads, in this order. */
export const NOTE_FILES = ["TODO.md", "docs/TODO.md", "docs/CLAUDE_TODO.md"] as const;

/**
 * The folder of Claude's follow-ups, one file each, named `<slug>.md`: two cards that each add one never meet in the same
 * lines (docs/changelog/2026-12-23-one-file-for-each-follow-up.md). `docs/CLAUDE_TODO.md` is the older single file, which
 * other repos still have.
 */
export const FOLLOW_UPS_DIR = "docs/follow-ups";

/** How many of main's commits the ranker reads. */
export const COMMIT_COUNT = 10;

/** A notes file longer than this is cut, so one huge file can't crowd out the rest. */
export const NOTE_MAX_CHARS = 12_000;

/** The folder of a repo's changelog entries, one file each, named `YYYY-MM-DD-<slug>.md`. */
export const CHANGELOG_DIR = "docs/changelog";

/** How many of the newest changelog entries are read for their Detail section. */
export const CHANGELOG_ENTRIES = 8;

/** A repo's Detail sections stop here, newest first: they run to about 16,000 characters in 8 entries. */
export const CHANGELOG_MAX_CHARS = 4_000;

/** How many landed cards of a project the ranker reads, newest first. */
export const LANDED_COUNT = 20;

/** The most suggestions one project gets from one ranking. */
export const SUGGESTIONS_PER_PROJECT = 3;

/** How many declined suggestions are kept for each project, newest first. */
export const DECLINED_KEPT = 50;

/** The order and the suggestions as stored, in the `next` setting. */
export interface StoredOrder {
  /** The ranked ideas, by card id, first to start at the top. */
  order: { cardId: string; reason: string }[];
  /** What the last ranking suggests adding, less the ones you added or declined since. */
  suggestions: NextSuggestion[];
  rankedAt: string | null;
  /** The hash of the message the order was ranked from: the same message starts no new ranking. */
  basis: string | null;
  /** Why the last ranking failed; null when it went well. */
  line: string | null;
}

/** A suggestion you declined, in the `nextDeclined` setting: the ranker is told, and the hive drops it if it comes back. */
export interface Declined {
  projectId: string;
  title: string;
  at: string;
}

/** The ranker's message, and the card and project ids behind the short ids it gives the ranker. */
export interface RankMessage {
  text: string;
  /** `i1` → card id, for the order. */
  ids: Map<string, string>;
  /** `p1` → project id, for the suggestions. */
  projects: Map<string, string>;
}

/** A text cut to `max` characters, with a line that says it was cut. */
function cut(text: string, max: number, what: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}\n(cut here: ${what} goes on)`;
}

/** Indents every line of a block by two spaces, so a text can't start a line of the message's own. */
const indent = (text: string) => text.trim().split(/\r?\n/).map((line) => `  ${line}`).join("\n");

/** A changelog entry's `## Detail` section, up to the next `## ` heading; empty when it has none. */
export function changelogDetail(text: string): string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^## Detail\s*$/.test(line));
  if (start < 0) return "";
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^## /.test(line)) break;
    out.push(line);
  }
  return out.join("\n").trim();
}

/**
 * The ranker's message, which `basis` hashes: what changed since the last ranking. Each project gets a short id (`p1`,
 * `p2`, … in board order) and each idea that can start one (`i1`, `i2`, …), which the ranker reports back: shorter
 * than a real id, and it can't confuse them with anything else in the message. Every project is in it, since one with
 * no idea can still have work its notes list.
 */
export function rankMessage(board: NextBoard, notes: ReadonlyMap<string, RepoNotes>): RankMessage {
  const ids = new Map<string, string>();
  const projects = new Map<string, string>();
  const lines: string[] = [
    "Rank the ideas that can start, for Next. Report every one of them under its id, the one to start first at the top.",
    "Then suggest the work each project's notes and changelog list that no idea or card covers yet.",
    "",
  ];
  let n = 0;
  board.projects.forEach((project, index) => {
    const pid = `p${index + 1}`;
    projects.set(pid, project.id);
    lines.push(`## Project ${pid}: ${project.name}`, "");
    lines.push(project.inProgress.length
      ? `In progress: ${project.inProgress.map((title) => `"${title}"`).join(", ")}.`
      : "In progress: nothing.");
    if (project.ready.length) {
      lines.push("", "Ideas that can start:");
      for (const idea of project.ready) {
        const id = `i${++n}`;
        ids.set(id, idea.id);
        lines.push(`- id ${id}: "${idea.title}"${idea.parked ? " (parked once: started, then sent back to Ideas)" : ""}`);
        if (idea.text.trim()) lines.push(indent(idea.text));
      }
    } else {
      lines.push("", "Ideas that can start: none.");
    }
    if (project.waiting.length) {
      lines.push("", "Ideas that still wait:");
      for (const idea of project.waiting) {
        lines.push(`- "${idea.title}" waits for ${idea.waitsFor.map((title) => `"${title}"`).join(", ")}`);
      }
    }
    if (project.landed.length) {
      lines.push("", "Landed cards, newest first:", ...project.landed.map((title) => `- "${title}"`));
    }
    const repo = notes.get(project.id);
    if (repo?.commits.length) {
      lines.push("", "Last commits on main, newest first:", ...repo.commits.map((subject) => `- ${subject}`));
    }
    for (const file of repo?.files ?? []) {
      if (file.text === null || !file.text.trim()) continue;
      lines.push("", `${file.path}:`, "<<<", cut(file.text, NOTE_MAX_CHARS, "the file"), ">>>");
    }
    const gaps = changelogSection(repo?.changelog ?? []);
    if (gaps.length) lines.push("", "Detail sections of the newest changelog entries, newest first:", ...gaps);
    lines.push("");
  });
  return { text: lines.join("\n").trimEnd() + "\n", ids, projects };
}

/** The newest Detail sections, each in its own block, until the repo's share runs out. */
function changelogSection(entries: readonly { path: string; detail: string }[]): string[] {
  const lines: string[] = [];
  let left = CHANGELOG_MAX_CHARS;
  for (const entry of entries) {
    if (left <= 0) {
      lines.push("(older entries left out)");
      break;
    }
    const detail = entry.detail.trim();
    if (!detail) continue;
    lines.push(`${entry.path}:`, "<<<", cut(detail, left, "the entry"), ">>>");
    left -= detail.length;
  }
  return lines;
}

/**
 * What goes after the message, outside its basis: the suggestions you declined. Declining one starts no ranking; the
 * next ranking is told, and the hive drops any that comes back.
 */
export function declinedSection(declined: readonly Declined[], projects: ReadonlyMap<string, string>): string {
  const short = new Map([...projects].map(([pid, id]) => [id, pid]));
  const lines = declined.filter((d) => short.has(d.projectId)).map((d) => `- ${short.get(d.projectId)}: "${d.title}"`);
  if (!lines.length) return "";
  return ["", "## Suggestions the person declined", "", "Don't suggest these again, or the same work in other words:", ...lines, ""]
    .join("\n");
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
    order.push({ cardId, reason: oneLine(entry.reason, 160) });
  }
  return order;
}

/** A text on one line, at most `max` characters. */
function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

/** A title as it compares: case, spacing and punctuation don't count. */
export function sameWork(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * The ranker's suggestions, as the hive keeps them, checked against the board as it is now (an idea added while the
 * ranker ran counts): one in a project it doesn't know, with no title or text, the same as a card of the project or a
 * suggestion you declined, or past SUGGESTIONS_PER_PROJECT, is dropped. One that was suggested before keeps its id, so
 * an Add or Decline you press meanwhile still finds it. In board order, then the ranker's.
 */
export function suggestionsFromReport(
  report: readonly { project: string; title: string; text: string; source: string }[],
  projects: ReadonlyMap<string, string>,
  board: NextBoard,
  declined: readonly Declined[],
  before: readonly NextSuggestion[],
  newId: () => string,
): NextSuggestion[] {
  const out: NextSuggestion[] = [];
  for (const project of board.projects) {
    const taken = new Set([
      ...project.ready.map((idea) => idea.title), ...project.waiting.map((idea) => idea.title),
      ...project.inProgress, ...project.landed,
      ...declined.filter((d) => d.projectId === project.id).map((d) => d.title),
    ].map(sameWork));
    let count = 0;
    for (const entry of report) {
      if (count >= SUGGESTIONS_PER_PROJECT) break;
      if (projects.get(entry.project.trim()) !== project.id) continue;
      const title = oneLine(entry.title, 120);
      const text = entry.text.trim();
      const key = sameWork(title);
      if (!key || !text || taken.has(key)) continue;
      taken.add(key);
      count++;
      const old = before.find((s) => s.projectId === project.id && sameWork(s.title) === key);
      out.push({ id: old?.id ?? newId(), projectId: project.id, title, text, source: oneLine(entry.source, 160) });
    }
  }
  return out;
}

/**
 * The suggestions the page shows: those of projects still on the board, in board order. One that a card of its project
 * now covers by title, such as an idea you added yourself, leaves at once: the next ranking may be an hour off while
 * the limit holds, and Add would make the same idea twice.
 */
export function suggestionsView(stored: StoredOrder | null, board: NextBoard): NextSuggestion[] {
  const order = new Map(board.projects.map((project, index) => [project.id, index]));
  const covered = new Map(board.projects.map((project) => [project.id, new Set([
    ...project.ready.map((idea) => idea.title), ...project.waiting.map((idea) => idea.title),
    ...project.inProgress, ...project.landed,
  ].map(sameWork))]));
  return (stored?.suggestions ?? [])
    .filter((s) => order.has(s.projectId) && !covered.get(s.projectId)!.has(sameWork(s.title)))
    .sort((a, b) => order.get(a.projectId)! - order.get(b.projectId)!);
}

/** The idea's text Add gives a suggestion: its own text, then where the ranker found it. */
export function suggestionIdeaText(suggestion: Pick<NextSuggestion, "text" | "source">): string {
  return `${suggestion.text.trim()}\n\nNext suggested this, from ${suggestion.source.trim()}`;
}

/**
 * Every idea that can start, as the page shows it: the ranked ones in the stored order, then the rest in board order,
 * oldest first, with no reason. A ranked idea that can't start any more drops out.
 */
export function orderView(stored: StoredOrder | null, board: NextBoard): NextIdea[] {
  const ready = new Map<string, NextIdea>();
  for (const project of board.projects) {
    for (const idea of project.ready) {
      ready.set(idea.id, { cardId: idea.id, projectId: project.id, title: idea.title, reason: null });
    }
  }
  const out: NextIdea[] = [];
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
 * already starting one, and the ideas whose start failed. A suggestion is never started: it isn't an idea until you add it.
 */
export function autoPicks(view: readonly NextIdea[], board: NextBoard, skip: ReadonlySet<string>): string[] {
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
