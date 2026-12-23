// A `build` step that fails in a second Check round asks you, not the developer
// (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md), driven through a fake runner on a throwaway repo
// with a bare origin: the count, the round that asks, the question, your five answers, the held trip and a restart.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PendingItem, StepRun } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role } from "./sessions/types";
import { STEP_SCHEMA } from "./spec/reports";
import { MARKED_DONE_SAID, recordLine } from "./spec/record";
import {
  addOrigin, FakeProbe, FakeRunner, FakeTranscripts, makeRepo, makeSpecFormat, waitFor, withResult, type FakeTurn,
  type TempRepo,
} from "./testing";

const brief = {
  title: "Review page", problem: "The page is stale.", whoItsFor: "Reviewers",
  whatDoneLooksLike: ["Round three is up"], outOfScope: [], openPoints: [],
};
const plan = {
  status: "done", blockedReason: null,
  steps: [{ title: "Draft", detail: "Write it.", chunk: "core", check: "read it" }],
  chunks: [{ name: "core", owns: ["draft.html"], model: "opus" }], tests: [],
};
const LINK = "https://claude.ai/artifact/Qm3x7Rk2vB";
const STEP_NAME = "Publish the draft to the review page";
const BUILD_SECTION = [
  "## The result", "",
  "- **What:** The review page, round three.",
  `- **Goes to:** Artifact · ${LINK}`,
  "- **Steps outside the repo:**",
  `  1. ${STEP_NAME}.`,
  "     - Runs in Build.",
  "     - Read back: the page's version is new.", "",
].join("\n");
const message = { status: "done", blockedReason: null, subject: "Review page round three", body: "" };
const NOT_THERE = "Nothing at that link.";
const failedRead = [{ step: 1, found: [NOT_THERE], link: null, ok: false }];
const okRead = [{ step: 1, found: ["Version 3 is up."], link: LINK, ok: true }];
const review = (readBack: object[], bugs: { where: string; problem: string }[] = []) => ({
  status: "done", blockedReason: null, summary: bugs.length ? "Found bugs." : "Fine.", bugs, smallBugs: [], issues: [],
  readBack,
});
const labelBug = { where: "src/page.ts:12", problem: "The page title says round two." };
const ran = (said = "I published it.") => ({ step: 1, prepared: null, ran: said, link: LINK });
const prepared = { step: 1, prepared: null, ran: null, link: null };
const built = (step: object | null) => ({
  status: "done", blockedReason: null, summary: "Drafted.", departures: [], issues: [], decisions: [],
  steps: step ? [step] : [],
});
const sh = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();

// Windows: git is slow there, and a landing writes its lines one after another
// (docs/changelog/2026-12-13-longer-test-waits-on-windows.md).
describe("a step only you can fix", { timeout: process.platform === "win32" ? 180_000 : 60_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let bare: string;
  const role = (name: string): Role =>
    ({ name, model: "opus", kind: ["spec-reviewer", "committer", "verifier"].includes(name) ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = () => new Hive({
    db, hub: new EventHub(), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
    today: () => "2026-12-16", ports: fakePorts(), apps: fakeApps(), transcripts: new FakeTranscripts(),
  });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    const base = mkdtempSync(join(tmpdir(), "hive-origin-"));
    bare = join(base, "origin.git");
    addOrigin(repo.root, bare);
    hive = newHive();
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    rmSync(join(bare, ".."), { recursive: true, force: true });
    db.close();
  });

  const turnsOf = (name: string) => runner.turns.filter((t) => t.request.role.name === name);
  const buildTurns = () => turnsOf("developer").filter((t) => t.request.outputFormat !== STEP_SCHEMA);
  const runOf = (id: string): StepRun | undefined => Object.values(db.getCard(id)!.stepRuns)[0];
  const notes = (id: string, lane: "build" | "check") =>
    db.chatFor(id, lane).flatMap((c) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  const question = (id: string) => hive.card(id).pending as Extract<PendingItem, { kind: "question" }> | null;
  const stepIssue = (id: string) => db.issuesFor(id).find((i) => i.where === `Step outside the repo: ${STEP_NAME}`);
  const answer = (id: string, label: string) => {
    const q = question(id)!;
    hive.answer(q.id, { answers: { [q.questions[0]!.question]: label } });
  };

  /** A card in Check, its first reviewer running; the developer reported `report`. */
  async function inCheck(report: object) {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Page", "Publish round three.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = runner.last;
    const worktree = hive.card(card.id).worktreePath!;
    const specPath = hive.card(card.id).spec!.path;
    writeFileSync(join(worktree, specPath), withResult("# Review page\n\n## Outcome\n\n**What you get:**\n\n- The page.\n", BUILD_SECTION));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(card.id);
    await runner.last.end({ kind: "ok", report: plan });
    await waitFor(() => buildTurns().length === 1);
    const developer = buildTurns()[0]!;
    developer.handlers.onSessionCreated();
    mkdirSync(join(worktree, "drafts"), { recursive: true });
    writeFileSync(join(worktree, "drafts", "page.html"), "<h1>Round three</h1>\n");
    await developer.end({ kind: "ok", report });
    await waitFor(() => turnsOf("reviewer").length === 1);
    return { id: card.id, worktree, specPath, reviewer: turnsOf("reviewer")[0]! };
  }

  /** A failing round goes back to Build: waits for the developer's next turn, which the lane change comes before. */
  async function roundToBuild(reviewer: FakeTurn, report: object) {
    const developers = buildTurns().length;
    await reviewer.end({ kind: "ok", report });
    await waitFor(() => buildTurns().length === developers + 1);
    return buildTurns().at(-1)!;
  }

  /** The developer's turn ends with `report`; waits until the next reviewer is running. */
  async function developerReports(developer: FakeTurn, report: object) {
    const reviewers = turnsOf("reviewer").length;
    await developer.end({ kind: "ok", report });
    await waitFor(() => turnsOf("reviewer").length === reviewers + 1);
    return turnsOf("reviewer").at(-1)!;
  }

  /**
   * Two Check rounds fail on the step: round 1 sends it to Build as a bug, and round 2 asks you. `first` and `second`
   * are the reviewer's read-backs; `again` is the developer's step report in between; `bugs`, round 2's other bugs.
   */
  async function asking(
    { report = built(ran()), first = failedRead, again = ran("I published it again."), second = failedRead, bugs = [] }:
      { report?: object; first?: object[]; again?: object | null; second?: object[]; bugs?: { where: string; problem: string }[] } = {},
  ) {
    const s = await inCheck(report);
    const developer = await roundToBuild(s.reviewer, review(first));
    expect(hive.card(s.id).lane).toBe("build");
    expect(runOf(s.id)?.checkFails).toBe(1);
    const reviewer = await developerReports(developer, built(again));
    // The developer's new run keeps the count.
    expect(runOf(s.id)?.checkFails).toBe(1);
    const developers = buildTurns().length;
    await reviewer.end({ kind: "ok", report: review(second, bugs) });
    await waitFor(() => question(s.id) !== null);
    expect(buildTurns()).toHaveLength(developers);
    return s;
  }

  describe("the count", () => {
    it("asks in round 2: the card waits in Check, needs you, with one Home entry and the four options", async () => {
      const { id } = await asking();
      const card = hive.card(id);
      expect(card).toMatchObject({ lane: "check", state: "needs-you" });
      expect(runOf(id)?.checkFails).toBe(2);
      expect(hive.card(id).check?.stepBugs ?? []).toEqual([]);
      expect(hive.card(id).check?.held).toBeUndefined();
      const q = question(id)!;
      expect(q.questions).toHaveLength(1);
      expect(q.questions[0]).toMatchObject({ header: "Your step", multiSelect: false });
      expect(q.questions[0]!.question).toBe(
        `1. “${STEP_NAME}” failed in Check twice. The reviewer found: ${NOT_THERE} The developer said: I published it again.`);
      expect(q.questions[0]!.options.map((o) => o.label))
        .toEqual(["Mark it done", "Run it after the landing", "Run it again in Build", "Back to Spec"]);
      expect(q.questions[0]!.options.some((o) => o.label.includes("(Recommended)"))).toBe(false);
      expect(q.questions[0]!.options[0]!.description).toContain(`records its line in ${card.spec!.path}.`);
      expect(stepIssue(id)).toMatchObject({ status: "waiting", foundIn: "check", guess: "The developer: I published it again." });
      expect(notes(id, "check")).toContain("Round 2: 1 step outside the repo isn't where it should be.");
      expect(hive.forYou().items.filter((i) => i.card.id === id)).toHaveLength(1);
    });

    it("asks for a step that didn't run in Build twice", async () => {
      const { id } = await asking({ report: built(prepared), first: [], again: prepared, second: [] });
      expect(runOf(id)).toMatchObject({ state: null, checkFails: 2 });
      expect(stepIssue(id)).toMatchObject({ status: "waiting", guess: "The developer's report doesn't say it ran." });
      expect(question(id)!.questions[0]!.question).toContain("The reviewer found: It didn't run in Build.");
    });

    it("asks for a listed step the reviewer didn't read back twice", async () => {
      const { id } = await asking({ first: [], again: null, second: [] });
      expect(runOf(id)).toMatchObject({ state: "ran", checkFails: 2 });
      expect(question(id)!.questions[0]!.question).toContain("The reviewer found: the reviewer didn't read it back.");
    });

    it("clears the count on an ok read-back", async () => {
      const s = await inCheck(built(ran()));
      const developer = await roundToBuild(s.reviewer, review(failedRead));
      expect(runOf(s.id)).toMatchObject({ state: "failed", checkFails: 1 });
      const reviewer = await developerReports(developer, built(ran("Again.")));
      await reviewer.end({ kind: "ok", report: review(okRead) });
      await waitFor(() => hive.card(s.id).lane === "tryit");
      expect(runOf(s.id)).toMatchObject({ state: "done", readBy: "reviewer" });
      expect(runOf(s.id)?.checkFails).toBeUndefined();
    });
  });

  describe("your answers", () => {
    it("Mark it done: the step is done, read by you, its line is on the branch, and the card goes to Try it", async () => {
      const { id, worktree, specPath } = await asking();
      answer(id, "Mark it done");
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(runOf(id)).toMatchObject({ state: "done", readBy: "you", base: null, record: { state: "done" } });
      expect(runOf(id)?.checkFails).toBeUndefined();
      expect(stepIssue(id)).toMatchObject({ status: "no-change" });
      const spec = sh(worktree, "show", `HEAD:${specPath}`);
      expect(spec).toContain("## Steps run");
      expect(spec).toContain(MARKED_DONE_SAID);
      expect(notes(id, "check")).toContain(`You marked “${STEP_NAME}” done. No read-back ran.`);
      expect(hive.card(id).owed).toBeNull();
    });

    it("Run it after the landing: the keeper changes the flag line, and the card lands and waits in Ship, still owed", async () => {
      const { id, worktree, specPath } = await asking();
      const keepers = turnsOf("spec-writer").length;
      answer(id, "Run it after the landing");
      await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
      const keeper = turnsOf("spec-writer").at(-1)!;
      expect(keeper.request.message).toContain("change its flag line in the spec's `## The result` to `Runs after the landing.`");
      expect(stepIssue(id)).toMatchObject({ status: "kept" });
      const file = join(worktree, specPath);
      writeFileSync(file, readFileSync(file, "utf8").replace("Runs in Build.", "Runs after the landing.") +
        `\n## Amendments\n\n- 2026-12-16: “${STEP_NAME}” runs after the landing. The person answered Check's question.\n`);
      await keeper.end();
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(hive.card(id).result!.steps[0]).toMatchObject({ when: "after", owed: true });
      expect(runOf(id)).toMatchObject({ state: null, ran: null, found: [] });
      expect(runOf(id)?.checkFails).toBeUndefined();
      // Accept and Land on main ask nothing for a step that runs after the landing.
      await hive.accept(id);
      await hive.land(id, {});
      await waitFor(() => turnsOf("committer").length === 1);
      await turnsOf("committer")[0]!.end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).landed !== null);
      expect(hive.card(id)).toMatchObject({ lane: "ship" });
      expect(hive.card(id).owed).toMatchObject({ name: STEP_NAME, when: "after" });
    });

    it("Run it after the landing: a keeper that leaves the flag line as it was ends with Retry", async () => {
      const { id } = await asking();
      const keepers = turnsOf("spec-writer").length;
      answer(id, "Run it after the landing");
      await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
      await turnsOf("spec-writer").at(-1)!.end();
      await waitFor(() => db.chatFor(id, "check").at(-1)?.kind === "error");
      expect(db.chatFor(id, "check").at(-1)).toMatchObject({
        kind: "error", actions: ["retry"],
        message: `The spec keeper didn't change “${STEP_NAME}” to “Runs after the landing.”. Retry asks it again.`,
      });
      expect(hive.card(id).lane).toBe("check");
    });

    it("Run it again in Build: the developer is asked to run the step again, and the count starts over", async () => {
      const { id } = await asking();
      const developers = buildTurns().length;
      answer(id, "Run it again in Build");
      await waitFor(() => buildTurns().length === developers + 1);
      expect(hive.card(id).lane).toBe("build");
      expect(stepIssue(id)).toMatchObject({ status: "sent", answer: { choice: "change", words: null } });
      expect(runOf(id)).toMatchObject({ state: "failed" });
      expect(runOf(id)?.checkFails).toBeUndefined();
      const sent = buildTurns().at(-1)!.request.message;
      expect(sent).toContain("The person asks you to run this step again.");
      expect(sent).toContain("Run it, and report what you did and its link.");
      expect(sent).not.toContain("The person chose to change the code.");
      expect(notes(id, "build")).toContain(`You asked the developer to run “${STEP_NAME}” again.`);
    });

    it("your own words: the card goes to Build with them", async () => {
      const { id } = await asking();
      const developers = buildTurns().length;
      const words = "The export is in my Downloads folder. Use that one.";
      answer(id, words);
      await waitFor(() => buildTurns().length === developers + 1);
      expect(hive.card(id).lane).toBe("build");
      expect(stepIssue(id)).toMatchObject({ status: "sent", answer: { choice: "change", words } });
      expect(buildTurns().at(-1)!.request.message).toContain(`The person said: ${words}`);
    });

    it("Back to Spec: the card is in Spec with the step's problem, and Sign off waits for a new review", async () => {
      const { id } = await asking({ bugs: [labelBug] });
      const writers = turnsOf("spec-writer").length;
      answer(id, "Back to Spec");
      await waitFor(() => hive.card(id).lane === "spec" && turnsOf("spec-writer").length === writers + 1);
      expect(stepIssue(id)).toMatchObject({ status: "settled" });
      expect(hive.card(id).check?.held).toBeUndefined();
      expect(runOf(id)?.checkFails).toBeUndefined();
      const writer = turnsOf("spec-writer").at(-1)!;
      expect(writer.request.message).toContain(`“${STEP_NAME}” failed in Check twice. The reviewer found: ${NOT_THERE}`);
      expect(writer.request.message).toContain("It needs a new review and sign-off.");
      expect(buildTurns().filter((t) => t.request.message.includes(labelBug.problem))).toHaveLength(0);
      await writer.end();
      await waitFor(() => hive.card(id).state !== "working");
      await expect(hive.signoff(id)).rejects.toMatchObject({ status: 409, message: "Run the review first." });
    });
  });

  describe("the round's other bugs", () => {
    it("wait in Check with the question, and go to Build once with your answer", async () => {
      const { id } = await asking({ bugs: [labelBug] });
      expect(hive.card(id).check).toMatchObject({ round: 2, held: true, bugs: [labelBug] });
      expect(notes(id, "check")).toContain(`Round 2: “${STEP_NAME}” failed in Check a second time. Its question waits ` +
        "here. The round's 1 other bug goes to Build with your answer, unless you answer Back to Spec.");
      expect(db.chatFor(id, "check").some((c) => c.kind === "error")).toBe(false);
      expect(question(id)!.questions[0]!.question)
        .toContain("The round's 1 other bug goes to Build with your answer, unless you answer Back to Spec.");
      const developers = buildTurns().length;
      answer(id, "Run it again in Build");
      await waitFor(() => buildTurns().length === developers + 1);
      await new Promise((r) => setTimeout(r, 200));
      expect(buildTurns()).toHaveLength(developers + 1);
      const sent = buildTurns().at(-1)!.request.message;
      expect(sent).toContain("The bugs:");
      expect(sent).toContain(labelBug.problem);
      expect(sent).toContain("The person asks you to run this step again.");
      expect(sent.indexOf(labelBug.problem)).toBeLessThan(sent.indexOf("The person asks you to run this step again."));
      expect(hive.card(id).check).toMatchObject({ round: 2 });
      expect(hive.card(id).check?.held).toBeUndefined();
      // The next round counts on from round 2.
      const reviewer = await developerReports(buildTurns().at(-1)!, built(ran("Third time.")));
      await reviewer.end({ kind: "ok", report: review(okRead) });
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(hive.card(id).check?.round).toBe(3);
    });

    it("go to Build after a restart that cut off a Mark it done, with the step's line written first", async () => {
      const { id, worktree, specPath } = await asking({ bugs: [labelBug] });
      // The answer is stored, and the hive stopped before the line was written and the card moved.
      const q = question(id)!;
      const issue = stepIssue(id)!;
      const at = "2026-12-16T10:00:00.000Z";
      const line = recordLine({ at, step: STEP_NAME, link: LINK, said: MARKED_DONE_SAID });
      db.transaction(() => {
        db.answerIssue(issue.id, { choice: "keep", words: null }, "no-change");
        const key = Object.keys(db.getCard(id)!.stepRuns)[0]!;
        db.updateCard(id, {
          stepRuns: {
            [key]: {
              ...runOf(id)!, state: "done", readBy: "you", reason: null, base: null, at,
              record: { state: "owed", path: specPath, line, commit: null, reason: null },
            },
          },
        });
        db.setPendingAnswer(q.id, { answers: { [q.questions[0]!.question]: "Mark it done" } });
      });
      const developers = buildTurns().length;
      const restarted = newHive();
      try {
        restarted.recoverAfterRestart();
        await waitFor(() => buildTurns().length === developers + 1);
        expect(db.getCard(id)!.lane).toBe("build");
        expect(runOf(id)?.record?.state).toBe("done");
        expect(sh(worktree, "show", `HEAD:${specPath}`)).toContain(line);
        const sent = buildTurns().at(-1)!.request.message;
        expect(sent).toContain(labelBug.problem);
        expect(sent).toContain("You marked it done. Don't run it.");
      } finally {
        restarted.close();
      }
    });

    // docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md
    it("sends the spec keeper your other answers after a restart that cut off the step's line", async () => {
      const { id, worktree, specPath } = await asking({ bugs: [] });
      const at = "2026-12-16T10:00:00.000Z";
      const line = recordLine({ at, step: STEP_NAME, link: LINK, said: MARKED_DONE_SAID });
      const kept = db.addIssue(id, { foundIn: "build", where: "Outcome", problem: "The list has no order.", guess: "By name." });
      db.answerIssue(kept, { choice: "keep", words: null }, "kept");
      db.answerIssue(stepIssue(id)!.id, { choice: "keep", words: null }, "no-change");
      const key = Object.keys(db.getCard(id)!.stepRuns)[0]!;
      db.updateCard(id, {
        judging: { kind: "answers", issueIds: [kept] },
        stepRuns: {
          [key]: {
            ...runOf(id)!, state: "done", readBy: "you", reason: null, base: null, at,
            record: { state: "owed", path: specPath, line, commit: null, reason: null },
          },
        },
      });
      const q = question(id)!;
      db.setPendingAnswer(q.id, { answers: { [q.questions[0]!.question]: "Mark it done" } });
      const turns = runner.turns.length;
      const restarted = newHive();
      try {
        restarted.recoverAfterRestart();
        await waitFor(() => runner.turns.length === turns + 1);
        expect(sh(worktree, "show", `HEAD:${specPath}`)).toContain(line);
        expect(runner.last.request.message).toContain("The list has no order.");
        expect(runner.last.request.message).toContain("chose to keep it as built");
        expect(db.getCard(id)!.lane).toBe("check");
      } finally {
        restarted.close();
      }
    });
  });
});
