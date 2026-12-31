// The spec keeper (docs/specs/2026-11-28-spec-keeper.md), driven through a fake runner on a throwaway repo.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent, PendingItem, SpecIssue } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import type { Effort, Role } from "./sessions/types";
import { KEEPER_SCHEMA } from "./spec/reports";
import {
  FakeProbe, FakeRunner, type FakeTurn, type KeeperJudgmentInput, keeperIssueIds, keeperReport, makeRepo, makeSpecFormat,
  plainWords, waitFor, type TempRepo, withResult, waitsOnYou } from "./testing";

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

const storage = { where: "Design, Storage", problem: "The spec names a settings table that doesn't exist.", guess: "prefs.json" };
const built = (issues = [storage]) => ({
  status: "done", blockedReason: null, summary: "Added a font size per printer.", departures: [], issues, decisions: [],
});
const passing = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

// Windows: a repeat named by its section took up to 33.6 s beside three other full suites, so 2× that, rounded up;
// elsewhere the config's default (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
describe("the spec keeper", { timeout: process.platform === "win32" ? 70_000 : 5_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let hub: EventHub;
  let events: HiveEvent[];

  let brokenRoles: Set<string>;
  let keeperEffort: Effort | undefined;

  const role = (name: string): Role => {
    if (brokenRoles.has(name)) throw new Error(`roles/${name}.md is broken`);
    return { name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.`,
      ...(name === "spec-keeper" && keeperEffort ? { effort: keeperEffort } : {}) };
  };
  const newHive = () =>
    new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-11-28" });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    brokenRoles = new Set();
    keeperEffort = undefined;
    runner = new FakeRunner();
    hub = new EventHub();
    events = [];
    hub.subscribe((e) => events.push(e));
    format = makeSpecFormat();
    repo = makeRepo();
    hive = newHive();
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;
  const settledIn = async (id: string, lane: string) => waitFor(() => hive.card(id).lane !== lane || waitsOnYou(hive.card(id)));

  /**
   * A card whose spec is signed off and whose developer is running. `beforePlan` runs on the worktree before the
   * planner's report, so a test can set up what Build's merge of main meets.
   */
  async function inBuild(beforePlan?: (worktree: string) => void) {
    await hive.addProject(repo.root);
    const card = hive.createCard(hive.board().projects[0]!.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(card.id);
    const specFile = join(detail.worktreePath!, detail.spec!.path);
    writeFileSync(specFile, withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(card.id);
    const planner = runner.last;
    planner.handlers.onSessionCreated();
    beforePlan?.(detail.worktreePath!);
    await planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    return { id: card.id, worktree: detail.worktreePath!, specFile, writer, developer };
  }

  /** The developer reports; waits for the reviewer, which passes; waits for the keeper's batch turn. */
  async function toKeeper(id: string, developer: FakeTurn, report: object = built()) {
    const reviewers = turnsOf("reviewer").length;
    await developer.end({ kind: "ok", report });
    await waitFor(() => turnsOf("reviewer").length === reviewers + 1);
    const keepers = turnsOf("spec-writer").length;
    await lastOf("reviewer").end({ kind: "ok", report: passing });
    await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
    return lastOf("spec-writer");
  }

  /** A card in Check whose keeper is judging its one Build issue. */
  async function judging() {
    const s = await inBuild();
    const keeper = await toKeeper(s.id, s.developer);
    return { ...s, keeper };
  }

  async function judge(id: string, keeper: FakeTurn, j: (i: number, issueId: string) => KeeperJudgmentInput = () => ({})) {
    const lane = hive.card(id).lane;
    await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, j) });
    await waitFor(() => hive.card(id).lane !== lane || waitsOnYou(hive.card(id)));
  }

  const question = (id: string) => hive.card(id).pending as Extract<PendingItem, { kind: "question" }> | null;
  const answer = (id: string, labels: string[]) => {
    const q = question(id)!;
    hive.answer(q.id, { answers: Object.fromEntries(q.questions.map((qq, i) => [qq.question, labels[i]!])) });
  };

  describe("the batch", () => {
    it("judges the open issues as a turn of the spec writer's own session, and speaks in Check's chat", async () => {
      const { id, writer, keeper } = await judging();
      const card = hive.card(id);
      expect(card).toMatchObject({ lane: "check", state: "working" });
      expect(keeper.request.sessionId).toBe(writer.request.sessionId);
      expect(keeper.request.resume).toBe(true);
      expect(keeper.request.outputFormat).toBe(KEEPER_SCHEMA);
      const message = keeper.request.message;
      expect(message.startsWith("Be the spec-keeper.")).toBe(true);
      expect(message).toContain("Check passed. Judge these spec issues:");
      expect(keeperIssueIds(message)).toEqual([card.issues[0]!.id]);
      expect(message).toContain("Section: Design, Storage");
      expect(message).toContain("Today is 2026-11-28");
      expect(card.chat.at(-1)).toMatchObject({ text: "The spec keeper is judging 1 spec issue." });

      keeper.handlers.onTextBlock("Reading the storage code.");
      expect(hive.card(id).chat.at(-1)).toMatchObject({ from: "spec-keeper", text: "Reading the storage code." });
      expect(db.chatFor(id, "spec").some((c) => c.kind === "message" && c.text === "Reading the storage code.")).toBe(false);
    });

    // docs/changelog/2026-12-31-effort-per-role.md
    it("runs at the spec keeper's own effort, not the spec writer's, and adds none when its file sets none", async () => {
      const s = await inBuild();
      expect(s.writer.request.effort).toBeUndefined();
      keeperEffort = "high";
      const keeper = await toKeeper(s.id, s.developer);
      expect(keeper.request).toMatchObject({ effort: "high", role: { name: "spec-writer" } });
      expect(s.developer.request).not.toHaveProperty("effort");
    });

    it("refuses the keeper's questions mid-turn", async () => {
      const { keeper } = await judging();
      const decision = await keeper.handlers.canUseTool("AskUserQuestion", { questions: [] }, new AbortController().signal);
      expect(decision).toMatchObject({ behavior: "deny", message: expect.stringMatching(/changes-signoff/) });
    });

    it("commits a minor spec fix with its Amendments line, and moves the card to Try it", async () => {
      const { id, worktree, specFile, keeper } = await judging();
      writeFileSync(specFile, withResult("# Printer font size\n\nStored in prefs.json.\n\n## Amendments\n\n- 2026-11-28: Storage is prefs.json.\n"));
      await judge(id, keeper, () => ({ verdict: "spec-wrong", reason: "There is no settings table." }));
      const card = hive.card(id);
      expect(card.lane).toBe("tryit");
      expect(card.issues[0]).toMatchObject({
        status: "spec-fixed", judgment: { verdict: "spec-wrong", level: "minor", reason: "There is no settings table." },
      });
      expect(sh(worktree, "log", "-1", "--format=%s")).toBe("Spec keeper: Printer font size");
      expect(sh(worktree, "status", "--porcelain")).toBe("");
      expect(card.pending).toBeNull();
      expect(events.some((e) => e.type === "issues.updated" && e.cardId === id)).toBe(true);
      expect(db.db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'judged'").get()).toEqual({ n: 1 });
    });

    it("sends a minor code fix to the same developer, and the next reviewer verifies it", async () => {
      const { id, developer, keeper } = await judging();
      const developers = turnsOf("developer").length;
      await judge(id, keeper, () => ({ verdict: "code-wrong", reason: "The spec's settings table is right." }));
      await waitFor(() => turnsOf("developer").length === developers + 1);
      const fixer = lastOf("developer");
      const card = hive.card(id);
      expect(card).toMatchObject({ lane: "build", check: null });
      expect(card.issues[0]).toMatchObject({ status: "sent" });
      expect(fixer.request.sessionId).toBe(developer.request.sessionId);
      expect(fixer.request.message).toMatch(/^On these spec issues the code should change to match the spec/);
      expect(fixer.request.message).toContain("- Design, Storage: The spec names a settings table that doesn't exist.");
      expect(fixer.request.message).toContain("The spec keeper: The spec's settings table is right.");

      const reviewers = turnsOf("reviewer").length;
      await fixer.end({ kind: "ok", report: built([]) });
      await waitFor(() => turnsOf("reviewer").length === reviewers + 1);
      const reviewer = lastOf("reviewer");
      expect(reviewer.request.message).toContain("Check round 1");
      expect(reviewer.request.message).toContain("sent to the developer as code fixes");
      const alreadyOnCard = reviewer.request.message.split("Don't report them again:")[1]!.split("\n\n")[0]!;
      expect(alreadyOnCard).not.toContain("Design, Storage");

      await reviewer.end({ kind: "ok", report: passing });
      await settledIn(id, "check");
      expect(hive.card(id)).toMatchObject({ lane: "tryit" });
      expect(hive.card(id).issues[0]).toMatchObject({ status: "fixed" });
    });

    it("asks you once two keeper fix rounds have run since sign-off", async () => {
      const { id, keeper } = await judging();
      db.updateCard(id, { keeperRounds: 2 });
      await judge(id, keeper, () => ({ verdict: "code-wrong" }));
      const card = hive.card(id);
      expect(card).toMatchObject({ lane: "check", state: "needs-you" });
      expect(card.issues[0]).toMatchObject({ status: "waiting" });
      expect(question(id)!.issueIds).toEqual([card.issues[0]!.id]);
      expect(question(id)!.questions[0]!.options.map((o) => o.label)).toEqual(["Change the code", "Keep it as built"]);
    });

    it("judges a card moved on from Check as built: a code fix becomes a question", async () => {
      const s = await inBuild();
      await s.developer.end({ kind: "ok", report: built() });
      await waitFor(() => turnsOf("reviewer").length === 1);
      await lastOf("reviewer").end({ kind: "ok", report: { status: "blocked", blockedReason: "Can't read the spec.", summary: "", bugs: [], issues: [] } });
      await settledIn(s.id, "check");
      await hive.moveOn(s.id);
      const keeper = lastOf("spec-writer");
      expect(keeper.request.message).toContain("moved the card on to Try it as built");
      await judge(s.id, keeper, () => ({ verdict: "code-wrong" }));
      expect(hive.card(s.id).lane).toBe("check");
      expect(hive.card(s.id).issues[0]).toMatchObject({ status: "waiting" });
      expect(question(s.id)).not.toBeNull();
    });
  });

  describe("your answers in Check", () => {
    async function asked(verdict: "spec-wrong" | "code-wrong" | "no-change" = "spec-wrong", before?: (id: string) => void) {
      const s = await judging();
      before?.(s.id);
      await judge(s.id, s.keeper, () => ({ verdict, level: "changes-signoff", recommendation: "Keep prefs.json." }));
      return s;
    }

    it("asks a changes-signoff issue in Check, and says where the card goes after your answer", async () => {
      const { id } = await asked();
      const q = question(id)!;
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
      expect(q.questions[0]!.question).toBe("1. Design, Storage: The spec names a settings table that doesn't exist. Keep prefs.json.");
      expect(q.questions[0]!.options.map((o) => o.label)).toEqual(["Keep it as built", "Change the code"]);
      expect(q.questions[0]!.options[0]!.description).toMatch(/^The spec keeper recommends this/);
      expect(q.questions[0]!.options[1]!.description).toBe("The developer changes the code to match the spec, and Check runs again.");
      expect(hive.card(id).chat.at(-1)).toMatchObject({
        text: "The spec keeper judged the issues: 1 for you. The card waits here for your answer, then goes back to Build " +
          "if you ask for a code change, otherwise on to Try it.",
      });
      expect(hive.forYou().items[0]).toMatchObject({ kind: "question" });
    });

    it("refuses Chat about this on a spec keeper question, which stays waiting", async () => {
      // docs/specs/2026-11-29-chat-about-this.md: no session waits on a keeper question.
      const { id } = await asked();
      const q = question(id)!;
      expect(() => hive.answer(q.id, { chat: "Why keep prefs.json?" })).toThrow(expect.objectContaining({ status: 400 }));
      expect(() => hive.answer(q.id, { talk: true })).toThrow(expect.objectContaining({ status: 400 }));
      expect(question(id)?.id).toBe(q.id);
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
      expect(hive.card(id).issues[0]).toMatchObject({ status: "waiting" });
    });

    it("Keep it as built: the keeper changes the spec while the card waits in Check, then it goes on to Try it", async () => {
      const { id, worktree, specFile } = await asked();
      answer(id, ["Keep it as built"]);
      const turn = lastOf("spec-writer");
      expect(turn.request.outputFormat).toBeUndefined();
      expect(turn.request.message).toContain("keep it as built: change the spec to describe what was built");
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "working" });
      expect(hive.card(id).issues[0]).toMatchObject({ status: "kept", answer: { choice: "keep", words: null } });
      writeFileSync(specFile, withResult(`${readFileSync(specFile, "utf8")}\n## Amendments\n\n- 2026-11-28: Storage is prefs.json.\n`));
      await turn.end();
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(sh(worktree, "log", "-1", "--format=%s")).toBe("Spec keeper: Printer font size");
      expect(db.getCard(id)!.judging).toBeNull();
      expect(hive.card(id).pending).toBeNull();
      await hive.accept(id);
      expect(hive.card(id).lane).toBe("ship");
    });

    it("Change the code: the card goes to Build at once, and reaches Try it after Check with nothing to answer", async () => {
      const { id, developer } = await asked();
      const keepers = turnsOf("spec-writer").length;
      answer(id, ["Change the code"]);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(turnsOf("spec-writer")).toHaveLength(keepers); // no spec edit to make
      const fixer = lastOf("developer");
      expect(fixer.request.sessionId).toBe(developer.request.sessionId);
      expect(fixer.request.message).toMatch(/^On these spec issues the code should change to match the spec/);
      expect(fixer.request.message).toContain("Design, Storage");
      expect(fixer.request.message).toContain("The person chose to change the code.");
      // A spec-wrong verdict recommends keeping the code: it isn't the fix you chose.
      expect(fixer.request.message).not.toContain("Keep prefs.json.");
      const card = hive.card(id);
      expect(card).toMatchObject({ lane: "build", check: null, pending: null });
      expect(card.issues[0]).toMatchObject({ status: "sent" });
      expect(card.chat.some((c) => c.kind === "message" &&
        c.text === "You asked for 1 code change on the spec keeper's question. The developer is making them.")).toBe(true);
      expect(db.getCard(id)!.keeperRounds).toBe(0); // your answers aren't a keeper fix round

      await fixer.end({ kind: "ok", report: built([]) });
      await waitFor(() => turnsOf("reviewer").length === 2);
      await lastOf("reviewer").end({ kind: "ok", report: passing });
      await settledIn(id, "check");
      expect(hive.card(id)).toMatchObject({ lane: "tryit", pending: null });
      expect(hive.card(id).issues[0]).toMatchObject({ status: "fixed" });
    });

    it("Change the code tells the developer and the next reviewer which change: the keeper's fix and the option you picked", async () => {
      // docs/changelog/2026-12-01-change-the-code-says-which-change.md: a spec that contradicts itself was fixed the
      // other way round when the developer got only "The person chose to change the code."
      const s = await judging();
      await judge(s.id, s.keeper, () => ({
        verdict: "code-wrong", level: "changes-signoff",
        recommendation: "Keep the fast-forward and reword the note under Save.",
        plain: plainWords({ codeChanges: "The note under Save is reworded. A clean checkout still gets the file." }),
      }));
      answer(s.id, ["Change the code"]);
      await waitFor(() => turnsOf("developer").length === 2);
      const fixer = lastOf("developer");
      expect(fixer.request.message).toContain("make that change and no other");
      for (const line of [
        "  The spec keeper's fix: Keep the fast-forward and reword the note under Save.",
        '  The person chose to change the code. The option they picked said: "The note under Save is reworded. A clean ' +
          'checkout still gets the file."',
      ]) expect(fixer.request.message).toContain(line);

      await fixer.end({ kind: "ok", report: built([]) });
      await waitFor(() => turnsOf("reviewer").length === 2);
      expect(lastOf("reviewer").request.message).toContain("The spec keeper's fix: Keep the fast-forward and reword the note");
    });

    it("your own words: written into the spec by the keeper, then the card goes to Build with them", async () => {
      const { id } = await asked();
      answer(id, ["Neither: use a dropdown"]);
      const turn = lastOf("spec-writer");
      expect(turn.request.message).toContain('in their own words: "Neither: use a dropdown". Make the spec say it');
      expect(hive.card(id).issues[0]).toMatchObject({ status: "held", answer: { choice: "change", words: "Neither: use a dropdown" } });
      expect(hive.card(id).lane).toBe("check");
      await turn.end();
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.message).toContain("The person said: Neither: use a dropdown");
      expect(hive.card(id).lane).toBe("build");
    });

    it("a failed answers turn offers only Retry, which sends your answers, not the keeper's last message", async () => {
      const { id } = await asked();
      brokenRoles.add("spec-writer");
      answer(id, ["Keep it as built"]);
      await waitFor(() => hive.card(id).chat.at(-1)?.kind === "error");
      expect(hive.card(id).chat.at(-1)).toMatchObject({ kind: "error", actions: ["retry"] });
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "stopped", turnRunning: false });
      await expect(hive.moveOn(id)).rejects.toThrow();

      brokenRoles.clear();
      const keepers = turnsOf("spec-writer").length;
      await hive.retry(id);
      expect(turnsOf("spec-writer")).toHaveLength(keepers + 1);
      expect(lastOf("spec-writer").request.message).toContain("keep it as built: change the spec to describe what was built");
      await lastOf("spec-writer").end();
      await waitFor(() => hive.card(id).lane === "tryit");
    });

    it("Keep it as built on a no-change issue needs no spec change and no turn", async () => {
      const { id } = await asked("no-change");
      const turns = runner.turns.length;
      answer(id, ["Keep it as built"]);
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(runner.turns.length).toBe(turns);
      // The lane changes before the move sweeps the card's ports: Accept waits for the move to finish.
      await waitFor(() => !(hive as unknown as { moving: Set<string> }).moving.has(id));
      await hive.accept(id);
      expect(hive.card(id).lane).toBe("ship");
    });

    it("a mixed batch waits for your answer, then sends its own fixes with yours in one trip", async () => {
      const s = await inBuild();
      const other = { where: "Design, Labels", problem: "The label overlaps.", guess: "kept it" };
      const keeper = await toKeeper(s.id, s.developer, built([storage, other]));
      await judge(s.id, keeper, (i) => i === 0
        ? { verdict: "code-wrong", reason: "The table is right." }
        : { verdict: "spec-wrong", level: "changes-signoff", recommendation: "Keep it." });
      const card = hive.card(s.id);
      expect(card).toMatchObject({ lane: "check", state: "needs-you" });
      expect(card.issues.map((i) => i.status)).toEqual(["judged", "waiting"]);
      expect(card.chat.at(-1)).toMatchObject({
        text: "The spec keeper judged the issues: 1 code fix, 1 for you. The card waits here for your answer, then goes " +
          "to Build with the spec keeper's 1 code fix.",
      });
      expect(db.getCard(s.id)!.keeperRounds).toBe(0);
      expect(question(s.id)!.issueIds).toEqual([card.issues[1]!.id]);

      answer(s.id, ["Change the code"]);
      await waitFor(() => turnsOf("developer").length === 2);
      const message = lastOf("developer").request.message;
      expect(message).toContain("Design, Storage");
      expect(message).toContain("Design, Labels");
      expect(hive.card(s.id).issues.map((i) => i.status)).toEqual(["sent", "sent"]);
      expect(db.getCard(s.id)!.keeperRounds).toBe(1);
      expect(hive.card(s.id).chat.some((c) => c.kind === "message" && c.text ===
        "You asked for 1 code change on the spec keeper's question, and the spec keeper sent 1 code fix. The developer is making them.")).toBe(true);
    });

    it("a card Ship sent back goes back to Ship after Keep it as built, with no stop in Try it", async () => {
      const { id } = await asked("spec-wrong", (cardId) => db.updateCard(cardId, { shipAfterCheck: true }));
      expect(hive.card(id).chat.at(-1)).toMatchObject({ text: expect.stringMatching(/otherwise back to Ship\.$/) });
      answer(id, ["Keep it as built"]);
      await lastOf("spec-writer").end();
      await waitFor(() => hive.card(id).lane === "ship");
      expect(db.getCard(id)!.shipAfterCheck).toBe(false);
      expect(db.chatFor(id, "check").at(-1)).toMatchObject({ text: "Your answers are in. Back to Ship." });
    });

    it("a card Ship sent back goes through Build and Check after Change the code, then back to Ship", async () => {
      const { id } = await asked("code-wrong", (cardId) => db.updateCard(cardId, { shipAfterCheck: true }));
      answer(id, ["Change the code"]);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).chat.some((c) => c.kind === "message" &&
        c.text.endsWith("The developer is making them. After Check, the card goes back to Ship."))).toBe(true);
      await lastOf("developer").end({ kind: "ok", report: built([]) });
      await waitFor(() => turnsOf("reviewer").length === 2);
      await lastOf("reviewer").end({ kind: "ok", report: passing });
      await waitFor(() => hive.card(id).lane === "ship");
    });

    // Rewritten from "a card caught in Try it with a question still goes to Build on Change the code", with the
    // person's yes in the Spec chat on 2026-12-06 (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md,
    // Key decisions). The guards keep a real card in Check while an issue waits, so the move goes through the database.
    it("a Check question closes when the card enters Try it, and answering it is refused", async () => {
      const { id } = await asked();
      const q = question(id)!;
      const developers = turnsOf("developer").length;
      db.updateCard(id, { lane: "tryit" });
      expect(hive.card(id).pending).toBeNull();
      expect(db.chatFor(id, "check").at(-1)).toMatchObject({
        kind: "message", from: "hive", text: `Not answered, the card left Check:\n${q.questions[0]!.question}`,
      });
      expect(() => hive.answer(q.id, { answers: { [q.questions[0]!.question]: "Change the code" } }))
        .toThrow(expect.objectContaining({ status: 409, message: "That question was closed when the card left Check." }));
      expect(turnsOf("developer")).toHaveLength(developers);
      expect(hive.card(id).lane).toBe("tryit");
    });

    it("a card waiting for your answer gets no Retry line after a restart; the question is its way on", async () => {
      const { id } = await asked();
      const restarted = newHive();
      restarted.recoverAfterRestart();
      expect(db.chatFor(id, "check").at(-1)).toMatchObject({ kind: "message" });
      expect(restarted.card(id).pending).not.toBeNull();
      restarted.close();
    });

    it("answers given before a restart, with the card not yet moved, move it after the restart", async () => {
      const { id } = await asked();
      const q = question(id)!;
      db.answerIssue(q.issueIds![0]!, { choice: "change", words: null }, "held");
      db.setPendingAnswer(q.id, { answers: { [q.questions[0]!.question]: "Change the code" } });
      const restarted = newHive();
      restarted.recoverAfterRestart();
      await waitFor(() => turnsOf("developer").length === 2);
      expect(db.getCard(id)!.lane).toBe("build");
      restarted.close();
    });

    it("asks a repeat of an earlier issue whatever its verdict", async () => {
      const { id, keeper } = await judging();
      const first = hive.card(id).issues[0]!.id;
      await judge(id, keeper, () => ({ verdict: "code-wrong" }));
      await waitFor(() => turnsOf("developer").length === 2);
      const again = await toKeeper(id, lastOf("developer"), built([{ ...storage, problem: "Still no settings table." }]));
      expect(again.request.message).toContain(`- id ${first}: Design, Storage`);
      await judge(id, again, () => ({ verdict: "spec-wrong", repeats: first }));
      const card = hive.card(id);
      expect(card.lane).toBe("check");
      expect(card.issues[1]).toMatchObject({ status: "waiting", judgment: { repeats: first } });
      expect(question(id)!.questions[0]!.question).toContain("It came back after it was settled once.");
      expect(db.db.prepare("SELECT flips FROM issues WHERE id = ?").get(card.issues[1]!.id)).toEqual({ flips: 1 });
    });
  });

  describe("a severe issue", () => {
    it("stops the card in Check with Back to Spec and Move on; Move on asks it in Check, and your answer moves the card", async () => {
      const { id, keeper } = await judging();
      await judge(id, keeper, () => ({ verdict: "code-wrong", level: "severe", reason: "Prefs are per user.", recommendation: "Rethink." }));
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "stopped" });
      expect(hive.card(id).chat.at(-1)).toMatchObject({
        kind: "error", message: expect.stringMatching(/^The spec keeper found a severe issue in Design, Storage: Prefs are per user\. It recommends: Rethink\./),
        actions: ["back-to-spec", "back-to-refine", "narrow", "drop", "move-on"],
      });
      await hive.moveOn(id);
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
      expect(hive.card(id).issues[0]).toMatchObject({ status: "waiting" });
      expect(question(id)).not.toBeNull();
      answer(id, ["Change the code"]);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).lane).toBe("build");
    });

    it("Back to Spec settles the issues and sends the finding to the spec writer", async () => {
      const { id, writer, keeper } = await judging();
      await judge(id, keeper, () => ({ level: "severe", reason: "Prefs are per user." }));
      await hive.backToSpec(id);
      const turn = lastOf("spec-writer");
      expect(hive.card(id).lane).toBe("spec");
      expect(turn.request.sessionId).toBe(writer.request.sessionId);
      expect(turn.request.message).toMatch(/^As the spec keeper, you stopped the card on a severe issue/);
      expect(turn.request.message).toContain("They're closed now");
      expect(hive.card(id).issues[0]).toMatchObject({ status: "settled" });
    });
  });

  describe("a keeper turn that fails", () => {
    it("offers Retry, which sends the same message again, and Move on, which leaves the issues not judged", async () => {
      const { id, writer, keeper } = await judging();
      await keeper.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", judgments: [] } });
      await settledIn(id, "check");
      expect(hive.card(id).chat.at(-1)).toMatchObject({
        kind: "error", message: "The spec keeper didn't judge every issue.", actions: ["retry", "move-on"],
      });
      hive.retry(id);
      const again = lastOf("spec-writer");
      expect(again.request.sessionId).toBe(writer.request.sessionId);
      expect(again.request.message).toBe(keeper.request.message);
      expect(again.request.outputFormat).toBe(KEEPER_SCHEMA);
      await again.end({ kind: "error", message: "Not logged in" });
      await settledIn(id, "check");

      const turns = runner.turns.length;
      await hive.moveOn(id);
      expect(runner.turns.length).toBe(turns);
      expect(hive.card(id).lane).toBe("tryit");
      expect(hive.card(id).issues[0]).toMatchObject({ status: "open" });
      await hive.accept(id);
    });

    it("resumes a keeper turn cut off by a restart", async () => {
      const { keeper } = await judging();
      const restarted = newHive();
      restarted.recoverAfterRestart();
      expect(runner.last.request.sessionId).toBe(keeper.request.sessionId);
      expect(runner.last.request.message).toMatch(/Finish judging the issues/);
      expect(runner.last.request.outputFormat).toBe(KEEPER_SCHEMA);
      restarted.close();
    });
  });

  describe("a blocked build", () => {
    async function blocked(reason = "The spec's settings table doesn't exist.", beforePlan?: (worktree: string) => void) {
      const s = await inBuild(beforePlan);
      await s.developer.end({ kind: "ok", report: { ...built(), status: "blocked", blockedReason: reason } });
      await waitFor(() => turnsOf("spec-writer").length === 2);
      return { ...s, keeper: lastOf("spec-writer") };
    }

    it("goes to the keeper at once with only the blocking problem", async () => {
      const { id, keeper } = await blocked();
      expect(hive.card(id)).toMatchObject({ lane: "build", state: "working" });
      expect(keeper.request.message).toContain("The developer is blocked and has stopped.");
      expect(keeper.request.message).toContain("Section: Blocking");
      expect(keeperIssueIds(keeper.request.message)).toHaveLength(1);
    });

    it("resumes the developer after a spec fix, or when the spec stands", async () => {
      const { id, worktree, specFile, developer, keeper } = await blocked();
      writeFileSync(specFile, withResult("# Printer font size\n\nprefs.json.\n"));
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "spec-wrong", reason: "Use prefs.json." })) });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.sessionId).toBe(developer.request.sessionId);
      expect(lastOf("developer").request.message).toMatch(/^The spec keeper changed the spec: Use prefs\.json\./);
      expect(sh(worktree, "log", "-1", "--format=%s")).toBe("Spec keeper: Printer font size");
      expect(hive.card(id).issues.at(-1)).toMatchObject({ status: "spec-fixed" });
    });

    it("Retry after a broken developer role file sends the keeper's verdict, not the developer's old message", async () => {
      const { id, keeper } = await blocked();
      brokenRoles.add("developer");
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "code-wrong", reason: "The table is in migration 12." })) });
      await waitFor(() => hive.card(id).chat.at(-1)?.kind === "error");
      expect(hive.card(id).chat.at(-1)).toMatchObject({
        kind: "error", message: expect.stringContaining("The developer couldn't carry on"), actions: ["retry", "back-to-spec"],
      });
      expect(turnsOf("developer")).toHaveLength(1);

      brokenRoles.clear();
      await hive.retry(id);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.message).toMatch(/^The spec stands: The table is in migration 12\./);
    });

    it("falls back to Retry and Back to Spec on no-change, and on a second block in the same visit", async () => {
      const { id, keeper } = await blocked();
      await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "code-wrong", reason: "The table is in migration 12." })) });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.message).toMatch(/^The spec stands: The table is in migration 12\./);
      const keepers = turnsOf("spec-writer").length;
      await lastOf("developer").end({ kind: "ok", report: { ...built(), status: "blocked", blockedReason: "Still stuck." } });
      await settledIn(id, "build");
      expect(turnsOf("spec-writer")).toHaveLength(keepers);
      expect(hive.card(id).chat.at(-1)).toMatchObject({
        kind: "error", message: "The developer couldn't build this: Still stuck.", actions: ["retry", "back-to-spec"],
      });
    });

    it("asks you at once on changes-signoff, and Keep the spec sends the developer on", async () => {
      const { id, keeper } = await blocked();
      await judge(id, keeper, () => ({ verdict: "code-wrong", level: "changes-signoff", reason: "Keep the table." }));
      expect(hive.card(id)).toMatchObject({ lane: "build", state: "needs-you" });
      expect(question(id)!.questions[0]!.options.map((o) => o.label)).toEqual(["Keep the spec", "Change the spec"]);
      answer(id, ["Keep the spec"]);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.message).toMatch(/^The spec stands: Keep the table\./);
    });

    it("stops on a severe block with Back to Spec", async () => {
      const { id, keeper } = await blocked();
      await judge(id, keeper, () => ({ level: "severe", reason: "Far bigger than the spec assumed." }));
      expect(hive.card(id).chat.at(-1)).toMatchObject({ kind: "error", actions: ["back-to-spec", "back-to-refine", "narrow", "drop"] });
      await hive.backToSpec(id);
      expect(hive.card(id).lane).toBe("spec");
    });

    // A keeper turn during an unfinished merge of main skips the commit, and says so when the spec has a change that
    // isn't committed (docs/specs/2026-12-18-spec-keeper-commit-during-merge.md).
    describe("during an unfinished merge of main", () => {
      const mergeNote =
        "The spec keeper's change to the spec isn't committed: the merge of main is unfinished. " +
        "It goes in with the merge commit or the next checkpoint.";
      /** The card's branch and main change the same line, so Build's merge of main stops on a conflict. */
      const conflict = (worktree: string) => {
        writeFileSync(join(worktree, "app.txt"), "card\n");
        sh(worktree, "commit", "-qam", "card change");
        writeFileSync(join(repo.root, "app.txt"), "main\n");
        repo.git("commit", "-qam", "main change");
      };
      const mergeNotes = (id: string) =>
        hive.card(id).chat.filter((c) => c.kind === "message" && c.from === "hive" && c.text === mergeNote);

      it("adds a note when the keeper's spec change can't be committed", async () => {
        const { id, worktree, specFile, keeper } = await blocked("Can't resolve.", conflict);
        expect(await git.mergeInProgress(worktree)).toBe(true);
        const head = sh(worktree, "log", "-1", "--format=%H");
        writeFileSync(specFile, withResult("# Printer font size\n\nprefs.json.\n"));
        await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "spec-wrong", reason: "Use prefs.json." })) });
        await waitFor(() => turnsOf("developer").length === 2);

        expect(mergeNotes(id)).toHaveLength(1);
        expect(hive.card(id).lane).toBe("build");
        expect(hive.card(id).chat.some((c) => c.kind === "error")).toBe(false);
        expect(sh(worktree, "log", "-1", "--format=%H")).toBe(head);
        expect(sh(worktree, "status", "--porcelain", "--", hive.card(id).spec!.path)).not.toBe("");
        expect(await git.mergeInProgress(worktree)).toBe(true);
      });

      it("adds no note when the keeper leaves the spec as committed", async () => {
        const { id, worktree, keeper } = await blocked("Can't resolve.", conflict);
        expect(await git.mergeInProgress(worktree)).toBe(true);
        await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message, () => ({ verdict: "code-wrong", reason: "The table is in migration 12." })) });
        await waitFor(() => turnsOf("developer").length === 2);

        expect(mergeNotes(id)).toEqual([]);
        expect(sh(worktree, "status", "--porcelain", "--", hive.card(id).spec!.path)).toBe("");
      });
    });
  });

  // docs/specs/2026-12-16-way-out-for-stopped-cards.md, The keeper's way out
  describe("the keeper's way out", () => {
    const WAYS = "Back to Spec revises the spec. Back to Refine reopens the brief. Narrow the scope cuts what you name. Drop ends the card.";

    it("writes Check's severe line with the five ways and the keeper's recommended one", async () => {
      const { id, keeper } = await judging();
      await judge(id, keeper, () => ({ verdict: "code-wrong", level: "severe", reason: "Prefs are per user.", wayOut: "refine" }));
      const line = hive.card(id).chat.at(-1);
      expect(line).toMatchObject({
        kind: "error", actions: ["back-to-spec", "back-to-refine", "narrow", "drop", "move-on"], recommended: "back-to-refine",
      });
      expect(line?.kind === "error" && line.message).toContain(
        `${WAYS} Move on takes the card on as built, and the issues are put to you here first.`,
      );
      expect(hive.card(id).state).toBe("stopped");
    });

    it("writes Build's severe block with four ways, without Move on", async () => {
      const s = await inBuild();
      await s.developer.end({ kind: "ok", report: { ...built(), status: "blocked", blockedReason: "No settings table." } });
      await waitFor(() => turnsOf("spec-writer").length === 2);
      await judge(s.id, lastOf("spec-writer"), () => ({ level: "severe", reason: "Far bigger than assumed.", wayOut: "drop" }));
      const line = hive.card(s.id).chat.at(-1);
      expect(line).toMatchObject({ kind: "error", actions: ["back-to-spec", "back-to-refine", "narrow", "drop"], recommended: "drop" });
      expect(line?.kind === "error" && line.message.endsWith(WAYS)).toBe(true);
    });

    it("reads a severe judgment with no valid way out as Back to Spec", async () => {
      const { id, keeper } = await judging();
      await judge(id, keeper, () => ({ verdict: "code-wrong", level: "severe", reason: "Prefs are per user.", wayOut: "elsewhere" }));
      expect(hive.card(id).chat.at(-1)).toMatchObject({ kind: "error", recommended: "back-to-spec" });
    });
  });
  describe("plain words (docs/specs/2026-11-29-readable-spec-keeper-questions.md)", () => {
    const plain = plainWords();
    const asked = async (j: KeeperJudgmentInput = {}) => {
      const s = await judging();
      await judge(s.id, s.keeper, () => ({ verdict: "spec-wrong", level: "changes-signoff", plain, ...j }));
      return s;
    };

    it("stores the keeper's plain words on the issue, and in the judged event", async () => {
      const { id } = await asked({ level: "minor" });
      expect(hive.card(id).issues[0]!.judgment).toMatchObject({ plain });
      expect(db.issuesFor(id)[0]!.judgment!.plain).toEqual(plain);
      const judged = db.eventsOf(id, ["judged"]).at(-1)!;
      expect(judged.data.judgments[0].plain).toEqual(plain);
    });

    it("reads a judgment without plain words as null, and a fresh database has the column", async () => {
      const { id, keeper } = await judging();
      await judge(id, keeper);
      expect(hive.card(id).issues[0]!.judgment!.plain).toBeNull();
      const columns = (new HiveDb(":memory:").db.prepare("PRAGMA table_info(issues)").all() as { name: string }[])
        .map((c) => c.name);
      expect(columns).toContain("plain");
    });

    it("opens a Check question with the headline, one line per choice and the issue for the page", async () => {
      const { id } = await asked();
      const q = question(id)!;
      expect(q.questions[0]).toEqual({
        question: `1. ${plain.headline}`,
        header: "Spec issue",
        options: [
          { label: "Keep it as built", description: plain.specChanges },
          { label: "Change the code", description: plain.codeChanges },
        ],
        multiSelect: false,
      });
      expect(q.explained).toEqual([{
        issue: expect.objectContaining({ id: q.issueIds![0], status: "waiting", where: "Design, Storage", judgment: expect.objectContaining({ plain }) }),
        recommended: "Keep it as built",
        repeatOf: null,
      }]);
    });

    it("puts Change the code first and recommends it for a code-wrong verdict", async () => {
      const s = await judging();
      // A code fix after the fix rounds are used up comes to you as a question.
      db.updateCard(s.id, { keeperRounds: 2 });
      await judge(s.id, s.keeper, () => ({ verdict: "code-wrong", plain }));
      const q = question(s.id)!;
      expect(q.questions[0]!.options).toEqual([
        { label: "Change the code", description: plain.codeChanges },
        { label: "Keep it as built", description: plain.specChanges },
      ]);
      expect(q.explained![0]!.recommended).toBe("Change the code");
    });

    it("names the blocked build's own choices, and Keep the spec still sends the developer on", async () => {
      const s = await inBuild();
      await s.developer.end({ kind: "ok", report: { ...built(), status: "blocked", blockedReason: "No settings table." } });
      await waitFor(() => turnsOf("spec-writer").length === 2);
      await judge(s.id, lastOf("spec-writer"), () => ({ verdict: "code-wrong", level: "changes-signoff", reason: "Keep the table.", plain }));
      const q = question(s.id)!;
      expect(q.questions[0]!.question).toBe(`1. ${plain.headline}`);
      expect(q.questions[0]!.options).toEqual([
        { label: "Keep the spec", description: plain.codeChanges },
        { label: "Change the spec", description: plain.specChanges },
      ]);
      expect(q.explained![0]!.recommended).toBe("Keep the spec");
      answer(s.id, ["Keep the spec"]);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.message).toMatch(/^The spec stands: Keep the table\./);
    });

    async function repeated(firstPlain: KeeperJudgmentInput["plain"]) {
      const { id, keeper } = await judging();
      const first = hive.card(id).issues[0]!.id;
      await judge(id, keeper, () => ({ verdict: "code-wrong", ...(firstPlain ? { plain: firstPlain } : {}) }));
      await waitFor(() => turnsOf("developer").length === 2);
      const again = await toKeeper(id, lastOf("developer"), built([{ ...storage, problem: "Still no settings table." }]));
      await judge(id, again, () => ({ verdict: "spec-wrong", repeats: first, plain: plainWords({ headline: "The table is still missing" }) }));
      return question(id)!;
    }

    it("names the earlier issue of a repeat by its headline", async () => {
      const q = await repeated(plainWords({ headline: "There's no settings table" }));
      expect(q.questions[0]!.question).toBe("1. The table is still missing");
      expect(q.explained![0]!.repeatOf).toBe("There's no settings table");
    });

    it("names the earlier issue of a repeat by its section when it was judged without plain words", async () => {
      const q = await repeated(undefined);
      expect(q.explained![0]!.repeatOf).toBe("Design, Storage");
    });

    it("builds a question without plain words as before, beside one with them", async () => {
      const s = await inBuild();
      const other = { where: "Design, Labels", problem: "The label overlaps.", guess: "kept it" };
      const keeper = await toKeeper(s.id, s.developer, built([storage, other]));
      await judge(s.id, keeper, (i) => ({
        verdict: "spec-wrong", level: "changes-signoff", recommendation: "Keep it.", ...(i === 0 ? { plain } : {}),
      }));
      const q = question(s.id)!;
      expect(q.questions[0]!.question).toBe(`1. ${plain.headline}`);
      expect(q.questions[1]!.question).toBe("2. Design, Labels: The label overlaps. Keep it.");
      expect(q.questions[1]!.options[0]!.description).toBe("The spec keeper recommends this. The spec changes to describe what was built.");
      expect(q.explained).toHaveLength(2);
      expect(q.explained![0]).not.toBeNull();
      expect(q.explained![1]).toBeNull();
    });

    it("leaves explained out of an item with no plain words at all", async () => {
      const s = await judging();
      await judge(s.id, s.keeper, () => ({ verdict: "spec-wrong", level: "changes-signoff", recommendation: "Keep prefs.json." }));
      const q = question(s.id)!;
      expect("explained" in q).toBe(false);
      expect(q.questions[0]!.question).toBe("1. Design, Storage: The spec names a settings table that doesn't exist. Keep prefs.json.");
    });

    it("shows the headline in For you, and answering there moves the card as before", async () => {
      const { id, specFile } = await asked();
      const entry = hive.forYou().items.find((i) => i.card.id === id)!;
      expect(entry.text).toBe(`1. ${plain.headline}`);
      const pending = entry.pending as Extract<PendingItem, { kind: "question" }>;
      expect(pending.explained![0]!.recommended).toBe("Keep it as built");
      hive.answer(pending.id, { answers: { [`1. ${plain.headline}`]: "Keep it as built" } });
      const turn = lastOf("spec-writer");
      expect(turn.request.message).toContain("keep it as built: change the spec to describe what was built");
      writeFileSync(specFile, withResult(`${readFileSync(specFile, "utf8")}\n## Amendments\n\n- 2026-11-28: Storage is prefs.json.\n`));
      await turn.end();
      await waitFor(() => hive.card(id).lane === "tryit");
    });

    it("Change the code from For you sends the card to Build", async () => {
      const { id } = await asked();
      const pending = hive.forYou().items.find((i) => i.card.id === id)!.pending!;
      hive.answer(pending.id, { answers: { [`1. ${plain.headline}`]: "Change the code" } });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).lane).toBe("build");
    });

    it("tells the batch keeper that specChanges and codeChanges are Keep it as built and Change the code", async () => {
      const { keeper } = await judging();
      expect(keeper.request.message).toContain("Write `plain` for every judgment");
      expect(keeper.request.message).toContain('"Keep it as built" (`specChanges`) and "Change the code" (`codeChanges`)');
    });

    it("tells a blocked build's keeper that specChanges and codeChanges are Change the spec and Keep the spec", async () => {
      const s = await inBuild();
      await s.developer.end({ kind: "ok", report: { ...built(), status: "blocked", blockedReason: "No table." } });
      await waitFor(() => turnsOf("spec-writer").length === 2);
      const message = lastOf("spec-writer").request.message;
      expect(message).toContain("Write `plain` for every judgment");
      expect(message).toContain('"Change the spec" (`specChanges`) and "Keep the spec" (`codeChanges`)');
    });
  });

  // Check holds the card while an issue waits, and the keeper's question shows first
  // (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md).
  describe("an issue that waits for you", () => {
    const WAITS = "The spec keeper's question waits here. Your answers move the card on.";
    type Private = {
      startKeeper(cardId: string, kind: "batch", issues: SpecIssue[]): void;
      startReviewer(cardId: string): void;
    };
    const internals = () => hive as unknown as Private;

    /** A card in Check with one issue waiting for you, and the keeper's question about it open. */
    async function waiting() {
      const s = await judging();
      await judge(s.id, s.keeper, () => ({ verdict: "spec-wrong", level: "changes-signoff", recommendation: "Keep prefs.json." }));
      const asked = question(s.id)!;
      expect(asked.issueIds).toHaveLength(1);
      return { ...s, asked, waitingId: asked.issueIds![0]! };
    }

    /** A new open issue, judged in a batch turn of its own. */
    async function laterBatch(id: string, j: (i: number, issueId: string) => KeeperJudgmentInput) {
      const later = db.addIssue(id, { foundIn: "check", where: "Design, Labels", problem: "The spec says 10pt.", guess: "12pt" });
      const keepers = turnsOf("spec-writer").length;
      internals().startKeeper(id, "batch", db.issuesFor(id).filter((i) => i.id === later));
      await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
      await judge(id, lastOf("spec-writer"), j);
      return later;
    }

    it("keeps the card in Check when a later batch judges only spec fixes, and asks every waiting issue again", async () => {
      const { id, asked, waitingId } = await waiting();
      const later = await laterBatch(id, () => ({ verdict: "spec-wrong", level: "minor" }));
      const card = hive.card(id);
      expect(card).toMatchObject({ lane: "check", state: "needs-you" });
      expect(card.issues.find((i) => i.id === later)).toMatchObject({ status: "spec-fixed" });
      expect(db.getPending(asked.id)).toMatchObject({ answered: true });
      const now = question(id)!;
      expect(now.id).not.toBe(asked.id);
      expect(now.issueIds).toEqual([waitingId]);
      expect(db.db.prepare("SELECT COUNT(*) AS n FROM pending_items WHERE card_id = ? AND answer IS NULL").get(id))
        .toEqual({ n: 1 });
      // Your answer to the new question moves the card on, as before.
      answer(id, ["Change the code"]);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).lane).toBe("build");
    });

    it("keeps a severe verdict ahead of an earlier waiting issue", async () => {
      const { id } = await waiting();
      await laterBatch(id, () => ({ verdict: "code-wrong", level: "severe", reason: "Prefs are per user." }));
      expect(hive.card(id).lane).toBe("check");
      expect(hive.card(id).chat.at(-1)).toMatchObject({ kind: "error", actions: ["back-to-spec", "back-to-refine", "narrow", "drop", "move-on"] });
    });

    it("keeps a passing round in Check with only a waiting issue, and asks it", async () => {
      const { id, asked, waitingId } = await waiting();
      // As the 0a0bce69 bug left it: the issue waits, and no keeper question is open.
      db.setPendingAnswer(asked.id, { withdrawn: true });
      const reviewers = turnsOf("reviewer").length;
      internals().startReviewer(id);
      await waitFor(() => turnsOf("reviewer").length === reviewers + 1);
      await lastOf("reviewer").end({ kind: "ok", report: passing });
      await waitFor(() => question(id) !== null);
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
      expect(question(id)!.issueIds).toEqual([waitingId]);
      expect(db.chatFor(id, "check").at(-1)).toMatchObject({ kind: "message", text: WAITS });
    });

    it("keeps Move on past a failed keeper turn in Check while an issue waits, and shows the question", async () => {
      const { id, waitingId } = await waiting();
      db.addIssue(id, { foundIn: "check", where: "Design, Labels", problem: "The spec says 10pt.", guess: "12pt" });
      const keepers = turnsOf("spec-writer").length;
      internals().startKeeper(id, "batch", db.issuesFor(id).filter((i) => i.status === "open"));
      await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
      await lastOf("spec-writer").end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", judgments: [] } });
      await waitFor(() => hive.card(id).chat.at(-1)?.kind === "error");
      expect(hive.card(id).chat.at(-1)).toMatchObject({ actions: ["retry", "move-on"] });

      await hive.moveOn(id);
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
      expect(db.getCard(id)!.judging).toBeNull();
      expect(question(id)!.issueIds).toEqual([waitingId]);
      expect(db.chatFor(id, "check").at(-1)).toMatchObject({ kind: "message", text: WAITS });
      expect(db.chatFor(id, "check").at(-2)).toMatchObject({ text: "You moved on past the spec keeper. Its issues aren't judged." });
    });

    it("keeps the plain Move on in Check while an issue waits, and shows the question", async () => {
      const { id, asked, waitingId } = await waiting();
      db.setPendingAnswer(asked.id, { withdrawn: true });
      db.addEvent(id, "error", { lane: "check", message: "The reviewer couldn't review.", actions: ["retry", "move-on"] }, "e-check");
      await hive.moveOn(id);
      expect(hive.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
      expect(question(id)!.issueIds).toEqual([waitingId]);
      expect(db.chatFor(id, "check").at(-1)).toMatchObject({ kind: "message", text: WAITS });
    });

    it("shows the keeper's question on the card page and Home over a newer question of another session", async () => {
      const { id, asked } = await waiting();
      db.insertPending({
        item: {
          id: "newer", kind: "question",
          questions: [{ question: "Round up or down?", header: "Rounding", options: [{ label: "Up", description: "" }], multiSelect: false }],
        },
        cardId: id, sessionId: lastOf("developer").request.sessionId!,
      });
      expect(hive.card(id).pending!.id).toBe(asked.id);
      expect(hive.forYou().items.find((i) => i.card.id === id)!.pending!.id).toBe(asked.id);
    });

    describe("at startup", () => {
      it("closes an open question asked in a lane the card has left, with its line in that lane's chat", async () => {
        const s = await inBuild();
        void s.developer.handlers.canUseTool("AskUserQuestion", {
          questions: [{ question: "Round up or down?", header: "Rounding", options: [{ label: "Up", description: "" }], multiSelect: false }],
        }, new AbortController().signal);
        await waitFor(() => hive.card(s.id).pending !== null);
        const item = hive.card(s.id).pending!;
        // Stranded before this fix: the card moved past the hook, and the turn isn't running any more.
        db.db.prepare("UPDATE cards SET lane = 'tryit' WHERE id = ?").run(s.id);
        db.updateSession(s.developer.request.sessionId!, { turnRunning: false });

        const restarted = newHive();
        restarted.recoverAfterRestart();
        expect(restarted.card(s.id).pending).toBeNull();
        expect(db.getPending(item.id)).toMatchObject({ answered: true, left: "build" });
        expect(db.chatFor(s.id, "build").at(-1)).toMatchObject({ text: "Not answered, the card left Build:\nRound up or down?" });
        restarted.close();
      });

      it("closes a Check card's stale developer questions and asks its waiting issue, with no Retry line", async () => {
        const { id, asked, waitingId } = await waiting();
        db.setPendingAnswer(asked.id, { withdrawn: true });
        const developer = lastOf("developer").request.sessionId!;
        for (const n of [1, 2, 3]) {
          db.insertPending({
            item: {
              id: `copy-${n}`, kind: "question",
              questions: [{ question: "Round up or down?", header: "Rounding", options: [{ label: "Up", description: "" }], multiSelect: false }],
            },
            cardId: id, sessionId: developer,
          });
        }
        db.db.prepare("UPDATE pending_items SET lane = 'build' WHERE id LIKE 'copy-%'").run();
        const turns = runner.turns.length;

        const restarted = newHive();
        restarted.recoverAfterRestart();
        for (const n of [1, 2, 3]) expect(db.getPending(`copy-${n}`)).toMatchObject({ answered: true, left: "build" });
        const now = restarted.card(id).pending as Extract<PendingItem, { kind: "question" }>;
        expect(now.issueIds).toEqual([waitingId]);
        expect(restarted.card(id)).toMatchObject({ lane: "check", state: "needs-you" });
        expect(db.chatFor(id, "check").some((c) => c.kind === "error")).toBe(false);
        expect(db.chatFor(id, "build").filter((c) => c.kind === "message" && c.text.startsWith("Not answered"))).toEqual([
          expect.objectContaining({
            text: "Not answered, the card left Build:\nRound up or down?\nRound up or down?\nRound up or down?",
          }),
        ]);
        expect(runner.turns.length).toBe(turns);
        restarted.close();
      });
    });
  });
});
