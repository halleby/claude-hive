// A route that leaves out lanes (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route leaves
// out; Amendment 1), driven through a fake runner on a throwaway repo: size_card's skip, PATCH /cards/:id/route, and the
// moves past a left-out Plan, Check and Try it.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PendingItem, SendBackPoint, SkipLane } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, HttpError, NO_PLAN, routeAfterSizing } from "./hive";
import type { Role, SizeCardInput } from "./sessions/types";
import {
  FakeProbe, FakeRunner, type FakeTurn, keeperReport, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult } from "./testing";

const brief = {
  title: "Printer font size", problem: "Labels are too small.", whoItsFor: "People with low vision",
  whatDoneLooksLike: ["Each printer has a size"], outOfScope: [], openPoints: [],
};
const plan = {
  status: "done", blockedReason: null, size: null, sizeReason: null,
  steps: [{ title: "Add the setting", detail: "A size per printer.", chunk: "core", check: "unit test" }],
  chunks: [{ name: "core", owns: ["src/fonts.ts"], model: "opus" }],
  tests: ["clamps to 8–48"],
};
const storage = { where: "Design, Storage", problem: "The spec names a settings table that doesn't exist.", guess: "prefs.json" };
const built = (issues: object[] = []) =>
  ({ status: "done", blockedReason: null, summary: "Added a font size per printer.", departures: [], issues, decisions: [] });
const passing = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const noFindings = { status: "done", blockedReason: null, summary: "", findings: [] };
const limit: SendBackPoint = { what: "The limit should be 32, not 24", kind: "spec", why: "The spec says 24." };

const SIGNED_BODY = "# Printer font size\n\nThe limit is 24.\n";
const SIGNED = withResult(SIGNED_BODY);

/** size_card's input, recommending these lanes left out. */
const sizing = (skip: SkipLane[] = [], over: Partial<SizeCardInput> = {}): SizeCardInput => ({
  size: "small", sizeReason: "One setting on one page.", route: "spec", routeReason: "Nothing new to see.",
  skip: skip.map((lane) => ({ lane, reason: `No ${lane} needed.` })), ...over,
});

describe("a route that leaves out lanes", () => {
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
  });

  const turnsOf = (name: string) => runner.turns.filter((t) => t.request.role.name === name);
  const lastOf = (name: string) => turnsOf(name).at(-1)!;
  const skipOf = (id: string) => db.getCard(id)!.route?.skip;
  const reviewerSessions = (id: string) => db.sessionsFor(id).filter((s) => s.role === "reviewer");
  const lastLine = (id: string) => {
    const item = hive.card(id).chat.at(-1);
    return item?.kind === "message" ? item.text : item?.message;
  };
  const status = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      return error instanceof HttpError ? error.status : -1;
    }
    return 200;
  };

  /** A card in Refine, its product owner's first turn running. */
  async function inRefine() {
    await hive.addProject(repo.root);
    const card = hive.createCard(hive.board().projects[0]!.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    po.handlers.onSessionCreated();
    return { id: card.id, po };
  }

  /** A card through Refine with this route, and Spec written: the spec writer's first turn ended. */
  async function specWritten(skip: SkipLane[] | null) {
    const { id, po } = await inRefine();
    await po.request.hiveTools!.writeBrief!(brief);
    if (skip) await po.request.hiveTools!.sizeCard!(sizing(skip));
    await po.end();
    await hive.good(id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(id);
    const specFile = join(detail.worktreePath!, detail.spec!.path);
    writeFileSync(specFile, SIGNED);
    writer.handlers.onSessionCreated();
    await writer.end();
    return { id, po, writer, specFile };
  }

  /** Reviewed with no findings, then signed off by you. */
  async function signedOff(id: string) {
    hive.review(id);
    await runner.last.end({ kind: "ok", report: noFindings });
    await hive.signoff(id);
  }

  /** Through Spec and, with Plan taken, Plan; the developer is running. */
  async function inBuild(skip: SkipLane[]) {
    const s = await specWritten(skip);
    await signedOff(s.id);
    if (!skip.includes("plan")) {
      const planner = runner.last;
      planner.handlers.onSessionCreated();
      await planner.end({ kind: "ok", report: plan });
    }
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    return { ...s, developer };
  }

  /** The developer reports done; waits until the card leaves Build or a new turn starts. */
  async function developerDone(id: string, developer: FakeTurn, report: object = built()) {
    const turns = runner.turns.length;
    await developer.end({ kind: "ok", report });
    await waitFor(() => hive.card(id).lane !== "build" || runner.turns.length > turns);
  }

  describe("size_card's skip", () => {
    it("stores the recommendation as the route Good takes, with nothing flipped, and says what it leaves out", async () => {
      const { id, po } = await inRefine();
      const answer = await po.request.hiveTools!.sizeCard!(sizing(["tryit", "plan"]));
      expect(answer).toBe("Recorded: small, skip to Spec, leaving out Plan and Try it. No small card has landed yet.");
      expect(db.getCard(id)!.route).toEqual({
        route: "spec", reason: "Nothing new to see.",
        recommended: [{ lane: "plan", reason: "No plan needed." }, { lane: "tryit", reason: "No tryit needed." }],
        skip: ["plan", "tryit"], flipped: [],
      });
      expect(await po.request.hiveTools!.sizeCard!(sizing([]))).toBe("Recorded: small, skip to Spec. No small card has landed yet.");
      expect(skipOf(id)).toEqual([]);
    });

    it("reads a missing skip as none, and keeps the last entry for a lane", async () => {
      const { id, po } = await inRefine();
      const { skip: _, ...withoutSkip } = sizing();
      await po.request.hiveTools!.sizeCard!(withoutSkip as SizeCardInput);
      expect(db.getCard(id)!.route).toMatchObject({ recommended: [], skip: [], flipped: [] });
      await po.request.hiveTools!.sizeCard!({
        ...sizing(), skip: [{ lane: "check", reason: "First." }, { lane: "check", reason: "Second." }],
      });
      expect(db.getCard(id)!.route!.recommended).toEqual([{ lane: "check", reason: "Second." }]);
    });

    it("refuses an empty reason or an unknown lane in skip, and records nothing", async () => {
      const { id, po } = await inRefine();
      const size = (skip: unknown) => po.request.hiveTools!.sizeCard!({ ...sizing(), skip } as SizeCardInput);
      expect(await size([{ lane: "plan", reason: "  " }])).toBe("Not recorded: give a reason for leaving out Plan, in one line.");
      expect(await size([{ lane: "build", reason: "Not needed." }])).toBe("Not recorded: a lane in skip must be plan, check or tryit.");
      expect(await size("plan")).toBe("Not recorded: skip must be a list of lanes, each with a reason.");
      expect(db.getCard(id)!.route).toBeNull();
      expect(db.getCard(id)!.size).toBeNull();
    });

    it("changes later only the lanes whose recommendation changed and that you didn't flip", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.sizeCard!(sizing(["plan", "tryit"]));
      // You take Try it back: it's yours now.
      hive.setRoute(id, { skip: ["plan"] });
      expect(db.getCard(id)!.route).toMatchObject({ skip: ["plan"], flipped: ["tryit"] });
      // The recommendation drops Plan, adds Check and keeps Try it.
      await po.request.hiveTools!.sizeCard!(sizing(["check", "tryit"]));
      expect(db.getCard(id)!.route).toMatchObject({ skip: ["check"], flipped: ["tryit"] });
      // A recommendation that changes Try it leaves your switch as you set it.
      await po.request.hiveTools!.sizeCard!(sizing(["check"]));
      expect(skipOf(id)).toEqual(["check"]);
      await po.request.hiveTools!.sizeCard!(sizing(["check", "tryit"]));
      expect(skipOf(id)).toEqual(["check"]);
    });
  });

  describe("PATCH /cards/:id/route", () => {
    it("in Refine stores the skip, in board order, and adds every lane you changed to flipped", async () => {
      const { id, po } = await inRefine();
      expect(status(() => hive.setRoute(id, { skip: ["plan"] }))).toBe(409); // no route yet
      await po.request.hiveTools!.sizeCard!(sizing(["plan"]));
      const summary = hive.setRoute(id, { skip: ["tryit", "check", "plan"] });
      expect(summary.route).toMatchObject({ skip: ["plan", "check", "tryit"], flipped: ["check", "tryit"] });
      hive.setRoute(id, { skip: ["check"] });
      expect(db.getCard(id)!.route).toMatchObject({ skip: ["check"], flipped: ["plan", "check", "tryit"] });
      expect(status(() => hive.setRoute(id, { skip: ["build"] }))).toBe(400);
      expect(status(() => hive.setRoute(id, {}))).toBe(400);
      expect(hive.board().cards.find((c) => c.id === id)!.route!.skip).toEqual(["check"]);
    });

    it("in Spec before sign-off only puts lanes back, and after sign-off refuses", async () => {
      const { id } = await specWritten(["plan", "tryit"]);
      expect(hive.card(id)).toMatchObject({ lane: "spec", signedOffBefore: false });
      expect(() => hive.setRoute(id, { skip: ["plan", "check", "tryit"] })).toThrow("In Spec a lane can only be put back.");
      expect(skipOf(id)).toEqual(["plan", "tryit"]);
      hive.setRoute(id, { skip: ["tryit"] });
      expect(skipOf(id)).toEqual(["tryit"]);
      await signedOff(id);
      expect(hive.card(id)).toMatchObject({ lane: "plan", signedOffBefore: true });
      expect(status(() => hive.setRoute(id, { skip: [] }))).toBe(409);
      // Back in Spec after sign-off (a full revision): refused too.
      await lastOf("planner").end({ kind: "ok", report: { status: "blocked", blockedReason: "No printers table." } });
      await hive.backToSpec(id);
      expect(hive.card(id).lane).toBe("spec");
      expect(() => hive.setRoute(id, { skip: [] })).toThrow("The spec has been signed off, so the route can't change now.");
    });

    it("gives the lanes the card has visited, and whether it was signed off", async () => {
      const { id } = await inBuild(["plan"]);
      expect(hive.card(id)).toMatchObject({ visited: ["ideas", "refine", "spec", "build"], signedOffBefore: true });
    });
  });

  describe("Plan left out", () => {
    it("signs off straight to Build: no planner, no check round, and the developer is told there's no plan", async () => {
      const { id, developer } = await inBuild(["plan"]);
      expect(turnsOf("planner")).toHaveLength(0);
      expect(db.sessionsFor(id).some((s) => s.role === "planner")).toBe(false);
      expect(hive.card(id)).toMatchObject({ lane: "build", check: null, plan: null });
      const message = developer.request.message;
      expect(message).toMatch(/^The spec for this card is signed off: docs\/specs\/.*\. Read it, build it, and end with your report\./);
      expect(message).toContain(NO_PLAN);
      expect(message).not.toContain("The plan:");
      expect(db.chatFor(id, "build").some((c) => c.kind === "message" &&
        c.text === "The card's route leaves out Plan, so the developer builds from the spec.")).toBe(true);
    });

    it("tells a full revision's developer the spec was revised and signed off again", async () => {
      const { id, developer, specFile } = await inBuild(["plan"]);
      await developer.end({ kind: "ok", report: { status: "nonsense" } });
      await waitFor(() => hive.card(id).state === "needs-you");
      await hive.backToSpec(id);
      const writer = lastOf("spec-writer");
      writeFileSync(specFile, withResult(`${SIGNED_BODY}\nThe table is prefs.json.\n`));
      await writer.end();
      await signedOff(id);
      await waitFor(() => turnsOf("developer").length === 2);
      const message = lastOf("developer").request.message;
      expect(message).toMatch(/^The spec was revised and signed off again: docs\/specs\/.*\. Read it again/);
      expect(message).toContain(NO_PLAN);
      expect(message).not.toContain("re-planned");
      expect(turnsOf("planner")).toHaveLength(0);
    });

    it("signs an amendment off to Build, and its developer gets the spec's diff since the amendment started", async () => {
      const { id, developer, specFile } = await inBuild(["plan"]);
      await developerDone(id, developer);
      await lastOf("reviewer").end({ kind: "ok", report: passing });
      await waitFor(() => hive.card(id).lane === "tryit");
      await hive.feedback(id, { text: "The limit should be 32, not 24." });
      await lastOf("spec-writer").end({
        kind: "ok", report: { status: "done", blockedReason: null, reason: "It changes the spec.", points: [limit] },
      });
      await waitFor(() => hive.card(id).lane === "spec" && turnsOf("spec-writer").length >= 3);
      writeFileSync(specFile, withResult("# Printer font size\n\nThe limit is 32.\n"));
      await lastOf("spec-writer").end({
        kind: "ok", report: { status: "done", blockedReason: null, summary: "The limit is now 32.", review: false, reason: "A one-line change." },
      });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(turnsOf("planner")).toHaveLength(0);
      expect(hive.card(id).lane).toBe("build");
      const message = lastOf("developer").request.message;
      expect(message).toMatch(/^This is Amendment 1: The limit is now 32\./);
      expect(message).toContain(NO_PLAN);
      expect(message).toContain("```diff");
      expect(message).toContain("+The limit is 32.");
      expect(message).not.toContain("The plan:");
    });
  });

  describe("Check left out", () => {
    it("takes a done report with no open issues straight to Try it, with no reviewer", async () => {
      const { id, developer } = await inBuild(["check"]);
      await developerDone(id, developer);
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(reviewerSessions(id)).toHaveLength(0);
      expect(db.chatFor(id, "build").some((c) => c.kind === "message" &&
        c.text === "Check is left out of the card's route, so on to Try it.")).toBe(true);
      expect(hive.card(id)).toMatchObject({ visited: ["ideas", "refine", "spec", "plan", "build", "tryit"] });
    });

    it("stops in Check for the spec keeper only, sends its fix to Build, and closes the fix unverified", async () => {
      const { id, developer } = await inBuild(["check"]);
      const writers = turnsOf("spec-writer").length;
      await developerDone(id, developer, built([storage]));
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      expect(hive.card(id).lane).toBe("check");
      expect(reviewerSessions(id)).toHaveLength(0);
      expect(db.chatFor(id, "check").map((c) => (c.kind === "message" ? c.text : c.message))).toContain(
        "Check is left out of the card's route, so no review or test round runs. The spec keeper judges the open spec issues.");
      const keeper = lastOf("spec-writer");
      expect(keeper.request.message).toContain("Design, Storage");
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "code-wrong", level: "minor" })) });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).lane).toBe("build");
      expect(hive.card(id).issues[0]).toMatchObject({ status: "sent" });
      await developerDone(id, lastOf("developer"));
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(reviewerSessions(id)).toHaveLength(0);
      expect(hive.card(id).issues[0]).toMatchObject({ status: "fixed" });
      expect(db.chatFor(id, "build").some((c) => c.kind === "message" &&
        c.text === "Check is left out, so nobody verified the spec keeper's fixes.")).toBe(true);
    });

    it("judges a batch with no code fix and moves on, Check now a past lane", async () => {
      const { id, developer } = await inBuild(["check"]);
      const writers = turnsOf("spec-writer").length;
      await developerDone(id, developer, built([storage]));
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      const keeper = lastOf("spec-writer");
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message) });
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(hive.card(id).visited).toContain("check");
      expect(reviewerSessions(id)).toHaveLength(0);
    });

    it("in a keeper-only Check, offers Retry that starts the keeper's batch, never a reviewer", async () => {
      const { id, developer } = await inBuild(["check"]);
      const writers = turnsOf("spec-writer").length;
      await developerDone(id, developer, built([storage]));
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      // As after a restart that cut the keeper off before its turn started: no judging, no error line.
      await lastOf("spec-writer").end({ kind: "error", message: "Cut off." });
      db.updateCard(id, { judging: null });
      db.db.prepare("DELETE FROM events WHERE card_id = ? AND type = 'error'").run(id);
      (hive as unknown as { offerCheckWayOn(card: unknown): void }).offerCheckWayOn(db.getCard(id)!);
      expect(lastLine(id)).toBe("The spec keeper hasn't judged the open spec issues yet.");
      const before = turnsOf("spec-writer").length;
      await hive.retry(id);
      expect(turnsOf("spec-writer")).toHaveLength(before + 1);
      expect(lastOf("spec-writer").request.message).toContain("Design, Storage");
      expect(reviewerSessions(id)).toHaveLength(0);
    });

    it("with nothing left to judge, Retry in that Check moves the card on", async () => {
      const { id, developer } = await inBuild(["check"]);
      const writers = turnsOf("spec-writer").length;
      await developerDone(id, developer, built([storage]));
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      // As after a restart that cut the keeper off before its turn started: no judging, no error line.
      await lastOf("spec-writer").end({ kind: "error", message: "Cut off." });
      db.updateCard(id, { judging: null });
      db.db.prepare("DELETE FROM events WHERE card_id = ? AND type = 'error'").run(id);
      db.setIssueStatus(db.issuesFor(id).map((i) => i.id), "no-change");
      (hive as unknown as { offerCheckWayOn(card: unknown): void }).offerCheckWayOn(db.getCard(id)!);
      await hive.retry(id);
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(reviewerSessions(id)).toHaveLength(0);
    });

    // Check holds the card while an issue waits for you, the left-out Check too
    // (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Check holds the card while an issue waits).
    const WAITS = "The spec keeper's question waits here. Your answers move the card on.";
    const waitingOn = (issueId: string) => db.judgeIssue(issueId, {
      verdict: "spec-wrong", level: "changes-signoff", reason: "prefs.json works.", recommendation: "Keep prefs.json.",
      repeats: null, plain: null,
    }, "waiting", 0);
    const keeperQuestion = (id: string) => hive.card(id).pending as Extract<PendingItem, { kind: "question" }> | null;

    it("enters Check with only a waiting issue, and asks it rather than going on", async () => {
      const { id, developer } = await inBuild(["check"]);
      const issue = db.addIssue(id, { foundIn: "build", ...storage });
      waitingOn(issue);
      const writers = turnsOf("spec-writer").length;
      await developerDone(id, developer);
      await waitFor(() => keeperQuestion(id) !== null);
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
      expect(keeperQuestion(id)!.issueIds).toEqual([issue]);
      expect(turnsOf("spec-writer")).toHaveLength(writers);
      expect(reviewerSessions(id)).toHaveLength(0);
      expect(lastLine(id)).toBe(`Check is left out of the card's route, so no review or test round runs. ${WAITS}`);
    });

    it("in a keeper-only Check with only a waiting issue, Retry asks it rather than moving on", async () => {
      const { id, developer } = await inBuild(["check"]);
      const writers = turnsOf("spec-writer").length;
      await developerDone(id, developer, built([storage]));
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      // As after a restart that cut the keeper off: no judging, no error line, and the issue waits with no question.
      await lastOf("spec-writer").end({ kind: "error", message: "Cut off." });
      db.updateCard(id, { judging: null });
      db.db.prepare("DELETE FROM events WHERE card_id = ? AND type = 'error'").run(id);
      const issue = db.issuesFor(id)[0]!.id;
      waitingOn(issue);
      (hive as unknown as { offerCheckWayOn(card: unknown): void }).offerCheckWayOn(db.getCard(id)!);
      const before = turnsOf("spec-writer").length;
      await hive.retry(id);
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
      expect(keeperQuestion(id)!.issueIds).toEqual([issue]);
      expect(turnsOf("spec-writer")).toHaveLength(before);
      expect(lastLine(id)).toBe(WAITS);
    });

    it("brings a card Ship sent back through Build straight back to Ship", async () => {
      const { id, developer } = await inBuild(["check"]);
      db.updateCard(id, { shipAfterCheck: true });
      await developerDone(id, developer);
      await waitFor(() => hive.card(id).lane === "ship");
      expect(reviewerSessions(id)).toHaveLength(0);
      expect(db.getCard(id)!.shipAfterCheck).toBe(false);
      expect(db.chatFor(id, "build").some((c) => c.kind === "message" &&
        c.text === "Check is left out of the card's route, so back to Ship.")).toBe(true);
    });
  });

  describe("Try it left out", () => {
    /** Through Plan and Build into Check, the reviewer running. */
    async function inCheck(skip: SkipLane[], report: object = built()) {
      const s = await inBuild(skip);
      await developerDone(s.id, s.developer, report);
      await waitFor(() => turnsOf("reviewer").length === 1);
      const reviewer = lastOf("reviewer");
      reviewer.handlers.onSessionCreated();
      return { ...s, reviewer };
    }

    it("goes on to Ship after a passing round", async () => {
      const { id, reviewer } = await inCheck(["tryit"]);
      await reviewer.end({ kind: "ok", report: passing });
      await waitFor(() => hive.card(id).lane === "ship");
      expect(db.chatFor(id, "check").some((c) => c.kind === "message" &&
        c.text === "Round 1: no bugs. Try it is left out, so on to Ship.")).toBe(true);
    });

    it("goes on to Ship after a judged batch", async () => {
      const { id, reviewer } = await inCheck(["tryit"], built([storage]));
      const writers = turnsOf("spec-writer").length;
      await reviewer.end({ kind: "ok", report: passing });
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      const keeper = lastOf("spec-writer");
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message) });
      await waitFor(() => hive.card(id).lane === "ship");
      expect(db.chatFor(id, "check").some((c) => c.kind === "message" && c.text === "Try it is left out, so on to Ship.")).toBe(true);
    });

    it("goes on to Ship after your answers, and says so before you give them", async () => {
      const { id, reviewer, specFile } = await inCheck(["tryit"], built([storage]));
      const writers = turnsOf("spec-writer").length;
      await reviewer.end({ kind: "ok", report: passing });
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      const keeper = lastOf("spec-writer");
      await keeper.end({
        kind: "ok",
        report: keeperReport(keeper.request.message, () => ({ verdict: "spec-wrong", level: "changes-signoff", recommendation: "Keep prefs.json." })),
      });
      await waitFor(() => hive.card(id).state === "needs-you");
      expect(lastLine(id)).toMatch(/otherwise on to Ship\.$/);
      const q = hive.card(id).pending as Extract<PendingItem, { kind: "question" }>;
      hive.answer(q.id, { answers: { [q.questions[0]!.question]: "Keep it as built" } });
      writeFileSync(specFile, withResult(`${SIGNED_BODY}\n## Amendments\n\n- 2026-12-03: Storage is prefs.json.\n`));
      await lastOf("spec-writer").end();
      await waitFor(() => hive.card(id).lane === "ship");
      expect(db.chatFor(id, "check").some((c) => c.kind === "message" &&
        c.text === "Your answers are in. Try it is left out, so on to Ship.")).toBe(true);
    });

    it("lets Move on go to Try it, putting Try it back on the route", async () => {
      const { id, reviewer } = await inCheck(["tryit", "plan"]);
      await reviewer.end({ kind: "ok", report: { status: "blocked", blockedReason: "Can't read the branch." } });
      await waitFor(() => hive.card(id).state === "needs-you");
      await hive.moveOn(id);
      expect(hive.card(id).lane).toBe("tryit");
      expect(skipOf(id)).toEqual(["plan"]);
    });

    it("lets Ship's Back to Try it take the card to Try it, putting Try it back on the route", async () => {
      const { id, reviewer } = await inCheck(["tryit"]);
      await reviewer.end({ kind: "ok", report: passing });
      await waitFor(() => hive.card(id).lane === "ship");
      await hive.backToTryIt(id);
      expect(hive.card(id).lane).toBe("tryit");
      expect(skipOf(id)).toEqual([]);
    });
  });

  it("goes Spec, Build, Check, Ship with Plan and Try it left out", async () => {
    const { id, developer } = await inBuild(["plan", "tryit"]);
    await developerDone(id, developer);
    await waitFor(() => turnsOf("reviewer").length === 1);
    await lastOf("reviewer").end({ kind: "ok", report: passing });
    await waitFor(() => hive.card(id).lane === "ship");
    expect(hive.card(id).visited).toEqual(["ideas", "refine", "spec", "build", "check", "ship"]);
  });
});

// A route stored before Amendment 1 has no recommendation; switches set on it since are yours, and a later size_card
// keeps them (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route leaves out).
describe("routeAfterSizing on a route stored before Amendment 1", () => {
  const next = { route: "spec" as const, reason: "Nothing to see.", recommended: [{ lane: "plan" as const, reason: "Plain." }, { lane: "tryit" as const, reason: "Docs only." }] };

  it("takes the recommendation when you set no switch", () => {
    expect(routeAfterSizing({ route: "spec", reason: "Old." }, next)).toMatchObject({ skip: ["plan", "tryit"], flipped: [] });
  });

  it("keeps the lanes you set yourself, and follows the recommendation for the rest", () => {
    const previous = { route: "spec" as const, reason: "Old.", skip: ["check" as const], flipped: ["check" as const, "tryit" as const] };
    expect(routeAfterSizing(previous, next)).toMatchObject({ skip: ["plan", "check"], flipped: ["check", "tryit"] });
  });
});
