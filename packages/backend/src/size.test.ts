// Sizing a card and recommending its route (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md), driven
// through a fake runner on a throwaway repo: size_card and the ready rule in Refine, Good's recommendation on Home, the
// planner's re-size, and GET /api/sizes from Done cards placed straight in the database.
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIZE_GUIDE, cardTotals, pastFiguresText, type CardSize, type CardSizeInfo, type SendBackPoint } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import type { Role, SizeCardInput } from "./sessions/types";
import { parsePlanReport } from "./spec/reports";
import { FakeProbe, FakeRunner, type FakeTurn, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult } from "./testing";

const MIN = 60_000;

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
const limit: SendBackPoint = { what: "The limit should be 32, not 24", kind: "spec", why: "The spec says 24." };

const minor: SizeCardInput = {
  size: "minor", sizeReason: "One setting on one page.", route: "spec", routeReason: "Nothing new to see.",
};

describe("sizing a card", () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    hive = new Hive({
      db, hub: new EventHub(), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-03",
    });
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
    vi.useRealTimers();
  });

  const turnsOf = (name: string) => runner.turns.filter((t) => t.request.role.name === name);
  const lastOf = (name: string) => turnsOf(name).at(-1)!;
  const sizeEvents = (id: string) => db.eventsOf(id, ["size"]).map((e) => e.data);

  /** A card in Refine, its product owner's first turn running. */
  async function inRefine() {
    await hive.addProject(repo.root);
    // Not the project a test placed Done cards in, which has no repo.
    const project = hive.board().projects.find((p) => p.id !== "p")!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    po.handlers.onSessionCreated();
    return { id: card.id, po };
  }

  /** A card through Refine (sized, unless `size` is null) and Spec, signed off; the planner is running. */
  async function inPlan(size: SizeCardInput | null = minor) {
    const { id, po } = await inRefine();
    await po.request.hiveTools!.writeBrief!(brief);
    if (size) await po.request.hiveTools!.sizeCard!(size);
    await po.end();
    await hive.good(id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(id);
    const specFile = join(detail.worktreePath!, detail.spec!.path);
    writeFileSync(specFile, withResult("# Printer font size\n\nThe limit is 24.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(id);
    await runner.last.end({ kind: "ok", report: noFindings });
    await hive.signoff(id);
    const planner = runner.last;
    planner.handlers.onSessionCreated();
    expect(planner.request.role.name).toBe("planner");
    return { id, po, planner, specFile };
  }

  describe("size_card", () => {
    it("is offered to the product owner, and stores the size and the route with their reasons", async () => {
      const { id, po } = await inRefine();
      expect(po.request.hiveTools!.sizeCard).toBeDefined();
      const answer = await po.request.hiveTools!.sizeCard!(minor);
      expect(answer).toBe("Recorded: minor, skip to Spec. No minor card has landed yet.");
      const detail = hive.card(id);
      expect(detail.size).toMatchObject({ size: "minor", by: "product-owner", reason: "One setting on one page." });
      expect(detail.route).toEqual({ route: "spec", reason: "Nothing new to see.", recommended: [], skip: [], flipped: [] });
      expect(detail.sizes).toEqual([{ size: "minor", by: "product-owner", reason: "One setting on one page.", at: detail.size!.at }]);
      expect(hive.board().cards.find((c) => c.id === id)).toMatchObject({ size: { size: "minor" }, route: { route: "spec" } });
    });

    it("refuses empty reasons and anything but the five sizes and two routes, and records nothing", async () => {
      const { id, po } = await inRefine();
      const size = (over: Partial<Record<keyof SizeCardInput, unknown>>) => po.request.hiveTools!.sizeCard!({ ...minor, ...over } as SizeCardInput);
      expect(await size({ sizeReason: "  " })).toBe("Not recorded: give the size's reason in sizeReason, in one line.");
      expect(await size({ routeReason: "" })).toBe("Not recorded: give the route's reason in routeReason, in one line.");
      expect(await size({ size: "huge" })).toMatch(/^Not recorded: size must be one of minor, small, medium, large, complex/);
      expect(await size({ route: "build" })).toBe("Not recorded: route must be mockup or spec.");
      expect(db.getCard(id)!.size).toBeNull();
      expect(db.getCard(id)!.route).toBeNull();
      expect(sizeEvents(id)).toEqual([]);
    });

    it("refuses outside Refine", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.writeBrief!(brief);
      await po.end();
      await hive.good(id, { skipMockup: true });
      expect(await po.request.hiveTools!.sizeCard!(minor)).toBe("Not recorded: size_card works only in Refine.");
      expect(db.getCard(id)!.size).toBeNull();
    });

    it("cuts each reason to one line of 160 characters", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.sizeCard!({ ...minor, sizeReason: `two\nlines ${"x".repeat(300)}`, routeReason: "y".repeat(161) });
      const card = db.getCard(id)!;
      expect(card.size!.reason.startsWith("two lines x")).toBe(true);
      expect(Array.from(card.size!.reason)).toHaveLength(160);
      expect(card.size!.reason.endsWith("…")).toBe(true);
      expect(Array.from(card.route!.reason)).toHaveLength(160);
    });

    it("writes a size event only when the size changes, the first included", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.sizeCard!(minor);
      await po.request.hiveTools!.sizeCard!({ ...minor, sizeReason: "Still one setting.", route: "mockup", routeReason: "A new field." });
      expect(sizeEvents(id)).toEqual([{ size: "minor", by: "product-owner", reason: "One setting on one page." }]);
      expect(db.getCard(id)!.route).toEqual({ route: "mockup", reason: "A new field.", recommended: [], skip: [], flipped: [] });
      expect(db.getCard(id)!.size!.reason).toBe("Still one setting.");
      await po.request.hiveTools!.sizeCard!({ ...minor, size: "small", sizeReason: "Two files." });
      expect(sizeEvents(id).map((e) => e.size)).toEqual(["minor", "small"]);
    });
  });

  describe("set_status in Refine", () => {
    it("refuses ready on an unsized card, records waiting, and records ready once sized", async () => {
      const { id, po } = await inRefine();
      const status = po.request.hiveTools!.setStatus!;
      expect(await status({ status: "ready" })).toBe("Not recorded: size the card with size_card first, then say ready.");
      expect(db.getCard(id)!.turnStatus).toBeNull();
      expect(await status({ status: "waiting", waitingFor: "per printer or all" })).toMatch(/^Recorded: waiting/);
      expect(db.getCard(id)!.turnStatus).toEqual({ status: "waiting", waitingFor: "per printer or all" });
      await po.request.hiveTools!.sizeCard!(minor);
      expect(await status({ status: "ready" })).toMatch(/^Recorded: ready/);
      expect(db.getCard(id)!.turnStatus).toEqual({ status: "ready", waitingFor: null });
    });
  });

  describe("the product owner's first message", () => {
    it("carries the size guide and what past cards of each size took", async () => {
      const { po } = await inRefine();
      expect(po.request.message).toContain(SIZE_GUIDE);
      expect(po.request.message).toContain("size the card and recommend its route with size_card");
      expect(po.request.message).toContain("No sized card has landed yet, so there's nothing to compare with.");
    });
  });

  describe("Good on Home", () => {
    it("lists the recommended route first, as the primary button, labelled Recommended", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.writeBrief!(brief);
      await po.request.hiveTools!.sizeCard!(minor);
      await po.request.hiveTools!.setStatus!({ status: "ready" });
      await po.end();
      const entry = hive.forYou().items.find((i) => i.card.id === id)!;
      expect(entry.actions.map((a) => [a.id, a.label, a.primary])).toEqual([
        ["skip-mockup", "Good · skip to Spec (Recommended)", true],
        ["good", "Good · on to Mockup", false],
        ["pause", "Pause", false],
      ]);
      expect(entry.card.route).toEqual({ route: "spec", reason: "Nothing new to see.", recommended: [], skip: [], flipped: [] });
    });
  });

  describe("the planner", () => {
    it("is told the size, who gave it and why, the guide, the past sizes and that it's for the whole card", async () => {
      const { planner } = await inPlan();
      const message = planner.request.message;
      expect(message).toContain("## The card's size");
      expect(message).toContain("The card is minor, by the product owner: One setting on one page.");
      expect(message).toContain(SIZE_GUIDE);
      expect(message).toContain("No sized card has landed yet");
      expect(message).toContain("The size is for the whole card as the spec now stands, an amendment's included");
    });

    it("re-sizes the card to a bigger size with a reason, and keeps both sizes", async () => {
      const { id, planner } = await inPlan();
      await planner.end({ kind: "ok", report: { ...plan, size: "medium", sizeReason: "Touches the database and the page." } });
      const card = db.getCard(id)!;
      expect(card.lane).toBe("build");
      expect(card.size).toMatchObject({ size: "medium", by: "planner", reason: "Touches the database and the page." });
      expect(card.plan).toEqual({ steps: plan.steps, chunks: plan.chunks, tests: plan.tests });
      expect(sizeEvents(id)).toEqual([
        { size: "minor", by: "product-owner", reason: "One setting on one page." },
        { size: "medium", by: "planner", reason: "Touches the database and the page." },
      ]);
      expect(hive.card(id).sizes!.map((s) => [s.size, s.by])).toEqual([["minor", "product-owner"], ["medium", "planner"]]);
    });

    for (const [what, size, sizeReason] of [
      ["a null size", null, null],
      ["the same size", "minor", "Still minor."],
      ["an empty reason", "large", "  "],
      ["no reason", "large", null],
    ] as const) {
      it(`leaves the size on ${what}`, async () => {
        const { id, planner } = await inPlan();
        await planner.end({ kind: "ok", report: { ...plan, size, sizeReason } });
        const card = db.getCard(id)!;
        expect(card.lane).toBe("build");
        expect(card.size).toMatchObject({ size: "minor", by: "product-owner" });
        expect(sizeEvents(id)).toHaveLength(1);
      });
    }

    it("asks for null on an unsized card, and leaves it unsized whatever it reports", async () => {
      const { id, planner } = await inPlan(null);
      expect(planner.request.message).toContain("Report null for both size and sizeReason.");
      expect(planner.request.message).not.toContain(SIZE_GUIDE);
      await planner.end({ kind: "ok", report: { ...plan, size: "large", sizeReason: "Several parts." } });
      expect(db.getCard(id)!.lane).toBe("build");
      expect(db.getCard(id)!.size).toBeNull();
      expect(sizeEvents(id)).toEqual([]);
    });

    it("reads a report without a size, or with one that isn't a size, as null", () => {
      expect(parsePlanReport(plan)).toEqual({
        status: "done", plan: { steps: plan.steps, chunks: plan.chunks, tests: plan.tests }, size: null, sizeReason: null,
      });
      expect(parsePlanReport({ ...plan, size: "huge", sizeReason: 3 })).toMatchObject({ status: "done", size: null, sizeReason: null });
      expect(parsePlanReport({ ...plan, size: "large", sizeReason: "Several parts." })).toMatchObject({ size: "large", sizeReason: "Several parts." });
    });

    it("tells an amendment's planner the size is for the whole card, the amendment's included", async () => {
      const { id, planner, specFile } = await inPlan();
      await planner.end({ kind: "ok", report: { ...plan, size: null, sizeReason: null } });
      await waitFor(() => turnsOf("developer").length === 1);
      const developer = lastOf("developer");
      developer.handlers.onSessionCreated();
      await developer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      const reviewer: FakeTurn = lastOf("reviewer");
      reviewer.handlers.onSessionCreated();
      await reviewer.end({ kind: "ok", report: clean });
      await waitFor(() => hive.card(id).lane === "tryit");

      await hive.feedback(id, { text: "The limit should be 32, not 24." });
      await lastOf("spec-writer").end({
        kind: "ok", report: { status: "done", blockedReason: null, reason: "It changes the spec.", points: [limit] },
      });
      await waitFor(() => hive.card(id).lane === "spec" && turnsOf("spec-writer").length >= 3);
      writeFileSync(specFile, withResult("# Printer font size\n\nThe limit is 32.\n"));
      const planners = turnsOf("planner").length;
      await lastOf("spec-writer").end({
        kind: "ok", report: { status: "done", blockedReason: null, summary: "The limit is now 32.", review: false, reason: "A one-line change." },
      });
      await waitFor(() => turnsOf("planner").length === planners + 1);
      const message = lastOf("planner").request.message;
      expect(message).toContain("This is Amendment 1");
      expect(message).toContain("The card is minor, by the product owner");
      expect(message).toContain("The size is for the whole card as the spec now stands, an amendment's included");
    });
  });

  // The designer, spec writer, developer and reviewer get the size line the planner gets
  // (docs/specs/2026-12-03-review-the-role-instructions.md, Messages and report schemas).
  describe("the size line in the other roles' messages", () => {
    const small: SizeCardInput = { size: "small", sizeReason: "One module.", route: "spec", routeReason: "Nothing new to see." };
    const SMALL_LINE = /^The card is small, by the product owner: One module\.$/m;
    const ANY_SIZE_LINE = /^The card is /m;

    /** The planner's plan goes in; the developer's first message, then its report, and the reviewer's message. */
    async function throughBuild(planner: FakeTurn) {
      await planner.end({ kind: "ok", report: { ...plan, size: null, sizeReason: null } });
      await waitFor(() => turnsOf("developer").length === 1);
      const developer = lastOf("developer");
      developer.handlers.onSessionCreated();
      await developer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      return { developer, reviewer: lastOf("reviewer") };
    }

    it("gives a small card's spec writer and developer, in their first messages, a line that starts \"The card is small\"", async () => {
      const { planner } = await inPlan(small);
      expect(turnsOf("spec-writer")[0]!.request.message).toMatch(SMALL_LINE);
      const { developer, reviewer } = await throughBuild(planner);
      expect(developer.request.message).toMatch(SMALL_LINE);
      expect(reviewer.request.message).toMatch(SMALL_LINE);
      // After their opening line, so the messages still start as they did.
      expect(developer.request.message).toMatch(/^The spec for this card is signed off/);
      expect(reviewer.request.message).toMatch(/^Check round 1 for the card/);
    });

    it("gives the designer's first message the size line", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.writeBrief!(brief);
      await po.request.hiveTools!.sizeCard!({ ...small, route: "mockup", routeReason: "A new field to see." });
      await po.end();
      await hive.good(id);
      await waitFor(() => turnsOf("designer").length === 1);
      expect(lastOf("designer").request.message).toMatch(SMALL_LINE);
    });

    it("gives an unsized card's spec writer, developer and reviewer no size line", async () => {
      const { planner } = await inPlan(null);
      expect(turnsOf("spec-writer")[0]!.request.message).not.toMatch(ANY_SIZE_LINE);
      const { developer, reviewer } = await throughBuild(planner);
      expect(developer.request.message).not.toMatch(ANY_SIZE_LINE);
      expect(reviewer.request.message).not.toMatch(ANY_SIZE_LINE);
    });
  });

  describe("GET /api/sizes", () => {
    let clock: number;
    const tick = (minutes: number) => {
      clock += minutes * MIN;
      vi.setSystemTime(clock);
    };
    const opus = (tokens: number) => ({
      own: { "claude-opus-5-5": { input: tokens, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 0, output: 0 } }, subagents: [],
    });

    beforeEach(() => {
      db.insertProject({ id: "p", name: "elsewhere", path: "/elsewhere", trustWarning: false, color: "blue", icon: "anchor", notify: true });
      vi.useFakeTimers({ toFake: ["Date"] });
      // After the database recorded needsYouSince, so every visit below is recorded.
      clock = Date.now() + MIN;
      vi.setSystemTime(clock);
    });

    /**
     * A card that went Refine → Done: 10 minutes of a product owner's turn, then 5 waiting for you. Sized as given, or
     * unsized.
     */
    function landed(id: string, size: CardSizeInfo["size"] | null, tokens: number, waitedMin = 5): void {
      db.insertCard({
        id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "ideas", state: "needs-you",
        branch: null, worktreePath: null, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
        reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null,
        appStopped: false, landing: null, landed: null, shipAfterCheck: false,
      });
      tick(1);
      db.updateCard(id, { lane: "refine", state: "working" });
      const sessionId = randomUUID();
      db.insertSession({ id: sessionId, cardId: id, lane: "refine", role: "product-owner", kind: "conversation" });
      const turn = db.insertTurn(sessionId, "hive", null);
      tick(10);
      db.endTurn(turn.id, "ended", opus(tokens));
      db.updateCard(id, { state: "needs-you" });
      tick(waitedMin);
      const sized: CardSizeInfo | null = size ? { size, by: "planner", reason: "Read the code.", at: new Date(clock).toISOString() } : null;
      db.updateCard(id, { lane: "done", state: "working", size: sized });
      tick(1);
    }

    const stats = () => hive.sizeStats().sizes;

    it("counts a landed sized card under its final size, with its own Total row and the Tokens page's total", async () => {
      landed("a", "medium", 2_000);
      const [stat] = stats();
      const { time } = await hive.cardVisits("a");
      expect(time).toMatchObject({ stayed: 15 * MIN, worked: 10 * MIN, waited: 5 * MIN });
      expect(stat).toEqual({
        size: "medium", cards: 1, stayed: time!.stayed, worked: time!.worked, waited: time!.waited,
        tokens: cardTotals(hive.cardTokens("a")).tokens,
      });
      expect(stat!.tokens).toBe(2_000);
    });

    it("takes the times from the card with the median stay, and the tokens' own median", () => {
      landed("a", "small", 900, 5);
      landed("b", "small", 100, 50);
      landed("c", "small", 500, 20);
      landed("d", "small", 300, 30);
      // Stays 15, 60, 30, 40 min: the lower middle is 30 (card c); tokens 100, 300, 500, 900: the lower middle is 300.
      expect(stats()).toEqual([{ size: "small", cards: 4, stayed: 30 * MIN, worked: 10 * MIN, waited: 20 * MIN, tokens: 300 }]);
    });

    it("leaves out unsized cards, cards not in Done, and Done cards whose time wasn't all recorded", () => {
      landed("unsized", null, 100);
      landed("old", "small", 100);
      db.db.prepare("UPDATE lane_visits SET entered_at = '2000-01-01T00:00:00.000Z' WHERE card_id = 'old' AND lane = 'refine'").run();
      landed("moving", "small", 100);
      db.updateCard("moving", { lane: "tryit" });
      expect(stats()).toEqual([]);
    });

    it("answers size_card with what past cards of the size took", async () => {
      landed("a", "minor", 1_500_000);
      vi.useRealTimers();
      const { po } = await inRefine();
      const answer = await po.request.hiveTools!.sizeCard!(minor);
      expect(answer).toBe(`Recorded: minor, skip to Spec. Past minor cards: ${pastFiguresText(stats()[0]!)}.`);
      expect(answer).toContain("from 1 card.");
      expect(po.request.message).toContain("- Minor: about 15 min from Refine to Done");
    });

    it("drops a deleted card's figures", async () => {
      landed("a", "large", 100);
      expect(stats().map((s) => s.size)).toEqual(["large"]);
      vi.useRealTimers();
      await hive.deleteCard("a");
      expect(stats()).toEqual([]);
    });

    it("keeps a Done card's figures once worked out", () => {
      landed("a", "complex" as CardSize, 100);
      const first = stats();
      db.db.prepare("DELETE FROM needs_you_spans WHERE card_id = 'a'").run();
      expect(stats()).toEqual(first);
    });
  });
});
