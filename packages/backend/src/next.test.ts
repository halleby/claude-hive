// Next (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md): when it ranks,
// what it stores, what it skips, how it waits for the limit and the restart, its suggestions with Add and Decline,
// Auto mode, and the hive's board, start and add it reads and calls. The ranker runs on the fake runner; the clock's
// checks run when a test runs them.
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent, Lane, NextView } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import {
  AUTO_SETTING, DECLINED_SETTING, Next, ORDER_SETTING, readRepoNotes, type Declined, type NextBoard, type RepoNotes,
  type StoredOrder,
} from "./next";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import { RestartGate } from "./restart/gate";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, settle, type FakeTurn, type TempRepo } from "./testing";
import { LimitHold } from "./usage/limitHold";

const role = (name: string): Role => ({ name, model: "sonnet", kind: "one-off", instructions: `Be the ${name}.` });
const noNotes = async (): Promise<RepoNotes> => ({ files: [], commits: [], changelog: [] });

/** A clock whose checks run only when the test says so. */
function manualClock() {
  const due: { ms: number; fn: () => void; cancelled: boolean }[] = [];
  return {
    schedule: (ms: number, fn: () => void) => {
      const task = { ms, fn, cancelled: false };
      due.push(task);
      return () => {
        task.cancelled = true;
      };
    },
    /** Runs every task due now and the ones they set, up to `ms` (the view's 200 ms and the 60 s gap included). */
    async run(ms = Number.POSITIVE_INFINITY): Promise<void> {
      for (let round = 0; round < 20; round++) {
        const now = due.filter((task) => !task.cancelled && task.ms <= ms);
        if (now.length === 0) return;
        for (const task of now) {
          due.splice(due.indexOf(task), 1);
          task.fn();
        }
        await settle();
        await settle();
      }
    },
    pending: () => due.filter((task) => !task.cancelled).length,
  };
}

type Suggested = { project: string; title: string; text: string; source: string };

describe("Next", () => {
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let limit: LimitHold;
  let gate: RestartGate;
  let clock: ReturnType<typeof manualClock>;
  let board: NextBoard;
  let started: string[];
  let added: { projectId: string; title: string; text: string }[];
  let next: Next;
  let events: HiveEvent[];
  let ids: number;

  const make = (over: { start?: (id: string) => Promise<void> } = {}) => new Next({
    db, hub, runner, role, limit, gate, cwd: "/data",
    board: () => board,
    start: over.start ?? (async (id) => {
      started.push(id);
      // Started: the idea leaves the project's ready list, and the project has a card in progress.
      board = {
        projects: board.projects.map((p) => p.ready.some((i) => i.id === id)
          ? { ...p, ready: p.ready.filter((i) => i.id !== id), inProgress: [...p.inProgress, id] }
          : p),
      };
    }),
    add: (projectId, title, text) => {
      added.push({ projectId, title, text });
      const id = `added-${added.length}`;
      board.projects.find((p) => p.id === projectId)!.ready.push({ id, title, text, parked: false });
      return id;
    },
    notes: noNotes, timer: clock.schedule, log: () => {}, newId: () => `s${++ids}`,
  });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    hub = new EventHub();
    events = [];
    hub.subscribe((event) => events.push(event));
    runner = new FakeRunner();
    clock = manualClock();
    limit = new LimitHold({ db, timer: clock.schedule });
    gate = new RestartGate();
    started = [];
    added = [];
    ids = 0;
    board = {
      projects: [
        { id: "alpha", name: "alpha", path: "/a", ready: [idea("a1"), idea("a2")], waiting: [], inProgress: [], landed: [] },
        { id: "beta", name: "beta", path: "/b", ready: [idea("b1")], waiting: [], inProgress: ["Busy"], landed: [] },
      ],
    };
    next = make();
  });
  afterEach(() => {
    next.stop();
    db.close();
  });

  function idea(id: string, parked = false) {
    return { id, title: `Idea ${id}`, text: `What ${id} does.`, parked };
  }

  /** The ranker's turn ends with this order, by the short ids its message gave, and these suggestions. */
  async function rankerReports(turn: FakeTurn, order: string[], suggestions: Suggested[] = []): Promise<void> {
    await turn.end({
      kind: "ok",
      report: { status: "done", blockedReason: null, order: order.map((id) => ({ id, reason: `Reason ${id}` })), suggestions },
    });
    await settle();
  }

  const exportCsv: Suggested = { project: "p1", title: "Export to CSV", text: "Export the list as CSV.", source: "TODO.md: Export to CSV" };

  const lastView = (): NextView => (events.filter((e) => e.type === "next.updated").at(-1) as { next: NextView }).next;

  it("ranks at start, stores the ranker's order, and sends the view", async () => {
    next.start();
    await clock.run(0);
    const turn = runner.last;
    expect(turn.request.role.name).toBe("ranker");
    expect(turn.request.cwd).toBe("/data");
    expect(turn.request.outputFormat).toBeDefined();
    expect(turn.request.strictMcp).toBe(true);
    expect(turn.request.noTools).toBe(true);
    expect(await turn.handlers.canUseTool("Bash", { command: "ls" }, new AbortController().signal)).toMatchObject({ behavior: "deny" });
    expect(turn.request.message).toContain('- id i1: "Idea a1"');
    expect(next.view().ranking).toBe(true);
    await rankerReports(turn, ["i3", "i2"]);
    const view = next.view();
    expect(view.ranking).toBe(false);
    expect(view.ideas.map((i) => [i.cardId, i.reason])).toEqual([["b1", "Reason i3"], ["a2", "Reason i2"], ["a1", null]]);
    expect(view.rankedAt).not.toBeNull();
    expect(view.line).toBeNull();
    expect(lastView().ideas[0]!.cardId).toBe("b1");
  });

  it("starts no ranker while what it reads is the same, and one when it changed, at most once a gap", async () => {
    next.start();
    await clock.run(0);
    await rankerReports(runner.last, ["i1", "i2", "i3"]);
    hub.emit({ type: "card.deleted", cardId: "x" });
    await clock.run();
    expect(runner.turns).toHaveLength(1);
    board.projects[0]!.ready.push(idea("a3"));
    hub.emit({ type: "card.deleted", cardId: "y" });
    await clock.run(0);
    expect(runner.turns).toHaveLength(1); // the gap since the last check holds it
    await clock.run();
    expect(runner.turns).toHaveLength(2);
  });

  it("Rank again ranks at once, even when nothing changed, and is refused while a ranker runs", async () => {
    next.start();
    await clock.run(0);
    await expect(next.rankNow()).rejects.toThrow("Next is ranking now.");
    await rankerReports(runner.last, ["i1"]);
    const again = next.rankNow();
    await settle();
    expect(runner.turns).toHaveLength(2);
    await rankerReports(runner.last, ["i2"]);
    expect((await again).ideas[0]!.cardId).toBe("a2");
  });

  it("Rank again during a check that only reads waits for it, then ranks", async () => {
    next.start();
    await clock.run(0);
    await rankerReports(runner.last, ["i1", "i2", "i3"]);
    // Each project's read waits until the test lets every waiting read go.
    let reads: (() => void)[] = [];
    const release = () => {
      for (const read of reads) read();
      reads = [];
    };
    next.stop();
    next = new Next({
      db, hub, runner, role, limit, gate, cwd: "/data", board: () => board, start: async () => {}, add: () => "x",
      timer: clock.schedule, log: () => {},
      notes: () => new Promise<RepoNotes>((resolve) => {
        reads.push(() => resolve({ files: [], commits: [], changelog: [] }));
      }),
    });
    next.start();
    await clock.run(0); // a check that waits on its notes
    const again = next.rankNow();
    await settle();
    expect(runner.turns).toHaveLength(1);
    release();
    await settle();
    await settle();
    release(); // the forced check's own read
    await settle();
    expect(runner.turns).toHaveLength(2);
    await rankerReports(runner.last, ["i2"]);
    expect((await again).ideas[0]!.cardId).toBe("a2");
  });

  it("waits while the limit holds, says so, and ranks once it lifts", async () => {
    limit.hit({ type: "five_hour", resetsAt: null, cardId: null, notice: "none" });
    next.start();
    await clock.run(0);
    expect(runner.turns).toHaveLength(0);
    expect(next.view().line).toBe("Next waits for the 5-hour limit, and ranks again once it lifts.");
    await expect(next.rankNow()).rejects.toThrow("The 5-hour limit holds.");
    limit.retryAll();
    await clock.run();
    expect(runner.turns).toHaveLength(1);
  });

  it("a ranker that hits the limit sets the hive's one hold, notifying nothing, and keeps the last order", async () => {
    next.start();
    await clock.run(0);
    await runner.last.end({
      kind: "error", message: "limit",
      apiError: { kind: "limit", error: "rate_limit", text: "You've hit your limit", limit: { type: "seven_day", resetsAt: null } },
    });
    await settle();
    expect(limit.standing()?.type).toBe("seven_day");
    expect(limit.notice()).toBeNull();
    expect(next.view().line).toBe("Next waits for the weekly limit, and ranks again once it lifts.");
  });

  it("waits for the restart, and checks again once its gate comes down", async () => {
    gate.raise();
    next.start();
    await clock.run(0);
    expect(runner.turns).toHaveLength(0);
    expect(next.view().line).toBe("Next waits for the restart, and ranks again after it.");
    gate.lower();
    await clock.run();
    expect(runner.turns).toHaveLength(1);
  });

  it("keeps the last order with a line when the ranker fails, and ranks the same board again on the next check", async () => {
    next.start();
    await clock.run(0);
    await rankerReports(runner.last, ["i2"]);
    db.setSetting(ORDER_SETTING, { ...db.getSetting<StoredOrder>(ORDER_SETTING)!, basis: "older" });
    const again = next.rankNow();
    await settle();
    await runner.last.end({ kind: "error", message: "The API is overloaded" });
    await again;
    expect(next.view().line).toBe("The last ranking failed: The API is overloaded. Rank again tries again.");
    expect(next.view().ideas[0]!.cardId).toBe("a2");
    hub.emit({ type: "card.deleted", cardId: "x" });
    await clock.run();
    expect(runner.turns).toHaveLength(3);
  });

  it("a blocked ranker keeps the last order, and the same board doesn't rank again", async () => {
    next.start();
    await clock.run(0);
    await runner.last.end({ kind: "ok", report: { status: "blocked", blockedReason: "Nothing makes sense", order: [], suggestions: [] } });
    await settle();
    expect(next.view().line).toBe("The ranker couldn't rank: Nothing makes sense.");
    hub.emit({ type: "card.deleted", cardId: "x" });
    await clock.run();
    expect(runner.turns).toHaveLength(1);
  });

  it("a ranker with no report keeps the last order, with a line", async () => {
    next.start();
    await clock.run(0);
    await runner.last.end({ kind: "ok" });
    await settle();
    expect(next.view().line).toBe("The ranker didn't report. Rank again tries again.");
  });

  it("starts no session with no project, and stores an empty order", async () => {
    board = { projects: [] };
    next.start();
    await clock.run(0);
    expect(runner.turns).toHaveLength(0);
    expect(next.view()).toMatchObject({ ideas: [], suggestions: [], line: null, ranking: false });
  });

  it("ranks a project with no idea that can start, for the work its notes list", async () => {
    board = { projects: [{ id: "alpha", name: "alpha", path: "/a", ready: [], waiting: [], inProgress: [], landed: [] }] };
    next.start();
    await clock.run(0);
    expect(runner.turns).toHaveLength(1);
    expect(runner.last.request.message).toContain("## Project p1: alpha");
    await rankerReports(runner.last, [], [exportCsv]);
    expect(next.view()).toMatchObject({ ideas: [], suggestions: [{ projectId: "alpha", title: "Export to CSV" }] });
  });

  describe("suggestions", () => {
    it("stores the ranker's suggestions with their projects, and sends them", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv, { ...exportCsv, project: "p9", title: "Lost" }]);
      expect(next.view().suggestions).toEqual([
        { id: "s1", projectId: "alpha", title: "Export to CSV", text: "Export the list as CSV.", source: "TODO.md: Export to CSV" },
      ]);
      expect(lastView().suggestions.map((s) => s.id)).toEqual(["s1"]);
    });

    it("Add makes the suggestion an idea in its project, says where it came from, and takes it off the list", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      const view = next.addSuggestion("s1");
      expect(added).toEqual([{
        projectId: "alpha", title: "Export to CSV",
        text: "Export the list as CSV.\n\nNext suggested this, from TODO.md: Export to CSV",
      }]);
      expect(view.suggestions).toEqual([]);
      expect(view.ideas.map((i) => i.cardId)).toContain("added-1"); // not ranked yet, until the next ranking
      expect(lastView().suggestions).toEqual([]);
    });

    it("refuses an Add or a Decline of a suggestion that's gone", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      next.declineSuggestion("s1");
      expect(() => next.addSuggestion("s1")).toThrow("That suggestion is gone: Next ranked again since.");
      expect(() => next.declineSuggestion("nope")).toThrow("That suggestion is gone");
      expect(added).toEqual([]);
    });

    it("Decline takes it off for good: it starts no ranking, the next ranking is told, and one that comes back is dropped", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      const view = next.declineSuggestion("s1");
      expect(view.suggestions).toEqual([]);
      expect(db.getSetting<Declined[]>(DECLINED_SETTING)).toMatchObject([{ projectId: "alpha", title: "Export to CSV" }]);
      hub.emit({ type: "card.deleted", cardId: "x" });
      await clock.run();
      expect(runner.turns).toHaveLength(1); // what the ranker ranks from hasn't changed
      const again = next.rankNow();
      await settle();
      expect(runner.last.request.message).toContain('## Suggestions the person declined');
      expect(runner.last.request.message).toContain('- p1: "Export to CSV"');
      await rankerReports(runner.last, ["i1"], [{ ...exportCsv, title: "export to csv" }]);
      expect((await again).suggestions).toEqual([]);
    });

    it("hides a suggestion a card of its project took on since, and refuses its Add", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      board.projects[1]!.ready.push({ id: "theirs", title: "Export to CSV", text: "Beta's own.", parked: false });
      expect(next.view().suggestions.map((s) => s.id)).toEqual(["s1"]); // another project's card covers nothing here
      board.projects[0]!.ready.push({ id: "yours", title: "export to CSV!", text: "Typed by you.", parked: false });
      expect(next.view().suggestions).toEqual([]);
      expect(() => next.addSuggestion("s1")).toThrow("A card of its project covers that work already.");
      expect(added).toEqual([]);
      expect(() => next.declineSuggestion("s1")).toThrow("That suggestion is gone"); // the refusal dropped it
    });

    it("Decline forgets the declines of a project that's gone", async () => {
      db.setSetting(DECLINED_SETTING, [
        { projectId: "gone", title: "Old", at: "2026-12-01T00:00:00Z" },
        { projectId: "beta", title: "Kept", at: "2026-12-01T00:00:00Z" },
      ]);
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      next.declineSuggestion("s1");
      expect(db.getSetting<Declined[]>(DECLINED_SETTING)!.map((d) => [d.projectId, d.title])).toEqual([
        ["beta", "Kept"], ["alpha", "Export to CSV"],
      ]);
    });

    it("drops a suggestion of work that became an idea while the ranker ran", async () => {
      next.start();
      await clock.run(0);
      board.projects[0]!.ready.push({ id: "yours", title: "Export to CSV", text: "Typed by you.", parked: false });
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      expect(next.view().suggestions).toEqual([]);
    });

    it("keeps an unanswered suggestion's id when the next ranking makes it again", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      const again = next.rankNow();
      await settle();
      await rankerReports(runner.last, ["i1"], [exportCsv, { ...exportCsv, title: "Import" }]);
      expect((await again).suggestions.map((s) => [s.id, s.title])).toEqual([["s1", "Export to CSV"], ["s2", "Import"]]);
    });

    it("a blocked or failed ranking keeps the suggestions it had", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      const again = next.rankNow();
      await settle();
      await runner.last.end({ kind: "error", message: "The API is overloaded" });
      await again;
      expect(next.view().suggestions.map((s) => s.id)).toEqual(["s1"]);
    });
  });

  it("moves Auto mode from Up next's key, and drops Up next's old order", () => {
    db.setSetting("upNextAuto", { on: true });
    db.setSetting("upNext", { order: [], rankedAt: null, basis: "old", line: null });
    next.start();
    expect(db.getSetting(AUTO_SETTING)).toEqual({ on: true });
    expect(db.getSetting("upNextAuto")).toBeUndefined();
    expect(db.getSetting("upNext")).toBeUndefined();
  });

  describe("Auto mode", () => {
    it("is off by default and starts nothing", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i2", "i1", "i3"]);
      expect(next.view().auto).toBe(false);
      expect(started).toEqual([]);
    });

    it("starts each idle project's first ranked idea after a ranking, and nothing in a busy project", async () => {
      db.setSetting(AUTO_SETTING, { on: true });
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i3", "i2", "i1"]);
      expect(started).toEqual(["a2"]);
    });

    it("never adds or starts a suggestion", async () => {
      db.setSetting(AUTO_SETTING, { on: true });
      board.projects[0]!.ready = [];
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"], [exportCsv]);
      expect(added).toEqual([]);
      expect(started).toEqual([]);
      expect(next.view().suggestions).toHaveLength(1);
    });

    it("turning it on starts what it would start, with the order it has", async () => {
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1", "i2", "i3"]);
      const view = await next.setAuto(true);
      await settle();
      expect(view.auto).toBe(true);
      expect(db.getSetting(AUTO_SETTING)).toEqual({ on: true });
      expect(started).toEqual(["a1"]);
    });

    it("never starts a parked idea, nor one not ranked yet, nor anything while the limit holds", async () => {
      board.projects[0]!.ready = [idea("a1", true), idea("a2")];
      db.setSetting(AUTO_SETTING, { on: true });
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1"]);
      expect(started).toEqual([]); // a1 was parked; a2 isn't ranked yet
      limit.hit({ type: "five_hour", resetsAt: null, cardId: null, notice: "none" });
      await next.setAuto(true);
      db.setSetting(ORDER_SETTING, { order: [{ cardId: "a2", reason: "Now" }], suggestions: [], rankedAt: null, basis: "x", line: null });
      await next.setAuto(true);
      await settle();
      expect(started).toEqual([]);
    });

    it("after a failed start, starts nothing more in that project until it has a card in progress, and says so", async () => {
      const tries: string[] = [];
      next.stop();
      next = make({
        start: async (id) => {
          tries.push(id);
          throw new Error("git failed");
        },
      });
      db.setSetting(AUTO_SETTING, { on: true });
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1", "i2"]);
      await next.setAuto(true);
      await settle();
      expect(tries).toEqual(["a1"]); // a2 is in the same project: a fetch that fails would fail it too
      expect(next.view().line).toBe("Auto mode starts nothing more in alpha: git failed. Start a card there yourself to go on.");
      expect(lastView().line).toBe(next.view().line);
      // You start a card in alpha, and it lands: the project is idle again, and Auto mode goes on, past the idea that failed.
      board.projects[0]!.inProgress = ["Yours"];
      expect(next.view().line).toBeNull();
      board.projects[0]!.inProgress = [];
      await next.setAuto(true);
      await settle();
      expect(tries).toEqual(["a1", "a2"]);
    });

    it("says nothing of a paused project while Auto mode is off", async () => {
      next.stop();
      next = make({ start: async () => Promise.reject(new Error("git failed")) });
      db.setSetting(AUTO_SETTING, { on: true });
      next.start();
      await clock.run(0);
      await rankerReports(runner.last, ["i1", "i2"]);
      expect(next.view().line).not.toBeNull();
      await next.setAuto(false);
      expect(next.view().line).toBeNull();
    });
  });
});

// The hive's side: the board Next reads, and Auto mode's start.
describe("the hive for Next", () => {
  let db: HiveDb;
  let hive: Hive;
  let repo: TempRepo;
  let other: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let projectId: string;
  let otherId: string;

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    format = makeSpecFormat();
    repo = makeRepo();
    other = makeRepo();
    hive = new Hive({
      db, hub: new EventHub(), git, runner: new FakeRunner(), probe: new FakeProbe(), role, log: () => {},
      specFormatDir: format.dir, today: () => "2026-12-12", ports: fakePorts(), apps: fakeApps(),
    });
    await hive.addProject(repo.root);
    await hive.addProject(other.root);
    const projects = hive.board().projects;
    projectId = projects.find((p) => p.path === realpathSync(repo.root))!.id;
    otherId = projects.find((p) => p.path === realpathSync(other.root))!.id;
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    other.cleanup();
    format.cleanup();
    db.close();
  });

  const place = (id: string, lane: Lane) => db.updateCard(id, { lane, state: "working" });

  it("reads the Detail of the newest dated changelog entries only, never another file in the folder", async () => {
    const dir = join(repo.root, "docs", "changelog");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "README.md"), "# How to write an entry\n\n## Detail\n- Not an entry.\n");
    writeFileSync(join(dir, "2026-12-01-older.md"), "# Older\n\n## Detail\n- Older gap.\n");
    writeFileSync(join(dir, "2026-12-10-newer.md"), "# Newer\n\n## Detail\n- Newer gap.\n");
    writeFileSync(join(dir, "2026-12-11-no-detail.md"), "# No detail\n\nJust a lead.\n");
    const notes = await readRepoNotes(repo.root);
    expect(notes.changelog).toEqual([
      { path: "docs/changelog/2026-12-10-newer.md", detail: "- Newer gap." },
      { path: "docs/changelog/2026-12-01-older.md", detail: "- Older gap." },
    ]);
  });

  // docs/changelog/2026-12-23-one-file-for-each-follow-up.md
  it("reads the follow-ups' files as one text, in name order, and has none without the folder", async () => {
    const followUps = async () => (await readRepoNotes(repo.root)).files.find((f) => f.path === "docs/follow-ups/")!.text;
    expect(await followUps()).toBeNull();
    const dir = join(repo.root, "docs", "follow-ups");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "slow-stop.md"), "# Stop is slow\n");
    writeFileSync(join(dir, "a-gap.md"), "# A gap\n\nWhy it matters.\n");
    writeFileSync(join(dir, "empty.md"), "\n");
    writeFileSync(join(dir, "notes.txt"), "Not one.");
    expect(await followUps()).toBe("docs/follow-ups/a-gap.md:\n# A gap\n\nWhy it matters.\n\ndocs/follow-ups/slow-stop.md:\n# Stop is slow");
  });

  it("lists each project's ideas that can start, the ones that wait with what they wait for, and its cards in progress", () => {
    const building = hive.createCard(projectId, "Building", "In Build.").id;
    place(building, "build");
    const landed = hive.createCard(projectId, "Landed", "Done.").id;
    place(landed, "build");
    const ready = hive.createCard(projectId, "Ready", "Can start.").id;
    const afterLanded = hive.createCard(projectId, "After landed", "Its card is on main.", null, undefined, [landed]).id;
    place(landed, "done");
    hive.createCard(otherId, "Waits", "Waits for Building.", null, undefined, [building]);
    const view = hive.nextBoard();
    const mine = view.projects.find((p) => p.id === projectId)!;
    expect(mine.ready.map((i) => i.id)).toEqual([ready, afterLanded]);
    expect(mine.ready[0]).toEqual({ id: ready, title: "Ready", text: "Can start.", parked: false });
    expect(mine.inProgress).toEqual(["Building"]);
    expect(mine.landed).toEqual(["Landed"]);
    const theirs = view.projects.find((p) => p.id === otherId)!;
    expect(theirs.ready).toEqual([]);
    expect(theirs.waiting).toEqual([{ title: "Waits", waitsFor: ["Building"] }]);
    expect(theirs.landed).toEqual([]);
    expect(theirs.path).toBe(realpathSync(other.root));
  });

  it("lists a project's landed cards newest landing first", async () => {
    const first = hive.createCard(projectId, "Made first, landed last", "x").id;
    const second = hive.createCard(projectId, "Made second, landed first", "x").id;
    place(second, "done");
    await new Promise((resolve) => setTimeout(resolve, 5));
    place(first, "done");
    expect(hive.nextBoard().projects.find((p) => p.id === projectId)!.landed)
      .toEqual(["Made first, landed last", "Made second, landed first"]);
  });

  it("starts an idea for Auto mode as Start does, and says so in its Refine chat", async () => {
    const id = hive.createCard(projectId, "Start me", "Go.").id;
    await hive.startFromNext(id);
    await settle();
    const card = hive.card(id);
    expect(card.lane).toBe("refine");
    expect(JSON.stringify(card.chat)).toContain("Next's Auto mode started this idea");
  });

  it("refuses Auto mode's start of an idea that waits, as Start does", async () => {
    const building = hive.createCard(projectId, "Building", "In Build.").id;
    place(building, "build");
    const id = hive.createCard(projectId, "Waits", "Waits.", null, undefined, [building]).id;
    await expect(hive.startFromNext(id)).rejects.toThrow("Building");
    expect(db.getCard(id)!.lane).toBe("ideas");
  });

  it("starts nothing for Auto mode once the project has a card in progress, such as one you started meanwhile", async () => {
    const started = hive.createCard(projectId, "Started by you", "In Refine.").id;
    place(started, "refine");
    const id = hive.createCard(projectId, "Next", "Waits for nothing.").id;
    await hive.startFromNext(id);
    expect(db.getCard(id)!.lane).toBe("ideas");
  });
});
