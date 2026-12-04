// Every Claude Code session's usage on this PC, from Claude Code's own transcripts
// (docs/specs/2026-12-03-usage-history-on-the-usage-page.md). The scan reads only the complete lines each transcript
// gained since the last scan, keeps one row per API response in `usage_messages`, and tells the page when it found
// new usage. The read sums the last 30 local days and prices them; no dollar figure is ever stored.
import { createReadStream, type Dirent } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join, sep } from "node:path";
import {
  modelDollars, totalTokens, type TokenCounts, type UsageBucket, type UsageHistory as UsageHistoryView,
  type UsageProjects,
} from "@hive/shared";
import type { HiveDb, UsageMessageRow } from "../db";
import type { EventHub } from "../events";
import { fsProbe, pathKey, projectName, projectResolver, type PathProbe, type ProjectRef } from "./project";

/** A scan every minute, for terminal sessions; the hive's own turns trigger one as they end. */
export const HISTORY_SCAN_MS = 60_000;
/** During the first read, the page hears at most once a second. */
export const FIRST_READ_EMIT_MS = 1_000;
/** The days the read covers, today included. */
export const HISTORY_DAYS = 30;
/**
 * Files read at once. On Windows each awaited file call costs several milliseconds however small, so a scan that
 * stats or reads one file after another takes seconds; in parallel it takes milliseconds.
 */
const PARALLEL_FILES = 4;
/** Bytes per read of a transcript. */
const CHUNK_BYTES = 4 << 20;

const NEWLINE = 0x0a;

export interface UsageHistoryDeps {
  db: HiveDb;
  hub: EventHub;
  /** Claude Code's projects folder: `$CLAUDE_CONFIG_DIR/projects`, else `~/.claude/projects`. */
  folder: string;
  /** The hive's projects, read at each scan and each read. */
  projects: () => ProjectRef[];
  probe?: PathProbe;
  log?: (message: string) => void;
  now?: () => number;
}

/** A line's figures, or null when it isn't one API response's usage. */
export function usageOfLine(text: string): Omit<UsageMessageRow, "project"> | null {
  let j: any;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  if (!j || j.type !== "assistant") return null;
  const m = j.message;
  if (!m || typeof m.id !== "string" || !m.id || !m.usage || typeof m.usage !== "object") return null;
  if (typeof m.model !== "string" || !m.model || m.model === "<synthetic>") return null;
  const at = new Date(j.timestamp);
  if (typeof j.timestamp !== "string" || Number.isNaN(at.getTime())) return null;
  const u = m.usage;
  const counts: TokenCounts = {
    input: count(u.input_tokens),
    cacheWrite: count(u.cache_creation_input_tokens),
    cacheWrite1h: count(u.cache_creation?.ephemeral_1h_input_tokens),
    cacheRead: count(u.cache_read_input_tokens),
    output: count(u.output_tokens),
  };
  if (totalTokens(counts) === 0) return null;
  return {
    id: m.id,
    at: at.toISOString(),
    session: typeof j.sessionId === "string" ? j.sessionId : null,
    cwd: typeof j.cwd === "string" ? j.cwd : null,
    model: m.model,
    ...counts,
  };
}

function count(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export class UsageHistory {
  private status: UsageHistoryView["status"];
  private progress: { done: number; total: number } | null = null;
  private running: Promise<void> | null = null;
  private queued: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private lastEmit = 0;
  private readonly probe: PathProbe;
  private readonly now: () => number;

  constructor(private readonly deps: UsageHistoryDeps) {
    this.probe = deps.probe ?? fsProbe;
    this.now = deps.now ?? Date.now;
    this.status = deps.db.usageOffsets().size === 0 ? "reading" : "ready";
  }

  /** The first scan in the background, then one a minute. */
  start(): void {
    this.stopped = false;
    void this.scan();
    this.timer = setInterval(() => void this.scan(), HISTORY_SCAN_MS);
    this.timer.unref?.();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** A runner turn ended: its usage is in its transcript now. */
  afterTurn(): void {
    if (!this.stopped) void this.scan();
  }

  /**
   * Scan now. One scan runs at a time: a call during a scan runs one more scan after it, however many calls come, and
   * resolves when that one ends. Never rejects.
   */
  scan(): Promise<void> {
    if (!this.running) {
      this.running = this.runScan().finally(() => {
        this.running = null;
      });
      return this.running;
    }
    this.queued ??= this.running.then(() => {
      this.queued = null;
      return this.scan();
    });
    return this.queued;
  }

  private async runScan(): Promise<void> {
    const { db, folder } = this.deps;
    const before = this.status;
    let added = 0;
    try {
      if (!this.probe.isDir(folder)) {
        this.status = "missing";
        this.progress = null;
        return;
      }
      const offsets = db.usageOffsets();
      const first = offsets.size === 0;
      const { files, unlisted } = await listTranscripts(folder);
      this.status = first ? "reading" : "ready";
      this.progress = first ? { done: 0, total: files.length } : null;
      if (first) this.emit();
      const resolve = projectResolver(this.deps.projects(), this.probe);
      // Every file's size at once; a file that can't be stat'ed is skipped and keeps its offset.
      const sizes = await Promise.all(files.map((file) => stat(file).then(
        (s) => (s.isFile() ? s.size : null),
        (err: unknown) => {
          this.deps.log?.(`Usage history: can't read ${file}: ${err instanceof Error ? err.message : String(err)}`);
          return null;
        },
      )));
      const grown: { file: string; size: number }[] = [];
      files.forEach((file, i) => {
        const size = sizes[i];
        if (size !== null && size !== undefined && size !== (offsets.get(file) ?? 0)) grown.push({ file, size });
      });
      const done = () => {
        if (!this.progress) return;
        this.progress.done++;
        if (this.now() - this.lastEmit >= FIRST_READ_EMIT_MS) this.emit();
      };
      for (let i = files.length - grown.length; i > 0; i--) done();
      let next = 0;
      const worker = async () => {
        while (next < grown.length && !this.stopped) {
          const { file, size } = grown[next++]!;
          added += await this.scanFile(file, size, offsets.get(file) ?? 0, resolve);
          done();
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL_FILES, grown.length) }, worker));
      if (this.stopped) return;
      const listed = new Set(files);
      const inUnlisted = (path: string) => unlisted.some((dir) => path.startsWith(dir + sep));
      for (const path of offsets.keys()) if (!listed.has(path) && !inUnlisted(path)) db.dropUsageFile(path);
      this.status = "ready";
      this.progress = null;
    } catch (err) {
      // The next scan tries again; what was counted so far stays.
      this.deps.log?.(`Usage history: the scan failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      if (!this.stopped && (added > 0 || this.status !== before)) this.emit();
    }
  }

  /**
   * One transcript's complete lines past its offset, in one transaction with its new offset. A file that shrank is read
   * from the start, and the primary key keeps that from counting twice. A file that can't be read keeps its offset, so
   * the next scan tries again. Returns the rows added.
   */
  private async scanFile(file: string, size: number, offset: number, resolve: (cwd: string | null) => string): Promise<number> {
    if (size === offset) return 0;
    if (size === 0) return this.deps.db.addUsage(file, 0, []);
    const start = size < offset ? 0 : offset;
    const rows = new Map<string, UsageMessageRow>();
    let consumed = 0;
    try {
      let rest: Buffer = Buffer.alloc(0);
      const stream = createReadStream(file, { start, end: size - 1, highWaterMark: CHUNK_BYTES });
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        const buf = rest.length ? Buffer.concat([rest, chunk]) : chunk;
        let from = 0;
        for (let nl = buf.indexOf(NEWLINE, from); nl !== -1; nl = buf.indexOf(NEWLINE, from)) {
          const line = buf.subarray(from, nl);
          from = nl + 1;
          if (!line.includes('"usage"')) continue;
          const usage = usageOfLine(line.toString("utf8"));
          if (usage && !rows.has(usage.id)) rows.set(usage.id, { ...usage, project: resolve(usage.cwd) });
        }
        consumed += from;
        rest = buf.subarray(from);
      }
    } catch (err) {
      this.deps.log?.(`Usage history: can't read ${file}: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
    // Only complete lines count: a half-written last line is read again once it ends.
    return this.deps.db.addUsage(file, start + consumed, [...rows.values()]);
  }

  private emit(): void {
    this.lastEmit = this.now();
    this.deps.hub.emit({ type: "usage.history" });
  }

  /** The history as GET /api/usage/history serves it: the last 30 local days in the hive's own time zone, priced now. */
  read(nowMs: number = this.now()): UsageHistoryView {
    const projects = this.deps.projects();
    const platform = this.probe.platform;
    const today = new Date(nowMs);
    const y = today.getFullYear();
    const mo = today.getMonth();
    const d = today.getDate();
    const dayStarts = Array.from({ length: HISTORY_DAYS }, (_, i) => new Date(y, mo, d - (HISTORY_DAYS - 1) + i));
    const dayIndex = new Map(dayStarts.map((s, i) => [dayKey(s), i]));
    const days: UsageBucket[] = dayStarts.map((s) => ({ start: s.toISOString(), dollars: 0, tokens: 0 }));
    const hours: UsageBucket[] = Array.from({ length: 24 }, (_, h) => ({ start: new Date(y, mo, d, h).toISOString(), dollars: 0, tokens: 0 }));
    const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    const periods = { today: new Tally(), "7d": new Tally(), "30d": new Tally() };

    const since = dayStarts[0]!.toISOString();
    for (const sum of this.deps.db.usageSums(since)) {
      const t = new Date(sum.slot);
      const i = dayIndex.get(dayKey(t));
      if (i === undefined) continue;
      const counts: TokenCounts = {
        input: sum.input, cacheWrite: sum.cacheWrite, cacheWrite1h: sum.cacheWrite1h, cacheRead: sum.cacheRead, output: sum.output,
      };
      const tokens = totalTokens(counts);
      const priced = modelDollars(sum.model, counts);
      const dollars = priced ?? 0;
      const unpriced = priced === null ? tokens : 0;
      const hour = t.getHours();
      days[i]!.dollars += dollars;
      days[i]!.tokens += tokens;
      const row = heat[(t.getDay() + 6) % 7]!;
      row[hour] = (row[hour] ?? 0) + dollars;
      const key = pathKey(sum.project, platform);
      periods["30d"].add(key, sum.project, dollars, tokens, unpriced);
      if (i >= HISTORY_DAYS - 7) periods["7d"].add(key, sum.project, dollars, tokens, unpriced);
      if (i === HISTORY_DAYS - 1) {
        periods.today.add(key, sum.project, dollars, tokens, unpriced);
        hours[hour]!.dollars += dollars;
        hours[hour]!.tokens += tokens;
      }
    }

    const first = this.deps.db.firstUsageAt();
    return {
      status: this.status,
      progress: this.progress ? { ...this.progress } : null,
      folder: this.deps.folder,
      firstDay: first ? localDay(new Date(first)) : null,
      hours,
      days,
      projects: {
        today: periods.today.view(projects, platform),
        "7d": periods["7d"].view(projects, platform),
        "30d": periods["30d"].view(projects, platform),
      },
      heat,
    };
  }
}

/** A period's sums per project. */
class Tally {
  private byProject = new Map<string, { path: string; dollars: number; tokens: number }>();
  private dollars = 0;
  private tokens = 0;
  private unpriced = 0;

  add(key: string, path: string, dollars: number, tokens: number, unpriced: number): void {
    const p = this.byProject.get(key) ?? { path, dollars: 0, tokens: 0 };
    p.dollars += dollars;
    p.tokens += tokens;
    this.byProject.set(key, p);
    this.dollars += dollars;
    this.tokens += tokens;
    this.unpriced += unpriced;
  }

  /** The top 5 by dollars (tokens break a tie), the rest, and the totals. */
  view(projects: readonly ProjectRef[], platform: NodeJS.Platform): UsageProjects {
    const all = [...this.byProject.values()].sort((a, b) => b.dollars - a.dollars || b.tokens - a.tokens);
    const top = all.slice(0, 5);
    const rest = all.slice(5);
    return {
      top: top.map((p) => ({ name: projectName(p.path, projects, platform), path: p.path || null, dollars: p.dollars, tokens: p.tokens })),
      rest: {
        count: rest.length,
        dollars: rest.reduce((s, p) => s + p.dollars, 0),
        tokens: rest.reduce((s, p) => s + p.tokens, 0),
      },
      dollars: this.dollars,
      tokens: this.tokens,
      unpriced: this.unpriced,
    };
  }
}

function dayKey(t: Date): string {
  return `${t.getFullYear()}-${t.getMonth()}-${t.getDate()}`;
}

/** YYYY-MM-DD of a local day. */
function localDay(t: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

/**
 * Every `*.jsonl` under the folder, at any depth, subagents' files included, as full paths. Each level's folders are
 * listed in parallel: one after another, the calls alone take seconds on Windows. A folder that can't be listed is
 * left out, and its files keep their offsets until it can.
 */
async function listTranscripts(folder: string): Promise<{ files: string[]; unlisted: string[] }> {
  const files: string[] = [];
  const unlisted: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    let entries: Dirent[];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (dir === folder) throw err;
      unlisted.push(dir);
      return;
    }
    const sub: Promise<void>[] = [];
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) sub.push(walk(p));
      else if (e.name.endsWith(".jsonl")) files.push(p);
    }
    await Promise.all(sub);
  };
  await walk(folder);
  return { files: files.sort(), unlisted };
}
