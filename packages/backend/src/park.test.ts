// Park: send a card back to Ideas (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md), as the fork does it
// (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Park): refusals for Pause and the restart, a paused
// card and one that waits for the limit, the fork's per-start fields reset, and a worktree removal that fails still
// finishing the Park. Driven through a fake runner on a throwaway repo. Ported from Martin's park.test.ts.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { waitProject, type ChatItem, type HiveEvent } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, type GitService } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role, TurnOutcome } from "./sessions/types";
import { LimitHold, type Schedule } from "./usage/limitHold";
import { FakeProbe, FakeRunner, type FakeTurn, keeperReport, makeRepo, makeSpecFormat, settle, waitFor, type TempRepo, withResult } from "./testing";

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
const noFindings = { status: "done", blockedReason: null, summary: "", findings: [] };
const message = { status: "done", blockedReason: null, subject: "Printers get their own font size", body: "Each printer keeps a size." };
const SPEC = withResult("# Printer font size\n\nThe spec as signed off.\n");
const LIMIT_TEXT = "You've hit your 5-hour limit · resets 3:50pm (Europe/Copenhagen)";
const limitHit: TurnOutcome = {
  kind: "error", message: LIMIT_TEXT,
  apiError: { kind: "limit", error: "rate_limit", text: LIMIT_TEXT, limit: { type: "five_hour", resetsAt: null } },
};
const OUT_OF_LANE = "Park sends a card back to Ideas from Refine through Try it.";

/** A captured timer: each wait the code asks for, fired by hand. */
function captured() {
  const timers: { ms: number; fn: () => void; done: boolean }[] = [];
  const timer: Schedule = (ms, fn) => {
    const t = { ms, fn, done: false };
    timers.push(t);
    return () => (t.done = true);
  };
  return { timer, pending: () => timers.filter((t) => !t.done) };
}

/** A turn that ignores Stop, as a stuck session might: it ends only when the test says so, or is killed. */
function stubborn(turn: FakeTurn): FakeTurn {
  turn.interrupt = async () => {
    turn.interrupted = true;
  };
  return turn;
}

describe("Park", { timeout: 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let hub: EventHub;
  let events: HiveEvent[];
  let apps: ReturnType<typeof fakeApps>;
  let ports: ReturnType<typeof fakePorts>;
  let limit: LimitHold;
  let projectId: string;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: ["spec-reviewer", "committer"].includes(name) ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = (
    gitService: GitService = git, extra: { parkWaitMs?: number; parkRemoveRetry?: { tries: number; overMs: number } } = {},
  ) => {
    limit = new LimitHold({ db, timer: captured().timer });
    return new Hive({
      db, hub, git: gitService, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-05", apps, ports, limit, timer: captured().timer, ...extra,
    });
  };

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    hub = new EventHub();
    events = [];
    hub.subscribe((e) => events.push(e));
    format = makeSpecFormat();
    repo = makeRepo();
    apps = fakeApps();
    ports = fakePorts();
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

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;
  const lines = (chat: ChatItem[]) => chat.map((c) => (c.kind === "message" ? c.text : c.message));
  const refusal = async (p: () => Promise<unknown>) => {
    try {
      await p();
    } catch (error) {
      return [(error as { status: number }).status, (error as Error).message];
    }
    return null;
  };
  /** A moment, so the next start's rows are written after the Park's stamp, as a person's Start always is. */
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  const branches = (pattern: string) => repo.git("branch", "--list", pattern).split("\n").map((b) => b.replace(/^[*+ ]+/, "").trim())
    .filter(Boolean);

  /** A card in Refine, its product owner's turn running and its setup done. */
  async function inRefine(title = "Font") {
    const card = hive.createCard(projectId, title, "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status !== "running");
    const po = runner.last;
    po.handlers.onSessionCreated();
    const detail = hive.card(card.id);
    return { id: card.id, po, worktree: detail.worktreePath!, branch: detail.branch! };
  }

  /** A card in Spec with a written spec, the spec writer's turn ended. */
  async function inSpec(title = "Font") {
    const s = await inRefine(title);
    await s.po.request.hiveTools!.writeBrief!(brief);
    await s.po.end();
    await hive.good(s.id, { skipMockup: true });
    const writer = runner.last;
    const specPath = hive.card(s.id).spec!.path;
    writeFileSync(join(s.worktree, specPath), SPEC);
    writer.handlers.onSessionCreated();
    await writer.end();
    return { ...s, writer, specPath };
  }

  /** A card whose spec is signed off, its planner running. */
  async function inPlan(title = "Font") {
    const s = await inSpec(title);
    hive.review(s.id);
    await runner.last.end({ kind: "ok", report: noFindings });
    await hive.signoff(s.id);
    const planner = runner.last;
    planner.handlers.onSessionCreated();
    return { ...s, planner };
  }

  /** A card in Build, its developer's first turn running. */
  async function inBuild(title = "Font") {
    const s = await inPlan(title);
    await s.planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    await waitFor(() => !(hive as unknown as { starting: Set<string> }).starting.has(s.id));
    return { ...s, developer };
  }

  /** A card in Check, its first reviewer running. */
  async function inCheck() {
    const s = await inBuild();
    await s.developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer").length === 1);
    const reviewer = lastOf("reviewer");
    reviewer.handlers.onSessionCreated();
    return { ...s, reviewer };
  }

  /** A card in Try it: Check passed. */
  async function inTryIt() {
    const s = await inCheck();
    await s.reviewer.end({ kind: "ok", report: clean });
    await waitFor(() => hive.card(s.id).lane === "tryit");
    return s;
  }

  describe("from Build while the developer runs (How to verify: Park)", () => {
    it("stops the developer, commits its work to the branch, removes the worktree and keeps the branch", async () => {
      const { id, developer, worktree, branch, specPath } = await inBuild();
      writeFileSync(join(worktree, "half-done.ts"), "export const size = 1;\n");
      events.length = 0;

      const summary = await hive.park(id);

      expect(developer.interrupted).toBe(true);
      expect(summary).toMatchObject({ id, lane: "ideas", state: "needs-you", title: "Font", parkCount: 1 });
      const card = db.getCard(id)!;
      expect(card).toMatchObject({
        lane: "ideas", state: "needs-you", title: "Font", ideaTitle: "Font", branch: null, worktreePath: null, port: null,
        setup: null, brief: null, specPath: null, plan: null, build: null, check: null, amendment: null, checklist: null,
        reviewedSpecHash: null, keeperRounds: 0, judging: null, waiting: null,
      });
      expect(card.parkedAt).not.toBeNull();
      // The branch is kept, its tip is the checkpoint, and it holds the developer's uncommitted file.
      expect(branches(branch)).toEqual([branch]);
      expect(repo.git("log", "-1", "--format=%s", branch)).toBe("Parked (unfinished): Printer font size");
      expect(repo.git("show", `${branch}:half-done.ts`)).toBe("export const size = 1;");
      expect(existsSync(worktree)).toBe(false);
      // The park event, and the page told.
      expect(db.eventsOf(id, ["park"], { all: true })).toEqual([{
        type: "park", at: card.parkedAt, data: { lane: "build", branch, specPath, mockup: null },
      }]);
      expect(events).toContainEqual({ type: "card.updated", card: expect.objectContaining({ id, lane: "ideas", parkCount: 1 }) });
      expect(hive.card(id).parks).toEqual([{ lane: "build", branch, at: card.parkedAt }]);
      // The card page shows nothing of the earlier start.
      expect(hive.card(id)).toMatchObject({ chat: [], issues: [], decisions: [], pending: null, turnRunning: false });
      expect(hive.card(id).history).toMatchObject({ plans: [], builds: [], checks: [] });
    });

    it("leaves the turn's row ended, and the session no longer running", async () => {
      const { id, developer } = await inBuild();
      await hive.park(id);
      const session = db.getSession(developer.request.sessionId)!;
      expect(session.turnRunning).toBe(false);
      expect(db.lastTurnFor(session.id)!.outcome).toBe("stopped");
      expect(db.lastTurnFor(session.id)!.endedAt).not.toBeNull();
    });
  });

  describe("the Card Moves rows", () => {
    it("parks from Refine with the product owner and the setup running", async () => {
      runner.holdSetup = true;
      const card = hive.createCard(projectId, "Font", "Make the printer font adjustable.");
      await hive.moveCard(card.id, "refine");
      await waitFor(() => runner.setupTurns.length === 1);
      const setup = runner.setupTurns[0]!;
      const po = runner.last;
      await hive.park(card.id);
      expect(po.interrupted).toBe(true);
      expect(setup.interrupted).toBe(true);
      expect(db.getCard(card.id)).toMatchObject({ lane: "ideas", setup: null, port: null });
    });

    it("parks from Spec while the blind review runs", async () => {
      const s = await inSpec();
      hive.review(s.id);
      const review = runner.last;
      expect(review.request.role.name).toBe("spec-reviewer");
      await hive.park(s.id);
      expect(review.interrupted).toBe(true);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", specPath: null, reviewedSpecHash: null, signoffAfterReview: false });
      expect(db.eventsOf(s.id, ["park"], { all: true })[0]!.data).toMatchObject({ lane: "spec", specPath: s.specPath });
    });

    it("parks from Plan while the planner runs", async () => {
      const s = await inPlan();
      await hive.park(s.id);
      expect(s.planner.interrupted).toBe(true);
      expect(db.getCard(s.id)!.lane).toBe("ideas");
    });

    it("parks from Build while the spec keeper judges a block", async () => {
      const s = await inBuild();
      await s.developer.end({ kind: "ok", report: { ...built, status: "blocked", blockedReason: "No printers table." } });
      await waitFor(() => turnsOf("spec-writer").length === 2);
      const keeper = lastOf("spec-writer");
      expect(db.getCard(s.id)!.judging?.kind).toBe("blocking");
      await hive.park(s.id);
      expect(keeper.interrupted).toBe(true);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", judging: null, blockJudged: false });
    });

    it("parks from Check while the reviewer runs", async () => {
      const s = await inCheck();
      await hive.park(s.id);
      expect(s.reviewer.interrupted).toBe(true);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", check: null, checkRun: null });
    });

    it("parks from Try it, stopping the app the hive runs and sweeping the ports", async () => {
      const s = await inTryIt();
      const port = db.getCard(s.id)!.port!;
      apps.stopped.length = 0;
      ports.stopped.length = 0;
      await hive.park(s.id);
      expect(apps.stopped).toContain(s.id);
      expect(ports.stopped.some((p) => p.worktree === s.worktree && p.ports[0] === port)).toBe(true);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", appStopped: false });
    });

    it("refuses from Ideas, Ship and Done, in the spec's words", async () => {
      const idea = hive.createCard(projectId, "Idea", "Just an idea.");
      expect(await refusal(() => hive.park(idea.id))).toEqual([409, OUT_OF_LANE]);
      for (const lane of ["ship", "done"] as const) {
        db.updateCard(idea.id, { lane });
        expect(await refusal(() => hive.park(idea.id))).toEqual([409, OUT_OF_LANE]);
      }
    });

    it("refuses during another move, while Build brings in main, while Pause or Resume runs, and for a card being deleted", async () => {
      const s = await inRefine();
      const internals = hive as unknown as { moving: Set<string>; starting: Set<string>; deleting: Set<string>; pauseBusy: Set<string> };
      internals.moving.add(s.id);
      expect(await refusal(() => hive.park(s.id))).toEqual([409, "This card is already moving."]);
      internals.moving.delete(s.id);
      internals.starting.add(s.id);
      expect(await refusal(() => hive.park(s.id))).toEqual([409, "Build is bringing in main. Park once the developer runs."]);
      internals.starting.delete(s.id);
      internals.pauseBusy.add(s.id);
      expect(await refusal(() => hive.park(s.id))).toEqual([409, "The card is pausing or resuming. Park it in a moment."]);
      internals.pauseBusy.delete(s.id);
      internals.deleting.add(s.id);
      expect(await refusal(() => hive.park(s.id))).toEqual([404, "No such card."]);
      internals.deleting.delete(s.id);
      expect(db.getCard(s.id)!.lane).toBe("refine");
    });

    it("refuses while the card holds turns for the restart", async () => {
      const s = await inRefine();
      db.insertHeld({ cardId: s.id, sessionId: s.po.request.sessionId, what: "turn", message: "Hold on.", origin: "you" });
      expect(await refusal(() => hive.park(s.id))).toEqual([409, "The card waits for the restart. Park it after the restart."]);
      expect(db.getCard(s.id)!.lane).toBe("refine");
    });
  });

  describe("what Park closes", () => {
    it("withdraws an open question, notes it, and leaves the Park line in the lane it left", async () => {
      const s = await inBuild();
      void s.developer.handlers.canUseTool("AskUserQuestion", {
        questions: [{ question: "Round up or down?", header: "Rounding", multiSelect: false, options: [{ label: "Up", description: "" }] }],
      }, new AbortController().signal);
      await settle();
      const item = db.openPendingFor(s.id)!;
      expect(hive.forYou().items.some((i) => i.card.id === s.id)).toBe(true);
      events.length = 0;

      await hive.park(s.id);

      expect(db.openPendingFor(s.id)).toBeUndefined();
      const answer = db.db.prepare("SELECT answer FROM pending_items WHERE id = ?").get(item.id) as { answer: string };
      expect(JSON.parse(answer.answer)).toEqual({ withdrawn: true });
      expect(events).toContainEqual({ type: "pending.updated", cardId: s.id, pending: null });
      // An Ideas card waiting for nothing isn't on Home.
      expect(hive.forYou().items.some((i) => i.card.id === s.id)).toBe(false);
      const build = db.chatsByLane(s.id, ["build"], { all: true }).build!;
      expect(lines(build).slice(-2)).toEqual([
        "Not answered, the card was parked:\nRound up or down?",
        `Parked. The work is kept on ${s.branch}.`,
      ]);
      // Park closes it before its move, so the lane change finds nothing left to close and adds no second line
      // (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Closing on a lane change).
      expect(lines(build).filter((l) => l.startsWith("Not answered"))).toEqual(["Not answered, the card was parked:\nRound up or down?"]);
    });

    it("parks every issue nobody settled, and leaves the settled ones", async () => {
      const s = await inBuild();
      for (const status of ["open", "judged", "severe", "waiting", "held", "kept", "spec-fixed"]) {
        const issue = db.addIssue(s.id, { foundIn: "build", where: "Design", problem: status, guess: "x" });
        db.setIssueStatus([issue], status as never);
      }
      await hive.park(s.id);
      expect(db.issuesFor(s.id, { all: true }).map((i) => [i.problem, i.status])).toEqual([
        ["open", "parked"], ["judged", "parked"], ["severe", "parked"], ["waiting", "parked"], ["held", "parked"],
        ["kept", "kept"], ["spec-fixed", "spec-fixed"],
      ]);
      expect(hive.card(s.id).issues).toEqual([]);
    });

    it("resets every one of the fork's per-start fields", async () => {
      const s = await inCheck();
      db.updateCard(s.id, {
        size: { size: "small", by: "product-owner", reason: "One setting.", at: new Date().toISOString() },
        route: { route: "spec", reason: "Nothing to show.", recommended: [], skip: ["plan"], flipped: [] },
        ticks: { "Open it.": "pass" },
        onceActive: true,
        turnStatus: { status: "waiting", waitingFor: "your reply" },
        seed: {
          state: "ready", lane: "check", reason: null, summary: "Two printers.", made: ["Two printers"], where: ".hive-data/",
          rules: [], startedAt: null, endedAt: null, changed: [],
        },
        checkRun: { round: 1, reviewer: { summary: "Fine.", bugs: [], smallBugs: [], issues: [] }, bullets: null, url: null },
        smallBugsSent: [{ where: "README.md:2", problem: "A typo." }],
      });
      await hive.park(s.id);
      expect(db.getCard(s.id)).toMatchObject({
        lane: "ideas", paused: null, size: null, route: null, ticks: {}, onceActive: false, turnStatus: null, seed: null,
        checkRun: null, smallBugsSent: [],
      });
      // The old size stays in History, through its size events read with all.
    });

    it("keeps the earlier start's size in History, while the card page shows only the new start's", async () => {
      const s = await inRefine();
      await s.po.request.hiveTools!.sizeCard!({
        size: "small", sizeReason: "One setting on one page.", route: "spec", routeReason: "Nothing new to see.", skip: [],
      });
      await hive.park(s.id);
      expect(hive.card(s.id).sizes).toEqual([]);
      const history = await hive.cardVisits(s.id);
      expect(history.sizes).toMatchObject([{ size: "small", by: "product-owner", reason: "One setting on one page." }]);
    });
  });

  describe("the fork's Pause and limit", () => {
    it("parks a paused card: the paused turn is dropped, and the paused span closes", async () => {
      const s = await inBuild();
      writeFileSync(join(s.worktree, "half-done.ts"), "export const size = 1;\n");
      await hive.pause(s.id);
      expect(db.getCard(s.id)!.paused).not.toBeNull();
      const turns = runner.turns.length;
      await hive.park(s.id);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", paused: null, worktreePath: null });
      expect(db.pausedSpansFor(s.id).every((span) => span.toAt !== null)).toBe(true);
      expect(runner.turns.length).toBe(turns);
      expect(repo.git("log", "-1", "--format=%s", s.branch)).toBe("Parked (unfinished): Printer font size");
    });

    it("parks a paused card whose setup Pause left to finish: Park stops the setup and waits for it", async () => {
      const s = await inBuild();
      runner.holdSetup = true;
      hive.setupAgain(s.id);
      await waitFor(() => runner.setupTurns.length === 2);
      const setup = runner.setupTurns[1]!;
      await hive.pause(s.id);
      expect(setup.interrupted).toBe(false);
      await hive.park(s.id);
      expect(setup.interrupted).toBe(true);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", paused: null, setup: null });
    });

    it("cancels a limit wait: the header's count drops, and a lift starts nothing on the parked card", async () => {
      const s = await inBuild();
      await s.developer.end(limitHit);
      await waitFor(() => db.getCard(s.id)!.waiting !== null);
      expect(hive.limitWaiting()).toBe(1);
      await hive.park(s.id);
      expect(db.getCard(s.id)!.waiting).toBeNull();
      expect(hive.limitWaiting()).toBe(0);
      const before = runner.turns.length;
      hive.retryAll();
      await settle();
      expect(runner.turns.length).toBe(before);
      expect(db.getCard(s.id)!.lane).toBe("ideas");
    });

    it("cancels an API wait's timer", async () => {
      const s = await inBuild();
      await s.developer.end({
        kind: "error", message: "API Error: Overloaded", apiError: { kind: "passing", error: "overloaded", text: "API Error: Overloaded" },
      });
      await waitFor(() => db.getCard(s.id)!.waiting?.kind === "api");
      await hive.park(s.id);
      expect(db.getCard(s.id)!.waiting).toBeNull();
      expect((hive as unknown as { apiTimers: Map<string, unknown> }).apiTimers.has(s.id)).toBe(false);
    });
  });

  describe("a stopped turn that outlives the wait", () => {
    it("goes on after parkWaitMs, and the turn's late writes and end reach nothing", async () => {
      hive.close();
      hive = newHive(git, { parkWaitMs: 50 });
      const s = await inRefine();
      const po = stubborn(s.po);
      await hive.park(s.id);
      expect(po.interrupted).toBe(true);
      expect(db.getCard(s.id)!.lane).toBe("ideas");
      const sessionId = po.request.sessionId;
      expect(db.getSession(sessionId)!.turnRunning).toBe(true);
      const rows = () => db.chatsByLane(s.id, ["refine"], { all: true }).refine?.length ?? 0;
      const written = rows();

      po.handlers.onTextBlock("A late thought.");
      expect(await po.request.hiveTools!.writeBrief!(brief)).toBe("Not saved: the card was parked.");
      expect(await po.request.hiveTools!.setStatus!({ status: "ready" })).toBe("Not recorded: the card was parked.");
      await po.end({ kind: "ok" });
      await settle();

      expect(rows()).toBe(written);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", brief: null, turnStatus: null, state: "needs-you" });
      expect(db.getSession(sessionId)!.turnRunning).toBe(false);
      expect(db.lastTurnFor(sessionId)!.endedAt).not.toBeNull();
      expect((hive as unknown as { parkedSessions: Set<string> }).parkedSessions.has(sessionId)).toBe(false);
    });
  });

  describe("when git fails", () => {
    it("leaves the card as Stop would when the checkpoint fails: the note, the role's own stopped line, and a 409", async () => {
      hive.close();
      hive = newHive({ ...git, commitAll: async () => { throw new Error("index.lock exists"); } });
      const s = await inBuild();
      const result = await refusal(() => hive.park(s.id));
      expect(result![0]).toBe(409);
      expect(result![1]).toMatch(/^Park didn't finish: Index\.lock exists\.?$/i);
      const card = hive.card(s.id);
      expect(card).toMatchObject({ lane: "build", state: "needs-you", worktreePath: s.worktree, branch: s.branch, parkCount: 0 });
      expect(existsSync(s.worktree)).toBe(true);
      expect(lines(card.chat).slice(-2)).toEqual([
        expect.stringMatching(/^Park didn't finish: .*The card's work is still on its branch and in its worktree\.$/),
        "The developer was stopped.",
      ]);
      expect(card.chat.at(-1)).toMatchObject({ kind: "error", actions: ["retry"] });
      expect(db.getCard(s.id)!.parkedAt).toBeNull();
      // Retry works afterwards: the same developer carries on.
      hive.retry(s.id);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.sessionId).toBe(s.developer.request.sessionId);
    });

    it("starts a Try it card's app again when the checkpoint fails", async () => {
      hive.close();
      hive = newHive({
        ...git,
        commitAll: async (worktree: string, msg: string) => {
          if (msg.startsWith("Parked")) throw new Error("disk full");
          return git.commitAll(worktree, msg);
        },
      });
      const s = await inTryIt();
      const started = apps.started.length;
      await refusal(() => hive.park(s.id));
      expect(db.getCard(s.id)!.lane).toBe("tryit");
      expect(apps.stopped).toContain(s.id);
      await waitFor(() => apps.started.length > started);
      expect(apps.started.at(-1)!.cardId).toBe(s.id);
    });

    // docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Park: a removal that fails finishes the Park anyway.
    it("finishes the Park when the worktree removal keeps failing: Ideas, no worktree path, and the note", async () => {
      hive.close();
      const removals: string[] = [];
      hive = newHive(
        { ...git, removeWorktree: async (_root: string, path: string) => { removals.push(path); throw new Error("busy"); } },
        { parkRemoveRetry: { tries: 2, overMs: 10 }, parkWaitMs: 50 },
      );
      const s = await inBuild();
      // A developer that ignores Stop, still alive after the wait: Park kills it before trying the removal again.
      const developer = stubborn(s.developer);
      writeFileSync(join(s.worktree, "half-done.ts"), "export const size = 1;\n");

      const summary = await hive.park(s.id);

      expect(summary).toMatchObject({ lane: "ideas", parkCount: 1 });
      expect(developer.killed).toBe(true);
      expect(removals.length).toBeGreaterThanOrEqual(2);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", worktreePath: null, branch: null, parkedAt: expect.any(String) });
      expect(db.chatFor(s.id, "ideas").map((c) => (c.kind === "message" ? c.text : c.message))).toContain(
        `Park couldn't remove the folder ${s.worktree}. Remove it by hand once nothing uses it.`);
      // The checkpoint is on the branch, and Start uses a new slug.
      expect(repo.git("log", "-1", "--format=%s", s.branch)).toBe("Parked (unfinished): Printer font size");
      expect(repo.git("show", `${s.branch}:half-done.ts`)).toBe("export const size = 1;");
    });
  });

  describe("restarts", () => {
    it("finishes a Park the restart cut off after git, pruning the missing worktree", async () => {
      const s = await inBuild();
      await s.developer.end({ kind: "ok", report: { ...built, status: "blocked", blockedReason: "x" } });
      await waitFor(() => turnsOf("spec-writer").length === 2);
      await lastOf("spec-writer").end({ kind: "ok", report: keeperReport(lastOf("spec-writer").request.message) });
      await waitFor(() => hive.card(s.id).state === "needs-you");
      repo.git("worktree", "remove", "--force", s.worktree);
      expect(existsSync(s.worktree)).toBe(false);
      await hive.park(s.id);
      expect(db.getCard(s.id)!.lane).toBe("ideas");
      expect(repo.git("worktree", "list")).not.toContain(s.worktree);
      expect(branches(s.branch)).toEqual([s.branch]);
    });

    it("clears a parked card's lingering session without resuming it or adding a line", async () => {
      hive.close();
      hive = newHive(git, { parkWaitMs: 20 });
      const s = await inBuild();
      stubborn(s.developer);
      await hive.park(s.id);
      expect(db.getSession(s.developer.request.sessionId)!.turnRunning).toBe(true);
      const rows = db.chatsByLane(s.id, ["build", "ideas"], { all: true });
      const before = runner.turns.length;

      hive.close();
      hive = newHive();
      await hive.putBackAfterRestart();
      hive.recoverAfterRestart();
      await settle();

      expect(db.getSession(s.developer.request.sessionId)!.turnRunning).toBe(false);
      expect(runner.turns.length).toBe(before);
      expect(db.chatsByLane(s.id, ["build", "ideas"], { all: true })).toEqual(rows);
      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", state: "needs-you" });
    });
  });

  describe("starting again", () => {
    it("begins fresh on hive/<slug>-2 from the latest main, with a new product owner that reads only the idea", async () => {
      const s = await inBuild();
      await hive.park(s.id);
      hive.updateIdea(s.id, { title: "Font", text: "Make the printer font adjustable, per printer.", waitsFor: [] });
      writeFileSync(join(repo.root, "news.txt"), "new on main\n");
      repo.git("add", "news.txt");
      repo.git("commit", "-q", "-m", "news on main");
      await tick();

      await hive.moveCard(s.id, "refine");
      await waitFor(() => hive.card(s.id).setup?.status !== "running");

      const card = hive.card(s.id);
      expect(card.branch).toBe(`${s.branch}-2`);
      expect(existsSync(card.worktreePath!)).toBe(true);
      expect(existsSync(join(card.worktreePath!, "news.txt"))).toBe(true);
      expect(card.port).not.toBeNull();
      const po = lastOf("product-owner");
      expect(po.request.sessionId).not.toBe(s.po.request.sessionId);
      expect(po.request.resume).toBe(false);
      expect(po.request.message).toContain("Make the printer font adjustable, per printer.");
      expect(po.request.message).not.toContain("Labels are too small.");
      expect(po.request.message).not.toContain(s.specPath);
      // Refine's chat holds only the new opening, and the card page only the new start.
      expect(card.chat.every((c) => c.at > db.getCard(s.id)!.parkedAt!)).toBe(true);
      expect(lines(card.chat)).not.toContain(`Parked. The work is kept on ${s.branch}.`);
      expect(card.history).toMatchObject({ plans: [], builds: [], checks: [] });
      expect(card.brief).toBeNull();
      expect(card.parks).toHaveLength(1);
      expect(card.size).toBeNull();
      // Both branches are there: the parked one with its checkpoint, and the new start's.
      expect(branches("hive/font*").sort()).toEqual([s.branch, `${s.branch}-2`].sort());

      const { visits } = await hive.cardVisits(s.id);
      expect(visits.map((v) => [v.lane, v.n])).toEqual([
        ["ideas", 1], ["refine", 1], ["spec", 1], ["plan", 1], ["build", 1], ["ideas", 2], ["refine", 2],
      ]);
    });

    it("takes the next free number when hive/<slug>-2 is already there", async () => {
      const s = await inRefine();
      await hive.park(s.id);
      repo.git("branch", `${s.branch}-2`);
      await tick();
      await hive.moveCard(s.id, "refine");
      expect(hive.card(s.id).branch).toBe(`${s.branch}-3`);
    });
  });

  describe("waits for", () => {
    it("leaves an idea that waits for the parked card waiting, with the lane Ideas", async () => {
      const s = await inBuild();
      const idea = hive.createCard(projectId, "Phase 2", "Builds on it.", null, undefined, [s.id]);
      await hive.park(s.id);
      expect(hive.board().cards.find((c) => c.id === idea.id)!.waitsFor).toEqual([
        { id: s.id, title: "Font", lane: "ideas", project: waitProject(hive.board().projects.find((p) => p.id === projectId)!) },
      ]);
      expect(await refusal(() => hive.moveCard(idea.id, "refine"))).toEqual([409, "Start waits until “Font” is on main."]);
    });

    it("lets a parked card wait for another card, and lists it as ready once that card is on main", async () => {
      const other = await inRefine("Phase 1");
      const s = await inRefine("Font");
      await hive.park(s.id);
      hive.updateIdea(s.id, { title: "Font", text: "Make the printer font adjustable.", waitsFor: [other.id] });
      expect(hive.forYou().items.some((i) => i.card.id === s.id)).toBe(false);
      db.updateCard(other.id, { lane: "done" });
      const entry = hive.forYou().items.find((i) => i.card.id === s.id)!;
      expect(entry).toMatchObject({ kind: "ready" });
      expect(entry.actions.map((a) => a.id)).toEqual(["start"]);
    });
  });

  // docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Open questions
  it("joins the card a plan's wait names to the cards the idea waited for before, once", async () => {
    const before = hive.createCard(projectId, "Before", "A card.").id;
    const named = hive.createCard(projectId, "Named", "A card.").id;
    db.updateCard(before, { lane: "done" });
    const s = await inRefine();
    db.updateCard(s.id, { lane: "plan", state: "needs-you", waitsFor: [before] });
    const wait = (id: string) => db.addEvent(s.id, "error", {
      message: "The plan has to wait.", actions: ["park"], lane: "plan", wait: { missing: "The editor.", cardId: id },
    }, `wait-${id}`);
    await s.po.end();
    wait(named);
    await hive.park(s.id);
    expect(db.getCard(s.id)!.waitsFor).toEqual([before, named]);
    expect(hive.card(s.id).waitsFor.map((l) => l.id)).toEqual([named, before]);
  });

  describe("Delete, landing and project removal remove every branch the card has had", () => {
    it("Delete removes the current branch and the parked one of a card started again", async () => {
      const s = await inRefine();
      await hive.park(s.id);
      await tick();
      await hive.moveCard(s.id, "refine");
      await waitFor(() => hive.card(s.id).setup?.status !== "running");
      expect(branches("hive/font*")).toHaveLength(2);
      expect(await hive.deleteCard(s.id)).toEqual({ left: [] });
      expect(branches("hive/font*")).toEqual([]);
    });

    it("Delete removes a parked idea's old branch", async () => {
      const s = await inBuild();
      const idea = hive.createCard(projectId, "Phase 2", "Builds on it.", null, undefined, [s.id]);
      await hive.park(s.id);
      expect(await hive.deleteCard(s.id, [idea.id])).toEqual({ left: [] });
      expect(branches("hive/font*")).toEqual([]);
    });

    it("lists a failing delete of an old branch in left, and deletes the card anyway", async () => {
      const s = await inRefine();
      await hive.park(s.id);
      hive.close();
      hive = newHive({ ...git, deleteBranch: async () => { throw new Error("the branch is checked out"); } });
      const { left } = await hive.deleteCard(s.id);
      expect(left).toEqual([`The branch ${s.branch}: the branch is checked out.`]);
      expect(db.getCard(s.id)).toBeUndefined();
    });

    it("landing removes the parked branch along with the landed one", async () => {
      const first = await inRefine();
      await hive.park(first.id);
      await tick();
      await hive.moveCard(first.id, "refine");
      await waitFor(() => hive.card(first.id).setup?.status !== "running");
      const po = lastOf("product-owner");
      po.handlers.onSessionCreated();
      await po.request.hiveTools!.writeBrief!(brief);
      await po.end();
      await hive.good(first.id, { skipMockup: true });
      const worktree = hive.card(first.id).worktreePath!;
      writeFileSync(join(worktree, hive.card(first.id).spec!.path), SPEC);
      lastOf("spec-writer").handlers.onSessionCreated();
      await lastOf("spec-writer").end();
      hive.review(first.id);
      await runner.last.end({ kind: "ok", report: noFindings });
      await hive.signoff(first.id);
      await runner.last.end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer").length === 1);
      lastOf("developer").handlers.onSessionCreated();
      writeFileSync(join(worktree, "fonts.txt"), "12 pt\n");
      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      await lastOf("reviewer").end({ kind: "ok", report: clean });
      await waitFor(() => hive.card(first.id).lane === "tryit");
      db.updateCard(first.id, { setup: { ...hive.card(first.id).setup!, test: "echo tests ok" } });
      await hive.accept(first.id);
      expect(branches("hive/font*")).toHaveLength(2);

      await hive.land(first.id, {});
      await waitFor(() => turnsOf("committer").length === 1);
      await lastOf("committer").end({ kind: "ok", report: message });
      await waitFor(() => hive.card(first.id).lane === "done", 20_000);
      expect(branches("hive/font*")).toEqual([]);
    });

    it("counts a parked idea whose old branch has commits not on main as unlanded", async () => {
      const s = await inRefine();
      writeFileSync(join(s.worktree, "work.txt"), "work\n");
      await hive.park(s.id);
      expect(await hive.projectRemoval(projectId)).toMatchObject({ cards: 1, unlanded: 1 });
    });
  });
});
