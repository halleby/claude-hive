// Turns that hit the plan's usage limit, and passing API failures
// (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md), driven through a fake runner on a throwaway repo. The
// hive's own waits run on a captured timer, fired by hand, so no test waits for 30 s or a reset.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { NO_BRIEF, resetWords, type ChatItem } from "@hive/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, resetWhen } from "./hive";
import type { Role, TurnOutcome } from "./sessions/types";
import {
  EMPTY_SETUP_REPORT, FakeProbe, FakeRunner, FakeUsageSource, type FakeTurn, keeperReport, makeRepo, makeSpecFormat, okUsageRead,
  waitFor, type TempRepo, withResult } from "./testing";
import { UsageService } from "./usage";
import { LIMIT_SETTING, LimitHold, type Schedule } from "./usage/limitHold";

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

const LIMIT_TEXT = "You've hit your 5-hour limit · resets 3:50pm (Europe/Copenhagen)";

/** A captured timer: each wait the code asks for, fired by hand. */
function captured() {
  const timers: { ms: number; fn: () => void; done: boolean }[] = [];
  const timer: Schedule = (ms, fn) => {
    const t = { ms, fn, done: false };
    timers.push(t);
    return () => (t.done = true);
  };
  const pending = () => timers.filter((t) => !t.done);
  /** Fire the one pending timer (or the latest), as if its time had come. */
  const fire = () => {
    const t = pending().at(-1);
    if (!t) throw new Error("No timer is pending");
    t.done = true;
    t.fn();
    return t.ms;
  };
  return { timer, pending, fire };
}

// Windows: a waiting card and a pending retry took up to 39.1 s beside three other full suites, so 2× that, rounded up
// (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
describe("Turns that hit the plan's usage limit", { timeout: process.platform === "win32" ? 80_000 : 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let hub: EventHub;
  let apiTimers: ReturnType<typeof captured>;
  let holdTimers: ReturnType<typeof captured>;
  let limit: LimitHold;
  let source: FakeUsageSource;
  let usage: UsageService;
  let projectId: string;
  /** "15:50": 72 minutes from now. */
  let RESET: string;

  let brokenRoles = new Set<string>();
  const role = (name: string): Role => {
    if (brokenRoles.has(name)) throw new Error(`roles/${name}.md is broken`);
    return { name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` };
  };
  const newHive = () => {
    apiTimers = captured();
    holdTimers = captured();
    limit = new LimitHold({ db, timer: holdTimers.timer });
    const made = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-11-30",
      limit, timer: apiTimers.timer,
    });
    usage = new UsageService({ source, hub, hold: limit, waitingCount: () => made.limitWaiting() });
    return made;
  };

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    hub = new EventHub();
    source = new FakeUsageSource();
    brokenRoles = new Set();
    format = makeSpecFormat();
    repo = makeRepo();
    RESET = new Date(Math.ceil((Date.now() + 72 * 60_000) / 60_000) * 60_000).toISOString();
    hive = newHive();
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

  const limitHit = (type = "five_hour", resetsAt: string | null = RESET): TurnOutcome => ({
    kind: "error", message: LIMIT_TEXT,
    apiError: { kind: "limit", error: "rate_limit", text: LIMIT_TEXT, limit: { type, resetsAt } },
  });
  const overloaded: TurnOutcome = {
    kind: "error", message: "API Error: Overloaded", apiError: { kind: "passing", error: "overloaded", text: "API Error: Overloaded" },
  };

  const turnsOf = (roleName: string, cardId?: string) =>
    runner.turns.filter((t) => t.request.role.name === roleName && (!cardId || sessionCard(t) === cardId));
  const lastOf = (roleName: string, cardId?: string) => turnsOf(roleName, cardId).at(-1)!;
  const sessionCard = (t: FakeTurn) => db.getSession(t.request.sessionId)?.cardId;
  const notes = (id: string) => hive.card(id).chat.flatMap((c: ChatItem) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  const lastLine = (id: string) => hive.card(id).chat.at(-1)!;
  const stored = (id: string) => db.getCard(id)!.waiting;
  const hitLine = (who: string, name = "5-hour limit") =>
    `The ${who} hit the ${name}. The card waits, and the ${who} carries on by itself ${resetWhen(RESET)}, or as soon as the limit lifts.`;

  /** A card in Spec with its spec written; the blind review hasn't run. */
  async function inSpec(title = "Font") {
    const card = hive.createCard(projectId, title, "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = lastOf("product-owner", card.id);
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = lastOf("spec-writer", card.id);
    const detail = hive.card(card.id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    return { id: card.id, writer };
  }

  /** A card in Spec whose review is fresh: Sign off is open. */
  async function reviewed(title = "Font") {
    const s = await inSpec(title);
    hive.review(s.id);
    await lastOf("spec-reviewer", s.id).end({ kind: "ok", report: noFindings });
    return s;
  }

  /** A card whose spec is signed off and whose planner is running. */
  async function inPlan(title = "Font") {
    const s = await reviewed(title);
    await hive.signoff(s.id);
    const planner = lastOf("planner", s.id);
    planner.handlers.onSessionCreated();
    return { ...s, planner };
  }

  /** A card in Check, its first round's reviewer running. */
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

  const findings = {
    status: "done", blockedReason: null, summary: "",
    findings: [{ kind: "fix", where: "Outcome", stakes: "Say what done is.", category: "clarity", options: [] }],
  };

  /** A card in Spec whose review found something: the spec writer's apply turn is running. */
  async function applying() {
    const s = await inSpec("Apply");
    hive.review(s.id);
    await lastOf("spec-reviewer", s.id).end({ kind: "ok", report: findings });
    return { ...s, apply: lastOf("spec-writer", s.id) };
  }

  /** A card on Amendment 1, its amendment turn running. */
  async function amending() {
    const { id, reviewer } = await inCheck();
    await reviewer.end({ kind: "ok", report: review() });
    await waitFor(() => hive.card(id).lane === "tryit");
    await hive.feedback(id, { text: "The limit should be 32, not 24." });
    const point = { what: "The limit should be 32, not 24", kind: "spec", why: "The spec says 24." };
    const writers = turnsOf("spec-writer", id).length;
    await lastOf("spec-writer", id).end({
      kind: "ok", report: { status: "done", blockedReason: null, reason: "One point changes the spec.", points: [point] },
    });
    await waitFor(() => turnsOf("spec-writer", id).length === writers + 1);
    return { id, amender: lastOf("spec-writer", id) };
  }

  /** A card in Refine with its setup done, its product owner's first turn running. */
  async function inRefine(title = "Chat") {
    const card = hive.createCard(projectId, title, "Talk it through.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = lastOf("product-owner", card.id);
    po.handlers.onSessionCreated();
    return { id: card.id, po };
  }

  /**
   * A Refine card whose product owner wrote the brief, then hit the 5-hour limit on your reply: `po` is that reply's
   * turn. An opening turn that hits the limit waits instead (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md).
   */
  async function poHit(title = "Chat") {
    return replyHits(await inRefine(title));
  }

  /** `poHit` on a card already in Refine, its opening turn running. */
  async function replyHits(r: { id: string; po: FakeTurn }) {
    await r.po.request.hiveTools!.writeBrief!(brief);
    await r.po.end();
    hive.sendMessage(r.id, "Make it per site.");
    const po = lastOf("product-owner", r.id);
    await po.end(limitHit());
    return { id: r.id, po };
  }

  /** A Refine card whose setup hit the 5-hour limit; its product owner's first turn is running. */
  async function setupHit(title = "Setup") {
    runner.holdSetup = true;
    const card = hive.createCard(projectId, title, "Set it up.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => runner.setupTurns.length === 1);
    const setup = runner.setupTurns[0]!;
    await setup.end(limitHit());
    await waitFor(() => hive.card(card.id).setup?.status === "failed");
    const po = lastOf("product-owner", card.id);
    po.handlers.onSessionCreated();
    return { id: card.id, setup, po };
  }

  /** A card in Build that waits for its setup, whose turn then hits the limit. */
  async function setupHitInBuild(): Promise<string> {
    runner.holdSetup = true;
    const card = hive.createCard(projectId, "Late setup", "Set it up late.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => runner.setupTurns.length === 1);
    const po = lastOf("product-owner", card.id);
    po.handlers.onSessionCreated();
    await po.request.hiveTools!.writeBrief!(brief);
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = lastOf("spec-writer", card.id);
    const detail = hive.card(card.id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await lastOf("spec-reviewer", card.id).end({ kind: "ok", report: noFindings });
    await hive.signoff(card.id);
    await lastOf("planner", card.id).end({ kind: "ok", report: plan });
    await waitFor(() => hive.card(card.id).lane === "build");
    await runner.setupTurns[0]!.end(limitHit());
    return card.id;
  }

  describe("a hands-off turn that hits the limit", () => {
    it("keeps a Check card ▶ working and off Home, with the hive's line once and no session bubble", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(limitHit());
      const card = hive.card(id);
      expect(card).toMatchObject({ lane: "check", state: "working", waiting: { kind: "limit", name: "5-hour limit", resetsAt: RESET } });
      expect(stored(id)).toMatchObject({ kind: "limit", what: "turn", sessionId: reviewer.request.sessionId, started: true });
      expect(hive.forYou().items.map((i) => i.card.id)).not.toContain(id);
      expect(usage.info().limit).toEqual({ name: "5-hour limit", resetsAt: RESET, waiting: 1 });
      expect(notes(id).filter((n) => n.includes("limit"))).toEqual([hitLine("reviewer")]);
      expect(card.chat.some((c) => c.kind === "error")).toBe(false);
      expect(card.chat.some((c) => c.kind === "message" && c.from === "reviewer")).toBe(false);
      // The notice, named after the first card the limit stopped.
      expect(hive.limitNotice()).toEqual({
        key: `limit:five_hour@${RESET}`, cardId: id, projectId, project: hive.board().projects[0]!.name, card: card.title,
        lane: "Check", what: `5-hour limit hit · resets ${resetWords(RESET)}`,
      });
    });

    it("holds back a sign-off's planner while the limit holds: the card waits too, and no second notice comes", async () => {
      const b = await reviewed("Labels");
      const { id, reviewer } = await inCheck();
      await reviewer.end(limitHit());
      const key = hive.limitNotice()!.key;
      await hive.signoff(b.id);
      expect(turnsOf("planner", b.id)).toHaveLength(0);
      expect(hive.card(b.id)).toMatchObject({ lane: "plan", state: "working", waiting: { kind: "limit" } });
      expect(stored(b.id)).toMatchObject({ kind: "limit", what: "turn", started: false });
      expect(notes(b.id).at(-1)).toBe(
        `The 5-hour limit holds, so the planner doesn't start yet. It starts by itself ${resetWhen(RESET)}, or as soon as the limit lifts.`);
      expect(usage.info().limit?.waiting).toBe(2);
      expect(hive.limitNotice()).toMatchObject({ key, cardId: id });
    });

    it("holds back the blind review, the developer's start, a keeper batch and a review's apply turn", async () => {
      // The blind review.
      const spec = await inSpec("Review");
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      hive.review(spec.id, undefined, { signoff: true });
      expect(turnsOf("spec-reviewer", spec.id)).toHaveLength(0);
      expect(stored(spec.id)).toMatchObject({ kind: "limit", what: "review", sessionId: null, started: false });
      expect(db.getCard(spec.id)!.signoffAfterReview).toBe(true);
      expect(notes(spec.id).at(-1)).toContain("so the spec reviewer doesn't start yet");
      expect(() => hive.sendMessage(spec.id, "Hello?")).toThrow("The card waits for the 5-hour limit. Stop it first.");
      hive.retryAll();
      expect(turnsOf("spec-reviewer", spec.id)).toHaveLength(1);
      expect(notes(spec.id).at(-1)).toBe("You pressed Retry all. The review starts again.");
      // The request survived the wait.
      expect(db.getCard(spec.id)!.signoffAfterReview).toBe(true);

      // A review's apply turn: the findings wait for the spec writer.
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      const findings = {
        status: "done", blockedReason: null, summary: "",
        findings: [{ kind: "fix", where: "Outcome", stakes: "Say what done is.", category: "clarity", options: [] }],
      };
      const writers = turnsOf("spec-writer", spec.id).length;
      await lastOf("spec-reviewer", spec.id).end({ kind: "ok", report: findings });
      expect(turnsOf("spec-writer", spec.id)).toHaveLength(writers);
      expect(db.getCard(spec.id)).toMatchObject({ reviewApplying: true, waiting: { kind: "limit", what: "turn", started: false } });
      hive.retryAll();
      expect(turnsOf("spec-writer", spec.id)).toHaveLength(writers + 1);
      expect(lastOf("spec-writer", spec.id).request.message).toContain("Say what done is.");

      // The developer's start.
      const p = await inPlan("Build");
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      await p.planner.end({ kind: "ok", report: plan });
      await waitFor(() => stored(p.id) !== null);
      expect(turnsOf("developer", p.id)).toHaveLength(0);
      expect(hive.card(p.id)).toMatchObject({ lane: "build", state: "working" });
      hive.retryAll();
      expect(turnsOf("developer", p.id)).toHaveLength(1);
      expect(lastOf("developer", p.id).request.message).toContain("build to the planner's plan");

      // A keeper batch, once Check passes with an open issue.
      const developer = lastOf("developer", p.id);
      developer.handlers.onSessionCreated();
      await developer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer", p.id).length === 1);
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      const keepers = turnsOf("spec-writer", p.id).length;
      await lastOf("reviewer", p.id).end({ kind: "ok", report: review([{ where: "Design", problem: "Silent on defaults.", guess: "12" }]) });
      expect(turnsOf("spec-writer", p.id)).toHaveLength(keepers);
      expect(db.getCard(p.id)).toMatchObject({ judging: { kind: "batch" }, waiting: { kind: "limit", started: false } });
      expect(notes(p.id).at(-1)).toContain("so the spec keeper doesn't start yet");
      hive.retryAll();
      expect(turnsOf("spec-writer", p.id)).toHaveLength(keepers + 1);
      expect(lastOf("spec-writer", p.id).request.message).toContain("Silent on defaults.");
    });

    it("holds back a Try it Send back pick and the amendment it opens, keeping the amendment's step", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => hive.card(id).lane === "tryit");
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      const writers = turnsOf("spec-writer", id).length;
      await hive.feedback(id, { text: "The limit should be 32, not 24." });
      expect(turnsOf("spec-writer", id)).toHaveLength(writers);
      expect(hive.card(id)).toMatchObject({ lane: "tryit", state: "working", sendBack: { text: "The limit should be 32, not 24." } });
      expect(db.getCard(id)).toMatchObject({ judging: { kind: "send-back" }, waiting: { kind: "limit", started: false } });
      // The waiting pick holds your words: neither Edit nor another Send back takes them away under it.
      expect(() => hive.editSendBack(id)).toThrow(/The card waits for the 5-hour limit/);
      await expect(hive.feedback(id, { text: "Something else." })).rejects.toThrow(/The card waits for the 5-hour limit/);
      expect(notes(id).at(-1)).toContain("so the spec keeper doesn't start yet");
      hive.retryAll();
      const reader = lastOf("spec-writer", id);
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 1);

      // The pick says Spec: the amendment's turn starts, and is held back while the limit holds again.
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      const point = { what: "The limit should be 32, not 24", kind: "spec", why: "The spec says 24." };
      await reader.end({ kind: "ok", report: { status: "done", blockedReason: null, reason: "One point changes the spec.", points: [point] } });
      await waitFor(() => hive.card(id).lane === "spec");
      await waitFor(() => stored(id) !== null);
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 1);
      expect(db.amendmentsFor(id).at(-1)).toMatchObject({ step: "amending", takenOver: false });
      expect(notes(id).at(-1)).toContain("so the spec writer doesn't start yet");
      hive.retryAll();
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 2);
      expect(db.amendmentsFor(id).at(-1)!.step).toBe("amending");
    });

    // docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, When a talk turn hits the limit.
    it("keeps a Refine card on Home with the plain line and Retry, sets the hold quietly and leaves a pending retry", async () => {
      const { id, po } = await poHit();
      expect(hive.card(id)).toMatchObject({ state: "stopped", waiting: null });
      expect(lastLine(id)).toMatchObject({
        kind: "error", actions: ["retry"],
        message: `The product owner hit the 5-hour limit. It resets ${resetWhen(RESET)}. Retry then, or after you switch account.`,
      });
      expect(hive.forYou().items.find((i) => i.card.id === id)?.kind).toBe("stuck");
      expect(usage.info().limit).toEqual({ name: "5-hour limit", resetsAt: RESET, waiting: 0 });
      expect(hive.limitNotice()).toBeNull();
      expect(db.getSession(po.request.sessionId)!.retryOnLift).not.toBeNull();
    });

    // docs/changelog/2026-12-24-pieces-that-met.md
    it("keeps a reply that waits through the bin, though the limit lifts meanwhile, and Restore sends it", async () => {
      const { id, po } = await poHit();
      await hive.binCard(id);
      const before = runner.turns.length;
      hive.retryAll();
      expect(runner.turns).toHaveLength(before);
      expect(db.getSession(po.request.sessionId)!.retryOnLift).not.toBeNull();
      hive.restore(id);
      expect(runner.turns).toHaveLength(before + 1);
      expect(runner.last.request.message).toBe(po.request.message);
    });

    it("holds back a sign-off's planner under a talk hit's hold, while your message to another product owner still starts it", async () => {
      const b = await reviewed("Labels");
      const other = await inRefine("Other");
      await other.po.end();
      await poHit();
      await hive.signoff(b.id);
      expect(turnsOf("planner", b.id)).toHaveLength(0);
      expect(stored(b.id)).toMatchObject({ kind: "limit", what: "turn", started: false });
      const before = turnsOf("product-owner", other.id).length;
      hive.sendMessage(other.id, "Per printer.");
      expect(turnsOf("product-owner", other.id)).toHaveLength(before + 1);
    });

    it("fails setup with the plain line in its note, sets the hold quietly and leaves a pending retry", async () => {
      const { id, setup } = await setupHit();
      expect(JSON.stringify(hive.card(id).setup)).toContain("The setup hit the 5-hour limit.");
      expect(limit.standing()).toMatchObject({ type: "five_hour", resetsAt: RESET });
      expect(hive.limitNotice()).toBeNull();
      expect(db.getSession(setup.request.sessionId)!.retryOnLift).not.toBeNull();
    });

    // docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md: only a talk reply's hit counts as notified.
    it("sends the Usage limit notification for the first card that waits on a setup's hold, named after that card", async () => {
      const b = await reviewed("Labels");
      // Another card's setup hits the limit (setupHit counts from the first setup; this test already ran one).
      runner.holdSetup = true;
      const setups = runner.setupTurns.length;
      const other = hive.createCard(projectId, "Setup", "Set it up.");
      await hive.moveCard(other.id, "refine");
      await waitFor(() => runner.setupTurns.length === setups + 1);
      await runner.setupTurns.at(-1)!.end(limitHit());
      await waitFor(() => hive.card(other.id).setup?.status === "failed");
      expect(limit.standing()).toMatchObject({ type: "five_hour" });
      expect(hive.limitNotice()).toBeNull();
      await hive.signoff(b.id);
      expect(stored(b.id)).toMatchObject({ kind: "limit", what: "turn", started: false });
      expect(hive.limitNotice()).toMatchObject({ key: `limit:five_hour@${RESET}`, cardId: b.id, lane: "Plan" });
    });

    it("sends no Usage limit notification for a card that waits on a Refine reply's hold: its Stuck notification told you", async () => {
      const b = await reviewed("Labels");
      await poHit();
      await hive.signoff(b.id);
      expect(stored(b.id)).toMatchObject({ kind: "limit", what: "turn", started: false });
      expect(hive.limitNotice()).toBeNull();
    });

    it("sends the notification when a hands-off turn hits a limit that a setup or chat found first, unnotified", async () => {
      const { id, reviewer } = await inCheck();
      // As a setup or a project chat sets it: the hold stands, and nobody was told.
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null, notice: "none" });
      expect(hive.limitNotice()).toBeNull();
      await reviewer.end(limitHit());
      expect(hive.limitNotice()).toMatchObject({ key: `limit:five_hour@${RESET}`, cardId: id, lane: "Check" });
    });
  });

  // docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md: a talk or setup turn that hit the limit runs again
  // by itself once it lifts.
  describe("a talk or setup turn's pending retry", () => {
    it.each([
      ["Retry all", () => hive.retryAll(), "You pressed Retry all."],
      ["the reset timer", () => holdTimers.fire(), "The 5-hour limit has reset."],
      ["a usage read below 100%", () => void usage.read(), "Usage shows the 5-hour limit has lifted."],
    ])("runs the product owner again after %s: the same session, resumed, with the same message", async (_how, lift, why) => {
      const { id, po } = await poHit();
      source.reads.push(okUsageRead(3));
      const before = turnsOf("product-owner", id).length;
      lift();
      await waitFor(() => turnsOf("product-owner", id).length === before + 1);
      const again = lastOf("product-owner", id);
      expect(again.request.sessionId).toBe(po.request.sessionId);
      expect(again.request.resume).toBe(true);
      expect(again.request.message).toBe(po.request.message);
      expect(notes(id).at(-1)).toBe(`${why} The product owner carries on.`);
      expect(db.getSession(po.request.sessionId)!.retryOnLift).toBeNull();
      expect(hive.card(id).state).toBe("working");
    });

    it("keeps a message written before the lift, and sends it with the first one in one turn", async () => {
      const { id, po } = await poHit();
      const since = db.getCard(id)!.waitingSince;
      const before = turnsOf("product-owner", id).length;
      hive.sendMessage(id, "Per printer.");
      expect(turnsOf("product-owner", id)).toHaveLength(before);
      const chat = hive.card(id).chat;
      expect(chat.at(-2)).toMatchObject({ kind: "message", from: "you", text: "Per printer." });
      expect(chat.at(-1)).toMatchObject({
        kind: "message", from: "hive",
        text: `The 5-hour limit holds, so this is sent ${resetWhen(RESET)}, or as soon as the limit lifts. Retry all sends it now.`,
      });
      expect(hive.card(id).state).toBe("needs-you");
      expect(db.getCard(id)!.waitingSince).toBe(since);
      // The limit line is no longer the newest: Home falls back to the talk line, and Retry is gone.
      expect(hive.forYou().items.find((i) => i.card.id === id)?.kind).not.toBe("stuck");
      expect(lastLine(id).kind).toBe("message");
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(lastOf("product-owner", id).request.message).toBe(`${po.request.message}\n\nPer printer.`);
    });

    it("runs no product owner turn at the lift after Good", async () => {
      const { id } = await poHit();
      await hive.good(id, { skipMockup: true });
      const before = turnsOf("product-owner", id).length;
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(before);
    });

    it("runs one product owner turn for Retry before the lift, and none at the lift", async () => {
      const { id, po } = await poHit();
      const before = turnsOf("product-owner", id).length;
      await hive.retry(id);
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(db.getSession(po.request.sessionId)!.retryOnLift).toBeNull();
      await lastOf("product-owner", id).end();
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
    });

    it("drops the spec writer's retry on Review, so the lift runs the review and no spec writer turn", async () => {
      const s = await inSpec();
      hive.sendMessage(s.id, "Tighten the Outcome.");
      const writer = lastOf("spec-writer", s.id);
      await writer.end(limitHit());
      expect(db.getSession(writer.request.sessionId)!.retryOnLift).not.toBeNull();
      hive.review(s.id);
      expect(db.getSession(writer.request.sessionId)!.retryOnLift).toBeNull();
      expect(stored(s.id)).toMatchObject({ kind: "limit", what: "review" });
      const writers = turnsOf("spec-writer", s.id).length;
      hive.retryAll();
      await waitFor(() => turnsOf("spec-reviewer", s.id).length === 1);
      expect(turnsOf("spec-writer", s.id)).toHaveLength(writers);
    });

    it("runs nothing, and throws nothing, at the lift after the card is parked or deleted", async () => {
      // Park isn't built yet (canMove allows only Ideas → Refine): its lane change to Ideas stands in for it.
      // Both cards enter Refine first: an opening turn waits once the first hit holds the hive.
      const inParked = await inRefine("Parked");
      const inDeleted = await inRefine("Deleted");
      const parked = await replyHits(inParked);
      db.updateCard(parked.id, { lane: "ideas", worktreePath: null });
      const deleted = await replyHits(inDeleted);
      await hive.deleteCard(deleted.id);
      const before = runner.turns.length;
      expect(() => hive.retryAll()).not.toThrow();
      expect(runner.turns).toHaveLength(before);
      expect(db.sessionsRetryingOnLift()).toEqual([]);
    });

    it("carries a waiting hands-off card and a pending talk retry on in one list, oldest first", async () => {
      // The Check card first: a review can't run once the talk hit holds the hive.
      const { id, reviewer } = await inCheck();
      const talk = await poHit();
      await reviewer.end(limitHit());
      const since = (stored(id) as { since: string }).since;
      // The talk hit first: its turn runs first.
      db.updateSession(talk.po.request.sessionId, { retryOnLift: new Date(Date.parse(since) - 1).toISOString() });
      let before = runner.turns.length;
      hive.retryAll();
      expect(runner.turns.slice(before).map((t) => t.request.role.name)).toEqual(["product-owner", "reviewer"]);

      // Then the other way round.
      const { id: id2, reviewer: reviewer2 } = await inCheck("Second");
      const later = await poHit("Later");
      await reviewer2.end(limitHit());
      const since2 = (stored(id2) as { since: string }).since;
      db.updateSession(later.po.request.sessionId, { retryOnLift: new Date(Date.parse(since2) + 1).toISOString() });
      before = runner.turns.length;
      hive.retryAll();
      expect(runner.turns.slice(before).map((t) => t.request.role.name)).toEqual(["reviewer", "product-owner"]);
    });

    it("retries a spec writer in an amendment you took over with the amendment's report format", async () => {
      const { id, amender } = await amending();
      hive.sendMessage(id, "Make it 32 everywhere.");
      expect(db.amendmentsFor(id).at(-1)!.takenOver).toBe(true);
      await amender.end(limitHit());
      expect(hive.card(id).waiting).toBeNull();
      expect(db.getSession(amender.request.sessionId)!.retryOnLift).not.toBeNull();
      const writers = turnsOf("spec-writer", id).length;
      hive.retryAll();
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 1);
      const again = lastOf("spec-writer", id);
      expect(again.request.sessionId).toBe(amender.request.sessionId);
      expect(again.request.outputFormat).toEqual(amender.request.outputFormat);
      expect(again.request.outputFormat).toBeDefined();
    });

    it("leaves a new pending retry with no notice when the retried turn hits the limit again, and a read doesn't lift it twice", async () => {
      const { id, po } = await poHit();
      const before = turnsOf("product-owner", id).length;
      source.reads.push(okUsageRead(3));
      await usage.read();
      await waitFor(() => turnsOf("product-owner", id).length === before + 1);
      await lastOf("product-owner", id).end(limitHit());
      expect(db.getSession(po.request.sessionId)!.retryOnLift).not.toBeNull();
      expect(hive.limitNotice()).toBeNull();
      expect(limit.standing()?.readLifts).toBe(false);
      source.reads.push(okUsageRead(3));
      await usage.read();
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(limit.standing()).not.toBeNull();
    });

    it("runs the setup again after Good · skip to Spec, as a new setup session", async () => {
      const { id, setup, po } = await setupHit();
      await po.request.hiveTools!.writeBrief!(brief);
      await po.end();
      await hive.good(id, { skipMockup: true });
      expect(db.getSession(setup.request.sessionId)!.retryOnLift).not.toBeNull();
      // The spec writer's first turn waits under the setup's hold, and starts with the setup at the lift.
      expect(turnsOf("spec-writer", id)).toHaveLength(0);
      expect(stored(id)).toMatchObject({ kind: "limit", what: "turn", started: false });
      hive.retryAll();
      expect(turnsOf("spec-writer", id)).toHaveLength(1);
      await waitFor(() => runner.setupTurns.length === 2);
      expect(runner.setupTurns[1]!.request.sessionId).not.toBe(setup.request.sessionId);
      expect(notes(id)).toContain("You pressed Retry all. The worktree's setup runs again.");
      expect(db.getSession(setup.request.sessionId)!.retryOnLift).toBeNull();
    });

    it("drops a setup's pending retry once the card is in Build, and runs nothing at the lift", async () => {
      // Set up again in Plan hits the limit while the planner runs; the plan then takes the card into Build.
      const { id, planner } = await inPlan();
      runner.holdSetup = true;
      const setups = runner.setupTurns.length;
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === setups + 1);
      const setup = runner.setupTurns.at(-1)!;
      await setup.end(limitHit());
      // A re-run that fails keeps the setup that worked before it, so the card's setup still reads done.
      await waitFor(() => hive.card(id).setup?.status === "done");
      expect(db.getSession(setup.request.sessionId)!.retryOnLift).not.toBeNull();
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => hive.card(id).lane === "build");
      expect(db.getSession(setup.request.sessionId)!.retryOnLift).toBeNull();
      hive.retryAll();
      await waitFor(() => turnsOf("developer", id).length === 1);
      expect(runner.setupTurns).toHaveLength(setups + 1);
      expect(notes(id).some((n) => n.includes("setup runs again"))).toBe(false);
    });
  });

  describe("carrying on", () => {
    async function twoWaiting() {
      const b = await reviewed("Labels");
      const a = await inCheck();
      await a.reviewer.end(limitHit());
      await hive.signoff(b.id);
      return { a, b };
    }

    it.each([
      ["Retry all", () => hive.retryAll(), "You pressed Retry all."],
      ["the reset timer", () => holdTimers.fire(), "The 5-hour limit has reset."],
      ["a usage read below 100%", () => void usage.read(), "Usage shows the 5-hour limit has lifted."],
    ])("carries both cards on after %s, oldest first, each told why", async (_how, lift, why) => {
      const { a, b } = await twoWaiting();
      source.reads.push(okUsageRead(3));
      const before = runner.turns.length;
      lift();
      await waitFor(() => runner.turns.length === before + 2);
      const [first, second] = runner.turns.slice(before);
      // The reviewer's same session, told why it stopped, with the restart path's words.
      expect(first!.request.sessionId).toBe(a.reviewer.request.sessionId);
      expect(first!.request.resume).toBe(true);
      expect(first!.request.message).toBe("Your last turn stopped at the plan's usage limit. Finish the review and report.");
      // The planner gets the message it never got.
      expect(second!.request.role.name).toBe("planner");
      expect(second!.request.message).toContain("The spec for this card is signed off");
      expect(notes(a.id).at(-1)).toBe(`${why} The reviewer carries on.`);
      expect(notes(b.id).at(-1)).toBe(`${why} The planner starts.`);
      expect(hive.card(a.id).waiting).toBeNull();
      expect(usage.info().limit).toBeNull();
      expect(limit.standing()).toBeNull();
    });

    it("waits again when the carried-on turn hits the limit again, with no second notice", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(limitHit());
      hive.retryAll();
      const again = lastOf("reviewer", id);
      expect(again.request.sessionId).toBe(reviewer.request.sessionId);
      await again.end(limitHit());
      expect(stored(id)).toMatchObject({ kind: "limit", started: true });
      expect(hive.card(id).state).toBe("working");
      expect(hive.limitNotice()).toBeNull();
    });
  });

  describe("passing API failures", () => {
    it("tries the reviewer again after 30 s, 2 min and 5 min, then every 30 min for a day, then stops with its usual Retry", async () => {
      const { id, reviewer } = await inCheck();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now());
      await reviewer.end(overloaded);
      expect(notes(id).at(-1)).toBe("Claude's API is overloaded. Trying the reviewer again in 30 s, retry 1 of 3.");
      expect(hive.card(id)).toMatchObject({ state: "working", waiting: { kind: "api", attempt: 1, of: 3 } });
      expect(stored(id)).toMatchObject({ kind: "api", attempt: 1, running: false, cause: "overloaded" });
      expect(hive.forYou().items.map((i) => i.card.id)).not.toContain(id);

      const waits = [30_000, 120_000, 300_000];
      const lines = [
        "Still overloaded. Trying again in 2 min, retry 2 of 3.",
        "Still overloaded. Trying again in 5 min, retry 3 of 3.",
      ];
      for (let i = 0; i < 3; i++) {
        expect(apiTimers.pending().map((t) => t.ms)).toEqual([waits[i]]);
        vi.setSystemTime(Date.now() + waits[i]!);
        apiTimers.fire();
        const retried = lastOf("reviewer", id);
        expect(retried.request.sessionId).toBe(reviewer.request.sessionId);
        expect(retried.request.message).toBe("Your last turn stopped on an API error. Finish the review and report.");
        // While the retried turn runs, the page sees an ordinary running turn; the count stays on the card.
        expect(stored(id)).toMatchObject({ kind: "api", attempt: i + 1, running: true });
        expect(hive.card(id).waiting).toBeNull();
        await retried.end(overloaded);
        if (i < 2) expect(notes(id).at(-1)).toBe(lines[i]);
      }
      // docs/changelog/2026-12-23-an-api-outage-costs-no-night.md
      const long = "Still overloaded. Trying again every 30 min, for a day. Stop ends the wait.";
      expect(notes(id).at(-1)).toBe(long);
      expect(hive.card(id)).toMatchObject({ state: "working", waiting: { kind: "api", attempt: 4, of: null } });
      expect(hive.forYou().items.map((i) => i.card.id)).not.toContain(id);
      let tries = 0;
      while (hive.card(id).state === "working" && tries < 60) {
        expect(apiTimers.pending().map((t) => t.ms)).toEqual([30 * 60_000]);
        vi.setSystemTime(Date.now() + 30 * 60_000);
        apiTimers.fire();
        await lastOf("reviewer", id).end(overloaded);
        tries++;
      }
      expect(tries).toBe(48);
      expect(notes(id).filter((n) => n === long)).toHaveLength(1);
      expect(lastLine(id)).toMatchObject({
        kind: "error", message: "The reviewer failed 52 times in 24 hours: Claude's API is overloaded.", actions: ["retry"],
      });
      expect(hive.card(id)).toMatchObject({ state: "stopped", waiting: null });
      expect(hive.forYou().items.map((i) => i.card.id)).toContain(id);
    });

    it("clears the wait when a retried turn ends well, and a limit replaces it", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(overloaded);
      apiTimers.fire();
      await lastOf("reviewer", id).end(limitHit());
      expect(stored(id)).toMatchObject({ kind: "limit", started: true });
      hive.retryAll();
      await lastOf("reviewer", id).end({ kind: "ok", report: review() });
      await waitFor(() => hive.card(id).lane !== "check");
      expect(stored(id)).toBeNull();
    });

    it("counts a blind review's retries across its new sessions, and stops it after a day with Review again", async () => {
      const spec = await inSpec("Review");
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now());
      hive.review(spec.id, undefined, { signoff: true });
      await lastOf("spec-reviewer", spec.id).end(overloaded);
      expect(notes(spec.id).at(-1)).toBe("Claude's API is overloaded. Trying the spec reviewer again in 30 s, retry 1 of 3.");
      const waits = [30_000, 120_000, 300_000];
      for (let i = 0; i < 3; i++) {
        vi.setSystemTime(Date.now() + waits[i]!);
        apiTimers.fire();
        await waitFor(() => turnsOf("spec-reviewer", spec.id).length === i + 2);
        // The new review runs as an ordinary turn; the count stays on the card.
        expect(stored(spec.id)).toMatchObject({ kind: "api", what: "review", attempt: i + 1, running: true });
        expect(hive.card(spec.id).waiting).toBeNull();
        await lastOf("spec-reviewer", spec.id).end(overloaded);
      }
      expect(turnsOf("spec-reviewer", spec.id)).toHaveLength(4);
      expect(stored(spec.id)).toMatchObject({ kind: "api", what: "review", attempt: 4, running: false });
      vi.setSystemTime(Date.now() + 24 * 60 * 60_000);
      apiTimers.fire();
      await waitFor(() => turnsOf("spec-reviewer", spec.id).length === 5);
      await lastOf("spec-reviewer", spec.id).end(overloaded);
      expect(apiTimers.pending()).toHaveLength(0);
      expect(lastLine(spec.id)).toMatchObject({
        kind: "error", message: "The spec reviewer failed 5 times in 24 hours: Claude's API is overloaded.", actions: ["review"],
      });
      expect(db.getCard(spec.id)).toMatchObject({ waiting: null, signoffAfterReview: false });
      expect(hive.card(spec.id).state).toBe("stopped");
    });

    it("treats a running retry as an ordinary running turn: your words reach it, and taking the amendment over ends its wait", async () => {
      const { id, amender } = await amending();
      await amender.end(overloaded);
      expect(() => hive.sendMessage(id, "Hello?")).toThrow("The card waits to try Claude's API again. Stop it first.");
      apiTimers.fire();
      const retried = lastOf("spec-writer", id);
      expect(stored(id)).toMatchObject({ kind: "api", running: true });
      expect(hive.card(id).waiting).toBeNull();
      // You write in the Spec chat while the retry runs: it joins the turn, and the amendment is yours.
      expect(() => hive.sendMessage(id, "I'll take this one.")).not.toThrow();
      expect(retried.pushed).toContain("I'll take this one.");
      expect(db.amendmentsFor(id).at(-1)!.takenOver).toBe(true);
      // No longer hands-off: a failure now is the turn's own, and the wait ends with it.
      await retried.end(overloaded);
      expect(stored(id)).toBeNull();
      expect(apiTimers.pending()).toHaveLength(0);
      expect(hive.card(id).state).toBe("stopped");
    });

    it("lets the reply box answer a question a review's retried apply turn asks", async () => {
      const { id, apply } = await applying();
      await apply.end(overloaded);
      apiTimers.fire();
      const retried = lastOf("spec-writer", id);
      const asked = retried.handlers.canUseTool(
        "AskUserQuestion",
        { questions: [{ question: "Keep the Outcome short?", header: "Outcome", options: [{ label: "Yes" }, { label: "No" }], multiSelect: false }] },
        new AbortController().signal,
      );
      await waitFor(() => hive.card(id).pending !== null);
      expect(() => hive.sendMessage(id, "Yes, short.")).not.toThrow();
      await expect(asked).resolves.toMatchObject({ behavior: "allow" });
    });

    it("fails an other API failure with one line", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end({
        kind: "error", message: "Not logged in · Please run /login",
        apiError: { kind: "other", error: "authentication_failed", text: "Not logged in · Please run /login" },
      });
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The reviewer failed: Not logged in · Please run /login" });
      expect(hive.card(id)).toMatchObject({ state: "stopped", waiting: null });
    });
  });

  describe("while a card waits", () => {
    it("keeps the role's state: a keeper batch's judging and a Review & sign off request survive", async () => {
      const spec = await inSpec("Review");
      hive.review(spec.id, undefined, { signoff: true });
      await lastOf("spec-reviewer", spec.id).end(limitHit());
      expect(db.getCard(spec.id)).toMatchObject({ signoffAfterReview: true, waiting: { kind: "limit", what: "review", started: true } });
      hive.retryAll();
      expect(turnsOf("spec-reviewer", spec.id)).toHaveLength(2);
      expect(db.getCard(spec.id)!.signoffAfterReview).toBe(true);

      const { id, reviewer } = await inCheck();
      const writers = turnsOf("spec-writer", id).length;
      await reviewer.end({ kind: "ok", report: review([{ where: "Design", problem: "Silent on defaults.", guess: "12" }]) });
      await waitFor(() => turnsOf("spec-writer", id).length === writers + 1);
      const keeper = lastOf("spec-writer", id);
      await keeper.end(limitHit());
      expect(db.getCard(id)).toMatchObject({ judging: { kind: "batch" }, waiting: { kind: "limit", started: true } });
      expect(notes(id).at(-1)).toBe(hitLine("spec keeper"));
      hive.retryAll();
      const again = lastOf("spec-writer", id);
      expect(again.request.message).toBe(
        "Your last turn stopped at the plan's usage limit. Finish judging the issues, then end with your report.");
      await again.end({ kind: "ok", report: keeperReport(keeper.request.message) });
      await waitFor(() => hive.card(id).lane === "tryit");
    });

    it("stops with the role's own line and actions, and Retry while the limit holds waits again", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(limitHit());
      await hive.stop(id);
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The reviewer was stopped.", actions: ["retry"] });
      expect(hive.card(id)).toMatchObject({ state: "stopped", waiting: null });
      expect(usage.info().limit?.waiting).toBe(0);
      const reviewers = turnsOf("reviewer", id).length;
      await hive.retry(id);
      // A new reviewer for the same round, held back.
      expect(turnsOf("reviewer", id)).toHaveLength(reviewers);
      expect(stored(id)).toMatchObject({ kind: "limit", started: false });
      expect(hive.card(id).state).toBe("working");
      await expect(Promise.resolve().then(() => hive.retry(id))).rejects.toThrow("The card waits for the 5-hour limit. Stop it first.");
    });

    it("stops a held-back planner as a stopped planner, and an API wait's timer goes with it", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(overloaded);
      expect(apiTimers.pending()).toHaveLength(1);
      await hive.stop(id);
      expect(apiTimers.pending()).toHaveLength(0);
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The reviewer was stopped." });

      const p = await reviewed("Plan");
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      await hive.signoff(p.id);
      await hive.stop(p.id);
      expect(lastLine(p.id)).toMatchObject({ kind: "error", message: "The planner was stopped.", actions: ["retry"] });
      expect(hive.card(p.id).state).toBe("stopped");
    });
  });

  describe("restarts", () => {
    it("keeps a stored hold and its waiting card ▶ working with no cut-off line, and carries on at the re-armed reset", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(limitHit());
      const lines = hive.card(id).chat.length;
      hive.close();
      hive = newHive();
      hive.recoverAfterRestart();
      expect(hive.card(id)).toMatchObject({ state: "working", waiting: { kind: "limit", resetsAt: RESET } });
      expect(hive.card(id).chat).toHaveLength(lines);
      expect(holdTimers.pending()).toHaveLength(1);
      holdTimers.fire();
      expect(lastOf("reviewer", id).request.message).toBe("Your last turn stopped at the plan's usage limit. Finish the review and report.");
      expect(notes(id).at(-1)).toBe("The 5-hour limit has reset. The reviewer carries on.");
    });

    it("carries on at startup when the reset passed while the hive was down", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(limitHit());
      hive.close();
      const saved = db.getSetting<{ hold: { resetsAt: string } }>(LIMIT_SETTING)!;
      db.setSetting(LIMIT_SETTING, { ...saved, hold: { ...saved.hold, resetsAt: new Date(Date.now() - 60_000).toISOString() } });
      const before = turnsOf("reviewer", id).length;
      hive = newHive();
      hive.recoverAfterRestart();
      expect(turnsOf("reviewer", id)).toHaveLength(before + 1);
      expect(hive.card(id).waiting).toBeNull();
    });

    it("ends a running retry the restart doesn't resume, so a review's apply turn offers Retry and Retry works", async () => {
      const { id, apply } = await applying();
      await apply.end(overloaded);
      apiTimers.fire();
      expect(stored(id)).toMatchObject({ kind: "api", running: true });
      hive.close();
      hive = newHive();
      hive.recoverAfterRestart();
      expect(stored(id)).toBeNull();
      expect(hive.card(id)).toMatchObject({ state: "stopped", waiting: null });
      expect(lastLine(id)).toMatchObject({ kind: "error", actions: ["retry"] });
      const writers = turnsOf("spec-writer", id).length;
      await hive.retry(id);
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 1);
    });

    it("ends a running retry whose resume can't start after a restart", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(overloaded);
      apiTimers.fire();
      expect(stored(id)).toMatchObject({ kind: "api", running: true });
      hive.close();
      brokenRoles.add("reviewer");
      hive = newHive();
      hive.recoverAfterRestart();
      expect(stored(id)).toBeNull();
      expect(hive.card(id)).toMatchObject({ state: "stopped", waiting: null });
      expect(lastLine(id)).toMatchObject({ kind: "error", message: expect.stringContaining("The reviewer couldn't restart"), actions: ["retry"] });
    });

    it("keeps a running retry the restart resumes, with its attempt", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(overloaded);
      apiTimers.fire();
      const before = turnsOf("reviewer", id).length;
      hive.close();
      hive = newHive();
      hive.recoverAfterRestart();
      expect(turnsOf("reviewer", id)).toHaveLength(before + 1);
      expect(stored(id)).toMatchObject({ kind: "api", attempt: 1, running: true });
      await lastOf("reviewer", id).end(overloaded);
      expect(stored(id)).toMatchObject({ kind: "api", attempt: 2, running: false });
    });

    it("sets an API wait's timer again, with its attempt kept", async () => {
      const { id, reviewer } = await inCheck();
      await reviewer.end(overloaded);
      hive.close();
      hive = newHive();
      hive.recoverAfterRestart();
      expect(hive.card(id)).toMatchObject({ state: "working", waiting: { kind: "api", attempt: 1 } });
      expect(apiTimers.pending()).toHaveLength(1);
      apiTimers.fire();
      expect(lastOf("reviewer", id).request.sessionId).toBe(reviewer.request.sessionId);
      expect(stored(id)).toMatchObject({ kind: "api", attempt: 1, running: true });
    });

    it("holds back a cut-off reviewer resumed while the limit holds, keeping its cut-off message", async () => {
      const { id, reviewer } = await inCheck();
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      hive.close();
      const before = turnsOf("reviewer", id).length;
      hive = newHive();
      hive.recoverAfterRestart();
      expect(turnsOf("reviewer", id)).toHaveLength(before);
      expect(stored(id)).toMatchObject({ kind: "limit", what: "turn", sessionId: reviewer.request.sessionId, started: false });
      expect(db.getSession(reviewer.request.sessionId)!.lastMessage).toBe(
        "Your last turn was cut off when the hive stopped. Finish the review and report.");
      expect(hive.card(id).state).toBe("working");
      holdTimers.fire();
      expect(lastOf("reviewer", id).request.message).toBe("Your last turn was cut off when the hive stopped. Finish the review and report.");
    });

    // docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Restarts.
    it("keeps a product owner's pending retry under a stored hold, with the same line, and runs it at the re-armed reset", async () => {
      const { id, po } = await poHit();
      const lines = hive.card(id).chat.length;
      const before = turnsOf("product-owner", id).length;
      hive.close();
      hive = newHive();
      hive.recoverAfterRestart();
      expect(hive.card(id).state).toBe("stopped");
      expect(hive.card(id).chat).toHaveLength(lines);
      expect(lastLine(id)).toMatchObject({ kind: "error", actions: ["retry"] });
      expect(turnsOf("product-owner", id)).toHaveLength(before);
      expect(holdTimers.pending()).toHaveLength(1);
      holdTimers.fire();
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(lastOf("product-owner", id).request.message).toBe(po.request.message);
      expect(notes(id).at(-1)).toBe("The 5-hour limit has reset. The product owner carries on.");
    });

    it("runs a pending retry once at startup when the hold's reset passed while the hive was down", async () => {
      const { id } = await poHit();
      hive.close();
      const saved = db.getSetting<{ hold: { resetsAt: string } }>(LIMIT_SETTING)!;
      db.setSetting(LIMIT_SETTING, { ...saved, hold: { ...saved.hold, resetsAt: new Date(Date.now() - 60_000).toISOString() } });
      const before = turnsOf("product-owner", id).length;
      hive = newHive();
      hive.recoverAfterRestart();
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(notes(id).at(-1)).toBe("The 5-hour limit has reset. The product owner carries on.");
    });

    it("runs a pending retry once at startup when no hold is stored", async () => {
      const { id } = await poHit();
      hive.close();
      db.setSetting(LIMIT_SETTING, { hold: null, notified: null, readLift: null });
      const before = turnsOf("product-owner", id).length;
      hive = newHive();
      hive.recoverAfterRestart();
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(notes(id).at(-1)).toBe("The usage limit has reset. The product owner carries on.");
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
    });

    it("runs a setup that hit the limit again after a restart and Retry all, as Set up again does", async () => {
      const { id, setup } = await setupHit();
      hive.close();
      hive = newHive();
      hive.recoverAfterRestart();
      expect(runner.setupTurns).toHaveLength(1);
      hive.retryAll();
      await waitFor(() => runner.setupTurns.length === 2);
      expect(runner.setupTurns[1]!.request.sessionId).not.toBe(setup.request.sessionId);
      expect(notes(id)).toContain("You pressed Retry all. The worktree's setup runs again.");
      await runner.setupTurns[1]!.end({ kind: "ok", report: EMPTY_SETUP_REPORT });
      await waitFor(() => hive.card(id).setup?.status === "done");
    });
  });

  // docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Retry when the limit lifts: fitted to Pause
  describe("a paused card's pending retry", () => {
    it("keeps the retry through the lift, and Resume runs it", async () => {
      const { id, po } = await poHit();
      await hive.pause(id);
      const before = turnsOf("product-owner", id).length;
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(before);
      expect(db.getSession(po.request.sessionId)!.retryOnLift).not.toBeNull();
      await hive.resume(id);
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(lastOf("product-owner", id).request.message).toBe(po.request.message);
      expect(notes(id).at(-1)).toBe("You resumed the card. The product owner carries on.");
      expect(db.getSession(po.request.sessionId)!.retryOnLift).toBeNull();
    });

    it("leaves the retry to the lift when Resume comes while the hold stands", async () => {
      const { id } = await poHit();
      await hive.pause(id);
      await hive.resume(id);
      const before = turnsOf("product-owner", id).length;
      expect(limit.standing()).not.toBeNull();
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(notes(id).at(-1)).toBe("You pressed Retry all. The product owner carries on.");
    });

    it("keeps a setup's retry on a paused card, which passes the pause gate, until Resume", async () => {
      const { id, setup } = await setupHit();
      await hive.pause(id);
      hive.retryAll();
      expect(runner.setupTurns).toHaveLength(1);
      expect(db.getSession(setup.request.sessionId)!.retryOnLift).not.toBeNull();
      await hive.resume(id);
      await waitFor(() => runner.setupTurns.length === 2);
      expect(notes(id)).toContain("You resumed the card. The worktree's setup runs again.");
    });
  });

  // docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md: a talk-lane turn the hive starts waits for the limit.
  describe("a talk lane's turn the hive starts", () => {
    const opening = "Make the printer font adjustable.";

    /** An idea started while a setup's or a chat's hold stands: in Refine, its product owner's opening turn held back. */
    async function heldInRefine(title = "Held") {
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null, notice: "none" });
      const card = hive.createCard(projectId, title, opening);
      await hive.moveCard(card.id, "refine");
      // The setup queue waits for the hold, so the setup waits, 1st (docs/specs/2026-12-18-worktree-setups-take-turns.md).
      expect(hive.card(card.id)).toMatchObject({ setup: { status: "running" }, setupPlace: 1 });
      return { id: card.id, sessionId: db.getSessionFor(card.id, "refine", "product-owner")!.id };
    }

    it("holds back the product owner's opening turn when an idea starts while the limit holds", async () => {
      const { id, sessionId } = await heldInRefine();
      expect(turnsOf("product-owner", id)).toHaveLength(0);
      expect(hive.card(id)).toMatchObject({
        lane: "refine", state: "working", waiting: { kind: "limit", name: "5-hour limit", resetsAt: RESET },
      });
      expect(stored(id)).toMatchObject({ kind: "limit", what: "turn", sessionId, started: false });
      expect(hive.forYou().items.map((i) => i.card.id)).not.toContain(id);
      expect(notes(id)).toContain(
        `The 5-hour limit holds, so the product owner doesn't start yet. It starts by itself ${resetWhen(RESET)}, or as soon as the limit lifts.`);
      expect(() => hive.sendMessage(id, "Hello?")).toThrow("The card waits for the 5-hour limit. Stop it first.");
      expect(hive.limitNotice()).toMatchObject({ key: `limit:five_hour@${RESET}`, cardId: id, lane: "Refine" });
      expect(db.getSession(sessionId)).toMatchObject({ lastOrigin: "hive", lastMessage: expect.stringContaining(opening) });
    });

    it("runs the held-back product owner once at Retry all, with the idea, as a turn the hive started", async () => {
      const { id, sessionId } = await heldInRefine();
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(1);
      const po = lastOf("product-owner", id);
      expect(po.request.sessionId).toBe(sessionId);
      expect(po.request.resume).toBe(false);
      expect(po.request.message).toContain(opening);
      expect(db.lastTurnFor(sessionId)!.origin).toBe("hive");
      expect(notes(id).at(-1)).toBe("You pressed Retry all. The product owner starts.");
      po.handlers.onSessionCreated();
      await po.request.hiveTools!.writeBrief!(brief);
      await po.end();
      expect(hive.card(id)).toMatchObject({ state: "needs-you", waiting: null, brief: { title: brief.title } });
    });

    it("notes that a setup that hit the limit in Refine runs again by itself, and runs it at Retry all", async () => {
      const { id } = await setupHit();
      expect(notes(id)).toContain("The worktree's setup hit the 5-hour limit. It runs again by itself when the limit lifts.");
      expect(notes(id).some((n) => n.includes("didn't finish"))).toBe(false);
      hive.retryAll();
      await waitFor(() => runner.setupTurns.length === 2);
      await runner.setupTurns[1]!.end({ kind: "ok", report: EMPTY_SETUP_REPORT });
      await waitFor(() => hive.card(id).setup?.status === "done");
      expect(notes(id).some((n) => n.startsWith("The worktree is set up."))).toBe(true);
    });

    it("keeps Build waiting for a setup that hits the limit there, and runs it again by itself once it lifts", async () => {
      const card = { id: await setupHitInBuild() };
      await waitFor(() => notes(card.id).includes(
        "The worktree's setup hit the 5-hour limit. It runs again by itself when the limit lifts, and Build waits for it. " +
          "Stop ends it, and Build goes ahead."));
      expect(hive.card(card.id)).toMatchObject({ lane: "build", state: "working", setup: { status: "running" } });
      expect(turnsOf("developer", card.id)).toHaveLength(0);
      expect(runner.setupTurns).toHaveLength(1);

      hive.retryAll();
      await waitFor(() => runner.setupTurns.length === 2);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(runner.setupTurns).toHaveLength(2);
      expect(turnsOf("developer", card.id)).toHaveLength(0);
      await runner.setupTurns[1]!.end({ kind: "ok", report: EMPTY_SETUP_REPORT });
      await waitFor(() => turnsOf("developer", card.id).length === 1);
    });

    it("goes ahead with Build when you stop a setup that waits for the limit there", async () => {
      const id = await setupHitInBuild();
      await hive.stop(id);
      await waitFor(() => hive.card(id).setup?.status === "failed");
      hive.retryAll();
      await waitFor(() => turnsOf("developer", id).length === 1);
      expect(runner.setupTurns).toHaveLength(1);
    });

    it("stops a held-back product owner with Retry, greys Good until a brief exists, and Retry waits again", async () => {
      const { id, sessionId } = await heldInRefine();
      await hive.stop(id);
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The product owner was stopped.", actions: ["retry"] });
      expect(hive.card(id)).toMatchObject({ state: "stopped", waiting: null });
      const entry = hive.forYou().items.find((i) => i.card.id === id)!;
      for (const good of ["good", "skip-mockup"]) {
        expect(entry.actions.find((a) => a.id === good)).toMatchObject({ enabled: false, reason: NO_BRIEF });
      }
      await expect(hive.good(id)).rejects.toThrow(NO_BRIEF);
      await expect(hive.good(id, { skipMockup: true })).rejects.toThrow(NO_BRIEF);
      expect(hive.card(id).lane).toBe("refine");
      await hive.retry(id);
      expect(turnsOf("product-owner", id)).toHaveLength(0);
      expect(stored(id)).toMatchObject({ kind: "limit", what: "turn", sessionId, started: false });
      expect(hive.card(id).state).toBe("working");
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(1);
      expect(lastOf("product-owner", id).request.message).toContain(opening);
      expect(db.lastTurnFor(sessionId)!.origin).toBe("hive");
    });

    it("joins a reply after Stop to the opening message as your turn, which at the limit keeps the plain line", async () => {
      const { id, sessionId } = await heldInRefine();
      await hive.stop(id);
      const first = db.getSession(sessionId)!.lastMessage!;
      expect(first).toContain(opening);
      hive.sendMessage(id, "Per printer.");
      expect(turnsOf("product-owner", id)).toHaveLength(1);
      const po = lastOf("product-owner", id);
      expect(po.request.message).toBe(`${first}\n\nPer printer.`);
      expect(db.lastTurnFor(sessionId)!.origin).toBe("you");
      po.handlers.onSessionCreated();
      await po.end(limitHit());
      expect(lastLine(id)).toMatchObject({
        kind: "error", actions: ["retry"],
        message: `The product owner hit the 5-hour limit. It resets ${resetWhen(RESET)}. Retry then, or after you switch account.`,
      });
      expect(hive.card(id)).toMatchObject({ state: "stopped", waiting: null });
      expect(db.getSession(sessionId)!.retryOnLift).not.toBeNull();
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(2);
      expect(lastOf("product-owner", id).request.message).toBe(`${first}\n\nPer printer.`);
    });

    it("holds back the designer's and the spec writer's first turns, and Back to Spec's revision turn", async () => {
      const m = await inRefine("Mockup");
      const s = await inRefine("Spec");
      for (const r of [m, s]) {
        await r.po.request.hiveTools!.writeBrief!(brief);
        await r.po.end();
      }
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null, notice: "none" });
      await hive.good(m.id);
      await hive.good(s.id, { skipMockup: true });
      expect(turnsOf("designer", m.id)).toHaveLength(0);
      expect(turnsOf("spec-writer", s.id)).toHaveLength(0);
      expect(hive.card(m.id)).toMatchObject({ lane: "mockup", state: "working", waiting: { kind: "limit" } });
      expect(hive.card(s.id)).toMatchObject({ lane: "spec", state: "working", waiting: { kind: "limit" } });
      expect(notes(m.id).at(-1)).toContain("so the designer doesn't start yet");
      expect(notes(s.id).at(-1)).toContain("so the spec writer doesn't start yet");
      hive.retryAll();
      expect(turnsOf("designer", m.id)).toHaveLength(1);
      expect(turnsOf("spec-writer", s.id)).toHaveLength(1);

      // Back to Spec from a blocked plan, on a spec writer whose last turn was your message.
      const p = await inSpec("Revise");
      hive.sendMessage(p.id, "Tighten the Outcome.");
      await lastOf("spec-writer", p.id).end();
      hive.review(p.id);
      await lastOf("spec-reviewer", p.id).end({ kind: "ok", report: noFindings });
      await hive.signoff(p.id);
      await lastOf("planner", p.id).end({ kind: "ok", report: { ...plan, status: "blocked", blockedReason: "The spec contradicts the code." } });
      const writerId = db.getSessionFor(p.id, "spec", "spec-writer")!.id;
      expect(db.lastTurnFor(writerId)!.origin).toBe("you");
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null, notice: "none" });
      const writers = turnsOf("spec-writer", p.id).length;
      await hive.backToSpec(p.id);
      expect(turnsOf("spec-writer", p.id)).toHaveLength(writers);
      expect(hive.card(p.id)).toMatchObject({ lane: "spec", state: "working", waiting: { kind: "limit" } });
      await hive.stop(p.id);
      expect(lastLine(p.id)).toMatchObject({ kind: "error", message: "The spec writer was stopped.", actions: ["retry"] });
      await hive.retry(p.id);
      expect(turnsOf("spec-writer", p.id)).toHaveLength(writers);
      expect(stored(p.id)).toMatchObject({ kind: "limit", what: "turn", sessionId: writerId, started: false });
      hive.retryAll();
      expect(turnsOf("spec-writer", p.id)).toHaveLength(writers + 1);
      expect(lastOf("spec-writer", p.id).request.message).toContain("The spec contradicts the code.");
      expect(db.lastTurnFor(writerId)!.origin).toBe("hive");
    });

    it("lets an opening turn that hits the limit wait, offer the notification, and carry on where it stopped", async () => {
      const { id, po } = await inRefine("Hit");
      await po.end(limitHit());
      expect(hive.card(id)).toMatchObject({ state: "working", waiting: { kind: "limit", resetsAt: RESET } });
      expect(stored(id)).toMatchObject({ kind: "limit", what: "turn", sessionId: po.request.sessionId, started: true });
      expect(notes(id).at(-1)).toBe(hitLine("product owner"));
      expect(hive.card(id).chat.some((c) => c.kind === "error")).toBe(false);
      expect(hive.limitNotice()).toMatchObject({ key: `limit:five_hour@${RESET}`, cardId: id, lane: "Refine" });
      hive.retryAll();
      const again = lastOf("product-owner", id);
      expect(again.request.sessionId).toBe(po.request.sessionId);
      expect(again.request.resume).toBe(true);
      expect(again.request.message).toBe("Your last turn stopped at the plan's usage limit. Carry on where you stopped.");
      expect(db.lastTurnFor(po.request.sessionId)!.origin).toBe("hive");
    });

    it("tries an opening turn again after a passing API failure", async () => {
      const { id, po } = await inRefine("Overloaded");
      await po.end(overloaded);
      expect(stored(id)).toMatchObject({ kind: "api", attempt: 1, running: false });
      expect(hive.card(id).state).toBe("working");
      expect(apiTimers.pending()).toHaveLength(1);
      apiTimers.fire();
      const again = lastOf("product-owner", id);
      expect(again.request.sessionId).toBe(po.request.sessionId);
      expect(again.request.message).toBe("Your last turn stopped on an API error. Carry on where you stopped.");
    });

    it("pauses a held-back product owner, and Resume under the hold waits again", async () => {
      const { id, sessionId } = await heldInRefine();
      await hive.pause(id);
      expect(db.getCard(id)!.paused).toMatchObject({ turn: { what: "turn", sessionId, started: false } });
      await hive.resume(id);
      expect(turnsOf("product-owner", id)).toHaveLength(0);
      expect(stored(id)).toMatchObject({ kind: "limit", what: "turn", sessionId, started: false });
      expect(hive.card(id).state).toBe("working");
      hive.retryAll();
      expect(turnsOf("product-owner", id)).toHaveLength(1);
      expect(db.lastTurnFor(sessionId)!.origin).toBe("hive");
    });

    it("falls back to the last turn row's origin for a session with no stored origin", async () => {
      // poHit's reply was yours; a session row from before last_origin reads null.
      const { id, po } = await poHit();
      db.updateSession(po.request.sessionId, { lastOrigin: null });
      const before = turnsOf("product-owner", id).length;
      await hive.retry(id);
      // Yours, so it isn't held back while the reply's hold stands.
      expect(turnsOf("product-owner", id)).toHaveLength(before + 1);
      expect(db.lastTurnFor(po.request.sessionId)!.origin).toBe("you");
    });

    it("still holds back a spec keeper batch while an amendment is open", async () => {
      const { id, amender } = await amending();
      const planners = turnsOf("planner", id).length;
      await amender.end({
        kind: "ok", report: { status: "done", blockedReason: null, summary: "The limit is now 32.", review: false, reason: "One line." },
      });
      await waitFor(() => turnsOf("planner", id).length === planners + 1);
      const developers = turnsOf("developer", id).length;
      await lastOf("planner", id).end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer", id).length === developers + 1);
      const reviewers = turnsOf("reviewer", id).length;
      await lastOf("developer", id).end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer", id).length === reviewers + 1);
      expect(db.getCard(id)!.amendment).not.toBeNull();
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      const writers = turnsOf("spec-writer", id).length;
      await lastOf("reviewer", id).end({ kind: "ok", report: review([{ where: "Design", problem: "Silent on defaults.", guess: "12" }]) });
      expect(turnsOf("spec-writer", id)).toHaveLength(writers);
      expect(db.getCard(id)).toMatchObject({ judging: { kind: "batch" }, waiting: { kind: "limit", started: false } });
      hive.retryAll();
      expect(turnsOf("spec-writer", id)).toHaveLength(writers + 1);
    });
  });
});
