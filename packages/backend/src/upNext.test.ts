// Up next (docs/changelog/2026-12-12-up-next.md): when it ranks, what it stores, what it skips, how it waits for the
// limit and the restart, Auto mode, and the hive's board and start it reads and calls. The ranker runs on the fake
// runner; the clock's checks run when a test runs them.
import { realpathSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent, Lane, UpNextView } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import { RestartGate } from "./restart/gate";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, settle, type FakeTurn, type TempRepo } from "./testing";
import { AUTO_SETTING, ORDER_SETTING, UpNext, type RepoNotes, type StoredOrder, type UpNextBoard } from "./upNext";
import { LimitHold } from "./usage/limitHold";

const role = (name: string): Role => ({ name, model: "sonnet", kind: "one-off", instructions: `Be the ${name}.` });
const noNotes = async (): Promise<RepoNotes> => ({ files: [], commits: [] });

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

describe("Up next", () => {
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let limit: LimitHold;
  let gate: RestartGate;
  let clock: ReturnType<typeof manualClock>;
  let board: UpNextBoard;
  let started: string[];
  let upNext: UpNext;
  let events: HiveEvent[];

  const make = (over: { start?: (id: string) => Promise<void> } = {}) => new UpNext({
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
    notes: noNotes, timer: clock.schedule, log: () => {},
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
    board = {
      projects: [
        { id: "alpha", name: "alpha", path: "/a", ready: [idea("a1"), idea("a2")], waiting: [], inProgress: [] },
        { id: "beta", name: "beta", path: "/b", ready: [idea("b1")], waiting: [], inProgress: ["Busy"] },
      ],
    };
    upNext = make();
  });
  afterEach(() => {
    upNext.stop();
    db.close();
  });

  function idea(id: string, parked = false) {
    return { id, title: `Idea ${id}`, text: `What ${id} does.`, parked };
  }

  /** The ranker's turn ends with this order, by the short ids its message gave. */
  async function rankerReports(turn: FakeTurn, ...order: string[]): Promise<void> {
    await turn.end({ kind: "ok", report: { status: "done", blockedReason: null, order: order.map((id) => ({ id, reason: `Reason ${id}` })) } });
    await settle();
  }

  const lastView = (): UpNextView => (events.filter((e) => e.type === "upNext.updated").at(-1) as { upNext: UpNextView }).upNext;

  it("ranks at start, stores the ranker's order, and sends the view", async () => {
    upNext.start();
    await clock.run(0);
    const turn = runner.last;
    expect(turn.request.role.name).toBe("ranker");
    expect(turn.request.cwd).toBe("/data");
    expect(turn.request.outputFormat).toBeDefined();
    expect(turn.request.strictMcp).toBe(true);
    expect(turn.request.noTools).toBe(true);
    expect(await turn.handlers.canUseTool("Bash", { command: "ls" }, new AbortController().signal)).toMatchObject({ behavior: "deny" });
    expect(turn.request.message).toContain('- id i1: "Idea a1"');
    expect(upNext.view().ranking).toBe(true);
    await rankerReports(turn, "i3", "i2");
    const view = upNext.view();
    expect(view.ranking).toBe(false);
    expect(view.ideas.map((i) => [i.cardId, i.reason])).toEqual([["b1", "Reason i3"], ["a2", "Reason i2"], ["a1", null]]);
    expect(view.rankedAt).not.toBeNull();
    expect(view.line).toBeNull();
    expect(lastView().ideas[0]!.cardId).toBe("b1");
  });

  it("starts no ranker while what it reads is the same, and one when it changed, at most once a gap", async () => {
    upNext.start();
    await clock.run(0);
    await rankerReports(runner.last, "i1", "i2", "i3");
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
    upNext.start();
    await clock.run(0);
    await expect(upNext.rankNow()).rejects.toThrow("Up next is ranking now.");
    await rankerReports(runner.last, "i1");
    const again = upNext.rankNow();
    await settle();
    expect(runner.turns).toHaveLength(2);
    await rankerReports(runner.last, "i2");
    expect((await again).ideas[0]!.cardId).toBe("a2");
  });

  it("Rank again during a check that only reads waits for it, then ranks", async () => {
    upNext.start();
    await clock.run(0);
    await rankerReports(runner.last, "i1", "i2", "i3");
    // Each project's read waits until the test lets every waiting read go.
    let reads: (() => void)[] = [];
    const release = () => {
      for (const read of reads) read();
      reads = [];
    };
    upNext.stop();
    upNext = new UpNext({
      db, hub, runner, role, limit, gate, cwd: "/data", board: () => board, start: async () => {}, timer: clock.schedule, log: () => {},
      notes: () => new Promise<RepoNotes>((resolve) => {
        reads.push(() => resolve({ files: [], commits: [] }));
      }),
    });
    upNext.start();
    await clock.run(0); // a check that waits on its notes
    const again = upNext.rankNow();
    await settle();
    expect(runner.turns).toHaveLength(1);
    release();
    await settle();
    await settle();
    release(); // the forced check's own read
    await settle();
    expect(runner.turns).toHaveLength(2);
    await rankerReports(runner.last, "i2");
    expect((await again).ideas[0]!.cardId).toBe("a2");
  });

  it("waits while the limit holds, says so, and ranks once it lifts", async () => {
    limit.hit({ type: "five_hour", resetsAt: null, cardId: null, notice: "none" });
    upNext.start();
    await clock.run(0);
    expect(runner.turns).toHaveLength(0);
    expect(upNext.view().line).toBe("Up next waits for the 5-hour limit, and ranks again once it lifts.");
    await expect(upNext.rankNow()).rejects.toThrow("The 5-hour limit holds.");
    limit.retryAll();
    await clock.run();
    expect(runner.turns).toHaveLength(1);
  });

  it("a ranker that hits the limit sets the hive's one hold, notifying nothing, and keeps the last order", async () => {
    upNext.start();
    await clock.run(0);
    await runner.last.end({
      kind: "error", message: "limit",
      apiError: { kind: "limit", error: "rate_limit", text: "You've hit your limit", limit: { type: "seven_day", resetsAt: null } },
    });
    await settle();
    expect(limit.standing()?.type).toBe("seven_day");
    expect(limit.notice()).toBeNull();
    expect(upNext.view().line).toBe("Up next waits for the weekly limit, and ranks again once it lifts.");
  });

  it("waits for the restart, and checks again once its gate comes down", async () => {
    gate.raise();
    upNext.start();
    await clock.run(0);
    expect(runner.turns).toHaveLength(0);
    expect(upNext.view().line).toBe("Up next waits for the restart, and ranks again after it.");
    gate.lower();
    await clock.run();
    expect(runner.turns).toHaveLength(1);
  });

  it("keeps the last order with a line when the ranker fails, and ranks the same board again on the next check", async () => {
    upNext.start();
    await clock.run(0);
    await rankerReports(runner.last, "i2");
    db.setSetting(ORDER_SETTING, { ...db.getSetting<StoredOrder>(ORDER_SETTING)!, basis: "older" });
    const again = upNext.rankNow();
    await settle();
    await runner.last.end({ kind: "error", message: "The API is overloaded" });
    await again;
    expect(upNext.view().line).toBe("The last ranking failed: The API is overloaded. Rank again tries again.");
    expect(upNext.view().ideas[0]!.cardId).toBe("a2");
    hub.emit({ type: "card.deleted", cardId: "x" });
    await clock.run();
    expect(runner.turns).toHaveLength(3);
  });

  it("a blocked ranker keeps the last order, and the same board doesn't rank again", async () => {
    upNext.start();
    await clock.run(0);
    await runner.last.end({ kind: "ok", report: { status: "blocked", blockedReason: "Nothing makes sense", order: [] } });
    await settle();
    expect(upNext.view().line).toBe("The ranker couldn't rank: Nothing makes sense.");
    hub.emit({ type: "card.deleted", cardId: "x" });
    await clock.run();
    expect(runner.turns).toHaveLength(1);
  });

  it("a ranker with no report keeps the last order, with a line", async () => {
    upNext.start();
    await clock.run(0);
    await runner.last.end({ kind: "ok" });
    await settle();
    expect(upNext.view().line).toBe("The ranker didn't report. Rank again tries again.");
  });

  it("starts no session with no idea that can start, and stores an empty order", async () => {
    board = { projects: [{ id: "alpha", name: "alpha", path: "/a", ready: [], waiting: [], inProgress: [] }] };
    upNext.start();
    await clock.run(0);
    expect(runner.turns).toHaveLength(0);
    expect(upNext.view()).toMatchObject({ ideas: [], line: null, ranking: false });
  });

  describe("Auto mode", () => {
    it("is off by default and starts nothing", async () => {
      upNext.start();
      await clock.run(0);
      await rankerReports(runner.last, "i2", "i1", "i3");
      expect(upNext.view().auto).toBe(false);
      expect(started).toEqual([]);
    });

    it("starts each idle project's first ranked idea after a ranking, and nothing in a busy project", async () => {
      db.setSetting(AUTO_SETTING, { on: true });
      upNext.start();
      await clock.run(0);
      await rankerReports(runner.last, "i3", "i2", "i1");
      expect(started).toEqual(["a2"]);
    });

    it("turning it on starts what it would start, with the order it has", async () => {
      upNext.start();
      await clock.run(0);
      await rankerReports(runner.last, "i1", "i2", "i3");
      const view = await upNext.setAuto(true);
      await settle();
      expect(view.auto).toBe(true);
      expect(db.getSetting(AUTO_SETTING)).toEqual({ on: true });
      expect(started).toEqual(["a1"]);
    });

    it("never starts a parked idea, nor one not ranked yet, nor anything while the limit holds", async () => {
      board.projects[0]!.ready = [idea("a1", true), idea("a2")];
      db.setSetting(AUTO_SETTING, { on: true });
      upNext.start();
      await clock.run(0);
      await rankerReports(runner.last, "i1");
      expect(started).toEqual([]); // a1 was parked; a2 isn't ranked yet
      limit.hit({ type: "five_hour", resetsAt: null, cardId: null, notice: "none" });
      await upNext.setAuto(true);
      db.setSetting(ORDER_SETTING, { order: [{ cardId: "a2", reason: "Now" }], rankedAt: null, basis: "x", line: null });
      await upNext.setAuto(true);
      await settle();
      expect(started).toEqual([]);
    });

    it("after a failed start, starts nothing more in that project until it has a card in progress, and says so", async () => {
      const tries: string[] = [];
      upNext.stop();
      upNext = make({
        start: async (id) => {
          tries.push(id);
          throw new Error("git failed");
        },
      });
      db.setSetting(AUTO_SETTING, { on: true });
      upNext.start();
      await clock.run(0);
      await rankerReports(runner.last, "i1", "i2");
      await upNext.setAuto(true);
      await settle();
      expect(tries).toEqual(["a1"]); // a2 is in the same project: a fetch that fails would fail it too
      expect(upNext.view().line).toBe("Auto mode starts nothing more in alpha: git failed. Start a card there yourself to go on.");
      expect(lastView().line).toBe(upNext.view().line);
      // You start a card in alpha, and it lands: the project is idle again, and Auto mode goes on, past the idea that failed.
      board.projects[0]!.inProgress = ["Yours"];
      expect(upNext.view().line).toBeNull();
      board.projects[0]!.inProgress = [];
      await upNext.setAuto(true);
      await settle();
      expect(tries).toEqual(["a1", "a2"]);
    });

    it("says nothing of a paused project while Auto mode is off", async () => {
      upNext.stop();
      upNext = make({ start: async () => Promise.reject(new Error("git failed")) });
      db.setSetting(AUTO_SETTING, { on: true });
      upNext.start();
      await clock.run(0);
      await rankerReports(runner.last, "i1", "i2");
      expect(upNext.view().line).not.toBeNull();
      await upNext.setAuto(false);
      expect(upNext.view().line).toBeNull();
    });
  });
});

// The hive's side: the board Up next reads, and Auto mode's start.
describe("the hive for Up next", () => {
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

  it("lists each project's ideas that can start, the ones that wait with what they wait for, and its cards in progress", () => {
    const building = hive.createCard(projectId, "Building", "In Build.").id;
    place(building, "build");
    const landed = hive.createCard(projectId, "Landed", "Done.").id;
    place(landed, "build");
    const ready = hive.createCard(projectId, "Ready", "Can start.").id;
    const afterLanded = hive.createCard(projectId, "After landed", "Its card is on main.", null, undefined, [landed]).id;
    place(landed, "done");
    hive.createCard(otherId, "Waits", "Waits for Building.", null, undefined, [building]);
    const view = hive.upNextBoard();
    const mine = view.projects.find((p) => p.id === projectId)!;
    expect(mine.ready.map((i) => i.id)).toEqual([ready, afterLanded]);
    expect(mine.ready[0]).toEqual({ id: ready, title: "Ready", text: "Can start.", parked: false });
    expect(mine.inProgress).toEqual(["Building"]);
    const theirs = view.projects.find((p) => p.id === otherId)!;
    expect(theirs.ready).toEqual([]);
    expect(theirs.waiting).toEqual([{ title: "Waits", waitsFor: ["Building"] }]);
    expect(theirs.path).toBe(realpathSync(other.root));
  });

  it("starts an idea for Auto mode as Start does, and says so in its Refine chat", async () => {
    const id = hive.createCard(projectId, "Start me", "Go.").id;
    await hive.startFromUpNext(id);
    await settle();
    const card = hive.card(id);
    expect(card.lane).toBe("refine");
    expect(JSON.stringify(card.chat)).toContain("Up next's Auto mode started this idea");
  });

  it("refuses Auto mode's start of an idea that waits, as Start does", async () => {
    const building = hive.createCard(projectId, "Building", "In Build.").id;
    place(building, "build");
    const id = hive.createCard(projectId, "Waits", "Waits.", null, undefined, [building]).id;
    await expect(hive.startFromUpNext(id)).rejects.toThrow("Building");
    expect(db.getCard(id)!.lane).toBe("ideas");
  });

  it("starts nothing for Auto mode once the project has a card in progress, such as one you started meanwhile", async () => {
    const started = hive.createCard(projectId, "Started by you", "In Refine.").id;
    place(started, "refine");
    const id = hive.createCard(projectId, "Next", "Waits for nothing.").id;
    await hive.startFromUpNext(id);
    expect(db.getCard(id)!.lane).toBe("ideas");
  });
});
