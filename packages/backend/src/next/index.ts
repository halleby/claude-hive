// Next (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md): the ideas
// that can start, in the order a one-off ranker session puts them, the work it suggests adding from each repo's notes
// and changelog, and Auto mode, which starts each idle project's first idea. Plain code decides when to rank, what to
// keep of a suggestion and what to start; the ranker only orders and suggests.
import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { limitWords, type HiveEvent, type NextView } from "@hive/shared";
import type { HiveDb } from "../db";
import type { EventHub } from "../events";
import { HttpError } from "../hive";
import { recentSubjects } from "../git";
import type { RestartGate } from "../restart/gate";
import type { Role, RunningTurn, SessionRunner, TurnOutcome } from "../sessions/types";
import { parseRankReport, RANK_SCHEMA } from "../spec/reports";
import { realSchedule, type LimitHold, type Schedule } from "../usage/limitHold";
import {
  autoPicks, CHANGELOG_DIR, CHANGELOG_ENTRIES, changelogDetail, COMMIT_COUNT, DECLINED_KEPT, declinedSection,
  FOLLOW_UPS_DIR, NOTE_FILES, orderFromReport, orderView, rankMessage, suggestionIdeaText, suggestionsFromReport, suggestionsView,
  type Declined, type NextBoard, type RankMessage, type RepoNotes, type StoredOrder,
} from "./rank";

export * from "./rank";

/** The setting that holds the order and the suggestions: `StoredOrder`. */
export const ORDER_SETTING = "next";
/** The setting that holds Auto mode: `{ on }`, off when the row is missing. */
export const AUTO_SETTING = "nextAuto";
/** The setting that holds the suggestions you declined: `Declined[]`, newest last. */
export const DECLINED_SETTING = "nextDeclined";
/** The ranker's role file. */
export const RANKER = "ranker";
/** The shortest gap between two checks that start by themselves, so at most one ranking a minute. Rank again doesn't wait. */
export const RANK_GAP_MS = 60_000;
/** A ranker that runs longer than this is stopped, and the last order stays. */
export const RANK_LIMIT_MS = 5 * 60_000;

export interface NextDeps {
  db: HiveDb;
  hub: EventHub;
  runner: SessionRunner;
  role: (name: string) => Role;
  limit: LimitHold;
  gate?: RestartGate;
  /** The board as Next reads it: hive.nextBoard(). */
  board(): NextBoard;
  /** Starts an idea for Auto mode, as Start does, with a note in its Refine chat: hive.startFromNext(). */
  start(cardId: string): Promise<void>;
  /** Adds a suggestion as an idea, as New idea does, and gives its card id: hive.createCard(). */
  add(projectId: string, title: string, text: string): string;
  /** Where the ranker runs: the hive's data folder. It reads no files there. */
  cwd: string;
  /** Reads a repo's notes, main's commits and its changelog. The real one reads the files and runs git; tests pass their own. */
  notes?: (path: string) => Promise<RepoNotes>;
  timer?: Schedule;
  gapMs?: number;
  limitMs?: number;
  log?: (message: string) => void;
  newId?: () => string;
}

/**
 * A repo's notes files, main's last commit subjects and its newest changelog entries' Detail sections, read now. A
 * file that can't be read counts as missing, and a repo with no changelog folder has no entries.
 */
export async function readRepoNotes(path: string): Promise<RepoNotes> {
  const files: RepoNotes["files"] = await Promise.all(NOTE_FILES.map(async (file) => ({
    path: file,
    text: await readFile(join(path, file), "utf8").catch(() => null),
  })));
  files.push({ path: `${FOLLOW_UPS_DIR}/`, text: await readFollowUps(path) });
  const commits = await recentSubjects(path, COMMIT_COUNT).catch(() => []);
  // Entries are named YYYY-MM-DD-<slug>.md, so the names sort by day. Another file, such as a README.md, isn't an entry:
  // it would sort above every date and take a newest entry's place.
  const names = (await readdir(join(path, CHANGELOG_DIR)).catch(() => [] as string[]))
    .filter((name) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(name))
    .sort()
    .reverse()
    .slice(0, CHANGELOG_ENTRIES);
  const entries = await Promise.all(names.map(async (name) => ({
    path: `${CHANGELOG_DIR}/${name}`,
    detail: changelogDetail(await readFile(join(path, CHANGELOG_DIR, name), "utf8").catch(() => "")),
  })));
  return { files, commits, changelog: entries.filter((entry) => entry.detail) };
}

/** Every follow-up as one text, each under its file's name, in name order; null with no folder or no file in it. */
async function readFollowUps(path: string): Promise<string | null> {
  const names = (await readdir(join(path, FOLLOW_UPS_DIR)).catch(() => [] as string[]))
    .filter((name) => name.endsWith(".md"))
    .sort();
  const texts = await Promise.all(names.map(async (name) => {
    const text = (await readFile(join(path, FOLLOW_UPS_DIR, name), "utf8").catch(() => "")).trim();
    return text ? `${FOLLOW_UPS_DIR}/${name}:\n${text}` : "";
  }));
  return texts.filter(Boolean).join("\n\n") || null;
}

/**
 * Up next became Next (docs/changelog/2026-12-12-next-suggests-missing-work.md): Auto mode keeps its switch under the
 * new key. The old order needn't move: the next check ranks again, as its basis is gone.
 */
export function moveOldSettings(db: HiveDb): void {
  const auto = db.getSetting<{ on?: boolean }>("upNextAuto");
  if (auto !== undefined && db.getSetting(AUTO_SETTING) === undefined) db.setSetting(AUTO_SETTING, auto);
  db.deleteSetting("upNextAuto");
  db.deleteSetting("upNext");
}

const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

const NO_SUGGESTION = "That suggestion is gone: Next ranked again since.";

export class Next {
  private readonly timer: Schedule;
  private readonly gapMs: number;
  private readonly limitMs: number;
  private readonly notes: (path: string) => Promise<RepoNotes>;
  private readonly newId: () => string;
  /** The check set to run after a change; null when none is set. */
  private cancelDue: (() => void) | null = null;
  /** The view refresh set to run after a change on the board. */
  private cancelView: (() => void) | null = null;
  /** When the last check started, ms: checks that start by themselves keep the gap from it. */
  private lastCheck = 0;
  /** A check runs now: reading the repos, or the ranker's turn. */
  private checking = false;
  /** Settles when the running check is past its ranking: Rank again waits on it. */
  private checkEnded: Promise<void> = Promise.resolve();
  /** How many ranker turns have started: Rank again ranks no second time after one that started while it waited. */
  private rankings = 0;
  private turn: RunningTurn | null = null;
  /** A change came in while a check ran: check again once it's over. */
  private again = false;
  /** Why the last check didn't rank, while it holds: the limit or the restart. Shown as the view's line. */
  private held: "limit" | "restart" | null = null;
  /** Auto mode's starts under way, by project, and the ideas whose start failed since the hive started. */
  private starting = new Set<string>();
  private failed = new Set<string>();
  /**
   * Projects where a start failed, with the project's name and why: Auto mode starts nothing more there until a card
   * of the project is in progress, which only you can start now, or the hive restarts. A cause such as git fetch
   * failing would fail every idea of the project in turn.
   */
  private paused = new Map<string, { name: string; why: string }>();
  /** The view last sent, so an unchanged one isn't sent again. */
  private sent = "";
  private unsubscribe: (() => void) | null = null;
  private stopped = false;

  constructor(private readonly deps: NextDeps) {
    this.timer = deps.timer ?? realSchedule;
    this.gapMs = deps.gapMs ?? RANK_GAP_MS;
    this.limitMs = deps.limitMs ?? RANK_LIMIT_MS;
    this.notes = deps.notes ?? readRepoNotes;
    this.newId = deps.newId ?? randomUUID;
  }

  /** Starts watching the board, and checks once now. */
  start(): void {
    moveOldSettings(this.deps.db);
    this.unsubscribe = this.deps.hub.subscribe((event) => this.onEvent(event));
    this.deps.limit.onLift(() => this.changed());
    this.deps.gate?.onChange(() => {
      if (!this.deps.gate?.up && this.held === "restart") this.changed();
    });
    this.changed();
  }

  /** Stops watching, and ends a running ranker: the hive is going away. */
  stop(): void {
    this.stopped = true;
    this.unsubscribe?.();
    this.cancelDue?.();
    this.cancelView?.();
    this.turn?.kill();
  }

  /** Next as the page shows it. */
  view(): NextView {
    const stored = this.stored();
    const hold = this.deps.limit.standing();
    const board = this.deps.board();
    const held = this.held === "limit" && hold
      ? `Next waits for the ${limitWords(hold.type)}, and ranks again once it lifts.`
      : this.held === "restart"
        ? "Next waits for the restart, and ranks again after it."
        : stored?.line ?? null;
    const paused = this.auto()
      ? [...this.livePauses(board).values()].map(({ name, why }) =>
        `Auto mode starts nothing more in ${name}: ${sentence(why)} Start a card there yourself to go on.`)
      : [];
    const line = [held, ...paused].filter((part): part is string => !!part).join(" ") || null;
    return {
      ideas: orderView(stored, board),
      suggestions: suggestionsView(stored, board),
      rankedAt: stored?.rankedAt ?? null,
      ranking: this.turn !== null,
      line,
      auto: this.auto(),
    };
  }

  /**
   * Rank again: a ranking now, even when nothing it reads changed. A check that is only reading what the ranker reads
   * ends in a moment: the press waits for it, and ranks after it, unless that check ranked meanwhile.
   */
  async rankNow(): Promise<NextView> {
    if (this.turn) throw new HttpError(409, "Next is ranking now.");
    const hold = this.deps.limit.standing();
    if (hold) throw new HttpError(409, `The ${limitWords(hold.type)} holds. Next ranks again once it lifts.`);
    if (this.deps.gate?.up) throw new HttpError(409, "The hive restarts soon. Next ranks again after it.");
    const rankings = this.rankings;
    while (this.checking) await this.checkEnded;
    if (this.rankings !== rankings) return this.view();
    this.cancelDue?.();
    this.cancelDue = null;
    await this.check(true);
    return this.view();
  }

  /** Settings' Auto mode. Turning it on starts what it would start at once. */
  async setAuto(on: boolean): Promise<NextView> {
    this.deps.db.setSetting(AUTO_SETTING, { on });
    this.send(true);
    if (on) this.background(this.autoStart());
    return this.view();
  }

  auto(): boolean {
    return this.deps.db.getSetting<{ on?: boolean }>(AUTO_SETTING)?.on === true;
  }

  /**
   * Add: the suggestion becomes an idea in its project's Ideas, as New idea makes one, and leaves the list. The new
   * idea is a change on the board, so Next ranks again.
   */
  addSuggestion(id: string): NextView {
    const suggestion = this.suggestion(id);
    // A page that hasn't caught up can still offer one a card now covers: adding it would make the same idea twice.
    if (!suggestionsView(this.stored(), this.deps.board()).some((s) => s.id === id)) {
      this.dropSuggestion(id);
      this.send(true);
      throw new HttpError(409, "A card of its project covers that work already.");
    }
    this.deps.add(suggestion.projectId, suggestion.title, suggestionIdeaText(suggestion));
    this.dropSuggestion(id);
    this.send(true);
    return this.view();
  }

  /**
   * Decline: the suggestion leaves the list for good. The ranker is told next time, and the hive drops it if it comes
   * back. Declining starts no ranking: what the ranker reads hasn't changed.
   */
  declineSuggestion(id: string): NextView {
    const suggestion = this.suggestion(id);
    // A removed project's declines go with it: nothing would ever read them again.
    const onBoard = new Set(this.deps.board().projects.map((project) => project.id));
    const declined = [
      ...this.declined().filter((d) => onBoard.has(d.projectId)),
      { projectId: suggestion.projectId, title: suggestion.title, at: new Date().toISOString() },
    ];
    // Only the newest DECLINED_KEPT of each project are kept.
    const kept: Declined[] = [];
    const counts = new Map<string, number>();
    for (const entry of [...declined].reverse()) {
      const n = counts.get(entry.projectId) ?? 0;
      if (n >= DECLINED_KEPT) continue;
      counts.set(entry.projectId, n + 1);
      kept.unshift(entry);
    }
    this.deps.db.setSetting(DECLINED_SETTING, kept);
    this.dropSuggestion(id);
    this.send(true);
    return this.view();
  }

  private suggestion(id: string) {
    const suggestion = this.stored()?.suggestions?.find((s) => s.id === id);
    if (!suggestion) throw new HttpError(404, NO_SUGGESTION);
    return suggestion;
  }

  private dropSuggestion(id: string): void {
    this.store({ suggestions: (this.stored()?.suggestions ?? []).filter((s) => s.id !== id) });
  }

  private declined(): Declined[] {
    return this.deps.db.getSetting<Declined[]>(DECLINED_SETTING) ?? [];
  }

  /**
   * Something changed that a ranking reads: a check runs after the gap since the last check, or at once when that's
   * past. A check already set isn't moved.
   */
  changed(): void {
    if (this.stopped || this.cancelDue) return;
    const wait = Math.max(0, this.lastCheck + this.gapMs - Date.now());
    this.cancelDue = this.timer(wait, () => {
      this.cancelDue = null;
      this.background(this.check(false));
    });
  }

  /** A check or start nobody awaits: a failure is logged, never left to end the hive as an unhandled rejection. */
  private background(work: Promise<void>): void {
    work.catch((error: unknown) => this.deps.log?.(`Next failed: ${(error as Error).message}`));
  }

  private onEvent(event: HiveEvent): void {
    if (event.type === "card.updated" || event.type === "card.deleted" || event.type === "project.deleted"
      || event.type === "project.updated") {
      this.changed();
      this.refreshView();
    }
  }

  /** The view after a change on the board, sent once the change has settled, and only when it differs. */
  private refreshView(): void {
    if (this.cancelView || this.stopped) return;
    this.cancelView = this.timer(200, () => {
      this.cancelView = null;
      this.send(false);
    });
  }

  private send(force: boolean): void {
    if (this.stopped) return;
    const view = this.view();
    const json = JSON.stringify(view);
    if (!force && json === this.sent) return;
    this.sent = json;
    this.deps.hub.emit({ type: "next.updated", next: view });
  }

  private stored(): StoredOrder | null {
    const stored = this.deps.db.getSetting<StoredOrder>(ORDER_SETTING);
    return stored ? { ...stored, suggestions: stored.suggestions ?? [] } : null;
  }

  private store(patch: Partial<StoredOrder>): void {
    const stored = this.stored() ?? { order: [], suggestions: [], rankedAt: null, basis: null, line: null };
    this.deps.db.setSetting(ORDER_SETTING, { ...stored, ...patch });
  }

  /**
   * One check: rank when what the ranker reads changed since the last ranking (or always, for Rank again), then let
   * Auto mode start what it starts. Nothing ranks while the limit holds or a restart waits. A project with no idea
   * that can start is still read, for the work its notes list.
   */
  private async check(force: boolean): Promise<void> {
    if (this.stopped) return;
    if (this.checking) {
      this.again = true;
      return;
    }
    this.checking = true;
    let ended = () => {};
    this.checkEnded = new Promise((resolve) => {
      ended = resolve;
    });
    this.lastCheck = Date.now();
    try {
      if (this.deps.gate?.up) {
        this.held = "restart";
        return;
      }
      if (this.deps.limit.standing()) {
        this.held = "limit";
        return;
      }
      this.held = null;
      const board = this.deps.board();
      if (board.projects.length === 0) {
        if (this.stored()?.basis !== "none") {
          this.store({ order: [], suggestions: [], rankedAt: new Date().toISOString(), basis: "none", line: null });
        }
        return;
      }
      const notes = new Map(await Promise.all(board.projects.map(async (project) =>
        [project.id, await this.notes(project.path).catch(() => ({ files: [], commits: [], changelog: [] }))] as const)));
      const message = rankMessage(board, notes);
      // The card ids behind the short ids count too: an idea made again with the same words is a new card to rank.
      // The declined suggestions don't: declining one changes nothing the ranker ranks from.
      const basis = createHash("sha256").update(message.text).update(JSON.stringify([...message.ids])).digest("hex");
      if (!force && this.stored()?.basis === basis) return;
      await this.rank(message, basis);
    } finally {
      this.checking = false;
      ended();
      this.send(false);
      if (!this.stopped) await this.autoStart();
      if (this.again) {
        this.again = false;
        this.changed();
      }
    }
  }

  /** One ranker turn: its order and suggestions are stored on `done`; anything else keeps the last ones, with a line. */
  private async rank(message: RankMessage, basis: string): Promise<void> {
    this.rankings++;
    let role: Role;
    try {
      role = this.deps.role(RANKER);
    } catch (error) {
      this.store({ line: `Next couldn't rank: ${sentence((error as Error).message)}` });
      return;
    }
    const text = message.text + declinedSection(this.declined(), message.projects);
    let outcome: TurnOutcome;
    try {
      this.turn = this.deps.runner.start(
        { sessionId: randomUUID(), resume: false, cwd: this.deps.cwd, role, message: text, outputFormat: RANK_SCHEMA, strictMcp: true, noTools: true },
        {
          onTextDelta: () => {},
          onTextBlock: () => {},
          onActivity: () => {},
          onChecklist: () => {},
          onMessage: () => {},
          onSessionCreated: () => {},
          // The ranker reads text it doesn't control (ideas, TODO files, changelogs, commit subjects), so it has no
          // tools, and a tool that still asks is refused.
          canUseTool: async () => ({ behavior: "deny", message: "The ranker uses no tools. Rank from the message." }),
        },
      );
    } catch (error) {
      this.store({ line: `Next couldn't rank: ${sentence((error as Error).message)} Rank again tries again.` });
      return;
    }
    this.send(false);
    const turn = this.turn;
    const timer = this.timer(this.limitMs, () => this.background(turn.interrupt()));
    try {
      outcome = await turn.done.catch((error: unknown): TurnOutcome => ({ kind: "error", message: (error as Error).message }));
    } finally {
      timer();
      this.turn = null;
    }
    if (this.stopped) return;
    if (outcome.kind === "error") {
      const limit = outcome.apiError?.kind === "limit" ? outcome.apiError : null;
      if (limit) {
        // The plan is one account: the ranker's hit holds every hands-off turn, as a setup's does, and notifies nothing.
        this.deps.limit.hit({ type: limit.limit?.type ?? "unknown", resetsAt: limit.limit?.resetsAt ?? null, cardId: null, notice: "none" });
        this.held = "limit";
        return;
      }
      const why = outcome.apiError?.text || outcome.message;
      this.store({ line: `The last ranking failed: ${sentence(why)} Rank again tries again.` });
      return;
    }
    if (outcome.interrupted) {
      this.store({ line: "The last ranking took longer than 5 minutes and was stopped. Rank again tries again." });
      return;
    }
    const report = parseRankReport(outcome.report);
    if (!report) {
      this.store({ line: "The ranker didn't report. Rank again tries again." });
      return;
    }
    if (report.status === "blocked") {
      // The same message would block again: the basis is kept, so only a change ranks again.
      this.store({ basis, line: `The ranker couldn't rank: ${sentence(report.reason)}` });
      return;
    }
    // Checked against the board and the declined list as they are now: an Add or Decline pressed while the ranker ran counts.
    const suggestions = suggestionsFromReport(
      report.suggestions, message.projects, this.deps.board(), this.declined(), this.stored()?.suggestions ?? [], this.newId,
    );
    this.store({ order: orderFromReport(report.order, message.ids), suggestions, rankedAt: new Date().toISOString(), basis, line: null });
  }

  /** Auto mode: each project with no card in progress starts its first ranked idea that was never parked. */
  private async autoStart(): Promise<void> {
    if (!this.auto() || this.stopped || this.deps.gate?.up || this.deps.limit.standing()) return;
    const board = this.deps.board();
    const skip = new Set([...this.starting, ...this.failed, ...this.livePauses(board).keys()]);
    const picks = autoPicks(orderView(this.stored(), board), board, skip);
    await Promise.all(picks.map(async (cardId) => {
      const project = board.projects.find((p) => p.ready.some((idea) => idea.id === cardId))!;
      this.starting.add(project.id);
      try {
        await this.deps.start(cardId);
      } catch (error) {
        // The card shows why it didn't start; Auto mode leaves it, and its project, to you from now on.
        const why = (error as Error).message;
        this.failed.add(cardId);
        this.paused.set(project.id, { name: project.name, why });
        this.deps.log?.(`Next's Auto mode couldn't start ${cardId}: ${why}`);
      } finally {
        this.starting.delete(project.id);
      }
    }));
    this.send(false);
  }

  /** The paused projects still paused: one that has a card in progress again, or is gone, goes on. */
  private livePauses(board: NextBoard): ReadonlyMap<string, { name: string; why: string }> {
    for (const id of [...this.paused.keys()]) {
      const project = board.projects.find((p) => p.id === id);
      if (!project || project.inProgress.length > 0) this.paused.delete(id);
    }
    return this.paused;
  }
}
