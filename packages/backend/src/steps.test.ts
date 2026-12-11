// Steps outside the repo (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md), driven through a fake
// runner on a throwaway repo with a bare origin: your yes, the step runner, the verifier, and a landing with a step owed.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { laneActions, stillWaits, type PendingItem } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { forYouActions } from "./board/forYou";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role } from "./sessions/types";
import { STEP_SCHEMA, VERIFY_SCHEMA } from "./spec/reports";
import {
  FakeProbe, FakeRunner, FakeTranscripts, keeperReport, makeRepo, makeSpecFormat, RESULT_NONE, waitFor, withResult,
  type FakeTurn, type TempRepo,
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

describe("steps outside the repo", { timeout: 60_000 }, () => {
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
    today: () => "2026-12-09", ports: fakePorts(), apps: fakeApps(), transcripts: new FakeTranscripts(),
  });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    const base = mkdtempSync(join(tmpdir(), "hive-origin-"));
    bare = join(base, "origin.git");
    sh(base, "init", "-q", "--bare", "-b", "main", bare);
    repo.git("remote", "add", "origin", bare);
    repo.git("push", "-q", "origin", "main");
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
      await waitFor(() => hive.card(id).state === "needs-you");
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
      await waitFor(() => hive.card(id).state === "needs-you");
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
      await waitFor(() => hive.card(id).state === "needs-you" && hive.card(id).pending !== null);
      const q = hive.card(id).pending as Extract<PendingItem, { kind: "question" }>;
      expect(q.questions[0]!.question).toContain(`The spec keeper changed “${STEP_NAME}”`);
      expect(q.questions[0]!.options[0]!.label).toBe("Keep the yes (Recommended)");
      expect(hive.card(id).result?.steps[0]?.when).toBe("yes");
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
    await waitFor(() => hive.card(id).state === "needs-you");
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

});
