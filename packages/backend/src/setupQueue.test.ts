// The hive's one setup queue (docs/specs/2026-12-18-worktree-setups-take-turns.md), driven through a fake runner on a
// throwaway repo: one setup runs at a time, Build, Check and Try it go first, and every way out frees the slot.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChatItem, HiveEvent } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, resetWhen } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import { RestartGate } from "./restart/gate";
import type { Role } from "./sessions/types";
import {
  EMPTY_SETUP_REPORT, FakeProbe, FakeRunner, type FakeTurn, makeRepo, makeSpecFormat, settle, waitFor, withResult, type TempRepo,
} from "./testing";
import { LimitHold, type Schedule } from "./usage/limitHold";

const brief = {
  title: "Printer font size", problem: "Labels are too small.", whoItsFor: "People with low vision",
  whatDoneLooksLike: ["Each printer has a size"], outOfScope: [], openPoints: [],
};
const plan = {
  status: "done", blockedReason: null,
  steps: [{ title: "Add the setting", detail: "A size per printer.", chunk: "core", check: "unit test" }],
  chunks: [{ name: "core", owns: ["src/fonts.ts"], model: "opus" }],
  tests: ["clamps to 8–48"],
};
const built = { status: "done", blockedReason: null, summary: "Added a font size per printer.", departures: [], issues: [], decisions: [] };
const clean = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const setupDone = {
  status: "done", blockedReason: null, installed: "npm install",
  start: [{ what: "the app", command: "PORT=5200 npm run dev", url: "http://localhost:5200" }],
  test: "npm test", shared: [], notes: "",
};
const waitsNote = (place: string) =>
  `The worktree's setup waits its turn, ${place} in the queue. One setup runs at a time across the hive.`;
const LIMIT_TEXT = "You've hit your 5-hour limit";

/** A captured timer: each wait the code asks for, never fired by itself. */
function captured(): Schedule {
  return () => () => {};
}

describe("the setup queue", { timeout: 60_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let apps: ReturnType<typeof fakeApps>;
  let gate: RestartGate;
  let limit: LimitHold;
  let events: HiveEvent[];
  let projectId: string;
  let setupLimitMs: number;
  let gitDeps: typeof git;

  /** How many reads of the setup role fail next, as a broken role file does. */
  let brokenSetup = 0;
  const role = (name: string): Role => {
    if (name === "setup" && brokenSetup > 0) {
      brokenSetup--;
      throw new Error("roles/setup.md is broken");
    }
    return { name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` };
  };
  const newHive = () => {
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    limit = new LimitHold({ db, timer: captured() });
    return new Hive({
      db, hub, git: gitDeps, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-18", ports: fakePorts(), apps, gate, limit, timer: captured(),
      // Read when each setup's run starts, so a test can change it between two setups.
      get setupLimitMs() {
        return setupLimitMs;
      },
    });
  };

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    runner.holdSetup = true;
    format = makeSpecFormat();
    repo = makeRepo();
    apps = fakeApps();
    gate = new RestartGate();
    events = [];
    brokenSetup = 0;
    setupLimitMs = 10 * 60_000;
    gitDeps = git;
    hive = newHive();
    await hive.addProject(repo.root);
    projectId = hive.board().projects[0]!.id;
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  const cardOf = (t: FakeTurn) => db.getSession(t.request.sessionId)?.cardId;
  const turnsOf = (roleName: string, cardId?: string) =>
    runner.turns.filter((t) => t.request.role.name === roleName && (!cardId || cardOf(t) === cardId));
  const lastOf = (roleName: string, cardId?: string) => turnsOf(roleName, cardId).at(-1)!;
  const setupOf = (cardId: string) => runner.setupTurns.filter((t) => cardOf(t) === cardId).at(-1);
  const notes = (id: string) => hive.card(id).chat.flatMap((c: ChatItem) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  /** The setup sessions marked running: never more than one. */
  const runningSetups = () => db.listRunningSessions().filter((s) => s.role === "setup").length;
  const places = (cardId: string) =>
    events.flatMap((e) => (e.type === "setup.place" && e.cardId === cardId ? [e.place] : []));
  const done = (t: FakeTurn) => t.end({ kind: "ok", report: EMPTY_SETUP_REPORT });

  /** A card that enters Refine: its setup joins the queue. */
  async function refine(title: string): Promise<string> {
    const card = hive.createCard(projectId, title, `Make ${title} adjustable.`);
    await hive.moveCard(card.id, "refine");
    return card.id;
  }

  /** A card in Refine whose setup turn runs. */
  async function running(title: string): Promise<string> {
    const id = await refine(title);
    await waitFor(() => !!setupOf(id));
    return id;
  }

  /** A card in Try it, built and checked, with its setup done. */
  async function inTryIt(title: string): Promise<{ id: string; worktree: string }> {
    const id = await running(title);
    await setupOf(id)!.end({ kind: "ok", report: setupDone });
    const po = lastOf("product-owner", id);
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(id, { skipMockup: true });
    const writer = lastOf("spec-writer", id);
    const worktree = hive.card(id).worktreePath!;
    writeFileSync(join(worktree, hive.card(id).spec!.path), withResult("# Printer font size\n\n## Outcome\n\n- It works.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(id);
    await lastOf("spec-reviewer", id).end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(id);
    const planner = lastOf("planner", id);
    planner.handlers.onSessionCreated();
    await planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer", id).length === 1);
    const developer = lastOf("developer", id);
    developer.handlers.onSessionCreated();
    await developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer", id).length === 1);
    await lastOf("reviewer", id).end({ kind: "ok", report: clean });
    await waitFor(() => hive.card(id).lane === "tryit");
    return { id, worktree };
  }

  it("runs one setup at a time, and starts each waiting setup when the one before it ends", async () => {
    const a = await running("A");
    const b = await refine("B");
    const c = await refine("C");
    await settle();
    expect(runner.setupTurns).toHaveLength(1);
    expect(runningSetups()).toBe(1);
    expect(notes(a).some((n) => n.includes("waits its turn"))).toBe(false);
    expect(notes(b)).toContain(waitsNote("1st"));
    expect(notes(c)).toContain(waitsNote("2nd"));
    expect(hive.card(b)).toMatchObject({ setupPlace: 1, setup: { status: "running" } });
    expect(hive.card(c).setupPlace).toBe(2);

    await done(setupOf(a)!);
    await waitFor(() => !!setupOf(b));
    expect(runner.setupTurns).toHaveLength(2);
    expect(runningSetups()).toBe(1);
    expect(hive.card(b).setupPlace).toBeNull();
    expect(hive.card(c).setupPlace).toBe(1);
    expect(places(c)).toEqual([2, 1]);

    await done(setupOf(b)!);
    await waitFor(() => !!setupOf(c));
    expect(runner.setupTurns).toHaveLength(3);
    expect(runningSetups()).toBe(1);
    await done(setupOf(c)!);
    expect(runningSetups()).toBe(0);
    expect(places(c)).toEqual([2, 1, null]);
    for (const id of [a, b, c]) expect(hive.card(id).setup?.status).toBe("done");
  });

  it("writes the join note as an aside, so a stopped card keeps its way on", async () => {
    const a = await running("A");
    await done(setupOf(a)!);
    const b = await running("B");
    // The product owner's turn fails: its error line with Retry is the card's way on.
    await lastOf("product-owner", a).end({ kind: "error", message: "Something broke" });
    await waitFor(() => hive.card(a).state === "stopped");
    expect(hive.card(a).chat.at(-1)).toMatchObject({ kind: "error", actions: ["retry"] });

    hive.setupAgain(a);
    await waitFor(() => hive.card(a).setupPlace === 1);
    expect(hive.card(a).chat.at(-1)).toMatchObject({ kind: "message", text: waitsNote("1st"), aside: true });
    expect(hive.card(a).state).toBe("stopped");
    expect(db.lastChatItem(a, "refine")).toMatchObject({ kind: "error", actions: ["retry"] });
    expect(setupOf(b)).toBeDefined();
  });

  it("puts Prepare it again in Try it before the cards in Refine", async () => {
    const t = await inTryIt("T");
    const a = await running("A");
    const b = await refine("B");
    const c = await refine("C");
    await settle();
    expect([hive.card(b).setupPlace, hive.card(c).setupPlace]).toEqual([1, 2]);

    hive.setupAgain(t.id);
    await waitFor(() => hive.card(t.id).setupPlace === 1);
    expect(places(t.id)).toEqual([1]);
    expect(notes(t.id)).toContain(waitsNote("1st"));
    expect([hive.card(b).setupPlace, hive.card(c).setupPlace]).toEqual([2, 3]);
    expect(places(b).at(-1)).toBe(2);
    expect(places(c).at(-1)).toBe(3);
    expect(hive.card(t.id).setup?.status).toBe("running");

    await done(setupOf(a)!);
    await waitFor(() => runner.setupTurns.length === 3);
    expect(cardOf(runner.setupTurns.at(-1)!)).toBe(t.id);
    expect([hive.card(b).setupPlace, hive.card(c).setupPlace]).toEqual([1, 2]);
    expect(runningSetups()).toBe(1);
  });

  it("ends a queued setup at Stop in Build: the developer starts, and the others move up", async () => {
    const t = await inTryIt("T");
    const a = await running("A");
    const b = await refine("B");
    hive.setupAgain(t.id);
    await waitFor(() => hive.card(t.id).setupPlace === 1);
    expect(hive.card(b).setupPlace).toBe(2);

    await hive.feedback(t.id, { text: "It crashes with no printers." });
    await lastOf("spec-writer", t.id).end({
      kind: "ok",
      report: {
        status: "done", blockedReason: null, reason: "A crash is a bug.",
        points: [{ what: "It crashes with no printers", kind: "bug", why: "The spec already covers no printers." }],
      },
    });
    await waitFor(() => hive.card(t.id).lane === "build");
    await waitFor(() => notes(t.id).includes("Build waits for the worktree's setup. Stop ends it, and Build goes ahead."));
    expect(turnsOf("developer", t.id)).toHaveLength(1);
    expect(hive.card(t.id).setupPlace).toBe(1);

    await hive.stop(t.id);
    await waitFor(() => turnsOf("developer", t.id).length === 2);
    expect(notes(t.id)).toContain("Preparing the worktree again didn't finish: It was stopped. The earlier setup stays.");
    expect(hive.card(t.id)).toMatchObject({ setupPlace: null, setup: { status: "done" } });
    expect(hive.card(b).setupPlace).toBe(1);
    expect(places(b).at(-1)).toBe(1);
    expect(places(t.id).at(-1)).toBeNull();
    // A's setup still runs alone, and B's starts after it, not T's.
    expect(runner.setupTurns.filter((s) => cardOf(s) === t.id)).toHaveLength(1);
    await done(setupOf(a)!);
    await waitFor(() => !!setupOf(b));
    expect(runner.setupTurns.filter((s) => cardOf(s) === t.id)).toHaveLength(1);
  });

  describe("the plan's limit", () => {
    const resetsAt = () => new Date(Date.now() + 72 * 60_000).toISOString();

    it("keeps a setup that joins under the hold waiting, with no note about the limit, and starts it at Retry all", async () => {
      limit.hit({ type: "five_hour", resetsAt: resetsAt(), cardId: null, notice: "none" });
      const a = await refine("A");
      await settle();
      expect(runner.setupTurns).toHaveLength(0);
      expect(hive.card(a)).toMatchObject({ setupPlace: 1, setup: { status: "running" } });
      expect(places(a)).toEqual([1]);
      // The product owner's own held-back line names the limit; the setup adds none.
      expect(notes(a).filter((n) => n.includes("setup") && n.includes("limit"))).toEqual([]);
      expect(notes(a)).toContain(waitsNote("1st"));

      hive.retryAll();
      await waitFor(() => !!setupOf(a));
      expect(hive.card(a).setupPlace).toBeNull();
    });

    it("refuses Prepare it again while the hold stands, naming the reset, and leaves Try it's app running", async () => {
      const t = await inTryIt("T");
      const stops = apps.stopped.filter((c) => c === t.id).length;
      const reset = resetsAt();
      limit.hit({ type: "five_hour", resetsAt: reset, cardId: null, notice: "none" });
      expect(() => hive.setupAgain(t.id)).toThrow(`The plan's 5-hour limit holds. Prepare it again after it resets ${resetWhen(reset)}.`);
      expect(hive.card(t.id)).toMatchObject({ setup: { status: "done" }, setupPlace: null });
      expect(apps.stopped.filter((c) => c === t.id)).toHaveLength(stops);

      hive.retryAll();
      limit.hit({ type: "five_hour", resetsAt: null, cardId: null, notice: "none" });
      expect(() => hive.setupAgain(t.id)).toThrow("The plan's 5-hour limit holds. Prepare it again once it lifts.");
      expect(hive.card(t.id).setup?.status).toBe("done");
    });

    it("frees the slot when a running setup hits the limit, and starts nothing more until the hold lifts", async () => {
      const a = await running("A");
      const b = await refine("B");
      await setupOf(a)!.end({
        kind: "error", message: LIMIT_TEXT,
        apiError: { kind: "limit", error: "rate_limit", text: LIMIT_TEXT, limit: { type: "five_hour", resetsAt: resetsAt() } },
      });
      await waitFor(() => hive.card(a).setup?.status === "failed");
      expect(limit.standing()).not.toBeNull();
      expect(runningSetups()).toBe(0);
      expect(setupOf(b)).toBeUndefined();
      expect(hive.card(b).setupPlace).toBe(1);

      hive.retryAll();
      // B waited longer, so it starts; A's retry joins behind it with a new ticket.
      await waitFor(() => !!setupOf(b));
      expect(hive.card(a)).toMatchObject({ setupPlace: 1, setup: { status: "running" } });
      expect(runningSetups()).toBe(1);
    });
  });

  it("waits for the restart's gate with a ticket and no held row, and starts after the gate comes down", async () => {
    gate.raise();
    const a = await refine("A");
    await settle();
    expect(runner.setupTurns).toHaveLength(0);
    expect(db.getCard(a)!.setupTicket).not.toBeNull();
    expect(db.heldForCard(a).filter((row) => row.background)).toEqual([]);
    // The page hears the place at once, so Try it's line reads "Waits its turn · 1st" while the gate is up.
    expect(places(a)).toEqual([1]);
    await waitFor(() => gate.inFlight === 0);
    gate.lower();
    hive.afterGateDown("cancel");
    await waitFor(() => !!setupOf(a));
    expect(db.getCard(a)!.setupTicket).toBeNull();
    expect(places(a)).toEqual([1, null]);
  });

  it("ends a held setup turn that can't start after the gate, and frees the slot for the next setup", async () => {
    // A's run waits in its file list until the gate is up, so its turn becomes a held row that holds the slot.
    let listed!: () => void;
    const waiting = new Promise<void>((resolve) => (listed = resolve));
    let calls = 0;
    gitDeps = {
      ...git,
      listLocalFiles: async (root: string) => {
        calls++;
        if (calls === 1) await waiting;
        return git.listLocalFiles(root);
      },
    };
    hive.close();
    hive = newHive();
    const a = await refine("A");
    const b = await refine("B");
    gate.raise();
    listed();
    await waitFor(() => db.heldForCard(a).some((row) => row.background));
    expect(hive.card(b).setupPlace).toBe(1);

    brokenSetup = 1;
    await waitFor(() => gate.inFlight === 0);
    gate.lower();
    hive.afterGateDown("cancel");
    await waitFor(() => hive.card(a).setup?.status === "failed");
    expect(hive.card(a).setup!.reason).toBe("It couldn't start: roles/setup.md is broken.");
    expect(setupOf(a)).toBeUndefined();
    await waitFor(() => !!setupOf(b));
    expect(runningSetups()).toBe(1);
  });

  it("keeps two waiting setups across a restart, and runs them one after the other", async () => {
    const a = await running("A");
    setupOf(a)!.handlers.onSessionCreated();
    const b = await refine("B");
    const c = await refine("C");
    await settle();
    hive.close();
    hive = newHive();
    hive.recoverAfterRestart();
    // A's cut-off turn is resumed and holds the slot; B and C keep their tickets.
    expect(runner.setupTurns).toHaveLength(2);
    expect(cardOf(runner.setupTurns[1]!)).toBe(a);
    for (const id of [b, c]) {
      expect(db.getCard(id)!.setupTicket).not.toBeNull();
      expect(hive.card(id).setup?.status).toBe("running");
      expect(notes(id).some((n) => n.includes("The hive stopped before it finished."))).toBe(false);
    }
    expect([hive.card(b).setupPlace, hive.card(c).setupPlace]).toEqual([1, 2]);

    await done(runner.setupTurns[1]!);
    await waitFor(() => !!setupOf(b));
    expect(runningSetups()).toBe(1);
    expect(setupOf(c)).toBeUndefined();
    await done(setupOf(b)!);
    await waitFor(() => !!setupOf(c));
    await done(setupOf(c)!);
    for (const id of [a, b, c]) expect(hive.card(id).setup?.status).toBe("done");
  });

  describe("Park, Drop and Delete", () => {
    const ways = {
      Park: (id: string) => hive.park(id),
      Drop: (id: string) => hive.drop(id),
      Delete: (id: string) => hive.deleteCard(id),
    } as const;

    for (const [name, out] of Object.entries(ways)) {
      it(`${name} takes a waiting setup out, and the cards behind it move up`, async () => {
        const a = await running("A");
        const b = await refine("B");
        const c = await refine("C");
        await settle();
        expect(hive.card(c).setupPlace).toBe(2);
        await out(b);
        expect(hive.card(c).setupPlace).toBe(1);
        expect(places(c).at(-1)).toBe(1);
        if (name !== "Delete") expect(db.getCard(b)!.setupTicket).toBeNull();
        await done(setupOf(a)!);
        await waitFor(() => !!setupOf(c));
        expect(setupOf(b)).toBeUndefined();
      });

      it(`${name} frees the slot of a running setup, and the next setup starts`, async () => {
        const a = await running("A");
        const b = await refine("B");
        await settle();
        await out(a);
        await waitFor(() => !!setupOf(b));
        expect(hive.card(b).setupPlace).toBeNull();
        expect(places(b).at(-1)).toBeNull();
      });
    }
  });

  it("stops a setup hung before its session at 10 minutes, starts the next, and starts no session when the step returns", async () => {
    let release!: () => void;
    const hung = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    gitDeps = {
      ...git,
      listLocalFiles: async (root: string) => {
        calls++;
        if (calls === 1) await hung;
        return git.listLocalFiles(root);
      },
    };
    setupLimitMs = 200;
    hive.close();
    hive = newHive();
    const a = await refine("A");
    // B's run starts after A's ends, with its full 10 minutes.
    setupLimitMs = 10 * 60_000;
    const b = await refine("B");
    await waitFor(() => hive.card(a).setup?.status === "failed");
    expect(hive.card(a).setup!.reason).toBe("It ran longer than 20 minutes and was stopped.");
    await waitFor(() => !!setupOf(b));
    release();
    await new Promise((r) => setTimeout(r, 50));
    await settle();
    expect(setupOf(a)).toBeUndefined();
    expect(runner.setupTurns).toHaveLength(1);
  });

  it("interrupts a setup turn that runs past its 10 minutes, and starts the next setup", async () => {
    // Steps before the session that return at once, so the run's limit falls inside its turn.
    gitDeps = {
      ...git,
      ensureDataFolder: async (worktree: string) => join(worktree, ".hive-data"),
      listLocalFiles: async () => ({ candidates: [], junk: [] }),
    };
    setupLimitMs = 1_000;
    hive.close();
    hive = newHive();
    const a = await running("A");
    setupLimitMs = 10 * 60_000;
    const b = await refine("B");
    await waitFor(() => setupOf(a)!.interrupted);
    await waitFor(() => hive.card(a).setup?.status === "failed");
    expect(hive.card(a).setup!.reason).toBe("It ran longer than 20 minutes and was stopped.");
    await waitFor(() => !!setupOf(b));
    expect(runningSetups()).toBe(1);
  });
});
