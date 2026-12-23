// Restart and update: the gate that holds every turn, the held turns carrying on, and the hand-over
// (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md), driven through a fake runner on a throwaway repo.
// The hive's own waits run on a captured timer, fired by hand.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ChatItem, SetupReport } from "@hive/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_BEFORE_RESTART, ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { RestartGate } from "./restart/gate";
import type { Role, TurnOutcome } from "./sessions/types";
import {
  EMPTY_SETUP_REPORT, FakeProbe, FakeRunner, type FakeTurn, makeRepo, makeSpecFormat, settle, waitFor, type TempRepo, withResult } from "./testing";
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
const review = (issues: { where: string; problem: string; guess: string }[] = []) =>
  ({ status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues });
const noFindings = { status: "done", blockedReason: null, summary: "", findings: [] };
/** A finished setup with no test command: Land on main lands it with no question
 * (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md). */
const setupDone: SetupReport = {
  status: "done", reason: null, copied: [], leftOut: [], installed: "", start: [], test: "", shared: [], notes: "",
};
const overloaded: TurnOutcome = {
  kind: "error", message: "API Error: Overloaded", apiError: { kind: "passing", error: "overloaded", text: "API Error: Overloaded" },
};

/** A captured timer: each wait the code asks for, fired by hand. */
function captured() {
  const timers: { ms: number; fn: () => void; done: boolean }[] = [];
  const timer: Schedule = (ms, fn) => {
    const t = { ms, fn, done: false };
    timers.push(t);
    return () => (t.done = true);
  };
  const pending = () => timers.filter((t) => !t.done);
  const fire = () => {
    const t = pending().at(-1);
    if (!t) throw new Error("No timer is pending");
    t.done = true;
    t.fn();
  };
  return { timer, pending, fire };
}

const INSTRUCTIONS: Record<string, string> = { "project-chat": "Be the project's chat.", "idea-draft": "Draft one idea." };

describe("the restart's gate", { timeout: 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let chats: ProjectChats;
  let gate: RestartGate;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let hub: EventHub;
  let apiTimers: ReturnType<typeof captured>;
  let holdTimers: ReturnType<typeof captured>;
  let limit: LimitHold;
  let projectId: string;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: INSTRUCTIONS[name] ?? `Be the ${name}.` });

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    hub = new EventHub();
    format = makeSpecFormat();
    repo = makeRepo();
    gate = new RestartGate();
    apiTimers = captured();
    holdTimers = captured();
    limit = new LimitHold({ db, timer: holdTimers.timer });
    chats = new ProjectChats({ db, hub, runner, role, log: () => {}, gate });
    hive = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-12-02",
      limit, timer: apiTimers.timer, gate, chats,
    });
    await hive.addProject(repo.root);
    projectId = hive.board().projects[0]!.id;
  });
  afterEach(() => {
    vi.useRealTimers();
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (roleName: string, cardId?: string) =>
    runner.turns.filter((t) => t.request.role.name === roleName && (!cardId || sessionCard(t) === cardId));
  const lastOf = (roleName: string, cardId?: string) => turnsOf(roleName, cardId).at(-1)!;
  const sessionCard = (t: FakeTurn) => db.getSession(t.request.sessionId)?.cardId;
  const notes = (id: string) => hive.card(id).chat.flatMap((c: ChatItem) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  const errors = (id: string) => hive.card(id).chat.flatMap((c: ChatItem) => (c.kind === "error" ? [c] : []));
  const heldOf = (id: string) => db.heldForCard(id);

  /** A card in Refine whose setup is done and whose product owner replied once. */
  async function inRefine(title = "Talk") {
    const card = hive.createCard(projectId, title, "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = lastOf("product-owner", card.id);
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    return { id: card.id, po };
  }

  /** A card in Spec with its spec written; the blind review hasn't run. */
  async function inSpec(title = "Font") {
    const { id } = await inRefine(title);
    await hive.good(id, { skipMockup: true });
    const writer = lastOf("spec-writer", id);
    const detail = hive.card(id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    return { id, writer };
  }

  async function reviewed(title = "Font") {
    const s = await inSpec(title);
    hive.review(s.id);
    await lastOf("spec-reviewer", s.id).end({ kind: "ok", report: noFindings });
    return s;
  }

  async function inPlan(title = "Font") {
    const s = await reviewed(title);
    await hive.signoff(s.id);
    const planner = lastOf("planner", s.id);
    planner.handlers.onSessionCreated();
    return { ...s, planner };
  }

  async function inCheck(title = "Font") {
    const s = await inPlan(title);
    await s.planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer", s.id).length === 1);
    const developer = lastOf("developer", s.id);
    developer.handlers.onSessionCreated();
    await developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer", s.id).length === 1);
    const reviewer = lastOf("reviewer", s.id);
    reviewer.handlers.onSessionCreated();
    return { ...s, developer, reviewer };
  }

  describe("card turns (bullet 2)", () => {
    it("holds your message to a talk session: one row, one note with the running count, and nothing started", async () => {
      const { id } = await inRefine();
      gate.raise();
      gate.liveCount = () => 2;
      const before = runner.turns.length;
      hive.sendMessage(id, "Per printer, please.");
      expect(runner.turns).toHaveLength(before);
      expect(heldOf(id)).toMatchObject([{ what: "turn", message: "Per printer, please.", origin: "you", background: false }]);
      expect(hive.card(id)).toMatchObject({ state: "working", waiting: { kind: "restart" } });
      expect(hive.board().cards.find((c) => c.id === id)!.waiting).toEqual({ kind: "restart" });
      expect(notes(id).at(-1)).toBe(
        "The hive restarts once 2 sessions finish, so your message waits. The product owner gets it after the restart.");
      expect(hive.forYou().items.map((i) => i.card.id)).not.toContain(id);
      // Only Stop is on offer while it waits.
      const actions = hive.forYou().items.find((i) => i.card.id === id)?.actions ?? [];
      expect(actions.filter((a) => a.id !== "stop" && a.enabled)).toEqual([]);

      // 2: a second message joins the row, with no second row and no second note.
      const notesBefore = notes(id).length;
      hive.sendMessage(id, "And keep 12 as the default.");
      expect(heldOf(id)).toHaveLength(1);
      expect(heldOf(id)[0]!.message).toBe("Per printer, please.\n\nAnd keep 12 as the default.");
      expect(notes(id)).toHaveLength(notesBefore);
    });

    it("words the note for a single session, and for none", async () => {
      const a = await inRefine("One");
      const b = await inRefine("None");
      gate.raise();
      gate.liveCount = () => 1;
      hive.sendMessage(a.id, "Hello?");
      expect(notes(a.id).at(-1)).toBe(
        "The hive restarts once 1 session finishes, so your message waits. The product owner gets it after the restart.");
      gate.liveCount = () => 0;
      hive.sendMessage(b.id, "Hello?");
      expect(notes(b.id).at(-1)).toBe("The hive is about to restart, so your message waits. The product owner gets it after the restart.");
    });

    it("holds a sign-off's planner and the developer a done plan starts", async () => {
      const s = await reviewed("Plan");
      gate.raise();
      await hive.signoff(s.id);
      expect(turnsOf("planner", s.id)).toHaveLength(0);
      expect(heldOf(s.id)).toMatchObject([{ what: "turn", origin: "hive" }]);
      expect(hive.card(s.id)).toMatchObject({ lane: "plan", state: "working", waiting: { kind: "restart" } });
      expect(notes(s.id).at(-1)).toBe("The hive is about to restart, so the planner starts after it.");
      gate.lower();
      expect(hive.afterGateDown("cancel")).toBe(1);
      expect(turnsOf("planner", s.id)).toHaveLength(1);
      expect(heldOf(s.id)).toEqual([]);
      expect(notes(s.id).at(-1)).toBe("The restart was cancelled, so the planner starts now.");

      const planner = lastOf("planner", s.id);
      planner.handlers.onSessionCreated();
      gate.raise();
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => heldOf(s.id).length === 1);
      expect(turnsOf("developer", s.id)).toHaveLength(0);
      expect(hive.card(s.id)).toMatchObject({ lane: "build", state: "working", waiting: { kind: "restart" } });
      expect(notes(s.id).at(-1)).toBe("The hive is about to restart, so the developer starts after it.");
      // Nothing is in flight once the move to Build has settled.
      await waitFor(() => gate.inFlight === 0);
      gate.lower();
      hive.afterGateDown("failed");
      expect(turnsOf("developer", s.id)).toHaveLength(1);
      expect(lastOf("developer", s.id).request.message).toContain("build to the planner's plan");
      expect(notes(s.id).at(-1)).toBe("The update didn't pass its checks, so the developer starts now.");
    });

    it("holds a keeper batch, and a Send back pick and the amendment it opens", async () => {
      const { id, reviewer } = await inCheck();
      gate.raise();
      const writers = turnsOf("spec-writer", id).length;
      await reviewer.end({ kind: "ok", report: review([{ where: "Design", problem: "Silent on defaults.", guess: "12" }]) });
      await waitFor(() => heldOf(id).length === 1);
      expect(turnsOf("spec-writer", id)).toHaveLength(writers);
      expect(db.getCard(id)!.judging?.kind).toBe("batch");
      expect(notes(id).at(-1)).toBe("The hive is about to restart, so the spec keeper starts after it.");
      gate.lower();
      hive.afterGateDown("cancel");
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 1);
      expect(lastOf("spec-writer", id).request.message).toContain("Silent on defaults.");
      // The keeper's report format rides with it, as carryOn derives it.
      expect(lastOf("spec-writer", id).request.outputFormat).toBeDefined();
    });

    it("holds the Send back pick, then the amendment's turn", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => hive.card(id).lane === "tryit");
      gate.raise();
      const writers = turnsOf("spec-writer", id).length;
      await hive.feedback(id, { text: "The limit should be 32, not 24." });
      expect(turnsOf("spec-writer", id)).toHaveLength(writers);
      expect(heldOf(id)).toHaveLength(1);
      expect(notes(id).at(-1)).toBe("The hive is about to restart, so the spec keeper starts after it.");
      gate.lower();
      hive.afterGateDown("cancel");
      const reader = lastOf("spec-writer", id);
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 1);

      gate.raise();
      const point = { what: "The limit should be 32, not 24", kind: "spec", why: "The spec says 24." };
      await reader.end({ kind: "ok", report: { status: "done", blockedReason: null, reason: "One point changes the spec.", points: [point] } });
      await waitFor(() => hive.card(id).lane === "spec" && heldOf(id).length === 1);
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 1);
      expect(db.amendmentsFor(id).at(-1)).toMatchObject({ step: "amending", takenOver: false });
      expect(notes(id).at(-1)).toBe("The hive is about to restart, so the spec writer starts after it.");
      await waitFor(() => gate.inFlight === 0);
      gate.lower();
      hive.afterGateDown("cancel");
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 2);
      expect(lastOf("spec-writer", id).request.outputFormat).toBeDefined();
      expect(db.amendmentsFor(id).at(-1)!.step).toBe("amending");
    });

    it("holds the product owner with a note for a card entering Refine, and its setup waits in the queue", async () => {
      const card = hive.createCard(projectId, "New", "Make it adjustable.");
      gate.raise();
      const setups = runner.setupTurns.length;
      await hive.moveCard(card.id, "refine");
      await waitFor(() => heldOf(card.id).length === 1);
      expect(runner.setupTurns).toHaveLength(setups);
      expect(turnsOf("product-owner", card.id)).toHaveLength(0);
      // The setup queue waits for the gate: a ticket, and no held row (docs/specs/2026-12-18-worktree-setups-take-turns.md).
      const rows = heldOf(card.id);
      expect(rows.map((r) => r.background)).toEqual([false]);
      expect(db.getCard(card.id)!.setupTicket).not.toBeNull();
      expect(hive.card(card.id)).toMatchObject({ lane: "refine", state: "working", waiting: { kind: "restart" } });
      expect(notes(card.id).filter((n) => n.includes("restart"))).toEqual([
        "The hive is about to restart, so the product owner starts after it.",
      ]);
      await waitFor(() => gate.inFlight === 0);
      gate.lower();
      expect(hive.afterGateDown("cancel")).toBe(1);
      await waitFor(() => hive.card(card.id).setup?.status === "done");
      expect(turnsOf("product-owner", card.id)).toHaveLength(1);
      expect(runner.setupTurns).toHaveLength(setups + 1);
    });
  });

  describe("the blind review and Land on main", () => {
    it("holds the review with its sign-off request, and starts it after as a review that waited", async () => {
      const s = await inSpec("Review");
      gate.raise();
      hive.review(s.id, undefined, { signoff: true });
      expect(turnsOf("spec-reviewer", s.id)).toHaveLength(0);
      expect(heldOf(s.id)).toMatchObject([{ what: "review", sessionId: null }]);
      expect(db.getCard(s.id)!.signoffAfterReview).toBe(true);
      expect(hive.card(s.id).waiting).toEqual({ kind: "restart" });
      expect(notes(s.id).at(-1)).toBe("The hive is about to restart, so the spec reviewer starts after it.");
      // A second press holds nothing more.
      expect(() => hive.review(s.id)).toThrow("The card waits for the restart. Stop it first.");
      gate.lower();
      hive.afterGateDown("cancel");
      await waitFor(() => turnsOf("spec-reviewer", s.id).length === 1);
      expect(db.getCard(s.id)!.signoffAfterReview).toBe(true);
      expect(heldOf(s.id)).toEqual([]);
    });

    it("queues a Land on main press while the gate is up, and lands it once the gate comes down", async () => {
      const card = hive.createCard(projectId, "Ship it", "Write a file.");
      const worktree = join(repo.root, "..", "ship-wt");
      repo.git("worktree", "add", "-q", "-b", "hive/ship", worktree, "main");
      writeFileSync(join(worktree, "ship.txt"), "ship\n");
      repo.git("-C", worktree, "add", "-A");
      repo.git("-C", worktree, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "ship");
      db.updateCard(card.id, { lane: "ship", state: "needs-you", worktreePath: worktree, branch: "hive/ship", setup: setupDone });
      gate.raise();
      await hive.land(card.id, {});
      const committers = () => runner.turns.filter((t) => t.request.role.name === "committer");
      await settle();
      expect(committers()).toHaveLength(0);
      expect(hive.card(card.id)).toMatchObject({ state: "working", queuePlace: 1, landing: false });
      expect(db.chatFor(card.id, "ship").at(-1)).toMatchObject({
        text: "The hive is about to restart, so the card lands after it: 1st in line.",
      });
      gate.lower();
      hive.afterGateDown("cancel");
      await waitFor(() => committers().length === 1);
      expect(hive.card(card.id)).toMatchObject({ landing: true, queuePlace: null });
      await committers()[0]!.end({ kind: "ok", report: { status: "done", blockedReason: null, subject: "Ship it", body: "" } });
      await waitFor(() => hive.card(card.id).lane === "done");
    });
  });

  describe("while the hand-over runs (round 1's bug)", () => {
    it("queues Land on main without its git checks, which run when its turn comes after the gate is down", async () => {
      const card = hive.createCard(projectId, "Ship it late", "Write a file.");
      const worktree = join(repo.root, "..", "late-wt");
      repo.git("worktree", "add", "-q", "-b", "hive/late", worktree, "main");
      // Uncommitted work: the press's own check would refuse it, so a queue here shows the check didn't run.
      writeFileSync(join(worktree, "late.txt"), "late\n");
      db.updateCard(card.id, { lane: "ship", state: "needs-you", worktreePath: worktree, branch: "hive/late", setup: setupDone });
      gate.raise();
      gate.close();
      await hive.land(card.id, {});
      expect(hive.card(card.id)).toMatchObject({ state: "working", queuePlace: 1, landing: false });
      expect(db.chatFor(card.id, "ship").at(-1)).toMatchObject({
        text: "The hive is about to restart, so the card lands after it: 1st in line.",
      });
      gate.lower();
      hive.afterGateDown("cancel");
      await waitFor(() => db.chatFor(card.id, "ship").some((c) => c.kind === "error"));
      expect(db.chatFor(card.id, "ship").at(-1)).toMatchObject({ kind: "error", actions: ["retry"] });
      expect(runner.turns.filter((t) => t.request.role.name === "committer")).toHaveLength(0);
    });
  });

  describe("Stop, refusals and timers", () => {
    it("Stop drops the held turns and runs each role's stopped handling; Retry and Review are refused, messages taken", async () => {
      const s = await reviewed("Stop");
      const t = await inSpec("Talk");
      gate.raise();
      await hive.signoff(s.id);
      expect(heldOf(s.id)).toHaveLength(1);
      expect(() => hive.retry(s.id)).toThrow("The card waits for the restart. Stop it first.");
      await expect(hive.moveOn(s.id)).rejects.toThrow();
      await hive.stop(s.id);
      expect(heldOf(s.id)).toEqual([]);
      expect(errors(s.id).at(-1)).toMatchObject({ message: "The planner was stopped.", actions: ["retry"] });
      expect(hive.card(s.id)).toMatchObject({ state: "stopped", waiting: null });
      // Retry while the gate is still up holds the turn again.
      hive.retry(s.id);
      await vi.waitFor(() => expect(heldOf(s.id)).toHaveLength(1));
      expect(turnsOf("planner", s.id)).toHaveLength(0);

      // A Spec card that holds the writer's message still takes messages; Review is refused.
      hive.sendMessage(t.id, "One more thing.");
      hive.sendMessage(t.id, "And another.");
      expect(heldOf(t.id)).toHaveLength(1);
      expect(() => hive.review(t.id)).toThrow("The card waits for the restart. Stop it first.");
      await hive.stop(t.id);
      expect(heldOf(t.id)).toEqual([]);
      expect(hive.card(t.id).state).toBe("needs-you");
    });

    it("Stop drops a held reply while the card's setup still installs in the background", async () => {
      runner.holdSetup = true;
      const card = hive.createCard(projectId, "Installing", "Make the printer font adjustable.");
      await hive.moveCard(card.id, "refine");
      await waitFor(() => runner.setupTurns.length > 0 && turnsOf("product-owner", card.id).length === 1);
      const setup = runner.setupTurns.at(-1)!;
      const po = lastOf("product-owner", card.id);
      po.handlers.onSessionCreated();
      await po.end();
      gate.raise();
      hive.sendMessage(card.id, "Per printer, please.");
      expect(heldOf(card.id)).toHaveLength(1);
      expect(hive.card(card.id).waiting).toEqual({ kind: "restart" });
      await hive.stop(card.id);
      expect(heldOf(card.id)).toEqual([]);
      expect(hive.card(card.id)).toMatchObject({ state: "needs-you", waiting: null });
      // The background setup is left to run, as Stop in Refine always left it.
      expect(setup.interrupted).toBe(false);
      gate.lower();
      await setup.end({ kind: "ok", report: EMPTY_SETUP_REPORT });
    });

    it("an API wait's timer does nothing while the gate is up, and is armed again on Cancel", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(overloaded);
      expect(db.getCard(id)!.waiting).toMatchObject({ kind: "api", attempt: 1 });
      gate.raise();
      apiTimers.fire();
      expect(turnsOf("reviewer", id)).toHaveLength(1);
      expect(db.getCard(id)!.waiting).toMatchObject({ kind: "api", attempt: 1, running: false });
      expect(apiTimers.pending()).toHaveLength(0);
      gate.lower();
      hive.afterGateDown("cancel");
      expect(apiTimers.pending()).toHaveLength(1);
      apiTimers.fire();
      expect(turnsOf("reviewer", id)).toHaveLength(2);
    });

    it("a limit hold that lifts while the gate is up turns its waiting cards into held rows", async () => {
      const s = await reviewed("Limit");
      limit.hit({ type: "five_hour", resetsAt: new Date(Date.now() + 3_600_000).toISOString(), cardId: null });
      await hive.signoff(s.id);
      expect(db.getCard(s.id)!.waiting).toMatchObject({ kind: "limit", started: false });
      gate.raise();
      hive.retryAll();
      expect(turnsOf("planner", s.id)).toHaveLength(0);
      expect(db.getCard(s.id)!.waiting).toBeNull();
      expect(heldOf(s.id)).toHaveLength(1);
      expect(hive.card(s.id).waiting).toEqual({ kind: "restart" });
      gate.lower();
      hive.afterGateDown("cancel");
      expect(turnsOf("planner", s.id)).toHaveLength(1);
    });
  });

  describe("standing down as the hive exits (bullets 1 and 3)", () => {
    it("kills every running turn with no end handler run: rows open, sessions running, no line", async () => {
      const p = await inPlan("Down");
      const { id: talk } = await inRefine("Talk");
      // A talk turn whose input has ended: your message waits as a follow-up, which becomes a held row.
      hive.sendMessage(talk, "Still there?");
      const po = lastOf("product-owner", talk);
      po.inputEnded = true;
      hive.sendMessage(talk, "One more thing.");
      const chatBefore = { plan: hive.card(p.id).chat.length, talk: hive.card(talk).chat.length };
      expect(hive.liveWork().map((w) => [w.id, w.who, w.resumes])).toEqual(
        expect.arrayContaining([[p.id, "planner", true], [talk, "product owner", false]]));

      expect(hive.holdFollowUps()).toBe(1);
      expect(heldOf(talk)).toMatchObject([{ message: "One more thing.", origin: "you" }]);
      expect(hive.standDownAll()).toBe(2);
      await settle();
      expect(p.planner.killed).toBe(true);
      expect(po.killed).toBe(true);
      for (const turn of [p.planner, po]) {
        expect(db.getSession(turn.request.sessionId)!.turnRunning).toBe(true);
        expect(db.lastTurnFor(turn.request.sessionId)!.endedAt).toBeNull();
      }
      expect(hive.card(p.id).chat).toHaveLength(chatBefore.plan);
      expect(hive.card(talk).chat).toHaveLength(chatBefore.talk);
      expect(errors(p.id)).toEqual([]);
      expect(hive.liveWork()).toEqual([]);

      // The next start: the planner resumes as cut off, the talk reply gets its line, and the held message starts.
      const next = new Hive({
        db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-12-02",
      });
      const planners = turnsOf("planner", p.id).length;
      next.recoverAfterRestart();
      expect(turnsOf("planner", p.id)).toHaveLength(planners + 1);
      expect(lastOf("planner", p.id).request.message).toContain("Your last turn was cut off when the hive stopped.");
      expect(next.card(talk).chat.at(-1)).toMatchObject({ kind: "error" });
      expect(next.carryOnHeld("restart")).toBe(1);
      expect(lastOf("product-owner", talk).request.message).toBe("One more thing.");
      expect(next.card(talk).chat.at(-1)).toMatchObject({ text: "The hive restarted, so the product owner gets your message now." });
      next.close();
    });

    it("startup's sweeps pass a card that holds a turn, and its held turn carries on after them", async () => {
      const p = await inPlan("Sweep");
      await p.planner.end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer", p.id).length === 1);
      const developer = lastOf("developer", p.id);
      gate.raise();
      // The developer's report moves the card on to Check, whose reviewer is held.
      developer.handlers.onSessionCreated();
      await developer.end({ kind: "ok", report: built });
      await waitFor(() => heldOf(p.id).length === 1 && hive.card(p.id).lane === "check");
      await waitFor(() => gate.inFlight === 0);
      const next = new Hive({
        db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-12-02",
      });
      next.recoverAfterRestart();
      // No "way on" line for a card whose reviewer is held.
      expect(next.card(p.id).chat.filter((c) => c.kind === "error")).toEqual([]);
      expect(next.card(p.id)).toMatchObject({ state: "working", waiting: { kind: "restart" } });
      const reviewers = turnsOf("reviewer", p.id).length;
      expect(next.carryOnHeld("restart")).toBe(1);
      expect(turnsOf("reviewer", p.id)).toHaveLength(reviewers + 1);
      expect(next.card(p.id).waiting).toBeNull();
      next.close();
    });
  });

  describe("project chats (bullet 2)", () => {
    it("holds a message with the Hive note, refuses drafts, and starts the held turn on Cancel", async () => {
      const { id: chatId } = chats.create(projectId, "How does a card move? I'm curious.");
      const first = runner.last;
      first.handlers.onSessionCreated();
      first.handlers.onTextBlock("Through board/moves.ts.");
      await first.end();
      gate.raise();
      gate.liveCount = () => 1;
      const before = runner.turns.length;
      chats.send(chatId, "And from Check?");
      chats.send(chatId, "And Ship?");
      expect(runner.turns).toHaveLength(before);
      expect(db.heldForChat(chatId)).toMatchObject({ message: "And from Check?\n\nAnd Ship?", origin: "you" });
      const hiveLines = () => chats.detail(chatId).chat.flatMap((c) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
      expect(hiveLines()).toEqual([
        "The hive restarts once 1 session finishes, so your message waits. The project chat gets it after the restart.",
      ]);
      expect(chats.detail(chatId)).toMatchObject({ turnRunning: false, state: "idle" });
      expect(() => chats.draft(chatId)).toThrow(DRAFT_BEFORE_RESTART);
      expect(() => chats.draft(chatId, "phases")).toThrow(DRAFT_BEFORE_RESTART);
      expect(chats.heldList()).toMatchObject([{ kind: "chat", id: chatId, who: "project chat" }]);
      gate.lower();
      expect(chats.carryOnHeld("cancel")).toBe(1);
      expect(runner.turns).toHaveLength(before + 1);
      expect(runner.last.request.message).toBe("And from Check?\n\nAnd Ship?");
      expect(hiveLines().at(-1)).toBe("The restart was cancelled, so the project chat gets your message now.");
      expect(db.heldForChat(chatId)).toBeUndefined();
    });

    it("carries a held chat turn on after startup's recovery, with the restart's note", async () => {
      const { id: chatId } = chats.create(projectId, "A question about the board.");
      await runner.last.end();
      gate.raise();
      chats.send(chatId, "Held across the restart.");
      // The next start: a new ProjectChats on the same database, with no gate up.
      const after = new ProjectChats({ db, hub, runner, role, log: () => {} });
      after.recoverAfterRestart();
      expect(after.carryOnHeld("restart")).toBe(1);
      expect(runner.last.request.message).toBe("Held across the restart.");
      expect(after.detail(chatId).chat.at(-1)).toMatchObject({ text: "The hive restarted, so the project chat gets your message now." });
    });
  });

  // docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Retry when the limit lifts: the restart's gate
  describe("a pending retry the limit's lift runs while the gate is up", () => {
    const LIMIT_TEXT = "You've hit your 5-hour limit";
    const limitHit = (): TurnOutcome => ({
      kind: "error", message: LIMIT_TEXT,
      apiError: {
        kind: "limit", error: "rate_limit", text: LIMIT_TEXT,
        limit: { type: "five_hour", resetsAt: new Date(Date.now() + 72 * 60_000).toISOString() },
      },
    });

    it("clears a talk turn's retry and holds it as a held row, which runs after the gate comes down", async () => {
      const { id, po } = await inRefine("Retry");
      hive.sendMessage(id, "Per printer.");
      const hit = lastOf("product-owner", id);
      await hit.end(limitHit());
      expect(db.getSession(po.request.sessionId)!.retryOnLift).not.toBeNull();
      gate.raise();
      const before = turnsOf("product-owner", id).length;
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(before);
      expect(db.getSession(po.request.sessionId)!.retryOnLift).toBeNull();
      expect(heldOf(id)).toMatchObject([{ what: "turn", message: "Per printer.", background: false }]);
      gate.lower();
      hive.afterGateDown("cancel");
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(lastOf("product-owner", id).request.message).toBe("Per printer.");
    });

    it("joins a setup's retry to the setup queue, which starts it once the gate comes down", async () => {
      runner.holdSetup = true;
      const card = hive.createCard(projectId, "Setup", "Set it up.");
      await hive.moveCard(card.id, "refine");
      await waitFor(() => runner.setupTurns.length === 1);
      const setup = runner.setupTurns[0]!;
      await setup.end(limitHit());
      await waitFor(() => hive.card(card.id).setup?.status === "failed");
      expect(db.getSession(setup.request.sessionId)!.retryOnLift).not.toBeNull();
      gate.raise();
      hive.retryAll();
      // The setup queue waits for the gate: a ticket, and no held row (docs/specs/2026-12-18-worktree-setups-take-turns.md).
      await waitFor(() => db.getCard(card.id)!.setupTicket !== null);
      expect(heldOf(card.id).filter((h) => h.background)).toEqual([]);
      expect(runner.setupTurns).toHaveLength(1);
      expect(db.getSession(setup.request.sessionId)!.retryOnLift).toBeNull();
      await waitFor(() => gate.inFlight === 0);
      gate.lower();
      hive.afterGateDown("cancel");
      await waitFor(() => runner.setupTurns.length === 2);
      expect(db.getCard(card.id)!.setupTicket).toBeNull();
    });

    it("holds a project chat's retry in the chat's held row", async () => {
      const limited = new ProjectChats({ db, hub, runner, role, log: () => {}, gate, limit });
      const { id: chatId } = limited.create(projectId, "How does a card move?");
      const first = runner.last.request.message;
      runner.last.handlers.onSessionCreated();
      await runner.last.end(limitHit());
      expect(db.getChat(chatId)!.retryOnLift).not.toBeNull();
      gate.raise();
      const before = runner.turns.length;
      hive.retryAll();
      expect(runner.turns).toHaveLength(before);
      expect(db.getChat(chatId)!.retryOnLift).toBeNull();
      gate.lower();
      expect(limited.carryOnHeld("cancel")).toBe(1);
      expect(runner.turns).toHaveLength(before + 1);
      expect(runner.last.request.message).toBe(first);
    });
  });
});
