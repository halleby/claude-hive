// The usage history (docs/specs/2026-12-03-usage-history-on-the-usage-page.md): the scan over Claude Code's
// transcripts, on temp folders with made-up lines, and the read the route serves, built from local times so it passes
// in any time zone.
import { modelDollars, type HiveEvent, type TokenCounts } from "@hive/shared";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HiveDb, type UsageMessageRow } from "../db";
import { EventHub } from "../events";
import { removeTemp } from "../testing";
import { HISTORY_SCAN_MS, UsageHistory, usageOfLine } from "./history";

/** Which file's next read fails, to stand for a file another program holds open. */
const fsControl = vi.hoisted(() => ({ fail: null as string | null }));
vi.mock("node:fs", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs")>();
  const createReadStream = ((path: Parameters<typeof real.createReadStream>[0], options?: any) => {
    if (fsControl.fail !== null && String(path) === fsControl.fail) {
      throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    }
    return real.createReadStream(path, options);
  }) as typeof real.createReadStream;
  return { ...real, createReadStream, default: { ...real, createReadStream } };
});

let root: string;
let folder: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "hive-usage-history-"));
  folder = join(root, "projects");
  mkdirSync(folder);
  fsControl.fail = null;
});
afterEach(() => {
  vi.useRealTimers();
  removeTemp(root);
});

interface LineOptions {
  at?: string;
  model?: string;
  cwd?: string;
  session?: string;
  type?: string;
  input?: number;
  cacheWrite?: number;
  cacheWrite1h?: number;
  cacheRead?: number;
  output?: number;
}

/** One transcript line of an API response, as Claude Code writes it, with a content block that is never kept. */
function line(id: string, o: LineOptions = {}): string {
  return `${JSON.stringify({
    parentUuid: null,
    type: o.type ?? "assistant",
    timestamp: o.at ?? new Date().toISOString(),
    sessionId: o.session ?? "s-1",
    cwd: o.cwd ?? root,
    message: {
      id,
      model: o.model ?? "claude-opus-5-5",
      content: [{ type: "text", text: "secret words the hive never keeps" }],
      usage: {
        input_tokens: o.input ?? 10,
        cache_creation_input_tokens: o.cacheWrite ?? 0,
        cache_read_input_tokens: o.cacheRead ?? 0,
        output_tokens: o.output ?? 5,
        cache_creation: { ephemeral_1h_input_tokens: o.cacheWrite1h ?? 0, ephemeral_5m_input_tokens: 0 },
      },
    },
  })}\n`;
}

function file(rel: string, text: string): string {
  const p = join(folder, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, text);
  return p;
}

function setup(db = new HiveDb(":memory:"), projects: { name: string; path: string }[] = []) {
  const hub = new EventHub();
  const events: HiveEvent[] = [];
  hub.subscribe((e) => {
    if (e.type === "usage.history") events.push(e);
  });
  const logs: string[] = [];
  const history = new UsageHistory({ db, hub, folder, projects: () => projects, log: (m) => logs.push(m) });
  return { db, hub, events, history, logs };
}

function ids(db: HiveDb): string[] {
  return (db.db.prepare("SELECT id FROM usage_messages ORDER BY id").all() as { id: string }[]).map((r) => r.id);
}

describe("usageOfLine", () => {
  it("reads a response's figures, and none of its content", () => {
    const u = usageOfLine(line("msg_1", { input: 3, cacheWrite: 40, cacheWrite1h: 30, cacheRead: 7, output: 2, at: "2026-12-04T10:00:00Z" }));
    expect(u).toEqual({
      id: "msg_1", at: "2026-12-04T10:00:00.000Z", session: "s-1", cwd: root, model: "claude-opus-5-5",
      input: 3, cacheWrite: 40, cacheWrite1h: 30, cacheRead: 7, output: 2,
    });
    expect(JSON.stringify(u)).not.toContain("secret");
  });

  it("skips <synthetic>, lines that aren't the assistant's, responses with no tokens, and broken lines", () => {
    expect(usageOfLine(line("msg_s", { model: "<synthetic>" }))).toBeNull();
    expect(usageOfLine(line("msg_u", { type: "user" }))).toBeNull();
    expect(usageOfLine(line("msg_0", { input: 0, output: 0 }))).toBeNull();
    expect(usageOfLine('{"type":"assistant","message":{"id":"msg_b","usage":')).toBeNull();
    expect(usageOfLine(line("msg_t", { at: "not a time" }))).toBeNull();
  });
});

describe("UsageHistory.scan", () => {
  it("counts one response once: repeated in a file, in a forked copy and in a subagent's file", async () => {
    file("C--repo/a.jsonl", line("msg_1") + line("msg_1") + line("msg_2"));
    file("C--repo/b.jsonl", line("msg_1") + line("msg_3"));
    file("C--repo/a/subagents/agent-x.jsonl", line("msg_2") + line("msg_4"));
    const { db, history } = setup();
    await history.scan();
    expect(ids(db)).toEqual(["msg_1", "msg_2", "msg_3", "msg_4"]);
  });

  it("skips <synthetic>, non-assistant, zero-token and broken lines", async () => {
    file("x.jsonl", [
      line("msg_s", { model: "<synthetic>" }),
      line("msg_u", { type: "user" }),
      line("msg_0", { input: 0, output: 0 }),
      '{"type":"assistant","usage": broken\n',
      line("msg_ok"),
    ].join(""));
    const { db, history } = setup();
    await history.scan();
    expect(ids(db)).toEqual(["msg_ok"]);
  });

  it("counts a half-written last line only once it is complete", async () => {
    const full = line("msg_2");
    const p = file("x.jsonl", line("msg_1") + full.slice(0, 40));
    const { db, history } = setup();
    await history.scan();
    expect(ids(db)).toEqual(["msg_1"]);
    expect(db.usageOffsets().get(p)).toBe(Buffer.byteLength(line("msg_1")));
    appendFileSync(p, full.slice(40));
    await history.scan();
    expect(ids(db)).toEqual(["msg_1", "msg_2"]);
    expect(db.usageOffsets().get(p)).toBe(statSync(p).size);
  });

  it("reads only what a file gained since the last scan", async () => {
    const p = file("x.jsonl", line("msg_A1"));
    const { db, history } = setup();
    await history.scan();
    // The bytes already read change, at the same length: a scan that read them again would count msg_B1.
    writeFileSync(p, line("msg_B1") + line("msg_A2"));
    await history.scan();
    expect(ids(db)).toEqual(["msg_A1", "msg_A2"]);
  });

  it("reads a file that shrank again from the start, counting nothing twice", async () => {
    const p = file("x.jsonl", line("msg_1") + line("msg_2") + line("msg_3"));
    const { db, history } = setup();
    await history.scan();
    writeFileSync(p, line("msg_1") + line("msg_9"));
    await history.scan();
    expect(ids(db)).toEqual(["msg_1", "msg_2", "msg_3", "msg_9"]);
    expect(db.usageOffsets().get(p)).toBe(statSync(p).size);
  });

  it("keeps a gone file's usage, and drops its offset", async () => {
    const p = file("x.jsonl", line("msg_1"));
    file("y.jsonl", line("msg_2"));
    const { db, history } = setup();
    await history.scan();
    rmSync(p);
    await history.scan();
    expect(ids(db)).toEqual(["msg_1", "msg_2"]);
    expect([...db.usageOffsets().keys()]).toEqual([join(folder, "y.jsonl")]);
  });

  it("skips a file it can't read, and tries it again in the next scan", async () => {
    const p = file("x.jsonl", line("msg_1"));
    file("y.jsonl", line("msg_2"));
    const { db, history, logs } = setup();
    fsControl.fail = p;
    await history.scan();
    expect(ids(db)).toEqual(["msg_2"]);
    expect(db.usageOffsets().has(p)).toBe(false);
    expect(logs.join("\n")).toContain("EBUSY");
    fsControl.fail = null;
    await history.scan();
    expect(ids(db)).toEqual(["msg_1", "msg_2"]);
  });

  it("counts nothing twice across a restart: a new UsageHistory on the same database gives the same sums", async () => {
    const at = new Date().toISOString();
    file("x.jsonl", line("msg_1", { at, input: 100 }) + line("msg_2", { at, output: 50 }));
    const dbPath = join(root, "hive.db");
    const first = setup(new HiveDb(dbPath));
    await first.history.scan();
    const before = first.history.read();
    first.db.close();

    const again = setup(new HiveDb(dbPath));
    expect(again.history.read().status).toBe("ready");
    await again.history.scan();
    expect(again.history.read().days).toEqual(before.days);
    expect(ids(again.db)).toEqual(["msg_1", "msg_2"]);
    again.db.close();

    // Even with no offsets, the primary key keeps every response once.
    const fresh = new HiveDb(dbPath);
    fresh.db.exec("DELETE FROM usage_files");
    const third = setup(fresh);
    await third.history.scan();
    expect(third.history.read().days).toEqual(before.days);
    fresh.close();
  });

  it("says the folder is missing", async () => {
    rmSync(folder, { recursive: true });
    const { history, events } = setup();
    await history.scan();
    expect(history.read()).toMatchObject({ status: "missing", folder, progress: null });
    expect(events).toHaveLength(1);
  });

  it("is reading, with files done of found, during the first read, and ready after it", async () => {
    file("a.jsonl", line("msg_1"));
    file("b.jsonl", line("msg_2"));
    const { history, hub } = setup();
    expect(history.read().status).toBe("reading");
    const seen: { status: string; progress: unknown }[] = [];
    hub.subscribe((e) => {
      if (e.type === "usage.history") {
        const v = history.read();
        seen.push({ status: v.status, progress: v.progress });
      }
    });
    await history.scan();
    expect(seen[0]).toEqual({ status: "reading", progress: { done: 0, total: 2 } });
    expect(seen.at(-1)).toEqual({ status: "ready", progress: null });
    expect(history.read()).toMatchObject({ status: "ready", progress: null });
  });

  it("tells the page after a scan that added usage, and not after one that added none", async () => {
    const p = file("x.jsonl", line("msg_1"));
    const { history, events } = setup();
    await history.scan();
    const afterFirst = events.length;
    expect(afterFirst).toBeGreaterThan(0);
    await history.scan();
    expect(events).toHaveLength(afterFirst);
    appendFileSync(p, line("msg_1")); // a repeat adds no usage
    await history.scan();
    expect(events).toHaveLength(afterFirst);
    appendFileSync(p, line("msg_2"));
    await history.scan();
    expect(events).toHaveLength(afterFirst + 1);
  });

  it("runs one scan at a time, and one more for any number of triggers during it", async () => {
    file("x.jsonl", line("msg_1"));
    const { db, history } = setup();
    const scans = vi.spyOn(db, "usageOffsets");
    const a = history.scan();
    const b = history.scan();
    const c = history.scan();
    expect(b).toBe(c);
    await Promise.all([a, b, c]);
    expect(scans).toHaveBeenCalledTimes(2);
  });

  it("scans every 60 s once started, and stops", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { history } = setup();
    const scan = vi.spyOn(history, "scan");
    history.start();
    expect(scan).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(HISTORY_SCAN_MS - 1);
    expect(scan).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(scan).toHaveBeenCalledTimes(2);
    history.stop();
    vi.advanceTimersByTime(HISTORY_SCAN_MS * 3);
    expect(scan).toHaveBeenCalledTimes(2);
    history.afterTurn();
    expect(scan).toHaveBeenCalledTimes(2);
    await history.scan();
  });

  it("scans when a turn ends", async () => {
    const p = file("x.jsonl", line("msg_1"));
    const { db, history } = setup();
    await history.scan();
    appendFileSync(p, line("msg_2"));
    history.afterTurn();
    await history.scan();
    expect(ids(db)).toEqual(["msg_1", "msg_2"]);
  });

  it("counts a hive card's worktree under its project's name", async () => {
    const repo = join(root, "hive");
    mkdirSync(join(repo, ".claude", "worktrees", "card-1"), { recursive: true });
    file("x.jsonl", line("msg_1", { cwd: join(repo, ".claude", "worktrees", "card-1") }) + line("msg_2", { cwd: repo }));
    const { history } = setup(undefined, [{ name: "claude-hive", path: repo }]);
    await history.scan();
    const top = history.read().projects["30d"].top;
    expect(top).toHaveLength(1);
    expect(top[0]).toMatchObject({ name: "claude-hive", path: repo });
  });
});

// ---------- the read ----------

const NOW = new Date(2026, 11, 4, 15, 30); // Friday 4 Dec 2026, 15:30 local
let n = 0;

function row(at: Date, o: Partial<UsageMessageRow> = {}): UsageMessageRow {
  return {
    id: `msg_${++n}`, at: at.toISOString(), session: "s", cwd: null, project: "/p/a", model: "claude-opus-5-5",
    input: 1000, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 0, output: 100, ...o,
  };
}

function counts(r: UsageMessageRow): TokenCounts {
  return { input: r.input, cacheWrite: r.cacheWrite, cacheWrite1h: r.cacheWrite1h, cacheRead: r.cacheRead, output: r.output };
}

const opus = (r: UsageMessageRow) => modelDollars(r.model, counts(r))!;
const tokensOf = (r: UsageMessageRow) => r.input + r.cacheWrite + r.cacheRead + r.output;

describe("UsageHistory.read", () => {
  it("buckets today's local hours and the last 30 local days, today last", () => {
    const { db, history } = setup();
    const nine = row(new Date(2026, 11, 4, 9, 10));
    const late = row(new Date(2026, 11, 4, 14, 59), { output: 300 });
    const lastNight = row(new Date(2026, 11, 3, 23, 59));
    const firstDay = row(new Date(2026, 10, 5, 0, 0));
    const tooOld = row(new Date(2026, 10, 4, 23, 59));
    db.addUsage("f", 1, [nine, late, lastNight, firstDay, tooOld]);
    const v = history.read(NOW.getTime());

    expect(v.hours).toHaveLength(24);
    expect(v.hours[0]!.start).toBe(new Date(2026, 11, 4, 0).toISOString());
    expect(v.hours[9]).toEqual({ start: new Date(2026, 11, 4, 9).toISOString(), dollars: opus(nine), tokens: tokensOf(nine) });
    expect(v.hours[14]!.tokens).toBe(tokensOf(late));
    expect(v.hours[15]!.tokens).toBe(0);

    expect(v.days).toHaveLength(30);
    expect(v.days[29]!.start).toBe(new Date(2026, 11, 4).toISOString());
    expect(v.days[29]!.tokens).toBe(tokensOf(nine) + tokensOf(late));
    expect(v.days[28]!.tokens).toBe(tokensOf(lastNight));
    expect(v.days[0]).toEqual({ start: new Date(2026, 10, 5).toISOString(), dollars: opus(firstDay), tokens: tokensOf(firstDay) });
    expect(v.projects["30d"].tokens).toBe(tokensOf(nine) + tokensOf(late) + tokensOf(lastNight) + tokensOf(firstDay));
    expect(v.projects.today.tokens).toBe(tokensOf(nine) + tokensOf(late));
    // The first day with figures is the oldest row's, even past the 30 days.
    expect(v.firstDay).toBe("2026-11-04");
  });

  it("puts 7 days' edge at local midnight six days before today", () => {
    const { db, history } = setup();
    const inside = row(new Date(2026, 10, 28, 0, 0));
    const outside = row(new Date(2026, 10, 27, 23, 59));
    db.addUsage("f", 1, [inside, outside]);
    const v = history.read(NOW.getTime());
    expect(v.projects["7d"].tokens).toBe(tokensOf(inside));
    expect(v.projects["30d"].tokens).toBe(tokensOf(inside) + tokensOf(outside));
    expect(v.projects.today.tokens).toBe(0);
  });

  it("lists the top 5 projects by dollars, and counts the rest", () => {
    const { db, history } = setup(undefined, [{ name: "Hive", path: "/p/hive" }]);
    const at = new Date(2026, 11, 4, 10);
    const rows = [
      row(at, { project: "/p/hive", output: 7000 }),
      row(at, { project: "/p/b", output: 6000 }),
      row(at, { project: "", output: 5000 }),
      row(at, { project: "/p/d", output: 4000 }),
      row(at, { project: "/p/e", output: 3000 }),
      row(at, { project: "/p/f", output: 2000 }),
      row(at, { project: "/p/g", output: 1000 }),
    ];
    db.addUsage("f", 1, rows);
    const today = history.read(NOW.getTime()).projects.today;
    expect(today.top.map((p) => p.name)).toEqual(["Hive", "b", "Other folders", "d", "e"]);
    expect(today.top[2]).toMatchObject({ name: "Other folders", path: null });
    expect(today.top[0]).toEqual({ name: "Hive", path: "/p/hive", dollars: opus(rows[0]!), tokens: tokensOf(rows[0]!) });
    expect(today.rest).toEqual({ count: 2, dollars: opus(rows[5]!) + opus(rows[6]!), tokens: tokensOf(rows[5]!) + tokensOf(rows[6]!) });
    expect(today.dollars).toBeCloseTo(rows.reduce((s, r) => s + opus(r), 0), 10);
    expect(today.unpriced).toBe(0);
  });

  it("keeps a model with no price out of the dollars, and counts its tokens as unpriced", () => {
    const { db, history } = setup();
    const priced = row(new Date(2026, 11, 4, 10));
    const unknown = row(new Date(2026, 11, 4, 10), { model: "claude-someday-9", input: 500, output: 0 });
    db.addUsage("f", 1, [priced, unknown]);
    const v = history.read(NOW.getTime());
    expect(v.projects.today).toMatchObject({ dollars: opus(priced), tokens: tokensOf(priced) + 500, unpriced: 500 });
    expect(v.hours[10]).toMatchObject({ dollars: opus(priced), tokens: tokensOf(priced) + 500 });
  });

  it("lays the heatmap out Monday first, by local hour, in dollars over the 30 days", () => {
    const { db, history } = setup();
    const monday = row(new Date(2026, 10, 30, 10, 20)); // Monday 30 Nov
    const friday = row(new Date(2026, 11, 4, 21, 5)); // Friday 4 Dec
    const sunday = row(new Date(2026, 10, 29, 23, 50)); // Sunday 29 Nov
    db.addUsage("f", 1, [monday, friday, sunday]);
    const heat = history.read(NOW.getTime()).heat;
    expect(heat).toHaveLength(7);
    expect(heat.every((r) => r.length === 24)).toBe(true);
    expect(heat[0]![10]).toBe(opus(monday));
    expect(heat[4]![21]).toBe(opus(friday));
    expect(heat[6]![23]).toBe(opus(sunday));
    expect(heat.flat().reduce((s, x) => s + x, 0)).toBeCloseTo(opus(monday) + opus(friday) + opus(sunday), 10);
  });

  it("has no first day with no figures", () => {
    const { history } = setup();
    const v = history.read(NOW.getTime());
    expect(v.firstDay).toBeNull();
    expect(v.projects["30d"]).toEqual({ top: [], rest: { count: 0, dollars: 0, tokens: 0 }, dollars: 0, tokens: 0, unpriced: 0 });
  });
});
