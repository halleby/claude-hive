// Pause a card (docs/specs/2026-12-04-pause-a-card.md): Pause and Resume, the startTurn gate, a paused turn's quiet end,
// the refusals, Try it's app, the Land on main queue, the limit's waits and a restart. Driven through a fake runner on a
// throwaway repo; cards the tests need in a later lane are placed there straight in the database.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChatItem, Question } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, HttpError, answerAsMessage } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role, TurnOutcome, TurnUsage } from "./sessions/types";
import { AMENDMENT_SCHEMA } from "./spec/reports";
import { FakeProbe, FakeRunner, type FakeTurn, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult, waitsOnYou } from "./testing";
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
const noFindings = { status: "done", blockedReason: null, summary: "", findings: [] };
const install = { what: "Install the debug build on the phone", command: "sleep 3 && echo installed", dir: "." };
const setupDone = {
  status: "done", blockedReason: null, installed: "npm install",
  start: [{ what: "the app", command: "PORT=5200 npm run dev", url: "http://localhost:5200" }],
  test: "npm test", shared: [], notes: "", once: install,
};
const questions: Question[] = [{
  question: "Per printer or all?", header: "Scope", multiSelect: false,
  options: [{ label: "Per printer", description: "" }, { label: "All printers", description: "" }],
}];
const USAGE: TurnUsage = {
  own: { "claude-opus-5-5": { input: 120, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 3000, output: 40 } }, subagents: [],
};
const RESET = new Date(Date.now() + 72 * 60_000).toISOString();
const limitHit: TurnOutcome = {
  kind: "error", message: "You've hit your 5-hour limit",
  apiError: { kind: "limit", error: "rate_limit", text: "You've hit your 5-hour limit", limit: { type: "five_hour", resetsAt: RESET } },
};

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

describe("Pause a card", { timeout: 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let hub: EventHub;
  let apps: ReturnType<typeof fakeApps>;
  let ports: ReturnType<typeof fakePorts>;
  let apiTimers: ReturnType<typeof captured>;
  let limit: LimitHold;
  let logs: string[];
  let projectId: string;
  /** Runs as the sign-off commits the spec, before its move (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). */
  let onSpecCommit: (() => void) | null = null;
  const gitWithHook = {
    ...git,
    commitFile: async (...args: Parameters<typeof git.commitFile>) => {
      onSpecCommit?.();
      return git.commitFile(...args);
    },
  };

  const role = (name: string): Role => ({
    name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.`,
  });
  const newHive = () => {
    apiTimers = captured();
    limit = new LimitHold({ db, timer: captured().timer });
    return new Hive({
      db, hub, git: gitWithHook, runner, probe: new FakeProbe(), role, log: (line) => logs.push(line), specFormatDir: format.dir,
      today: () => "2026-12-04", limit, timer: apiTimers.timer, apps, ports,
    });
  };

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    hub = new EventHub();
    format = makeSpecFormat();
    repo = makeRepo();
    apps = fakeApps();
    ports = fakePorts();
    logs = [];
    onSpecCommit = null;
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

  const turnsOf = (roleName: string, cardId?: string) =>
    runner.turns.filter((t) => t.request.role.name === roleName && (!cardId || db.getSession(t.request.sessionId)?.cardId === cardId));
  const lastOf = (roleName: string, cardId?: string) => turnsOf(roleName, cardId).at(-1)!;
  const notes = (id: string) => hive.card(id).chat.flatMap((c: ChatItem) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  const errors = (id: string) => hive.card(id).chat.filter((c) => c.kind === "error");
  const onHome = (id: string) => hive.forYou().items.some((i) => i.card.id === id);
  const turnRows = (turn: FakeTurn) => db.turnsFor(turn.request.sessionId);

  /** The status and words a call is refused with. */
  async function refusal(call: () => unknown): Promise<[number, string]> {
    try {
      await call();
    } catch (error) {
      if (error instanceof HttpError) return [error.status, error.message];
      throw error;
    }
    throw new Error("It wasn't refused.");
  }

  /** A card in Refine, its product owner's first turn running and its session created. */
  async function inRefine(title = "Font", setup: Record<string, unknown> = setupDone) {
    runner.holdSetup = true;
    const setups = runner.setupTurns.length;
    const card = hive.createCard(projectId, title, "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => runner.setupTurns.length === setups + 1 && turnsOf("product-owner", card.id).length === 1);
    await runner.setupTurns.at(-1)!.end({ kind: "ok", report: setup });
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = lastOf("product-owner", card.id);
    po.handlers.onSessionCreated();
    return { id: card.id, po };
  }

  /** A card whose spec is signed off and whose planner is running. */
  async function inPlan(title = "Font", setup: Record<string, unknown> = setupDone) {
    const { id, po } = await inRefine(title, setup);
    await po.request.hiveTools!.writeBrief!(brief);
    await po.end();
    await hive.good(id, { skipMockup: true });
    const writer = lastOf("spec-writer", id);
    const detail = hive.card(id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\n## Outcome\n\n- It works.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(id);
    await lastOf("spec-reviewer", id).end({ kind: "ok", report: noFindings });
    await hive.signoff(id);
    const planner = lastOf("planner", id);
    planner.handlers.onSessionCreated();
    return { id, planner };
  }

  /** A card in Build, its developer's first turn running. */
  async function inBuild(title = "Font") {
    const s = await inPlan(title);
    await s.planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer", s.id).length === 1);
    const developer = lastOf("developer", s.id);
    developer.handlers.onSessionCreated();
    return { ...s, developer };
  }

  /** A card in Try it, its app started by the hive. */
  async function inTryIt(title = "Font") {
    const s = await inBuild(title);
    await s.developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer", s.id).length === 1);
    await lastOf("reviewer", s.id).end({ kind: "ok", report: clean });
    await waitFor(() => hive.card(s.id).lane === "tryit");
    await waitFor(() => apps.onceRuns.some((r) => r.cardId === s.id));
    return s;
  }

  /** A card on Amendment 1, its amendment turn running. */
  async function amending() {
    const { id } = await inTryIt();
    await hive.feedback(id, { text: "The limit should be 32, not 24." });
    const point = { what: "The limit should be 32, not 24", kind: "spec", why: "The spec says 24." };
    const writers = turnsOf("spec-writer", id).length;
    await lastOf("spec-writer", id).end({
      kind: "ok", report: { status: "done", blockedReason: null, reason: "One point changes the spec.", points: [point] },
    });
    await waitFor(() => turnsOf("spec-writer", id).length === writers + 1);
    return { id, amender: lastOf("spec-writer", id) };
  }

  /** Pause the card, the fake turn ending with these tokens as it's interrupted. */
  async function pauseWithUsage(id: string, turn: FakeTurn) {
    turn.interrupt = async () => {
      void turn.end({ kind: "ok", interrupted: true, usage: USAGE });
    };
    return hive.pause(id);
  }

  describe("Pause", () => {
    it("ends a running developer turn quietly: the row reads paused with its tokens, and no line, Retry or handler", async () => {
      const { id, developer } = await inBuild();
      const before = hive.card(id).chat.length;
      const summary = await pauseWithUsage(id, developer);

      expect(summary).toMatchObject({ lane: "build", state: "paused", paused: { stopped: "developer", leftQueue: false } });
      expect(Date.parse(summary.paused!.since)).not.toBeNaN();
      expect(db.getCard(id)!.paused).toMatchObject({ turn: { what: "turn", sessionId: developer.request.sessionId, started: true } });
      expect(turnRows(developer).at(-1)).toMatchObject({ outcome: "paused", usage: USAGE });
      // No error line, no "was stopped" note and no Retry: the chat is as it was.
      expect(hive.card(id).chat).toHaveLength(before);
      expect(errors(id)).toEqual([]);
      // onDeveloperEnded didn't run: no Check, no stored report, and nothing runs.
      expect(hive.card(id)).toMatchObject({ lane: "build", build: null, turnRunning: false });
      expect(turnsOf("reviewer", id)).toHaveLength(0);
      expect(onHome(id)).toBe(false);
      expect(hive.board().cards.find((c) => c.id === id)).toMatchObject({ state: "paused" });
    });

    it("keeps a product owner's open question, with no paused turn, and refuses its answer and a message", async () => {
      const { id, po } = await inRefine();
      const asked = new AbortController();
      void po.handlers.canUseTool("AskUserQuestion", { questions }, asked.signal);
      await waitFor(() => hive.card(id).pending !== null);
      po.interrupt = async () => {
        asked.abort();
        void po.end({ kind: "ok", interrupted: true });
      };
      await hive.pause(id);

      const card = hive.card(id);
      expect(card.pending).toMatchObject({ kind: "question" });
      expect(db.getCard(id)!.paused).toMatchObject({ turn: null, stopped: "product owner" });
      const itemId = card.pending!.id;
      expect(await refusal(() => hive.answer(itemId, { answers: { "Per printer or all?": "Per printer" } })))
        .toEqual([409, "The card is paused. Resume it first."]);
      expect(await refusal(() => hive.answer(itemId, { chat: "What would per printer mean?" })))
        .toEqual([409, "The card is paused. Resume it first."]);
      expect(await refusal(() => hive.answer(itemId, { talk: true })))
        .toEqual([409, "The card is paused. Resume it first."]);
      expect(await refusal(() => hive.sendMessage(id, "Per printer.")))
        .toEqual([409, "The card is paused. Resume it first."]);
      expect(hive.card(id).pending).toMatchObject({ id: itemId });
    });

    it("withdraws a permission, and keeps its turn as the paused turn", async () => {
      const { id, po } = await inRefine();
      void po.handlers.canUseTool("Bash", { command: "rm -rf /tmp/x" }, new AbortController().signal);
      await waitFor(() => hive.card(id).pending !== null);
      await hive.pause(id);
      expect(hive.card(id).pending).toBeNull();
      expect(db.getCard(id)!.paused!.turn).toEqual({ what: "turn", sessionId: po.request.sessionId, started: true });
    });

    it("stops Try it's servers and run-once as the hive's exit does, and leaves onceActive and appStopped as they were", async () => {
      const { id } = await inTryIt();
      expect(db.getCard(id)).toMatchObject({ onceActive: true, appStopped: false });
      const stops = apps.stopped.length;
      await hive.pause(id);
      expect(apps.stopped.length).toBe(stops + 1);
      expect(hive.card(id).once).toMatchObject({ state: "stopped" });
      expect(hive.card(id).apps.every((p) => p.state === "stopped")).toBe(true);
      expect(db.getCard(id)).toMatchObject({ onceActive: true, appStopped: false });
      // The card's ports are swept from inside its worktree, with no chat note.
      expect(ports.stopped.at(-1)).toMatchObject({ worktree: hive.card(id).worktreePath });
      expect(notes(id).some((n) => n.startsWith("Stopped what was running"))).toBe(false);
    });

    it("takes a queued Ship card out of the queue and moves the cards behind it up, and refuses a landing card", async () => {
      const ids = ["a", "b", "c"].map((n) => hive.createCard(projectId, n, "An idea.").id);
      ids.forEach((id, i) => db.updateCard(id, { lane: "ship", state: "working", queueTicket: i + 1 }));
      expect(hive.board().cards.find((c) => c.id === ids[2])!.queuePlace).toBe(3);

      const summary = await hive.pause(ids[1]!);
      expect(summary).toMatchObject({ queuePlace: null, paused: { leftQueue: true } });
      expect(db.getCard(ids[1]!)!.queueTicket).toBeNull();
      expect(hive.board().cards.find((c) => c.id === ids[2])!.queuePlace).toBe(2);
      // No "Left the queue." note: the page draws the paused line.
      expect(notes(ids[1]!)).toEqual([]);

      (hive as unknown as { landingProjects: Map<string, string> }).landingProjects.set(projectId, ids[0]!);
      expect(await refusal(() => hive.pause(ids[0]!))).toEqual([409, "It can't pause while it lands on main."]);
    });

    it("moves a limit wait into the paused turn, and the hold's count drops", async () => {
      const { id, developer } = await inBuild();
      await developer.end(limitHit);
      await waitFor(() => db.getCard(id)!.waiting?.kind === "limit");
      expect(hive.limitWaiting()).toBe(1);
      await hive.pause(id);
      expect(db.getCard(id)).toMatchObject({
        waiting: null, paused: { turn: { what: "turn", sessionId: developer.request.sessionId, started: true } },
      });
      expect(hive.limitWaiting()).toBe(0);
      expect(hive.card(id).waiting).toBeNull();
    });

    it("refuses a card in Ideas or Done, one already paused, one that moves, and one that holds turns for the restart", async () => {
      const idea = hive.createCard(projectId, "Idea", "An idea.").id;
      expect(await refusal(() => hive.pause(idea))).toEqual([409, "Only a card from Refine to Ship can pause."]);
      const landed = hive.createCard(projectId, "Landed", "An idea.").id;
      db.updateCard(landed, { lane: "done" });
      expect((await refusal(() => hive.pause(landed)))[0]).toBe(409);

      const card = hive.createCard(projectId, "Check", "An idea.").id;
      db.updateCard(card, { lane: "check", state: "needs-you" });
      (hive as unknown as { moving: Set<string> }).moving.add(card);
      expect(await refusal(() => hive.pause(card))).toEqual([409, "The card is moving. Pause it in a moment."]);
      (hive as unknown as { moving: Set<string> }).moving.delete(card);

      await hive.pause(card);
      expect(await refusal(() => hive.pause(card))).toEqual([409, "The card is paused already."]);

      const held = hive.createCard(projectId, "Held", "An idea.").id;
      db.updateCard(held, { lane: "check", state: "working" });
      db.insertHeld({ cardId: held, sessionId: null, what: "review", message: "x", origin: "hive" });
      expect(await refusal(() => hive.pause(held))).toEqual([409, "The card waits for the restart. Pause it after the restart."]);
    });
  });

  describe("the startTurn gate", () => {
    it("stays still when the setup Build waits for ends: no merge, no developer and no held turn, and Resume starts it", async () => {
      const s = await inPlan();
      // The planner is done, Build waits for a setup that runs again.
      runner.holdSetup = true;
      db.updateCard(s.id, { setup: { ...hive.card(s.id).setup!, status: "running" } });
      await s.planner.end({ kind: "ok", report: plan });
      await waitFor(() => hive.card(s.id).lane === "build");
      await hive.pause(s.id);
      expect(db.getCard(s.id)!.paused!.turn).toBeNull();
      // The setup is the hive's own: Pause leaves it to finish, and its end would start the developer.
      (hive as unknown as { endSetup(id: string, end: unknown): void }).endSetup(s.id, { reason: "It stopped." });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(turnsOf("developer", s.id)).toHaveLength(0);
      expect(db.getSessionFor(s.id, "build", "developer")).toBeUndefined();
      expect(db.getCard(s.id)!.paused).toMatchObject({ turn: null, developerStarts: true });
      expect(notes(s.id).some((n) => n.startsWith("Bringing in") || n.includes("already in"))).toBe(false);
      expect(hive.card(s.id).state).toBe("paused");

      await hive.resume(s.id);
      await waitFor(() => turnsOf("developer", s.id).length === 1);
      expect(lastOf("developer", s.id).request.message).toContain(hive.card(s.id).spec!.path);
      expect(notes(s.id)).toContain("You resumed the card. The developer starts.");
      expect(hive.card(s.id)).toMatchObject({ lane: "build", state: "working" });
    });

    it("drops a second turn and logs it, keeping the session's message", async () => {
      const { id, developer } = await inBuild();
      await hive.pause(id);
      const held = db.getCard(id)!.paused!.turn;
      const session = db.getSession(developer.request.sessionId)!;
      const start = (hive as unknown as { startTurn(c: string, s: string, m: string): void }).startTurn.bind(hive);
      start(id, session.id, "A second message.");
      expect(db.getCard(id)!.paused!.turn).toEqual(held);
      expect(db.getSession(session.id)!.lastMessage).toBe(session.lastMessage);
      expect(logs.some((l) => l.includes("holds a turn already"))).toBe(true);
      expect(turnsOf("developer", id)).toHaveLength(1);
    });

    it("starts nothing on a paused card when the limit lifts", async () => {
      const { id, developer } = await inBuild();
      await developer.end(limitHit);
      await waitFor(() => db.getCard(id)!.waiting?.kind === "limit");
      await hive.pause(id);
      hive.retryAll();
      await waitFor(() => !limit.standing());
      expect(turnsOf("developer", id)).toHaveLength(1);
      expect(hive.card(id).state).toBe("paused");
    });
  });

  describe("Resume", () => {
    it("resumes the same developer session, told it was paused, with the chat note and the turn's label", async () => {
      const { id, developer } = await inBuild();
      await pauseWithUsage(id, developer);
      const summary = await hive.resume(id);
      expect(summary).toMatchObject({ state: "working", paused: null });
      const again = lastOf("developer", id);
      expect(again).not.toBe(developer);
      expect(again.request).toMatchObject({ sessionId: developer.request.sessionId, resume: true });
      expect(again.request.message.startsWith("Your last turn stopped when the person paused the card.")).toBe(true);
      expect(again.request.message).toContain("Carry on with what you were doing");
      expect(notes(id).at(-1)).toBe("You resumed the card. The developer carries on.");
      expect(turnRows(again).at(-1)).toMatchObject({ label: "Resumed after a pause", outcome: null });
      // The paused span closed.
      expect(db.pausedSpansFor(id).every((s) => s.toAt !== null)).toBe(true);
    });

    it("gives the product owner your answer after Resume as a new turn", async () => {
      const { id, po } = await inRefine();
      const asked = new AbortController();
      void po.handlers.canUseTool("AskUserQuestion", { questions }, asked.signal);
      await waitFor(() => hive.card(id).pending !== null);
      po.interrupt = async () => {
        asked.abort();
        void po.end({ kind: "ok", interrupted: true });
      };
      await hive.pause(id);
      const summary = await hive.resume(id);
      // Nothing carries on by itself: the question waits for you, and no note hides it.
      expect(summary.state).toBe("needs-you");
      expect(turnsOf("product-owner", id)).toHaveLength(1);
      expect(notes(id).some((n) => n.startsWith("You resumed"))).toBe(false);

      hive.answer(hive.card(id).pending!.id, { answers: { "Per printer or all?": "Per printer" } });
      const next = lastOf("product-owner", id);
      expect(next).not.toBe(po);
      expect(next.request).toMatchObject({ sessionId: po.request.sessionId, resume: true });
      expect(next.request.message).toBe(answerAsMessage(questions, { "Per printer or all?": "Per printer" }));
    });

    it("runs an amendment's question answered after Resume with the amendment report", async () => {
      const { id, amender } = await amending();
      amender.handlers.onSessionCreated();
      const asked = new AbortController();
      void amender.handlers.canUseTool("AskUserQuestion", { questions }, asked.signal);
      await waitFor(() => hive.card(id).pending !== null);
      amender.interrupt = async () => {
        asked.abort();
        void amender.end({ kind: "ok", interrupted: true });
      };
      await hive.pause(id);
      await hive.resume(id);
      hive.answer(hive.card(id).pending!.id, { answers: { "Per printer or all?": "All printers" } });
      const next = lastOf("spec-writer", id);
      expect(next).not.toBe(amender);
      expect(next.request.outputFormat).toBe(AMENDMENT_SCHEMA);
    });

    it("starts Try it's servers again, and the run-once only when it waited or ran", async () => {
      const { id } = await inTryIt();
      await hive.pause(id);
      const runs = apps.onceRuns.length;
      const starts = apps.started.length;
      await hive.resume(id);
      await waitFor(() => apps.started.length === starts + 1 && apps.onceRuns.length === runs + 1);

      // A finished run-once isn't run again.
      apps.finishOnce(id, 0);
      expect(db.getCard(id)!.onceActive).toBe(false);
      await hive.pause(id);
      await hive.resume(id);
      await waitFor(() => apps.started.length === starts + 2);
      expect(apps.onceRuns.length).toBe(runs + 1);
    });

    it("holds the resumed hands-off turn for the limit while it holds", async () => {
      const { id, developer } = await inBuild();
      await hive.pause(id);
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: "x" });
      await hive.resume(id);
      expect(db.getCard(id)!.waiting).toMatchObject({ kind: "limit", what: "turn", sessionId: developer.request.sessionId });
      expect(turnsOf("developer", id)).toHaveLength(1);
    });

    it("keeps an error line last when nothing carries on", async () => {
      const { id, developer } = await inBuild();
      await developer.end({ kind: "error", message: "It broke." });
      await waitFor(() => hive.card(id).chat.at(-1)?.kind === "error");
      const line = hive.card(id).chat.at(-1)!;
      await hive.pause(id);
      const summary = await hive.resume(id);
      expect(summary.state).toBe("stopped");
      expect(hive.card(id).chat.at(-1)).toEqual(line);
      expect(onHome(id)).toBe(true);
    });

    it("refuses a card that isn't paused", async () => {
      const id = hive.createCard(projectId, "Check", "An idea.").id;
      db.updateCard(id, { lane: "check", state: "needs-you" });
      expect(await refusal(() => hive.resume(id))).toEqual([409, "The card isn't paused."]);
    });

    it("runs a message that missed the paused turn only after the resumed turn ends", async () => {
      const { id, po } = await inRefine();
      po.inputEnded = true;
      hive.sendMessage(id, "Per printer, please.");
      await hive.pause(id);
      await hive.resume(id);
      const resumed = lastOf("product-owner", id);
      expect(resumed.request.message).toBe("Your last turn stopped when the person paused the card. Carry on where you stopped.");
      expect(turnsOf("product-owner", id)).toHaveLength(2);
      await resumed.end();
      await waitFor(() => turnsOf("product-owner", id).length === 3);
      expect(lastOf("product-owner", id).request.message).toBe("Per printer, please.");
    });

    it("keeps Review & sign off's request through a paused apply turn", async () => {
      const { id } = await inRefine();
      await lastOf("product-owner", id).request.hiveTools!.writeBrief!(brief);
      await lastOf("product-owner", id).end();
      await hive.good(id, { skipMockup: true });
      const writer = lastOf("spec-writer", id);
      writeFileSync(join(hive.card(id).worktreePath!, hive.card(id).spec!.path), withResult("# Printer font size\n\nThe spec.\n"));
      writer.handlers.onSessionCreated();
      await writer.end();
      hive.review(id, undefined, { signoff: true });
      await lastOf("spec-reviewer", id).end({
        kind: "ok",
        report: { ...noFindings, findings: [{ kind: "fix", where: "Outcome", stakes: "Say what done is.", category: "clarity", options: [] }] },
      });
      await waitFor(() => turnsOf("spec-writer", id).length === 2);
      const apply = lastOf("spec-writer", id);
      apply.handlers.onSessionCreated();
      await hive.pause(id);
      expect(db.getCard(id)).toMatchObject({ signoffAfterReview: true, reviewApplying: true });
      await hive.resume(id);
      expect(db.getCard(id)!.signoffAfterReview).toBe(true);
      expect(lastOf("spec-writer", id).request.message).toContain("paused the card");
    });
  });

  describe("while paused", () => {
    it("refuses every press but Resume, Delete, the app's Stop, ticks and reads", async () => {
      const { id } = await inTryIt();
      await hive.pause(id);
      const words: [number, string] = [409, "The card is paused. Resume it first."];
      const refused: [string, () => unknown][] = [
        ["Retry", () => hive.retry(id)],
        ["Stop", () => hive.stop(id)],
        ["Good", () => hive.good(id, {})],
        ["Keep it after all", () => hive.keepMockup(id)],
        ["a drag", () => hive.moveCard(id, "build")],
        ["Prepare it again", () => hive.setupAgain(id)],
        ["the app's Start", () => hive.appStart(id)],
        ["the app's Restart", () => hive.appRestart(id)],
        ["Run again", () => hive.onceRun(id)],
        ["Send back", () => hive.feedback(id, { text: "It crashes." })],
        ["Send back's Edit", () => hive.editSendBack(id)],
        ["the route", () => hive.setRoute(id, { skip: [] })],
        ["Review", () => hive.reviewFromPage(id, {})],
        ["Back to Spec", () => hive.backToSpec(id)],
        ["Back to Build", () => hive.backToBuild(id)],
        ["Accept", () => hive.accept(id)],
      ];
      // The moves of other lanes, each on a paused card in its own lane.
      const placed = (lane: "spec" | "check" | "ship") => {
        const other = hive.createCard(projectId, lane, "An idea.").id;
        db.updateCard(other, {
          lane, state: "needs-you", specPath: "docs/specs/x.md", worktreePath: repo.root, branch: `hive/${lane}`,
          paused: { since: new Date().toISOString(), turn: null, stopped: null, leftQueue: false },
        });
        return other;
      };
      const spec = placed("spec");
      const check = placed("check");
      const ship = placed("ship");
      refused.push(
        ["Sign off", () => hive.signoff(spec)],
        ["Review & sign off", () => hive.reviewFromPage(spec, { signoff: true })],
        ["Move on", () => hive.moveOn(check)],
        ["Back to Try it", () => hive.backToTryIt(ship)],
        ["Land on main", () => hive.land(ship, {})],
      );
      for (const [what, call] of refused) {
        expect([what, await refusal(call)]).toEqual([what, words]);
      }
      // Still open: reads, ticks, the app's Stop, Delete.
      expect(hive.card(id).state).toBe("paused");
      hive.setTick(id, { bullet: "It works.", mark: "pass" });
      expect(db.getCard(id)!.ticks).toEqual({ "It works.": "pass" });
      await hive.appStop(id);
      expect(db.getCard(id)!.appStopped).toBe(true);
      await hive.deleteCard(id);
      expect(db.getCard(id)).toBeUndefined();
    });

    it("leaves the card off Home and keeps its time out of the stay", async () => {
      const id = hive.createCard(projectId, "Check", "An idea.").id;
      db.updateCard(id, { lane: "check", state: "needs-you" });
      expect(onHome(id)).toBe(true);
      await hive.pause(id);
      expect(onHome(id)).toBe(false);
      expect(db.pausedSpansFor(id)).toHaveLength(1);
      await hive.resume(id);
      expect(onHome(id)).toBe(true);
    });
  });

  describe("a restart", () => {
    it("keeps paused cards paused: no turn, no app, no cut-off line, and a turn left running becomes the paused turn", async () => {
      const tryit = await inTryIt("Try it");
      const build = await inBuild("Build");
      await hive.pause(tryit.id);
      await hive.pause(build.id);
      // The hive stopped between Pause and the developer's end: its row is left running, with no paused turn.
      db.updateCard(build.id, { paused: { ...db.getCard(build.id)!.paused!, turn: null } });
      db.updateSession(build.developer.request.sessionId, { turnRunning: true });
      const turns = runner.turns.length;
      const chats = [hive.card(tryit.id).chat.length, hive.card(build.id).chat.length];

      hive.close();
      apps = fakeApps();
      hive = newHive();
      hive.recoverAfterRestart();
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(hive.card(tryit.id).state).toBe("paused");
      expect(hive.card(build.id).state).toBe("paused");
      expect(runner.turns.length).toBe(turns);
      expect(apps.started).toEqual([]);
      expect(apps.onceRuns).toEqual([]);
      expect([hive.card(tryit.id).chat.length, hive.card(build.id).chat.length]).toEqual(chats);
      expect(db.getCard(build.id)!.paused!.turn).toEqual({
        what: "turn", sessionId: build.developer.request.sessionId, started: true,
      });
      expect(db.getCard(tryit.id)!.onceActive).toBe(true);
    });
  });

  // docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Pause before the planner: the switch replaced Sign off &
  // pause (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md), and every sign-off honours it once.
  describe("Pause before the planner", () => {
    /** A card in Spec whose spec has a fresh review, nothing running. */
    async function reviewed(title = "Font") {
      const { id, po } = await inRefine(title);
      await po.request.hiveTools!.writeBrief!(brief);
      await po.end();
      await hive.good(id, { skipMockup: true });
      const writer = lastOf("spec-writer", id);
      const detail = hive.card(id);
      writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\n## Outcome\n\n- It works.\n"));
      writer.handlers.onSessionCreated();
      await writer.end();
      hive.review(id);
      await lastOf("spec-reviewer", id).end({ kind: "ok", report: noFindings });
      await waitFor(() => hive.card(id).spec?.review === "fresh" && !hive.card(id).turnRunning);
      return id;
    }

    /** The same, on a card whose route leaves out Plan. */
    async function reviewedWithoutPlan(title = "Font") {
      const id = await reviewed(title);
      db.updateCard(id, { route: { route: "spec", reason: "Nothing to show.", recommended: [], skip: ["plan"], flipped: [] } });
      return id;
    }

    /** Sign off with the switch on: the way the tests below pause a card at sign-off. */
    const specNotes = (id: string) =>
      db.chatFor(id, "spec").flatMap((c: ChatItem) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));

    async function pausedSignoff(id: string) {
      hive.setPauseBeforePlanner(id, true);
      return hive.signoff(id);
    }

    /** An amendment taken over and reported with the review skipped: Sign off is yours. */
    async function amendedForSignoff() {
      const { id, amender } = await amending();
      hive.sendMessage(id, "Also say 48 is the most any printer allows.");
      const detail = hive.card(id);
      writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\n## Outcome\n\n- It caps at 32.\n"));
      await amender.end({
        kind: "ok", report: { status: "done", blockedReason: null, summary: "The limit is now 32.", review: false, reason: "One line." },
      });
      await waitFor(() => waitsOnYou(hive.card(id)) && hive.card(id).spec?.review === "skipped");
      return id;
    }

    const visitOf = (id: string, spanVisit: string | null) => db.visitsFor(id).find((v) => v.id === spanVisit)?.lane;
    const endSetup = (id: string) =>
      (hive as unknown as { endSetup(id: string, end: unknown): void }).endSetup(id, { reason: "It stopped." });

    it("signs off into Plan, paused, with no planner session, off Home, its paused span on the Plan visit, and a note", async () => {
      const id = await reviewed();
      const summary = await pausedSignoff(id);

      expect(summary).toMatchObject({ lane: "plan", state: "paused", paused: { stopped: null, leftQueue: false, signoff: true } });
      expect(db.getCard(id)!.paused).toMatchObject({ turn: null, signoff: true });
      expect(db.getSessionFor(id, "plan", "planner")).toBeUndefined();
      expect(turnsOf("planner", id)).toHaveLength(0);
      expect(onHome(id)).toBe(false);
      const spans = db.pausedSpansFor(id);
      expect(spans).toHaveLength(1);
      expect(spans[0]!.toAt).toBeNull();
      expect(visitOf(id, spans[0]!.visitId)).toBe("plan");
      expect(notes(id).at(-1)).toBe(
        "Signed off and paused: Pause before the planner was on. The planner starts when you press Resume.",
      );
      expect(db.getCard(id)!.pauseBeforePlanner).toBe(false);
    });

    it("signs off into Build with Plan left out, paused, with no developer, its note after the route note", async () => {
      const id = await reviewedWithoutPlan();
      const summary = await pausedSignoff(id);

      expect(summary).toMatchObject({ lane: "build", state: "paused", paused: { signoff: true } });
      expect(db.getSessionFor(id, "build", "developer")).toBeUndefined();
      expect(turnsOf("developer", id)).toHaveLength(0);
      expect(notes(id).slice(-2)).toEqual([
        "The card's route leaves out Plan, so the developer builds from the spec.",
        "Signed off and paused: Pause before the developer was on. The developer starts when you press Resume.",
      ]);
      expect(visitOf(id, db.pausedSpansFor(id)[0]!.visitId)).toBe("build");
    });

    it("Resume starts the planner as sign-off would have", async () => {
      const id = await reviewed();
      await pausedSignoff(id);
      const summary = await hive.resume(id);

      expect(summary).toMatchObject({ lane: "plan", state: "working", paused: null });
      expect(turnsOf("planner", id)).toHaveLength(1);
      expect(lastOf("planner", id).request.message).toContain(`The spec for this card is signed off: ${hive.card(id).spec!.path}`);
      // Then main comes in, as at any planner start (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md).
      expect(notes(id).slice(-2)).toEqual(["You resumed the card. The planner starts.", "Main was already in."]);
      expect(db.pausedSpansFor(id).every((s) => s.toAt !== null)).toBe(true);
    });

    it("Resume starts the developer in Build", async () => {
      const id = await reviewedWithoutPlan();
      await pausedSignoff(id);
      await hive.resume(id);

      await waitFor(() => turnsOf("developer", id).length === 1);
      expect(notes(id)).toContain("You resumed the card. The developer starts.");
      expect(hive.card(id)).toMatchObject({ lane: "build", state: "working" });
    });

    it("Resume starts the developer once when the setup ended while the sign-off paused the card", async () => {
      const id = await reviewedWithoutPlan();
      // A setup runs as the card signs off into Build, paused; its end starts nothing.
      db.updateCard(id, { setup: { ...hive.card(id).setup!, status: "running" } });
      await pausedSignoff(id);
      endSetup(id);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(db.getCard(id)!.paused!.turn).toBeNull();
      expect(turnsOf("developer", id)).toHaveLength(0);

      await hive.resume(id);
      await waitFor(() => turnsOf("developer", id).length === 1);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(turnsOf("developer", id)).toHaveLength(1);
      expect(notes(id)).toContain("You resumed the card. The developer starts.");
    });

    it("Resume on an amendment's card starts the planner with the spec's diff since the amendment, read again", async () => {
      const id = await amendedForSignoff();
      const planners = turnsOf("planner", id).length;
      await pausedSignoff(id);
      expect(hive.card(id)).toMatchObject({ lane: "plan", state: "paused" });
      expect(turnsOf("planner", id)).toHaveLength(planners);
      expect(db.amendmentsFor(id).at(-1)).toMatchObject({ step: "plan", signedOff: "you" });

      await hive.resume(id);
      expect(turnsOf("planner", id)).toHaveLength(planners + 1);
      const message = lastOf("planner", id).request.message;
      expect(message).toContain("This is Amendment 1 to the spec");
      expect(message).toContain("+- It caps at 32.");
    });

    it("Back to Spec reopens the spec with no turn, the review not fresh, and Sign off refused until a new review", async () => {
      const id = await reviewed();
      await pausedSignoff(id);
      const writers = turnsOf("spec-writer", id).length;
      const summary = await hive.backToSpec(id);

      expect(summary).toMatchObject({ lane: "spec", state: "needs-you", paused: null });
      expect(turnsOf("spec-writer", id)).toHaveLength(writers);
      expect(hive.card(id).spec?.review).not.toBe("fresh");
      expect(notes(id).at(-1)).toBe(
        "Back to Spec. Tell the spec writer what to change. The spec needs a new review and sign-off.",
      );
      expect(onHome(id)).toBe(true);
      expect(db.pausedSpansFor(id).every((s) => s.toAt !== null)).toBe(true);
      expect((await refusal(() => hive.signoff(id)))[0]).toBe(409);
    });

    it("Back to Spec from Build commits the partial work, and no developer starts after a setup's end", async () => {
      const id = await reviewedWithoutPlan();
      db.updateCard(id, { setup: { ...hive.card(id).setup!, status: "running" } });
      await pausedSignoff(id);
      endSetup(id);
      const worktree = hive.card(id).worktreePath!;
      writeFileSync(join(worktree, "half.txt"), "half done\n");

      await hive.backToSpec(id);
      expect(hive.card(id)).toMatchObject({ lane: "spec", state: "needs-you", paused: null });
      const subject = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: worktree, encoding: "utf8" }).trim();
      expect(subject).toBe("Build (unfinished): Printer font size");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(turnsOf("developer", id)).toHaveLength(0);
    });

    it("Back to Spec keeps an open amendment open, at step spec, with no amendment turn", async () => {
      const id = await amendedForSignoff();
      await pausedSignoff(id);
      const writers = turnsOf("spec-writer", id).length;

      await hive.backToSpec(id);
      expect(hive.card(id).lane).toBe("spec");
      expect(turnsOf("spec-writer", id)).toHaveLength(writers);
      const amendment = db.amendmentsFor(id).at(-1)!;
      expect(amendment).toMatchObject({ step: "spec", signedOff: null, skippedHash: null, takenOver: true });
      expect(db.getCard(id)!.amendment).toBe(amendment.id);
    });

    it("refuses Back to Spec on a card paused with Pause", async () => {
      const { id } = await inPlan();
      await hive.pause(id);
      expect(await refusal(() => hive.backToSpec(id))).toEqual([409, "The card is paused. Resume it first."]);
    });

    it("pauses on Review & sign off's own sign-off when the review asks nothing, with no planner session and the switch off", async () => {
      const id = await reviewed();
      db.updateCard(id, { reviewedSpecHash: null });
      hive.setPauseBeforePlanner(id, true);
      hive.review(id, undefined, { signoff: true });
      await lastOf("spec-reviewer", id).end({ kind: "ok", report: noFindings });
      await waitFor(() => hive.card(id).lane === "plan");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(db.getCard(id)).toMatchObject({ lane: "plan", paused: { turn: null, signoff: true }, pauseBeforePlanner: false });
      expect(hive.card(id).state).toBe("paused");
      expect(specNotes(id)).toContain("Signed off by itself: the review asked you nothing.");
      expect(notes(id).at(-1)).toBe(
        "Signed off and paused: Pause before the planner was on. The planner starts when you press Resume.",
      );
      expect(db.getSessionFor(id, "plan", "planner")).toBeUndefined();
      expect(turnsOf("planner", id)).toHaveLength(0);
      // Off Home, so no notification goes either: the Notifier reads Home's entries.
      expect(onHome(id)).toBe(false);
    });

    it("never pauses Review & sign off's sign-off while the switch is off", async () => {
      const id = await reviewed();
      db.updateCard(id, { reviewedSpecHash: null });
      hive.review(id, undefined, { signoff: true });
      await lastOf("spec-reviewer", id).end({ kind: "ok", report: noFindings });
      await waitFor(() => hive.card(id).lane === "plan" && turnsOf("planner", id).length > 0);
      expect(db.getCard(id)!.paused).toBeNull();
      expect(turnsOf("planner", id)).toHaveLength(1);
    });

    it("pauses on Send & sign off once the review is applied", async () => {
      const id = await reviewed();
      db.updateCard(id, { reviewedSpecHash: null });
      hive.setPauseBeforePlanner(id, true);
      await hive.reviewFromPage(id, {});
      const decision = { kind: "decision", category: "UX", where: "Outcome", stakes: "Unclear.", options: ["A", "B"] };
      await lastOf("spec-reviewer", id).end({ kind: "ok", report: { ...noFindings, findings: [decision] } });
      const applying = lastOf("spec-writer", id);
      const asking = applying.handlers.canUseTool(
        "AskUserQuestion", { questions: [{ question: "A or B?", header: "UX", options: [{ label: "A" }], multiSelect: false }] },
        new AbortController().signal,
      );
      await waitFor(() => hive.card(id).pending !== null);
      const q = hive.card(id).pending as Extract<ReturnType<Hive["card"]>["pending"], { kind: "question" }>;
      expect(q).toMatchObject({ kind: "question", offersSignoff: true });
      hive.answer(q.id, { answers: { "A or B?": "A" }, signoff: true });
      await asking;
      await applying.end();
      await waitFor(() => hive.card(id).lane === "plan");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(db.getCard(id)).toMatchObject({ paused: { signoff: true }, pauseBeforePlanner: false });
      expect(specNotes(id)).toContain("Signed off by itself after your answers.");
      expect(turnsOf("planner", id)).toHaveLength(0);
    });

    it("pauses on an amendment's own sign-off, and Back to Spec from that pause takes the amendment over", async () => {
      const { id, amender } = await amending();
      hive.setPauseBeforePlanner(id, true);
      const planners = turnsOf("planner", id).length;
      const detail = hive.card(id);
      writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\n## Outcome\n\n- It caps at 32.\n"));
      await amender.end({
        kind: "ok", report: { status: "done", blockedReason: null, summary: "The limit is now 32.", review: false, reason: "One line." },
      });
      await waitFor(() => hive.card(id).lane === "plan");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(db.getCard(id)).toMatchObject({ paused: { signoff: true }, pauseBeforePlanner: false });
      expect(db.amendmentsFor(id).at(-1)).toMatchObject({ step: "plan", signedOff: "auto", takenOver: false });
      expect(turnsOf("planner", id)).toHaveLength(planners);
      expect(onHome(id)).toBe(false);

      await hive.backToSpec(id);
      expect(hive.card(id).lane).toBe("spec");
      expect(db.amendmentsFor(id).at(-1)).toMatchObject({ step: "spec", signedOff: null, takenOver: true });
      expect(hive.card(id).amendment).toMatchObject({ takenOver: true });
    });

    it("counts a flip made while the spec commits, since the switch is read at the move", async () => {
      const id = await reviewed();
      onSpecCommit = () => {
        onSpecCommit = null;
        hive.setPauseBeforePlanner(id, true);
      };
      await hive.signoff(id);
      expect(db.getCard(id)).toMatchObject({ lane: "plan", paused: { signoff: true }, pauseBeforePlanner: false });
      expect(turnsOf("planner", id)).toHaveLength(0);
    });

    it("refuses a flip once the move has happened, and a sign-off with the switch off starts the planner", async () => {
      const id = await reviewed();
      await hive.signoff(id);
      expect(await refusal(() => hive.setPauseBeforePlanner(id, true))).toEqual([409, "Pause before the planner is set in Spec."]);
      expect(db.getCard(id)).toMatchObject({ lane: "plan", paused: null, pauseBeforePlanner: false });
      expect(turnsOf("planner", id)).toHaveLength(1);
    });

    it("refuses anything but a boolean, and any lane but Spec; a refused sign-off leaves it on", async () => {
      const id = await reviewed();
      for (const value of ["yes", 1, null, undefined, {}]) {
        expect(await refusal(() => hive.setPauseBeforePlanner(id, value))).toEqual([400, "on must be true or false."]);
      }
      expect(hive.setPauseBeforePlanner(id, true)).toMatchObject({ pauseBeforePlanner: true });
      const detail = hive.card(id);
      writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\nChanged.\n"));
      expect((await refusal(() => hive.signoff(id)))[0]).toBe(409);
      expect(db.getCard(id)).toMatchObject({ lane: "spec", paused: null, pauseBeforePlanner: true });
      const { id: build } = await inBuild("Other");
      expect(await refusal(() => hive.setPauseBeforePlanner(build, true))).toEqual([409, "Pause before the planner is set in Spec."]);
    });

    it("refuses a page's Sign off that still carries pause, and signs off on an empty body", async () => {
      const id = await reviewed();
      const reload = [400, "Reload the page: pausing is now the Pause before the planner switch."];
      expect(await refusal(() => hive.signoffFromPage(id, { pause: true }))).toEqual(reload);
      expect(await refusal(() => hive.signoffFromPage(id, { pause: false }))).toEqual(reload);
      expect(db.getCard(id)!.lane).toBe("spec");
      await hive.signoffFromPage(id, {});
      expect(db.getCard(id)).toMatchObject({ lane: "plan", paused: null });
    });

    it("keeps a signoff pause across a restart, with no turn started", async () => {
      const id = await reviewed();
      await pausedSignoff(id);
      const turns = runner.turns.length;
      hive.close();
      apps = fakeApps();
      hive = newHive();
      hive.recoverAfterRestart();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(hive.card(id)).toMatchObject({ lane: "plan", state: "paused", paused: { signoff: true } });
      expect(runner.turns.length).toBe(turns);
      await hive.resume(id);
      expect(turnsOf("planner", id)).toHaveLength(1);
    });
  });
});
