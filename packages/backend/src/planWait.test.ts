// A plan that has to wait for code that isn't in the card's worktree
// (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, and
// docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, The planner's wait), driven through a fake runner on
// a throwaway repo. Covers the waiting report, Park on a wait, Back to Spec on a wait, and Home's plan-waits entry.
// Cards the tests need in a later lane are placed there straight in the database. Ported from Martin's planWait.test.ts.
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChatItem, HiveEvent, Lane, SendBackPoint } from "@hive/shared";
import { startWaitReason, waitProject } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, withoutMainLine } from "./hive";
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

  /** A card whose spec is signed off, its planner's first turn running; with `pause`, paused before the planner. */
  async function inPlan({ pause = false } = {}) {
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
    if (pause) hive.setPauseBeforePlanner(card.id, true);
    await hive.signoff(card.id);
    const planner = lastOf("planner");
    planner?.handlers.onSessionCreated();
    return { id: card.id, planner, writer, specFile, branch: detail.branch!, specPath: detail.spec!.path };
  }

  // docs/changelog/2026-12-23-no-card-stands-still-unseen.md
  it("gives a card stored as working with nothing running a line and Home, and leaves a paused or queued one", async () => {
    const still = (["refine", "check", "ship"] as const).map((lane) => [lane, cardIn(lane, `Still in ${lane}`)] as const);
    const paused = cardIn("plan", "Set aside");
    hive.pause(paused);
    const pausedState = hive.card(paused).state;
    const queued = cardIn("ship", "In line");
    db.updateCard(queued, { queueTicket: 1 });
    db.updateCard(still[2]![1], { queueTicket: null });
    hive.recoverAfterRestart();
    for (const [lane, id] of still) {
      expect(hive.card(id).state, lane).not.toBe("working");
      expect(lastLine(id).kind, lane).toBe("error");
      expect(hive.forYou().items.map((i) => i.card.id), lane).toContain(id);
    }
    // No session to send anything to again: the line offers no Retry it would refuse.
    expect(lastLine(still[0]![1])).toMatchObject({ actions: [], message: expect.stringContaining("Park sends it back to Ideas") });
    expect(hive.card(paused).state).toBe(pausedState);
    expect(hive.card(paused).chat.some((l) => l.kind === "error")).toBe(false);
  });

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
        `${LEAD} Missing: ${MISSING}. It comes with “Editor: lanes and steps”. Retry once “Editor: lanes and steps” has landed: ` +
          "every planner turn first brings in the latest main. Or Park the card: in Ideas it waits for that card, turns " +
          "ready on Home once it's on main, and starts again from its idea.",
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
      const elsewhere = cardIn("build", "Elsewhere", otherProjectId);
      const s = await inPlan();
      const idea = hive.createCard(projectId, "After beer", "Comes after beer.", null, undefined, [s.id]).id;
      for (const waitsFor of [null, "no-such-card", elsewhere, s.id, idea]) {
        await hive.retry(s.id);
        await lastOf("planner").end(waiting(waitsFor));
        const line = lastLine(s.id) as Extract<ChatItem, { kind: "error" }>;
        expect(line.wait, String(waitsFor)).toEqual({ missing: MISSING, card: null });
        expect(line.message).not.toContain("It comes with");
        expect(line.message).toContain(
          "Retry once that code is on main: every planner turn first brings in the latest main. Or Park the card, and " +
            "Start it again from its idea then.",
        );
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

    it("sends the same message again on Retry, with the list read afresh", async () => {
      const editor = cardIn("build", "Editor: lanes and steps");
      const s = await waitingFor(editor);
      const first = s.planner.request.message;
      expect(first).toContain(`${editor}: “Editor: lanes and steps” (Build).`);
      // The card it waited for has landed, and another has started: the list says so, and nothing else changes.
      db.updateCard(editor, { lane: "done", state: "needs-you" });
      const since = cardIn("build", "Added since");
      await hive.retry(s.id);
      const again = lastOf("planner").request.message;
      const head = "## The project's cards that aren't on main yet";
      expect(again.slice(0, again.lastIndexOf(head))).toBe(first.slice(0, first.lastIndexOf(head)));
      expect(again.slice(again.lastIndexOf(head))).toContain(`${since}: “Added since” (Build).`);
      expect(again).not.toContain(editor);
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
      await hive.retry(s.id);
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

  describe("main brought in before every planner turn (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md)", () => {
    const EDITOR = "Editor: lanes and steps";
    const ON_MAIN_NOW = `${LEAD} Missing: ${MISSING}. It comes with “${EDITOR}”. “${EDITOR}” is on main now, so Retry: every ` +
      "planner turn first brings in the latest main.";
    /** A commit on the project's main, as a card landing leaves it. */
    function land(file: string, text = "landed\n") {
      mkdirSync(dirname(join(repo.root, file)), { recursive: true });
      writeFileSync(join(repo.root, file), text);
      repo.git("add", "-A");
      repo.git("commit", "-q", "-m", `Land ${file}`);
    }
    const hiveNotes = (id: string) => hive.card(id).chat.flatMap((c) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
    const inWorktree = (id: string, ...args: string[]) => repo.git("-C", hive.card(id).worktreePath!, ...args);

    it("brings main in at sign-off, says so in Plan, and opens the planner's message with it", async () => {
      const s = await inPlan();
      expect(hiveNotes(s.id)).toEqual(["Main was already in."]);
      expect(s.planner.request.message).toMatch(
        /^Before this turn, the hive brought in main: it was already in this branch, so this worktree holds the latest main\.\n\nThe spec for this card is signed off: /,
      );
    });

    it("brings in what landed since on Retry, in the same session, and the wait's card reads on main (Card Moves: Retry in Plan)", async () => {
      const editor = cardIn("build", EDITOR);
      const s = await waitingFor(editor);
      land("editor.txt");
      db.updateCard(editor, { lane: "done" });
      // Home and the line read the named card as it is now: on main, with Retry as the main button.
      const entry = hive.forYou().items.find((i) => i.card.id === s.id)!;
      expect(entry.text).toBe(ON_MAIN_NOW);
      expect(entry.actions.map((a) => [a.id, a.primary])).toEqual([["park", false], ["retry", true], ["back-to-spec", false], ["pause", false]]);

      await hive.retry(s.id);

      const retried = lastOf("planner");
      expect(retried).not.toBe(s.planner);
      expect(retried.request.sessionId).toBe(s.planner.request.sessionId);
      expect(existsSync(join(hive.card(s.id).worktreePath!, "editor.txt"))).toBe(true);
      expect(hiveNotes(s.id).at(-1)).toBe("Brought in main: 1 new commit.");
      // This time's paragraph in place of the first one, and the list read afresh: the card it waited for is on main.
      const rest = withoutMainLine(s.planner.request.message);
      expect(rest).toMatch(/^The spec for this card is signed off: /);
      expect(rest).toContain(`- ${editor}: “${EDITOR}” (Build).`);
      const listAt = rest.lastIndexOf("\n\n## The project's cards that aren't on main yet");
      expect(retried.request.message).toBe(
        "Before this turn, the hive merged 1 new commit from main into this branch, so this worktree holds the latest " +
          `main. Code read before this turn may have changed.\n\n${rest.slice(0, listAt)}\n\n` +
          "## The project's cards\n\nNo other card of this project is under way.",
      );
      expect(hive.card(s.id)).toMatchObject({ state: "working", turnRunning: true });
    });

    it("keeps a named card that landed during the planner's turn, as on main, with Retry as the main button", async () => {
      const editor = cardIn("build", EDITOR);
      const s = await inPlan();
      db.updateCard(editor, { lane: "done" }); // it landed while the planner read
      await s.planner.end(waiting(editor));
      const line = lastLine(s.id) as Extract<ChatItem, { kind: "error" }>;
      expect(line.wait).toEqual({ missing: MISSING, card: { id: editor, title: EDITOR, lane: "done", project: ownProject() } });
      expect(line.message).toBe(ON_MAIN_NOW);
      expect(hive.forYou().items.find((i) => i.card.id === s.id)!.actions.filter((a) => a.primary).map((a) => a.id)).toEqual(["retry"]);
    });

    it("leaves the branch as it was when main conflicts with it, and says so to the planner and in Plan", async () => {
      const s = await waitingFor(null);
      const head = inWorktree(s.id, "rev-parse", "HEAD").trim();
      land(s.specPath, "# Something else\n");

      await hive.retry(s.id);

      expect(inWorktree(s.id, "rev-parse", "HEAD").trim()).toBe(head);
      expect(inWorktree(s.id, "status", "--porcelain").trim()).toBe("");
      expect(hiveNotes(s.id).at(-1)).toBe(
        `Bringing in main stopped on conflicts in ${s.specPath}, so the branch stays as it was. The planner reads it so, ` +
          "and Build brings in main.",
      );
      expect(lastOf("planner").request.message).toMatch(new RegExp(
        `^Before this turn, the hive couldn't bring in main: the merge stopped on conflicts in ${s.specPath}, so it left ` +
          "the branch as it was\\. Read the worktree as it is: it may lack code that's on main, and Build brings that in\\." +
          "\\n\\nThe spec for this card is signed off: ",
      ));
    });

    it("keeps the card ▶ working while main comes in: Stop, Park, Back to Spec and a second Retry wait", async () => {
      const s = await waitingFor(null);
      const deps = (hive as unknown as { deps: { git: typeof git } }).deps;
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      deps.git = { ...git, mainBase: async (root: string) => { await held; return git.mainBase(root); } };

      const retrying = hive.retry(s.id);

      expect(hive.card(s.id)).toMatchObject({ state: "working", turnRunning: true });
      expect(hive.forYou().items.some((i) => i.card.id === s.id)).toBe(false);
      expect(await refusal(() => hive.stop(s.id))).toEqual([409, "The planner is bringing in main first. Stop once it runs."]);
      expect(await refusal(() => hive.park(s.id))).toEqual([409, "The planner is bringing in main first. Park once it runs."]);
      expect(await refusal(() => hive.backToSpec(s.id))).toEqual([409, "Wait for the planner to finish."]);
      expect(await refusal(() => hive.retry(s.id))).toEqual([409, "A turn is already running."]);
      release();
      await retrying;
      expect(turnsOf("planner")).toHaveLength(2);
    });

    it("says the planner couldn't start when bringing in main fails outright, with Retry", async () => {
      const s = await waitingFor(null);
      const deps = (hive as unknown as { deps: { git: typeof git } }).deps;
      deps.git = { ...git, mainBase: async () => { throw new Error("git is not installed or not on PATH"); } };
      await hive.retry(s.id);
      expect(hive.card(s.id)).toMatchObject({ state: "stopped", turnRunning: false });
      expect(lastLine(s.id)).toMatchObject({
        kind: "error", message: "The planner couldn't start: git is not installed or not on PATH.", actions: ["retry", "back-to-spec"],
      });
      expect(turnsOf("planner")).toHaveLength(1);
    });

    it("gives a start a restart cut off a Retry line, and a cut-off Retry its own line back (Card Moves: restart)", async () => {
      const restart = () => new Hive({
        db, hub: new EventHub(), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
        today: () => "2026-12-05", ports: fakePorts(), apps: fakeApps(),
      });
      // Resume's start, cut off while main came in: in Plan, ▶ working, with no planner yet.
      const s = await inPlan({ pause: true });
      expect(s.planner).toBeUndefined();
      db.updateCard(s.id, { paused: null, state: "working" });
      const first = restart();
      first.recoverAfterRestart();
      expect(first.card(s.id)).toMatchObject({ state: "stopped" });
      expect(first.card(s.id).chat.at(-1)).toMatchObject({
        kind: "error", message: "The planner hasn't started yet: the hive stopped first.", actions: ["retry"],
      });
      await first.retry(s.id);
      expect(lastOf("planner").request.message).toMatch(/\n\nThe spec for this card is signed off: /);

      // A Retry on a wait, cut off the same way: its wait line stays the way on, and the card waits for you again.
      lastOf("planner").handlers.onSessionCreated();
      await lastOf("planner").end(waiting(null));
      const line = first.card(s.id).chat.at(-1);
      db.updateCard(s.id, { state: "working" });
      const second = restart();
      second.recoverAfterRestart();
      expect(second.card(s.id)).toMatchObject({ state: "needs-you" });
      expect(second.card(s.id).chat.at(-1)).toEqual(line);
      first.close();
      second.close();
    });

    it("tells a planner that reported before the restart apart from one that never started", async () => {
      // A planner that reported in this visit, cut off before the card moved on, as an amendment's is while its changed
      // files are read: its turn ended with a report, and nothing runs.
      const s = await inPlan();
      const planner = db.getSessionFor(s.id, "plan", "planner")!;
      const turn = db.turnsFor(planner.id).at(-1)!;
      db.endTurn(turn.id, "report: done", null);
      db.updateSession(planner.id, { turnRunning: false });
      const restarted = new Hive({
        db, hub: new EventHub(), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
        today: () => "2026-12-05", ports: fakePorts(), apps: fakeApps(),
      });
      restarted.recoverAfterRestart();
      expect(restarted.card(s.id)).toMatchObject({ lane: "plan", state: "stopped" });
      expect(restarted.card(s.id).chat.at(-1)).toMatchObject({
        kind: "error", message: "The planner reported, but the hive stopped before the card moved on. Retry runs the planner again.",
        actions: ["retry"],
      });
      restarted.close();
    });
  });
});
