// read_card and the summary of a long spec (cards/reads.ts, cards/specSummary.ts,
// docs/changelog/2026-12-23-project-chat-reads-cards.md), through a project chat's tools on a real Hive.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent } from "@hive/shared";
import { READ_LIMIT } from "./cards/reads";
import { SUMMARY_LIMIT_MS } from "./cards/specSummary";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { RestartGate } from "./restart/gate";
import { describeTool, mcpOptions } from "./sessions/sdkRunner";
import type { HiveTools, Role } from "./sessions/types";
import { SPEC_SUMMARY_SCHEMA } from "./spec/reports";
import { FakeProbe, FakeRunner, makeRepo, waitFor, type FakeTurn, type TempRepo } from "./testing";
import { LimitHold } from "./usage/limitHold";

const role = (name: string): Role => ({ name, model: "opus", kind: "conversation", instructions: `Be the ${name}.` });
const SPEC = "docs/specs/2026-12-14-font-size.md";

describe("read_card", () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let limit: LimitHold;
  let gate: RestartGate;
  let chats: ProjectChats;
  let hive: Hive;
  let events: HiveEvent[];
  let repo: TempRepo;
  let folders: string[];
  let timers: { ms: number; run: () => void }[];
  let projectId: string;
  let chatId: string;
  let tools: Required<HiveTools>;

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    const hub = new EventHub();
    runner = new FakeRunner();
    limit = new LimitHold({ db, timer: () => () => {} });
    gate = new RestartGate();
    events = [];
    folders = [];
    timers = [];
    hub.subscribe((e) => events.push(e));
    chats = new ProjectChats({ db, hub, runner, role, limit, gate, log: () => {}, tools: (id) => hive.chatTools(id) });
    hive = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, limit, gate, log: () => {}, specFormatDir: "/nonexistent", chats,
      timer: (ms, run) => {
        const timer = { ms, run };
        timers.push(timer);
        return () => void timers.splice(timers.indexOf(timer), 1);
      },
    });
    repo = makeRepo();
    await hive.addProject(repo.root);
    projectId = hive.board().projects[0]!.id;
    chatId = chats.create(projectId, "What did the font card settle?").id;
    tools = runner.last.request.hiveTools as Required<HiveTools>;
  });
  afterEach(() => {
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
    repo.cleanup();
    db.close();
  });

  /** A folder that stands in for a card's worktree, with the spec in it. */
  function worktree(text: string | null): string {
    const folder = mkdtempSync(join(tmpdir(), "hive-read-"));
    folders.push(folder);
    if (text !== null) {
      mkdirSync(dirname(join(folder, SPEC)), { recursive: true });
      writeFileSync(join(folder, SPEC), text);
    }
    return folder;
  }
  const read = (card: string) => tools.readCard({ card });

  it("gives every part of a card in order, the spec last, and writes nothing", async () => {
    const card = hive.createCard(projectId, "Font size", "Make the font adjustable.");
    const first = hive.createCard(projectId, "Settings table", "One per printer.");
    const next = hive.createCard(projectId, "Font family", "After the size.", null, undefined, [card.id]);
    const folder = worktree("# Font size\n\nPer printer, max 24.\n");
    db.updateCard(card.id, {
      lane: "build", state: "working", branch: "hive/font-size", worktreePath: folder, specPath: SPEC, waitsFor: [first.id], check: null,
      size: { size: "small", by: "product-owner", reason: "One table", at: "2026-12-10T08:00:00.000Z" },
      route: { route: "spec", reason: "Nothing to see", skip: ["tryit"] },
      brief: {
        title: "Font size", problem: "Too small.", whoItsFor: "Operators", whatDoneLooksLike: ["Adjustable per printer"],
        outOfScope: ["Themes"], openPoints: [],
      },
      result: {
        what: "A setting", goesTo: "main", steps: [{ key: "Mail it", name: "Mail it", when: "yes", readBack: "The mail" }],
      },
      plan: {
        steps: [{ title: "Add the column", detail: "A migration.", chunk: "db", check: "Run it" }],
        chunks: [{ name: "db", owns: ["src/db/**"], model: "sonnet" }], tests: ["font.test.ts"],
      },
    });
    // The newest round is read from its event: the trip back to Build cleared the card's own.
    const round = (n: number, summary: string) => ({
      round: n, summary, bugs: [{ where: "a.ts:1", problem: "Crashes with no printers" }],
      smallBugs: [{ where: "README.md:3", problem: "Typo" }], issues: [],
      tester: {
        outcome: "checked", reason: "", summary: "One failed.", mockup: "The label overlaps.", app: [], shared: [], issues: [],
        bullets: [{ n: 1, key: "k", text: "Open settings", result: "fail", evidence: "The page crashed" }],
      },
    });
    db.addEvent(card.id, "check", round(1, "The first round."), "ev-1", "2026-12-10T09:00:00.000Z");
    db.addEvent(card.id, "check", round(2, "The second round."), "ev-2", "2026-12-10T10:00:00.000Z");
    const issue = db.addIssue(card.id, { foundIn: "build", where: "Design", problem: "No column", guess: "Added one" });
    db.judgeIssue(issue, {
      verdict: "spec-wrong", level: "changes-signoff", reason: "The spec was silent.", recommendation: "Keep it", repeats: null, plain: null,
    }, "judged", 0);
    db.answerIssue(issue, { choice: "keep", words: "Keep it, yes" }, "kept");
    db.addDecision(card.id, { lane: "build", what: "Round to even.", alternative: "Round down.", source: "developer" }, null);

    events.length = 0;
    const items = db.chatItems(chatId).length;
    const text = await read(card.id);
    let from = 0;
    for (const part of [
      `Id: ${card.id}`, "Lane: Build", "State: working", "Size: small (One table)", "Lanes left out: Try it", "Branch: hive/font-size",
      `Worktree: ${folder}`, `Waited for: ${first.id} “Settings table” (Ideas)`, `Waited for by: ${next.id} “Font family”`,
      "## Idea", "Make the font adjustable.", "## Brief", "Adjustable per printer", "Open points: (none)",
      "## The result", "Mail it (waits for the person's yes): still owed", "## Plan", "Add the column", "src/db/**", "font.test.ts",
      "## Check round 2", "The second round.", "Crashes with no printers", "Typo", "Tester: checked. One failed.",
      "1, fail: Open settings Evidence: The page crashed", "The label overlaps.", "## Spec issues", "No column", "Added one",
      "spec-wrong, changes-signoff. The spec was silent.", "Keep it, yes", "## Decided for the person", "Round to even.", "Round down.",
      "## Spec\nSigned off.", `The file: ${join(folder, SPEC)}`, "Per printer, max 24.",
    ]) {
      const at = text.indexOf(part, from);
      expect(at, `${part}, after character ${from} of:\n${text}`).toBeGreaterThanOrEqual(0);
      from = at;
    }
    expect(text).not.toContain("The first round.");
    expect(db.chatItems(chatId)).toHaveLength(items);
    expect(events).toEqual([]);
  });

  it("says what a card hasn't reached", async () => {
    const card = hive.createCard(projectId, "Fresh", "Just started.");
    db.updateCard(card.id, { lane: "refine", state: "needs-you" });
    const text = await read(card.id);
    for (const part of ["State: needs the person", "No brief yet.", "No result", "No plan.", "No finished Check round.", "No spec yet."]) {
      expect(text).toContain(part);
    }
    db.addEvent(card.id, "error", { lane: "refine", message: "It failed.", actions: ["retry"] }, "ev-error");
    expect(await read(card.id)).toContain("State: stopped");
  });

  it("knows no card of another project, a deleted one or a made-up id", async () => {
    const other = makeRepo();
    try {
      await hive.addProject(other.root);
      const foreign = hive.createCard(hive.board().projects.find((p) => p.id !== projectId)!.id, "Foreign", "Secret elsewhere.");
      const gone = hive.createCard(projectId, "Gone", "Deleted.");
      await hive.deleteCard(gone.id);
      for (const id of ["nope", foreign.id, gone.id]) expect(await read(id)).toBe(`Not read: There's no card ${id} in this project.`);
    } finally {
      other.cleanup();
    }
  });

  it("reads a parked card as its idea, with where the earlier start's work is", async () => {
    const card = hive.createCard(projectId, "Parked", "Come back later.");
    db.addIssue(card.id, { foundIn: "build", where: "Design", problem: "Old problem", guess: "Old guess" });
    const at = new Date(Date.now() + 5000).toISOString();
    db.addEvent(card.id, "park", { lane: "build", branch: "hive/parked", specPath: SPEC }, "ev-park", at);
    db.updateCard(card.id, { parkedAt: at });
    const text = await read(card.id);
    expect(text).toContain("Come back later.");
    expect(text).toContain(`That start's work is on branch hive/parked, its spec at ${SPEC}.`);
    for (const part of ["Old problem", "## Brief", "## Spec"]) expect(text).not.toContain(part);
  });

  it("says where the spec stands: a draft, open again, not written", async () => {
    const card = hive.createCard(projectId, "Standing", "Spec states.");
    db.updateCard(card.id, { lane: "spec", specPath: SPEC, worktreePath: worktree("Spec text.\n") });
    expect(await read(card.id)).toContain("## Spec\nA draft, not signed off yet.");
    db.addEvent(card.id, "spec", { path: SPEC, text: "Spec text.\n" }, "ev-spec");
    expect(await read(card.id)).toContain("## Spec\nSigned off before, and open again in Spec");
    db.updateCard(card.id, { worktreePath: worktree(null) });
    expect(await read(card.id)).toContain("It isn't written yet.");
  });

  it("reads a landed card's spec at its commit, and says why when git can't", async () => {
    mkdirSync(dirname(join(repo.root, SPEC)), { recursive: true });
    writeFileSync(join(repo.root, SPEC), "# Landed\n\nSettled: 12.\n");
    repo.git("add", "-A");
    repo.git("commit", "-q", "-m", "Add the font spec");
    const commit = repo.git("rev-parse", "HEAD").trim();
    const landed = { commit, subject: "Add the font spec", base: "main", remote: false, checkout: "updated" };
    const card = hive.createCard(projectId, "Landed", "It landed.");
    db.updateCard(card.id, { lane: "done", specPath: SPEC, landed });
    db.addEvent(card.id, "landed", landed, "ev-landed", "2026-12-11T10:00:00.000Z");
    const text = await read(card.id);
    expect(text).toContain(`Landed: commit ${commit} “Add the font spec” on main, landed 2026-12-11`);
    expect(text).toContain(`As it landed.\nThe file: git show ${commit}:${SPEC}`);
    expect(text).toContain("Settled: 12.");

    const lost = hive.createCard(projectId, "Lost", "No commit.");
    db.updateCard(lost.id, { lane: "done", specPath: SPEC, landed: { ...landed, commit: "0".repeat(40) } });
    expect(await read(lost.id)).toContain("It can't be read: ");
  });

  it("reads a landed card that still owes a step from its worktree", async () => {
    const card = hive.createCard(projectId, "Owes", "A step is left.");
    db.updateCard(card.id, {
      lane: "ship", specPath: SPEC, worktreePath: worktree("Kept until the step is done.\n"),
      landed: { commit: "abc1234", subject: "Owes", base: "main", remote: false, checkout: "updated" },
    });
    expect(await read(card.id)).toContain("Kept until the step is done.");
  });

  it("reads a dropped card's spec from the copy Drop kept", async () => {
    const card = hive.createCard(projectId, "Dropped", "Not worth it.");
    db.addEvent(card.id, "spec", { path: SPEC, text: "The dropped spec.\n" }, "ev-spec");
    db.updateCard(card.id, {
      lane: "done", specPath: SPEC, branch: "hive/dropped",
      dropped: { at: "2026-12-11T10:00:00.000Z", from: "check", branchesGone: null },
    });
    const text = await read(card.id);
    expect(text).toContain("Dropped: from Check, dropped 2026-12-11. Its work isn't on main.");
    expect(text).toContain(`The file: git show hive/dropped:${SPEC}`);
    expect(text).toContain("The dropped spec.");
    expect(await tools.listCards()).toContain("“Dropped” · Done · dropped 2026-12-11");
  });

  it("lists Done cards last, with the day each landed", async () => {
    const done = hive.createCard(projectId, "Landed", "It landed.");
    const idea = hive.createCard(projectId, "Idea", "Later.");
    const landed = { commit: "abc1234", subject: "Landed", base: "main", remote: false, checkout: "updated" };
    db.updateCard(done.id, { lane: "done", landed });
    db.addEvent(done.id, "landed", landed, "ev-landed", "2026-12-11T10:00:00.000Z");
    expect((await tools.listCards()).split("\n").slice(1)).toEqual([
      `- ${idea.id} · “Idea” · Ideas`, `- ${done.id} · “Landed” · Done · landed 2026-12-11`,
    ]);
  });

  it("is pre-allowed on the hive's server, with an activity line", () => {
    expect(mcpOptions({ hiveTools: tools }).allowedTools).toContain("mcp__hive__read_card");
    expect(describeTool("mcp__hive__read_card", {}, "/w")).toBe("reading a card…");
  });

  describe("a spec too long to send whole", () => {
    const LONG = `# Long\n\n${"x".repeat(READ_LIMIT)}\n`;
    let card: string;
    beforeEach(() => {
      card = hive.createCard(projectId, "Long", "A long one.").id;
      db.updateCard(card, { lane: "build", specPath: SPEC, worktreePath: worktree(LONG) });
    });
    const summarizer = async (): Promise<FakeTurn> => {
      await waitFor(() => runner.last.request.role.name === "spec-summarizer");
      return runner.last;
    };
    const summaries = () => runner.turns.filter((t) => t.request.role.name === "spec-summarizer");

    it("gives a summary from a session with no tools, once per text", async () => {
      const reading = read(card);
      const turn = await summarizer();
      expect(turn.request).toMatchObject({ noTools: true, strictMcp: true, resume: false, outputFormat: SPEC_SUMMARY_SCHEMA });
      expect(turn.request.message).toContain(LONG);
      expect(await turn.handlers.canUseTool("Read", {}, {} as never)).toMatchObject({ behavior: "deny" });
      await turn.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "Max 24, per printer." } });
      const text = await reading;
      expect(text).toContain("This is a summary: read the file for its exact words.\n\nMax 24, per printer.");
      expect(text).not.toContain("xxxxx");
      expect(await read(card)).toContain("Max 24, per printer.");
      expect(summaries()).toHaveLength(1);
      // A changed spec is summarized again.
      writeFileSync(join(db.getCard(card)!.worktreePath!, SPEC), `${LONG}More.\n`);
      const again = read(card);
      await waitFor(() => summaries().length === 2);
      await runner.last.end({ kind: "ok", report: { status: "blocked", blockedReason: "No spec here", summary: "" } });
      expect(await again).toContain("there is no summary. No spec here. Read the file.");
    });

    it("gives the file and the reason when the summary fails, and tries again on the next read", async () => {
      const reading = read(card);
      await (await summarizer()).end({ kind: "error", message: "The process ended" });
      const text = await reading;
      expect(text).toContain("The spec is too long to send whole, and there is no summary. The process ended. Read the file.");
      expect(text).toContain(`The file: ${join(db.getCard(card)!.worktreePath!, SPEC)}`);
      const again = read(card);
      await waitFor(() => summaries().length === 2);
      await runner.last.end({ kind: "ok", report: null });
      expect(await again).toContain("The summary's session didn't report.");
    });

    it("stops one that takes too long", async () => {
      const reading = read(card);
      const turn = await summarizer();
      timers.find((t) => t.ms === SUMMARY_LIMIT_MS)!.run();
      expect(await reading).toContain("It took longer than 90 s and was stopped.");
      expect(turn.interrupted).toBe(true);
    });

    it("starts none while the plan's limit holds or a restart waits, and its own hit holds the hive", async () => {
      gate.raise();
      expect(await read(card)).toContain("there is no summary. The hive is about to restart.");
      gate.lower();
      const reading = read(card);
      await (await summarizer()).end({
        kind: "error", message: "limit",
        apiError: { kind: "limit", text: "You've hit your limit", limit: { type: "five_hour", resetsAt: null } } as never,
      });
      expect(await reading).toContain("You've hit your limit.");
      expect(limit.standing()).toMatchObject({ type: "five_hour" });
      expect(await read(card)).toContain("there is no summary. The 5-hour limit holds.");
      expect(summaries()).toHaveLength(1);
    });
  });
});
