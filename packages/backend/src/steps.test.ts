// Steps outside the repo (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md), driven through a fake
// runner on a throwaway repo with a bare origin: your yes, the step runner, the verifier, and a landing with a step owed.
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LAND_UNTESTED_QUESTION, laneActions, stillWaits, type PendingItem } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { forYouActions } from "./board/forYou";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Effort, Role } from "./sessions/types";
import { STEP_SCHEMA, VERIFY_SCHEMA } from "./spec/reports";
import {
  addOrigin, FakeProbe, FakeRunner, FakeTranscripts, keeperReport, makeRepo, makeSpecFormat, RESULT_NONE, waitFor,
  withResult, type FakeTurn, type TempRepo, waitsOnYou} from "./testing";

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
// The spec's line ends with a full stop; the step's name doesn't carry it.
const STEP_LINE = "Publish the draft to the review page.";
const STEP_NAME = STEP_LINE.replace(/\.$/, "");
const YES_SECTION = [
  "## The result", "",
  "- **What:** The review page, round three.",
  `- **Goes to:** Artifact · ${LINK}`,
  "- **Steps outside the repo:**",
  `  1. ${STEP_LINE}`,
  "     - Waits for your yes.",
  "     - Read back: the page's version is new.", "",
].join("\n");
const BUILD_SECTION = YES_SECTION.replace("Waits for your yes.", "Runs in Build.");
const message = { status: "done", blockedReason: null, subject: "Review page round three", body: "" };
const reviewerOk = {
  status: "done", blockedReason: null, summary: "Fine.", bugs: [], smallBugs: [], issues: [], readBack: [],
};
const issue = { where: "Design, Storage", problem: "The spec names a table that doesn't exist.", guess: "prefs.json" };
const sh = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();

// Windows: a landed card's lines go onto main one after another, 7-9 s each there
// (docs/changelog/2026-12-13-longer-test-waits-on-windows.md).
describe("steps outside the repo", { timeout: process.platform === "win32" ? 120_000 : 60_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let bare: string;
  let stepEffort: Effort | undefined;
  const role = (name: string): Role =>
    ({ ...(name === "step-runner" && stepEffort ? { effort: stepEffort } : {}), name, model: "opus", kind: ["spec-reviewer", "committer", "verifier"].includes(name) ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = () => new Hive({
    db, hub: new EventHub(), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
    today: () => "2026-12-09", ports: fakePorts(), apps: fakeApps(), transcripts: new FakeTranscripts(),
  });

  beforeEach(() => {
    stepEffort = undefined;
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
  const stepTurns = () => runner.turns.filter((t) => t.request.outputFormat === STEP_SCHEMA);
  const buildTurns = () => turnsOf("developer").filter((t) => t.request.outputFormat !== STEP_SCHEMA);
  const owedOf = (id: string) => hive.card(id).owed;
  const runOf = (id: string) => Object.values(db.getCard(id)!.stepRuns)[0];
  const notes = (id: string, lane: "build" | "tryit" | "ship" | "check") =>
    db.chatFor(id, lane).flatMap((c) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));

  /** A card whose spec is signed off with `section` and whose writer ended: the review passed. */
  async function signedOff(section: string | null = YES_SECTION) {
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
    const specFile = join(worktree, hive.card(card.id).spec!.path);
    const text = "# Review page\n\n## Outcome\n\n**What you get:**\n\n- The page.\n";
    writeFileSync(specFile, section === null ? text : withResult(text, section));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    return { id: card.id, worktree, specFile, projectId: project.id };
  }

  /** The developer's report with one step reported: prepared at drafts/page.html, or ran. */
  const built = (over: Record<string, unknown> = {}, step: object | null = { step: 1, prepared: "drafts/page.html", ran: null, link: null }) => ({
    status: "done", blockedReason: null, summary: "Drafted.", departures: [], issues: [], decisions: [],
    steps: step ? [step] : [], ...over,
  });

  /** The card in Check, its first reviewer running; the developer wrote drafts/page.html. */
  async function inCheck(section: string | null = YES_SECTION, report: object = built()) {
    const s = await signedOff(section);
    await hive.signoff(s.id);
    await runner.last.end({ kind: "ok", report: plan });
    await waitFor(() => buildTurns().length === 1);
    const developer = buildTurns()[0]!;
    developer.handlers.onSessionCreated();
    mkdirSync(join(s.worktree, "drafts"), { recursive: true });
    writeFileSync(join(s.worktree, "drafts", "page.html"), "<h1>Round three</h1>\n");
    await developer.end({ kind: "ok", report });
    await waitFor(() => turnsOf("reviewer").length === 1);
    return { ...s, developer, reviewer: turnsOf("reviewer")[0]! };
  }

  async function inTryIt(section: string | null = YES_SECTION, report: object = built()) {
    const s = await inCheck(section, report);
    await s.reviewer.end({ kind: "ok", report: reviewerOk });
    await waitFor(() => hive.card(s.id).lane === "tryit");
    return s;
  }

  /** Run the step; the step runner reports `ran`, the verifier `found`. */
  async function runStep(id: string, found = true) {
    const before = stepTurns().length;
    await hive.runStep(id);
    await waitFor(() => stepTurns().length === before + 1);
    const step = stepTurns().at(-1)!;
    const verifiers = turnsOf("verifier").length;
    await step.end({ kind: "ok", report: { status: "done", blockedReason: null, step: "Publish", ran: "Published.", link: LINK } });
    await waitFor(() => turnsOf("verifier").length === verifiers + 1);
    const verifier = turnsOf("verifier").at(-1)!;
    await verifier.end({ kind: "ok", report: { status: "done", blockedReason: null, found, lines: ["Version 3 is up."], link: LINK } });
    // A found run's line goes into the repo in a hand-off: wait for it, as a press would.
    await waitFor(() => runOf(id)?.record?.state !== "owed" && hive.card(id).state !== "working");
    return { step, verifier };
  }

  async function landOwed(id: string) {
    await hive.accept(id);
    await hive.land(id, { owed: true });
    await waitFor(() => turnsOf("committer").length === 1);
    await turnsOf("committer")[0]!.end({ kind: "ok", report: message });
    await waitFor(() => hive.card(id).landed !== null);
  }

  it("reaches Try it with the step owed, its prepared path stored, and no step turn", async () => {
    const { id } = await inTryIt();
    expect(owedOf(id)).toEqual({ name: STEP_NAME, when: "yes", state: null });
    expect(runOf(id)).toMatchObject({ prepared: "drafts/page.html", state: null });
    expect(hive.card(id).result?.outputs.map((o) => o.path)).toEqual(["drafts/page.html"]);
    expect(stepTurns()).toHaveLength(0);
    expect(turnsOf("verifier")).toHaveLength(0);
  });

  // docs/changelog/2026-12-31-effort-per-role.md
  it("runs the step at the step runner's own effort", async () => {
    const { id } = await inTryIt();
    stepEffort = "medium";
    await runStep(id);
    expect(stepTurns()[0]!.request).toMatchObject({ effort: "medium", role: { name: "developer" } });
    expect(buildTurns()[0]!.request).not.toHaveProperty("effort");
  });

  it("runs the step in the developer's session with the step-runner rider, reads it back, and lands to Done with the link", async () => {
    const { id } = await inTryIt();
    const developer = buildTurns()[0]!;
    await runStep(id);
    const step = stepTurns()[0]!;
    expect(step.request.sessionId).toBe(developer.request.sessionId);
    expect(step.request.message).toContain("Be the step-runner.");
    expect(step.request.message).toContain(`The step: ${STEP_NAME}`);
    expect(step.request.outputFormat).toBe(STEP_SCHEMA);
    expect(turnsOf("verifier")[0]!.request.outputFormat).toBe(VERIFY_SCHEMA);
    expect(runOf(id)).toMatchObject({ state: "done", readBy: "verifier", link: LINK, found: ["Version 3 is up."] });
    expect(owedOf(id)).toBeNull();
    await hive.accept(id);
    await hive.land(id, {});
    await waitFor(() => turnsOf("committer").length === 1);
    await turnsOf("committer")[0]!.end({ kind: "ok", report: message });
    await waitFor(() => hive.card(id).lane === "done");
    expect(hive.card(id).result?.steps[0]?.run?.link).toBe(LINK);
  });

  it("refuses Land on main without owed while a yes step is owed", async () => {
    const { id } = await inTryIt();
    await hive.accept(id);
    await expect(hive.land(id, {})).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/still owed/) });
    expect(hive.card(id).lane).toBe("ship");
    expect(turnsOf("committer")).toHaveLength(0);
  });

  // docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md: the owed step's question comes first.
  it("asks the owed step's question before the untested one, and lands with both yeses", async () => {
    const { id } = await inTryIt();
    await hive.accept(id);
    db.updateCard(id, { setup: null });
    await expect(hive.land(id, {})).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/still owed/) });
    await expect(hive.land(id, { untested: true })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/still owed/) });
    await expect(hive.land(id, { owed: true })).rejects.toMatchObject({ status: 409, message: LAND_UNTESTED_QUESTION });
    expect(turnsOf("committer")).toHaveLength(0);
    await hive.land(id, { owed: true, untested: true });
    await waitFor(() => turnsOf("committer").length === 1);
    await turnsOf("committer")[0]!.end({ kind: "ok", report: message });
    await waitFor(() => hive.card(id).landed !== null);
    expect(hive.card(id)).toMatchObject({ lane: "ship", onMain: true });
  });

  // docs/changelog/2026-12-10-upstream-through-013e445.md, Accept & land on main
  it("refuses Accept & land on main without owed while a yes step is owed, and the card stays in Try it", async () => {
    const { id } = await inTryIt();
    await expect(hive.accept(id, { land: true })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/still owed/) });
    expect(hive.card(id)).toMatchObject({ lane: "tryit", state: "needs-you" });
    expect(turnsOf("committer")).toHaveLength(0);
  });

  it("accepts and lands in one press with owed, and the card stays in Ship, still owed", async () => {
    const { id } = await inTryIt();
    await hive.accept(id, { land: true, owed: true });
    expect(hive.card(id)).toMatchObject({ lane: "ship", state: "working" });
    await waitFor(() => turnsOf("committer").length === 1);
    await turnsOf("committer")[0]!.end({ kind: "ok", report: message });
    await waitFor(() => hive.card(id).landed !== null);
    expect(hive.card(id)).toMatchObject({ lane: "ship", onMain: true });
    expect(hive.forYou().items.find((i) => i.card.id === id)?.kind).toBe("still-owed");
  });

  it("lands with owed: the card stays in Ship, the worktree is detached at the commit, the branch is gone, and Home lists it", async () => {
    const { id, worktree } = await inTryIt();
    await landOwed(id);
    const card = hive.card(id);
    expect(card).toMatchObject({ lane: "ship", branch: null, onMain: true });
    expect(existsSync(worktree)).toBe(true);
    expect(sh(worktree, "rev-parse", "--abbrev-ref", "HEAD")).toBe("HEAD");
    expect(sh(worktree, "rev-parse", "HEAD")).toBe(card.landed!.commit);
    expect(repo.git("branch", "--list", "hive/*").trim()).toBe("");
    const entry = hive.forYou().items.find((i) => i.card.id === id)!;
    expect(entry.kind).toBe("still-owed");
    expect(entry.text).toContain("Still owed");
    expect(entry.actions.map((a) => a.id)).toEqual(["run-step", "mark-done", "pause"]);
  });

  it("goes to Done when Run the step, read back found, runs after the landing, and removes the worktree", async () => {
    const { id, worktree } = await inTryIt();
    await landOwed(id);
    await runStep(id);
    await waitFor(() => hive.card(id).lane === "done");
    expect(existsSync(worktree)).toBe(false);
    expect(hive.card(id).result?.steps[0]?.run?.state).toBe("done");
  });

  it("goes to Done when Mark it done runs after the landing, with no turn", async () => {
    const { id, worktree } = await inTryIt();
    await landOwed(id);
    await hive.markDone(id);
    expect(hive.card(id).lane).toBe("done");
    expect(existsSync(worktree)).toBe(false);
    expect(stepTurns()).toHaveLength(0);
    expect(turnsOf("verifier")).toHaveLength(0);
    expect(hive.card(id).result?.steps[0]?.run).toMatchObject({ state: "done", readBy: "you" });
  });

  it("counts a landed card in Ship as on main: its idea is ready, it has no chain, it is no wait option, and Delete keeps the idea", async () => {
    const { id, projectId, worktree } = await inTryIt();
    const idea = hive.createCard(projectId, "Next phase", "After the page.", null, undefined, [id]);
    expect(hive.card(idea.id).waitsFor.map(stillWaits)).toEqual([true]);
    expect(hive.card(id).waitedBy.map((e) => e.id)).toEqual([idea.id]);
    expect(hive.waitOptions(projectId).options.map((o) => o.id)).toContain(id);
    await landOwed(id);
    expect(hive.card(id).lane).toBe("ship");
    expect(hive.card(idea.id).waitsFor.map(stillWaits)).toEqual([false]);
    expect(hive.card(id).waitedBy).toEqual([]);
    expect(hive.waitOptions(projectId).options.map((o) => o.id)).not.toContain(id);
    await hive.deleteCard(id);
    expect(db.getCard(id)).toBeUndefined();
    expect(db.getCard(idea.id)).toBeDefined();
    expect(existsSync(worktree)).toBe(false);
  });

  it("takes a spec with no steps from Try it through Ship to Done, with no owed step and no confirm", async () => {
    const { id } = await inTryIt(RESULT_NONE, built({}, null));
    expect(owedOf(id)).toBeNull();
    expect(hive.forYou().items.find((i) => i.card.id === id)!.kind).toBe("try-it");
    await hive.accept(id);
    await hive.land(id, {});
    await waitFor(() => turnsOf("committer").length === 1);
    await turnsOf("committer")[0]!.end({ kind: "ok", report: message });
    await waitFor(() => hive.card(id).lane === "done");
    expect(stepTurns()).toHaveLength(0);
  });

  describe("no step turn starts without a press", () => {
    it("starts none in a Build visit, a developer Retry, a restart, a limit lifting or Resume", async () => {
      const { id, worktree } = await inTryIt();
      expect(stepTurns()).toHaveLength(0);

      // A restart with nothing running.
      const restarted = newHive();
      restarted.recoverAfterRestart();
      restarted.retryAll();
      restarted.close();
      expect(stepTurns()).toHaveLength(0);

      // Pause and Resume in Try it.
      await hive.pause(id);
      await hive.resume(id);
      expect(stepTurns()).toHaveLength(0);

      // A Build visit: a failed Send back's Back to Build, then the developer's report again.
      await hive.feedback(id, { text: "The draft's title is wrong." });
      await runner.last.end({ kind: "ok" });
      await waitFor(() => waitsOnYou(hive.card(id)));
      await hive.backToBuild(id);
      await waitFor(() => buildTurns().length === 2);
      expect(buildTurns()[1]!.request.message).toContain("Prepare it on the branch, report where, and don't run it.");
      expect(stepTurns()).toHaveLength(0);
      writeFileSync(join(worktree, "drafts", "page.html"), "<h1>Round three, fixed</h1>\n");
      await buildTurns()[1]!.end({ kind: "ok", report: built() });
      await waitFor(() => turnsOf("reviewer").length === 2);
      expect(stepTurns()).toHaveLength(0);

      // The second Build visit ends, and the card is back in Try it with no step turn started.
      await turnsOf("reviewer")[1]!.end({ kind: "ok", report: reviewerOk });
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(stepTurns()).toHaveLength(0);
      expect(runOf(id)?.state ?? null).toBeNull();
    });

    it("resumes a step turn cut off by a restart once, with STEP_SCHEMA", async () => {
      const { id } = await inTryIt();
      const developer = buildTurns()[0]!;
      await hive.runStep(id);
      await waitFor(() => stepTurns().length === 1);
      const restarted = newHive();
      restarted.recoverAfterRestart();
      await waitFor(() => stepTurns().length === 2);
      const resumed = stepTurns()[1]!;
      expect(resumed.request.sessionId).toBe(developer.request.sessionId);
      expect(resumed.request.outputFormat).toBe(STEP_SCHEMA);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(stepTurns()).toHaveLength(2);
      restarted.close();
    });
  });

  describe("the section in the spec", () => {
    it("refuses sign-off with 409 and the parser's reason on a missing section", async () => {
      const { id } = await signedOff(null);
      await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } }).catch(() => undefined);
      await expect(hive.signoff(id)).rejects.toMatchObject({ status: 409, message: "The spec has no `## The result` section." });
      expect(hive.card(id).lane).toBe("spec");
    });

    /** Check with the build's own spec issue open: the keeper's batch turn is running. */
    async function judging() {
      const s = await inCheck(YES_SECTION, built({ issues: [issue] }));
      const keepers = turnsOf("spec-writer").length;
      await s.reviewer.end({ kind: "ok", report: reviewerOk });
      await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
      return { ...s, keeper: turnsOf("spec-writer").at(-1)! };
    }

    it("doesn't commit a keeper turn that breaks the section: it fails with Retry", async () => {
      const { id, specFile, keeper } = await judging();
      const head = repo.git("rev-parse", "HEAD");
      writeFileSync(specFile, "# Review page\n\nThe section is gone.\n");
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "spec-wrong" })) });
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(db.chatFor(id, "check").at(-1)).toMatchObject({
        kind: "error",
        message: "The spec's `## The result` doesn't read: The spec has no `## The result` section.",
        actions: expect.arrayContaining(["retry"]),
      });
      expect(hive.card(id).lane).toBe("check");
      expect(hive.card(id).result?.steps).toHaveLength(1);
      expect(repo.git("rev-parse", "HEAD")).toBe(head);
    });

    it("raises a question when a keeper change drops a yes, with Keep the yes first, and the card keeps the yes", async () => {
      const { id, specFile, keeper } = await judging();
      writeFileSync(specFile, readFileSync(specFile, "utf8").replace("Waits for your yes.", "Runs in Build."));
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "spec-wrong" })) });
      await waitFor(() => waitsOnYou(hive.card(id)) && hive.card(id).pending !== null);
      const q = hive.card(id).pending as Extract<PendingItem, { kind: "question" }>;
      expect(q.questions[0]!.question).toContain(`The spec keeper changed “${STEP_NAME}”`);
      expect(q.questions[0]!.options[0]!.label).toBe("Keep the yes (Recommended)");
      expect(q.questions[0]!.options[1]!.description).toBe("The developer runs the step in Build, before the landing, with no press of yours.");
      expect(hive.card(id).result?.steps[0]?.when).toBe("yes");
      expect(hive.card(id).lane).toBe("check");
    });
  });

  // docs/changelog/2026-12-23-new-build-steps-ask-you.md
  describe("a keeper change that puts a step in Build", () => {
    /** Check with the build's own spec issue open, the spec then changed by the keeper's batch turn. */
    async function keeperChanges(section: string, to: (spec: string) => string) {
      const s = await inCheck(section, built({ issues: [issue] }));
      const keepers = turnsOf("spec-writer").length;
      await s.reviewer.end({ kind: "ok", report: reviewerOk });
      await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
      const keeper = turnsOf("spec-writer").at(-1)!;
      writeFileSync(s.specFile, to(readFileSync(s.specFile, "utf8")));
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "spec-wrong" })) });
      await waitFor(() => waitsOnYou(hive.card(s.id)) && hive.card(s.id).pending !== null);
      return { ...s, q: hive.card(s.id).pending as Extract<PendingItem, { kind: "question" }> };
    }

    it("asks before a step that ran after the landing runs in Build, and the keeper puts it back", async () => {
      const after = YES_SECTION.replace("Waits for your yes.", "Runs after the landing.");
      const { id, specFile, q } = await keeperChanges(after, (spec) => spec.replace("Runs after the landing.", "Runs in Build."));
      expect(q.questions[0]!.question).toContain(`The spec keeper changed “${STEP_NAME}” to run in Build`);
      expect(q.questions[0]!.options.map((o) => o.label)).toEqual(["Keep it after the landing (Recommended)", "Let it run in Build"]);
      expect(hive.card(id).result?.steps[0]?.when).toBe("after");

      const turns = turnsOf("spec-writer").length;
      hive.answer(q.id, { answers: { [q.questions[0]!.question]: "Keep it after the landing (Recommended)" } });
      await waitFor(() => turnsOf("spec-writer").length === turns + 1);
      const answers = turnsOf("spec-writer").at(-1)!;
      expect(answers.request.message).toContain("put the flag line `Runs after the landing.` back");
      writeFileSync(specFile, readFileSync(specFile, "utf8").replace("Runs in Build.", "Runs after the landing."));
      await answers.end();
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(hive.card(id).result?.steps[0]?.when).toBe("after");
    });

    it("asks about a new Build step, and Let it run in Build sends the card to Build for it", async () => {
      const extra = "  2. Tag the release.\n     - Runs in Build.\n     - Read back: the tag is on origin.\n";
      const { id, q } = await keeperChanges(YES_SECTION, (spec) =>
        spec.replace("     - Read back: the page's version is new.\n", (line) => line + extra));
      expect(q.questions[0]!.question).toContain("added “Tag the release”, a step outside the repo that runs in Build without your yes");
      expect(q.questions[0]!.options[0]!.label).toBe("Wait for my yes (Recommended)");
      expect(hive.card(id).result?.steps).toHaveLength(1);
      hive.answer(q.id, { answers: { [q.questions[0]!.question]: "Let it run in Build" } });
      await waitFor(() => buildTurns().length === 2);
      expect(hive.card(id)).toMatchObject({ lane: "build" });
      expect(hive.card(id).result?.steps).toHaveLength(2);
      expect(buildTurns()[1]!.request.message).toContain("Do what the list of steps says for it.");
      expect(buildTurns()[1]!.request.message).toContain("Run it, and report what you did and its link.");
      expect(buildTurns()[1]!.request.message).not.toContain("Don't run “Tag the release”");
    });

    it("asks again when the spec changed after the question, since your yes was to other words", async () => {
      const { id, specFile, q } = await keeperChanges(YES_SECTION, (spec) => spec.replace("Waits for your yes.", "Runs after the landing."));
      expect(q.questions[0]!.options[1]!.description).toContain("It runs after the landing");
      writeFileSync(specFile, readFileSync(specFile, "utf8").replace("Runs after the landing.", "Runs in Build."));
      hive.answer(q.id, { answers: { [q.questions[0]!.question]: "Drop the yes" } });
      await waitFor(() => hive.card(id).pending !== null && hive.card(id).pending!.id !== q.id);
      const again = hive.card(id).pending as Extract<PendingItem, { kind: "question" }>;
      expect(again.questions[0]!.options[1]!.description).toContain("The developer runs the step in Build");
      expect(hive.card(id).result?.steps[0]?.when).toBe("yes");
      expect(buildTurns()).toHaveLength(1);
    });

    it("lets only the step you said yes to through, and tells the developer to leave the other", async () => {
      const extra = "  2. Tag the release.\n     - Runs in Build.\n     - Read back: the tag is on origin.\n" +
        "  3. Mail the list.\n     - Runs in Build.\n     - Read back: the mail is in Sent.\n";
      const { id, q } = await keeperChanges(YES_SECTION, (spec) =>
        spec.replace("     - Read back: the page's version is new.\n", (line) => line + extra));
      expect(q.questions).toHaveLength(2);
      const keepers = turnsOf("spec-writer").length;
      hive.answer(q.id, { answers: {
        [q.questions[0]!.question]: "Let it run in Build", [q.questions[1]!.question]: "Wait for my yes (Recommended)",
      } });
      await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
      expect(hive.card(id).result?.steps.map((s) => s.name)).toEqual([STEP_NAME, "Tag the release"]);
      // The keeper doesn't do as asked: the step is asked about again, and never let through.
      await turnsOf("spec-writer").at(-1)!.end();
      await waitFor(() => waitsOnYou(hive.card(id)) && hive.card(id).pending !== null);
      const again = hive.card(id).pending as Extract<PendingItem, { kind: "question" }>;
      expect(again.questions[0]!.question).toContain("“Mail the list”");
      expect(hive.card(id).result?.steps).toHaveLength(2);
      expect(hive.card(id).lane).toBe("check");
    });
  });

  it("makes a done yes step lose its run when its prepared file changes in a later Build visit", async () => {
    const { id, worktree } = await inTryIt();
    await runStep(id);
    expect(runOf(id)).toMatchObject({ state: "done" });
    // A failed Send back's Back to Build starts another Build visit.
    await hive.feedback(id, { text: "The draft needs a new title." });
    await runner.last.end({ kind: "ok" });
    await waitFor(() => waitsOnYou(hive.card(id)));
    await hive.backToBuild(id);
    await waitFor(() => buildTurns().length === 2);
    writeFileSync(join(worktree, "drafts", "page.html"), "<h1>Round three, new title</h1>\n");
    await buildTurns()[1]!.end({ kind: "ok", report: built() });
    await waitFor(() => turnsOf("reviewer").length === 2);
    expect(runOf(id)).toMatchObject({ state: null, ran: null, link: null, readBy: null });
    expect(notes(id, "build")).toContain(`The draft changed since “${STEP_NAME}” ran. It waits for your yes again.`);
    await turnsOf("reviewer")[1]!.end({ kind: "ok", report: reviewerOk });
    await waitFor(() => hive.card(id).lane === "tryit");
    expect(owedOf(id)).toMatchObject({ when: "yes", state: null });
  });

  it("gives Home's your-yes entry a Run the step confirm that names the step and where it goes, and the card page none", async () => {
    const { id } = await inTryIt();
    const entry = hive.forYou().items.find((i) => i.card.id === id)!;
    expect(entry.kind).toBe("your-yes");
    const run = entry.actions.find((a) => a.id === "run-step")!;
    expect(run.confirm).toBe(`Run “${STEP_NAME}”? It goes to Artifact · claude.ai/artifact/Qm3x7Rk2vB, and nothing undoes it.`);
    const input = { lane: "tryit" as const, turnRunning: false, pending: false, lastChat: null, spec: null, landing: false,
      shipPlan: null, hasFeedback: false, step: { name: STEP_NAME, when: "yes" as const, state: null, landed: false } };
    expect(laneActions(input).find((a) => a.id === "run-step")?.confirm ?? null).toBeNull();
    expect(forYouActions("your-yes", input, "its place").find((a) => a.id === "run-step")?.confirm).toContain("nothing undoes it");
  });

  it("starts no verifier turn without a step turn that reported", async () => {
    const { id } = await inTryIt();
    await hive.runStep(id);
    await waitFor(() => stepTurns().length === 1);
    expect(turnsOf("verifier")).toHaveLength(0);
    expect(runOf(id)).toMatchObject({ state: "running" });
    await stepTurns()[0]!.end({ kind: "ok", report: { status: "blocked", blockedReason: "No access.", step: "", ran: "", link: null } });
    await waitFor(() => runOf(id)?.state === "failed");
    expect(turnsOf("verifier")).toHaveLength(0);
    expect(db.chatFor(id, "tryit").at(-1)).toMatchObject({ kind: "error", actions: ["back-to-build"] });
  });

  // Check round 1's small bug: Back to Try it mustn't move the card under a step's turn in Ship.
  it("refuses Back to Try it and Land on main in Ship while the step's turn runs", async () => {
    const { id } = await inTryIt();
    await hive.accept(id);
    expect(hive.card(id).lane).toBe("ship");
    await hive.runStep(id);
    await waitFor(() => stepTurns().length === 1);
    await expect(hive.backToTryIt(id)).rejects.toThrow("Wait for the running turn to finish.");
    await expect(hive.land(id, { owed: true })).rejects.toThrow("Wait for the running turn to finish.");
    expect(hive.card(id).lane).toBe("ship");
  });

  // Check round 1's small bug: a run left running or reading with no turn behind it after a restart.
  it("fails a running run with no turn at a restart, and starts a new verifier for a reading one", async () => {
    const { id } = await inTryIt();
    const key = hive.card(id).result!.steps[0]!.key;
    const stale = (state: "running" | "reading") =>
      db.updateCard(id, { stepRuns: { [key]: { ...runOf(id)!, state, ran: state === "reading" ? "Published." : null } } });
    stale("running");
    const first = newHive();
    first.recoverAfterRestart();
    await waitFor(() => runOf(id)?.state === "failed");
    expect(runOf(id)).toMatchObject({ ran: null, reason: "it was cut off when the hive stopped." });
    expect(db.chatFor(id, "tryit").at(-1)).toMatchObject({ kind: "error", actions: ["back-to-build"] });
    expect(stepTurns()).toHaveLength(0);
    first.close();
    stale("reading");
    const second = newHive();
    second.recoverAfterRestart();
    await waitFor(() => turnsOf("verifier").length === 1);
    expect(stepTurns()).toHaveLength(0);
    second.close();
  });

  // The spec keeper's fix (2026-12-09): the page tells "Didn't run" from "Read-back failed" by the run's `ran`.
  it("starts a new run with no earlier words, so a step stopped after a failed read-back has no ran", async () => {
    const { id } = await inTryIt();
    await runStep(id, false);
    expect(runOf(id)).toMatchObject({ state: "failed", ran: "Published.", found: ["Version 3 is up."] });
    await hive.runStep(id);
    await waitFor(() => stepTurns().length === 2);
    expect(runOf(id)).toMatchObject({ state: "running", ran: null, link: null, found: [], readBy: null });
    await hive.stop(id);
    await waitFor(() => runOf(id)?.state === "failed");
    expect(runOf(id)).toMatchObject({ ran: null, reason: "it was stopped." });
  });

  // docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, Not asides: Mark it done's note follows your
  // press, so it still ends the stop.
  it("reads Stopped after a failed read-back, and no longer once Mark it done adds its note", async () => {
    const { id } = await inTryIt();
    await runStep(id, false);
    expect(hive.card(id).chat.at(-1)).toMatchObject({ kind: "error", message: expect.stringMatching(/^The read-back failed: /) });
    expect(hive.card(id).state).toBe("stopped");
    const failedAt = hive.card(id).chat.length - 1;
    await hive.markDone(id);
    const after = hive.card(id).chat.slice(failedAt + 1);
    const marked = after.find((i) => i.kind === "message" && i.text === `You marked “${STEP_NAME}” done. No read-back ran.`);
    expect(marked).toMatchObject({ from: "hive" });
    expect(marked).not.toHaveProperty("aside");
    expect(hive.card(id).state).not.toBe("stopped");
    expect(hive.board().cards.find((c) => c.id === id)!.state).not.toBe("stopped");
  });

  // docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md: the line each done step records in the repo.
  describe("the line a done step records in the repo", () => {
    const RECORDED_IN = "docs/changelog/x.md";
    const RECORDED = `${YES_SECTION}- **Recorded in:** ${RECORDED_IN}\n`;
    const AFTER = YES_SECTION.replace("Waits for your yes.", "Runs after the landing.");
    const twoSteps = (when: string) => [
      "## The result", "",
      "- **What:** The site.",
      "- **Goes to:** The site.",
      "- **Steps outside the repo:**",
      "  1. Deploy the site.",
      `     - ${when}`,
      "     - Read back: the site shows the new version.",
      "  2. Post the link.",
      `     - ${when}`,
      "     - Read back: the post is there.", "",
    ].join("\n");
    const bothPrepared = built({}, null);
    bothPrepared.steps = [
      { step: 1, prepared: "drafts/page.html", ran: null, link: null },
      { step: 2, prepared: null, ran: null, link: null },
    ];
    const WAIT = { status: 409, message: "Wait for the running turn to finish." };
    const LINE = `- 2026-12-12 09:30 UTC · ${STEP_NAME} · ${LINK} · Verifier: Version 3 is up.`;
    const esc = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    /** The line the hive writes, at any minute. */
    const lineOf = (said: string, link = LINK, step = STEP_NAME) =>
      new RegExp(`^- \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC · ${esc(step)} · ${esc(link)} · ${esc(said)}$`, "m");
    const commits = (cwd: string, rev = "HEAD") => Number(sh(cwd, "rev-list", "--count", rev));
    const specOf = (id: string) => db.getCard(id)!.specPath!;
    const runFor = (id: string, key: string) => db.getCard(id)!.stepRuns[key];
    const hiveWith = (g: typeof git) => new Hive({
      db, hub: new EventHub(), git: g, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-09", ports: fakePorts(), apps: fakeApps(), transcripts: new FakeTranscripts(),
    });

    /** Run the step, without waiting for its line: the step runner reports, and the verifier reports found. */
    async function runAndFind(id: string) {
      const before = stepTurns().length;
      await hive.runStep(id);
      await waitFor(() => stepTurns().length === before + 1);
      const verifiers = turnsOf("verifier").length;
      await stepTurns().at(-1)!.end({ kind: "ok", report: { status: "done", blockedReason: null, step: "", ran: "Done.", link: LINK } });
      await waitFor(() => turnsOf("verifier").length === verifiers + 1);
      await turnsOf("verifier").at(-1)!.end({
        kind: "ok", report: { status: "done", blockedReason: null, found: true, lines: ["Version 3 is up."], link: LINK },
      });
    }

    async function landIt(id: string) {
      await hive.accept(id);
      await hive.land(id, {});
      await waitFor(() => turnsOf("committer").length === 1);
      await turnsOf("committer")[0]!.end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).lane === "done");
    }

    it("commits a found yes step's line to the Recorded in file on the branch, and lands it in the card's one commit", async () => {
      const { id, worktree } = await inTryIt(RECORDED);
      expect(hive.card(id).result).toBeTruthy();
      const before = commits(worktree);
      await runStep(id);
      expect(commits(worktree)).toBe(before + 1);
      expect(sh(worktree, "log", "-1", "--format=%s")).toBe(`Record the step “${STEP_NAME}”`);
      expect(sh(worktree, "show", "--name-only", "--format=", "HEAD")).toBe(RECORDED_IN);
      const file = readFileSync(join(worktree, RECORDED_IN), "utf8");
      expect(file).toMatch(/^## Steps run$/m);
      expect(file).toMatch(lineOf("Verifier: Version 3 is up."));
      expect(runOf(id)!.record).toMatchObject({ state: "done", path: RECORDED_IN, commit: sh(worktree, "rev-parse", "HEAD") });
      expect(notes(id, "tryit")).toContain(`Recorded “${STEP_NAME}” in ${RECORDED_IN}.`);

      const onMain = commits(bare, "main");
      await landIt(id);
      expect(commits(bare, "main")).toBe(onMain + 1);
      expect(sh(bare, "show", "--name-only", "--format=", "main").split("\n")).toContain(RECORDED_IN);
      expect(sh(bare, "show", `main:${RECORDED_IN}`)).toMatch(lineOf("Verifier: Version 3 is up."));
    });

    it("records in the spec, under ## Steps run at its end, when the result names no file", async () => {
      const { id, worktree } = await inTryIt();
      await runStep(id);
      const lines = sh(worktree, "show", `HEAD:${specOf(id)}`).split("\n");
      expect(lines.slice(-3, -1)).toEqual(["## Steps run", ""]);
      expect(lines.at(-1)).toMatch(lineOf("Verifier: Version 3 is up."));
      expect(sh(worktree, "status", "--porcelain", "--", specOf(id))).toBe("");
    });

    it("commits Mark it done's line on the branch", async () => {
      const { id, worktree } = await inTryIt();
      const before = commits(worktree);
      await hive.markDone(id);
      expect(commits(worktree)).toBe(before + 1);
      expect(sh(worktree, "show", `HEAD:${specOf(id)}`).split("\n").at(-1))
        .toMatch(lineOf("Marked done by you. No read-back ran.", "no link"));
      expect(runOf(id)).toMatchObject({ state: "done", readBy: "you", record: { state: "done" } });
    });

    it("pushes one more commit to main for each step after the landing, with the card's trailers, each line after the last", async () => {
      const { id } = await inTryIt(twoSteps("Runs after the landing."), bothPrepared);
      const spec = specOf(id);
      await landOwed(id);
      const landed = commits(bare, "main");
      await runStep(id);
      await waitFor(() => commits(bare, "main") === landed + 1);
      await runStep(id);
      await waitFor(() => hive.card(id).lane === "done");
      expect(commits(bare, "main")).toBe(landed + 2);
      expect(sh(bare, "log", "-1", "--format=%s", "main~1")).toBe("Record the step “Deploy the site”");
      expect(sh(bare, "log", "-1", "--format=%s", "main")).toBe("Record the step “Post the link”");
      for (const rev of ["main~1", "main"]) {
        const body = sh(bare, "log", "-1", "--format=%B", rev);
        expect(body).toContain(`Spec: ${spec}`);
        expect(body).toContain(`Hive-Card: ${id}`);
      }
      const first = sh(bare, "show", `main~1:${spec}`).split("\n");
      const second = sh(bare, "show", `main:${spec}`).split("\n");
      expect(first.slice(-3, -1)).toEqual(["## Steps run", ""]);
      expect(first.at(-1)).toMatch(lineOf("Verifier: Version 3 is up.", LINK, "Deploy the site"));
      expect(second.slice(0, first.length)).toEqual(first);
      expect(second).toHaveLength(first.length + 1);
      expect(second.at(-1)).toMatch(lineOf("Verifier: Version 3 is up.", LINK, "Post the link"));
      expect(repo.git("rev-parse", "main")).toBe(sh(bare, "rev-parse", "main"));
    });

    it("keeps a landed card in Ship with Retry when origin refuses the line, and Retry puts it on main and the card in Done", async () => {
      const { id } = await inTryIt(AFTER);
      await landOwed(id);
      const hook = join(bare, "hooks", "pre-receive");
      writeFileSync(hook, "#!/bin/sh\necho 'main is protected' >&2\nexit 1\n");
      chmodSync(hook, 0o755);
      const before = sh(bare, "rev-parse", "main");
      await runStep(id);
      expect(runOf(id)).toMatchObject({ state: "done", record: { state: "failed" } });
      const last = db.chatFor(id, "ship").at(-1);
      expect(last).toMatchObject({ kind: "error", actions: ["retry"] });
      const line = last?.kind === "error" ? last.message : "";
      expect(line.startsWith(`The hive couldn't record “${STEP_NAME}” in ${specOf(id)}: `)).toBe(true);
      expect(line).toMatch(/main is protected|pre-receive hook declined/);
      expect(hive.card(id)).toMatchObject({ lane: "ship", onMain: true, owed: null });
      expect(sh(bare, "rev-parse", "main")).toBe(before);
      const entry = hive.forYou().items.find((i) => i.card.id === id);
      expect(entry?.actions.map((a) => a.id)).toContain("retry");
      expect(entry?.actions.map((a) => a.id)).not.toContain("land");

      rmSync(hook);
      await hive.retry(id);
      await waitFor(() => hive.card(id).lane === "done");
      expect(sh(bare, "show", `main:${specOf(id)}`)).toMatch(lineOf("Verifier: Version 3 is up."));
      expect(runOf(id)!.record).toMatchObject({ state: "done", commit: sh(bare, "rev-parse", "main") });
    });

    // Check round 1: a later step's line went in while an earlier one stayed failed, and the note buried Retry.
    it("writes an earlier failed line with a later step's line, so a landed card reaches Done", async () => {
      const { id } = await inTryIt(twoSteps("Runs after the landing."), bothPrepared);
      const spec = specOf(id);
      await landOwed(id);
      const hook = join(bare, "hooks", "pre-receive");
      writeFileSync(hook, "#!/bin/sh\necho 'main is protected' >&2\nexit 1\n");
      chmodSync(hook, 0o755);
      await runStep(id);
      await waitFor(() => runFor(id, "Deploy the site")?.record?.state === "failed" && hive.card(id).state !== "working");
      rmSync(hook);
      await runStep(id);
      await waitFor(() => hive.card(id).lane === "done");
      expect(runFor(id, "Deploy the site")?.record?.state).toBe("done");
      expect(runFor(id, "Post the link")?.record?.state).toBe("done");
      const onMain = sh(bare, "show", `main:${spec}`);
      expect(onMain).toMatch(lineOf("Verifier: Version 3 is up.", LINK, "Deploy the site"));
      expect(onMain).toMatch(lineOf("Verifier: Version 3 is up.", LINK, "Post the link"));
    });

    it("keeps Retry the lane's last line while an earlier line still fails after a later step's line goes in", async () => {
      const { id } = await inTryIt(twoSteps("Runs after the landing."), bothPrepared);
      await landOwed(id);
      // Origin refuses only the first step's line.
      const hook = join(bare, "hooks", "pre-receive");
      writeFileSync(hook, [
        "#!/bin/sh",
        "while read old new ref; do",
        "  if git log -1 --format=%s \"$new\" | grep -q 'Deploy the site'; then echo 'no deploy lines' >&2; exit 1; fi",
        "done",
        "exit 0", "",
      ].join("\n"));
      chmodSync(hook, 0o755);
      await runStep(id);
      await waitFor(() => runFor(id, "Deploy the site")?.record?.state === "failed" && hive.card(id).state !== "working");
      await hive.markDone(id);
      expect(runFor(id, "Post the link")).toMatchObject({ state: "done", readBy: "you", record: { state: "done" } });
      expect(runFor(id, "Deploy the site")?.record?.state).toBe("failed");
      expect(hive.card(id)).toMatchObject({ lane: "ship", owed: null });
      expect(db.chatFor(id, "ship").at(-1)).toMatchObject({
        kind: "error", actions: ["retry"], message: expect.stringContaining("The hive couldn't record “Deploy the site”"),
      });
      expect(hive.forYou().items.find((i) => i.card.id === id)?.actions.map((a) => a.id)).toContain("retry");

      rmSync(hook);
      await hive.retry(id);
      await waitFor(() => hive.card(id).lane === "done");
      expect(runFor(id, "Deploy the site")?.record?.state).toBe("done");
      expect(sh(bare, "show", `main:${specOf(id)}`)).toMatch(lineOf("Verifier: Version 3 is up.", LINK, "Deploy the site"));
    });

    it("records a line that failed in Try it when Land on main starts, so the landed commit holds it", async () => {
      const { id, worktree } = await inTryIt();
      const lock = join(sh(worktree, "rev-parse", "--absolute-git-dir"), "index.lock");
      writeFileSync(lock, "");
      await runStep(id);
      rmSync(lock);
      expect(runOf(id)).toMatchObject({ state: "done", record: { state: "failed" } });
      expect(db.chatFor(id, "tryit").at(-1)).toMatchObject({
        kind: "error", actions: ["retry"], message: expect.stringContaining(`The hive couldn't record “${STEP_NAME}”`),
      });
      await landIt(id);
      expect(runOf(id)!.record?.state).toBe("done");
      expect(sh(bare, "show", `main:${specOf(id)}`)).toMatch(lineOf("Verifier: Version 3 is up."));
    });

    it("refuses Accept, Send back, Back to Build and Land on main while a step's line goes onto the branch", async () => {
      let release = () => {};
      let held = Promise.resolve();
      const hold = () => {
        held = new Promise<void>((resolve) => { release = resolve; });
      };
      hive.close();
      hive = hiveWith({
        ...git,
        recordOnBranch: async (...args: Parameters<typeof git.recordOnBranch>) => {
          await held;
          return git.recordOnBranch(...args);
        },
      });
      const { id } = await inTryIt(twoSteps("Waits for your yes."), bothPrepared);

      hold();
      await runAndFind(id);
      await waitFor(() => runFor(id, "Deploy the site")?.record?.state === "owed" && hive.card(id).state === "working");
      await expect(hive.accept(id)).rejects.toMatchObject(WAIT);
      await expect(hive.feedback(id, { text: "The title is wrong." })).rejects.toMatchObject(WAIT);
      await expect(hive.backToBuild(id)).rejects.toMatchObject(WAIT);
      release();
      await waitFor(() => runFor(id, "Deploy the site")?.record?.state === "done" && hive.card(id).state !== "working");

      await hive.accept(id);
      expect(hive.card(id).lane).toBe("ship");
      hold();
      await runAndFind(id);
      await waitFor(() => runFor(id, "Post the link")?.record?.state === "owed" && hive.card(id).state === "working");
      await expect(hive.land(id, { owed: true })).rejects.toMatchObject(WAIT);
      await expect(hive.backToBuild(id)).rejects.toMatchObject(WAIT);
      release();
      await waitFor(() => runFor(id, "Post the link")?.record?.state === "done" && hive.card(id).state !== "working");
      expect(hive.card(id).lane).toBe("ship");
    });

    it("records a line a restart cut off, and Ship gets no Landing was cut off line", async () => {
      const { id, worktree } = await inTryIt();
      await hive.accept(id);
      const key = hive.card(id).result!.steps[0]!.key;
      db.updateCard(id, {
        state: "working",
        stepRuns: {
          [key]: {
            ...runOf(id)!, state: "done", readBy: "verifier", found: ["Version 3 is up."], link: LINK,
            record: { state: "owed", path: specOf(id), line: LINE, commit: null, reason: null },
          },
        },
      });
      const restarted = hiveWith(git);
      restarted.recoverAfterRestart();
      await waitFor(() => runOf(id)?.record?.state === "done" && db.getCard(id)!.state !== "working");
      expect(sh(worktree, "show", `HEAD:${specOf(id)}`).split("\n").at(-1)).toBe(LINE);
      expect(db.chatFor(id, "ship").some((c) => c.kind === "error")).toBe(false);
      restarted.close();
    });

    it("makes no commit for a line the file holds already, and sets the record done", async () => {
      const { id, worktree } = await inTryIt();
      const file = join(worktree, specOf(id));
      writeFileSync(file, `${readFileSync(file, "utf8")}\n## Steps run\n\n${LINE}\n`);
      sh(worktree, "commit", "-q", "-am", "The line by hand");
      const before = commits(worktree);
      const key = hive.card(id).result!.steps[0]!.key;
      db.updateCard(id, {
        stepRuns: {
          [key]: {
            ...runOf(id)!, state: "done", readBy: "verifier", found: ["Version 3 is up."], link: LINK,
            record: { state: "owed", path: specOf(id), line: LINE, commit: null, reason: null },
          },
        },
      });
      const restarted = hiveWith(git);
      restarted.recoverAfterRestart();
      await waitFor(() => runOf(id)?.record?.state === "done");
      expect(commits(worktree)).toBe(before);
      expect(runOf(id)!.record).toMatchObject({ state: "done", commit: null });
      restarted.close();
    });
  });
});
