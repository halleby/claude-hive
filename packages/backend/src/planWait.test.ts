// A plan that has to wait for code that isn't in the card's worktree
// (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, and
// docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, The planner's wait), driven through a fake runner on
// a throwaway repo. Covers the waiting report, Park on a wait, Back to Spec on a wait, and Home's plan-waits entry.
// Cards the tests need in a later lane are placed there straight in the database. Ported from Martin's planWait.test.ts.
import { realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChatItem, HiveEvent, Lane, SendBackPoint } from "@hive/shared";
import { startWaitReason, waitProject } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult } from "./testing";

const brief = {
  title: "Barley to beer", problem: "Acceptance is manual.", whoItsFor: "Brewers",
  whatDoneLooksLike: ["Barley is accepted"], outOfScope: [], openPoints: [],
};
const plan = {
  status: "done", blockedReason: null, missing: null, waitsFor: null, size: null, sizeReason: null,
  steps: [{ title: "Add acceptance", detail: "A step.", chunk: "core", check: "unit test" }],
  chunks: [{ name: "core", owns: ["src/accept.ts"], model: "opus" }],
  tests: ["accepts barley"],
};
const built = { status: "done", blockedReason: null, summary: "Built.", departures: [], issues: [], decisions: [] };
const passing = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const noFindings = { status: "done", blockedReason: null, summary: "", findings: [] };
const limit: SendBackPoint = { what: "The limit should be 32", kind: "spec", why: "The spec says 24." };
const reading = (points: SendBackPoint[]) => ({ status: "done", blockedReason: null, reason: "It changes the spec.", points });
const amended = { status: "done", blockedReason: null, summary: "The limit is now 32.", review: false, reason: "A small change." };
const SPEC = withResult("# Barley to beer\n\nThe spec as signed off.\n");
const MISSING = "The lanes editor's step list, which this spec takes as given";
const LEAD = "The plan has to wait for code that isn't in this card's worktree.";

/** A planner report that waits for `missing`, naming `waitsFor`. */
const waiting = (waitsFor: unknown, missing: unknown = MISSING) =>
  ({ kind: "ok" as const, report: { ...plan, status: "waiting", steps: [], chunks: [], tests: [], missing, waitsFor } });

describe("a plan that has to wait", { timeout: 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let other: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let events: HiveEvent[];
  let projectId: string;
  let otherProjectId: string;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    other = makeRepo();
    events = [];
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    hive = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-05", ports: fakePorts(), apps: fakeApps(),
    });
    await hive.addProject(repo.root);
    await hive.addProject(other.root);
    const projects = hive.board().projects;
    projectId = projects.find((p) => p.path === realpathSync(repo.root))!.id;
    otherProjectId = projects.find((p) => p.path === realpathSync(other.root))!.id;
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    other.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;
  /** The cards' project, as a wait carries it. */
  const ownProject = () => waitProject(hive.board().projects.find((p) => p.id === projectId)!);
  const lastLine = (id: string): ChatItem => hive.card(id).chat.at(-1)!;
  /** The Park note: the parked lane's last line, which belongs to the earlier start once the card is parked. */
  const parkNote = (id: string) =>
    db.chatsByLane(id, ["plan", "spec"], { all: true })[db.eventsOf(id, ["park"], { all: true }).at(-1)!.data.lane as Lane]!.at(-1);
  async function refusal(call: () => unknown): Promise<[number, string] | null> {
    try {
      await call();
    } catch (error) {
      return [(error as { status: number }).status, (error as Error).message];
    }
    return null;
  }

  /** Another card of a project, placed in `lane` straight in the database. */
  function cardIn(lane: Lane, title: string, project = projectId) {
    const card = hive.createCard(project, title, `${title}, as an idea.`);
    if (lane !== "ideas") db.updateCard(card.id, { lane, state: lane === "done" ? "needs-you" : "working" });
    return card.id;
  }

  /** A card whose spec is signed off, its planner's first turn running. */
  async function inPlan() {
    const card = hive.createCard(projectId, "Barley to beer", "Accept barley into beer.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status !== "running");
    const po = runner.last;
    po.handlers.onSessionCreated();
    await po.request.hiveTools!.writeBrief!(brief);
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(card.id);
    const specFile = join(detail.worktreePath!, detail.spec!.path);
    writeFileSync(specFile, SPEC);
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: noFindings });
    await hive.signoff(card.id);
    const planner = lastOf("planner");
    planner.handlers.onSessionCreated();
    return { id: card.id, planner, writer, specFile, branch: detail.branch! };
  }

  /** A card in Plan whose planner waits for `waitsFor`. */
  async function waitingFor(waitsFor: unknown) {
    const s = await inPlan();
    await s.planner.end(waiting(waitsFor));
    return s;
  }

  describe("the waiting report", () => {
    it("stays in Plan, needs you, with a wait line naming the card in Build, its link and lane", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await inPlan();
      events.length = 0;
      await s.planner.end(waiting(editor));

      const card = hive.card(s.id);
      expect(card).toMatchObject({ lane: "plan", state: "needs-you", plan: null });
      const line = lastLine(s.id);
      expect(line).toMatchObject({
        kind: "error", actions: ["park", "retry", "back-to-spec"],
        wait: { missing: MISSING, card: { id: editor, title: "Editor: lanes and steps", lane: "build" } },
      });
      expect((line as Extract<ChatItem, { kind: "error" }>).message).toBe(
        `${LEAD} Missing: ${MISSING}. It comes with “Editor: lanes and steps”. Park the card until “Editor: lanes and steps” lands. ` +
          "In Ideas it waits for that card, and turns ready on Home once it's on main.",
      );
      // The page heard the line, resolved.
      expect(events).toContainEqual({
        type: "chat.message", cardId: s.id,
        item: expect.objectContaining({
          wait: { missing: MISSING, card: { id: editor, title: "Editor: lanes and steps", lane: "build", project: ownProject() } },
        }),
      });
      expect(db.lastTurnFor(s.planner.request.sessionId)!.outcome).toBe("report: waiting");
      expect(turnsOf("developer")).toHaveLength(0);
    });

    it("lists the card on Home as plan-waits, under the Stuck switch, with Park first and primary, then Retry and Back to Spec", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      const entry = hive.forYou().items.find((i) => i.card.id === s.id)!;
      expect(entry).toMatchObject({ kind: "plan-waits", text: (lastLine(s.id) as { message: string }).message });
      expect(entry.actions.slice(0, 3).map((a) => [a.id, a.primary])).toEqual([["park", true], ["retry", false], ["back-to-spec", false]]);
      expect(entry.actions[0]!.confirm).toContain("Park this card?");
      expect(entry.actions[0]!.confirm).toContain("Editor: lanes and steps");
      expect(entry.actions[0]!.confirm).toContain(s.branch);
    });

    it("names no card when the report names none, or one Park couldn't set", async () => {
      const done = cardIn("done", "Landed");
      const elsewhere = cardIn("build", "Elsewhere", otherProjectId);
      const s = await inPlan();
      const idea = hive.createCard(projectId, "After beer", "Comes after beer.", null, undefined, [s.id]).id;
      for (const waitsFor of [null, "no-such-card", done, elsewhere, s.id, idea]) {
        hive.retry(s.id);
        await lastOf("planner").end(waiting(waitsFor));
        const line = lastLine(s.id) as Extract<ChatItem, { kind: "error" }>;
        expect(line.wait, String(waitsFor)).toEqual({ missing: MISSING, card: null });
        expect(line.message).not.toContain("It comes with");
        expect(line.message).toContain("Park the card until that code is on main, then Start it again.");
      }
      // Park then leaves Waits for as it was.
      await hive.park(s.id);
      expect(db.getCard(s.id)!.waitsFor).toEqual([]);
      expect(parkNote(s.id)).toMatchObject({ text: `Parked. The work is kept on ${s.branch}.` });
    });

    it("reads a wait that doesn't say what's missing as no plan", async () => {
      const s = await inPlan();
      await s.planner.end(waiting(null, "  "));
      expect(lastLine(s.id)).toMatchObject({ kind: "error", message: "The planner didn't return a plan." });
      expect((lastLine(s.id) as { wait?: unknown }).wait).toBeUndefined();
    });

    it("shows the line as it is now: a card that landed meanwhile is in Done, one deleted meanwhile is gone", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      db.updateCard(editor, { lane: "done" });
      expect((lastLine(s.id) as { wait?: unknown }).wait).toEqual({
        missing: MISSING, card: { id: editor, title: "Editor: lanes and steps", lane: "done", project: ownProject() },
      });
      await hive.deleteCard(editor);
      expect((lastLine(s.id) as { wait?: unknown }).wait).toEqual({ missing: MISSING, card: null });
    });

    it("keeps a blocked plan as before: a plain line with Retry and Back to Spec, Stuck on Home", async () => {
      const s = await inPlan();
      await s.planner.end({ kind: "ok", report: { ...plan, status: "blocked", blockedReason: "It contradicts itself." } });
      const line = lastLine(s.id);
      expect(line).toMatchObject({ kind: "error", actions: ["retry", "back-to-spec"] });
      expect((line as { wait?: unknown }).wait).toBeUndefined();
      expect(hive.forYou().items.find((i) => i.card.id === s.id)).toMatchObject({ kind: "stuck" });
    });
  });

  describe("the project's cards in every planner message", () => {
    it("lists the cards not on main by id, title, lane and idea, leaving out itself, its chain, Done and other projects", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const later = cardIn("ideas", "Malt house");
      cardIn("done", "Landed long ago");
      cardIn("build", "Elsewhere", otherProjectId);
      const s = await inPlan();
      const message = s.planner.request.message;
      expect(message.endsWith([
        "## The project's cards that aren't on main yet",
        "",
        `- ${later}: “Malt house” (Ideas). The idea: Malt house, as an idea.`,
        `- ${editor}: “Editor: lanes and steps” (Build). The idea: Editor: lanes and steps, as an idea.`,
      ].join("\n"))).toBe(true);
      expect(message).toContain("signed off");
      expect(message).not.toContain("Landed long ago");
      expect(message).not.toContain("Elsewhere");
    });

    it("says no other card is under way when none is", async () => {
      cardIn("done", "Landed long ago");
      const s = await inPlan();
      expect(s.planner.request.message.endsWith("No other card of this project is under way.")).toBe(true);
    });

    it("sends the same message again on Retry, list and all", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      const first = s.planner.request.message;
      cardIn("build", "Added since");
      hive.retry(s.id);
      expect(lastOf("planner").request.message).toBe(first);
      expect(lastOf("planner").request.sessionId).toBe(s.planner.request.sessionId);
    });
  });

  describe("Park on a wait", () => {
    it("puts the idea back in Ideas waiting for the named card, which reads ready once that card lands", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      events.length = 0;

      await hive.park(s.id);

      expect(db.getCard(s.id)).toMatchObject({ lane: "ideas", waitsFor: [editor] });
      expect(parkNote(s.id)).toMatchObject({
        text: `Parked. It waits for “Editor: lanes and steps”. The work is kept on ${s.branch}.`,
      });
      expect(hive.card(s.id).waitsFor).toEqual([{
        id: editor, title: "Editor: lanes and steps", lane: "build",
        project: ownProject(),
      }]);
      expect(hive.card(editor).waitedBy.map((e) => e.id)).toEqual([s.id]);
      expect(events).toContainEqual({ type: "card.updated", card: expect.objectContaining({ id: editor }) });
      expect(await refusal(() => hive.moveCard(s.id, "refine"))).toEqual([409, startWaitReason(["Editor: lanes and steps"])]);
      expect(hive.forYou().items.some((i) => i.card.id === s.id)).toBe(false);

      db.updateCard(editor, { lane: "done" });
      expect(hive.forYou().items.find((i) => i.card.id === s.id)).toMatchObject({
        kind: "ready", text: "“Editor: lanes and steps” is on main. Start it when you're ready.",
      });
    });

    it("reads ready at once when the named card landed before the Park", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      db.updateCard(editor, { lane: "done" });
      await hive.park(s.id);
      expect(db.getCard(s.id)!.waitsFor).toEqual([editor]);
      expect(parkNote(s.id)).toMatchObject({
        text: `Parked. “Editor: lanes and steps” is on main, so it's ready to Start. The work is kept on ${s.branch}.`,
      });
      expect(hive.forYou().items.find((i) => i.card.id === s.id)).toMatchObject({ kind: "ready" });
    });

    it("sets nothing when the named card was deleted meanwhile", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      await hive.deleteCard(editor);
      await hive.park(s.id);
      expect(db.getCard(s.id)!.waitsFor).toEqual([]);
      expect(parkNote(s.id)).toMatchObject({ text: `Parked. The work is kept on ${s.branch}.` });
    });

    it("sets nothing while a planner turn runs: Retry's turn has its own say", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      hive.retry(s.id);
      const retried = lastOf("planner");
      expect(retried).not.toBe(s.planner);
      await hive.park(s.id);
      expect(retried.interrupted).toBe(true);
      expect(db.getCard(s.id)!.waitsFor).toEqual([]);
    });

    it("sets nothing from Spec after Back to Spec from a wait", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      await hive.backToSpec(s.id);
      await lastOf("spec-writer").end();
      expect(hive.card(s.id).lane).toBe("spec");
      await hive.park(s.id);
      expect(db.getCard(s.id)!.waitsFor).toEqual([]);
    });

    it("lets Waits for change again after a Park", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const malt = cardIn("build", "Malt house");
      const s = await waitingFor(editor);
      await hive.park(s.id);
      expect(db.getCard(s.id)!.waitsFor).toEqual([editor]);
      hive.updateIdea(s.id, { title: "Barley to beer", text: "Accept barley into beer.", waitsFor: [malt] });
      expect(db.getCard(s.id)!.waitsFor).toEqual([malt]);
    });
  });

  describe("Back to Spec on a wait", () => {
    it("asks the spec writer to change the spec so the card no longer needs that code, with a new review", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      await hive.backToSpec(s.id);
      expect(hive.card(s.id).lane).toBe("spec");
      expect(hive.card(s.id).spec!.review).not.toBe("fresh");
      const writer = lastOf("spec-writer");
      expect(writer.request.sessionId).toBe(s.writer.request.sessionId);
      const message = writer.request.message;
      expect(message).toContain("The planner found that the spec builds on code that isn't in this card's worktree. What it reported:");
      expect(message).toContain(MISSING);
      expect(message).toContain(
        "The person sent the card back to Spec instead of parking it. Change the spec so this card no longer needs that " +
          "code, and say briefly what you changed.");
      expect(message).not.toContain("couldn't plan from the signed-off spec");
    });

    it("asks the same of an open amendment", async () => {
      const s = await inPlan();
      await s.planner.end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer").length === 1);
      const developer = lastOf("developer");
      developer.handlers.onSessionCreated();
      await developer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      await lastOf("reviewer").end({ kind: "ok", report: passing });
      await waitFor(() => hive.card(s.id).lane === "tryit");
      await hive.feedback(s.id, { text: "The limit should be 32." });
      await lastOf("spec-writer").end({ kind: "ok", report: reading([limit]) });
      await waitFor(() => hive.card(s.id).lane === "spec" && hive.card(s.id).turnRunning);
      writeFileSync(s.specFile, withResult("# Barley to beer\n\nThe limit is 32.\n\n## Amendments\n\n- 2026-12-05: 32.\n"));
      const planners = turnsOf("planner").length;
      await lastOf("spec-writer").end({ kind: "ok", report: amended });
      await waitFor(() => turnsOf("planner").length === planners + 1);
      const planner = lastOf("planner");
      expect(planner.request.message).toContain("Plan only what's left");
      expect(planner.request.message).toContain("No other card of this project is under way.");

      const editor = cardIn("build", "Editor: lanes and steps");
      await planner.end(waiting(editor));
      expect(lastLine(s.id)).toMatchObject({ actions: ["park", "retry", "back-to-spec"] });
      await hive.backToSpec(s.id);
      const amender = lastOf("spec-writer");
      expect(amender.request.message).toContain("builds on code that isn't in this card's worktree. What it reported:");
      expect(amender.request.message).toContain("Change the spec so this card no longer needs that code");
    });

    it("keeps a blocked plan's wording", async () => {
      const s = await inPlan();
      await s.planner.end({ kind: "ok", report: { ...plan, status: "blocked", blockedReason: "It contradicts itself." } });
      await hive.backToSpec(s.id);
      const message = lastOf("spec-writer").request.message;
      expect(message).toContain("The planner couldn't plan from the signed-off spec. What it reported:");
      expect(message).not.toContain("isn't in this card's worktree");
    });
  });
});
