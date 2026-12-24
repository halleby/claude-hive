// Check's tester (docs/specs/2026-12-02-tester-in-check-for-web-apps.md), as the fork runs it
// (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md): one starter for every tester turn, Pause, the
// restart's gate, the plan's limit and the startup's put back. Driven through a fake runner, a fake app runner and fake
// ports on a throwaway repo, with the local data set aside and put back for real. Ported from Martin's tester.test.ts.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LANES, type ChatItem, type Lane, type SeedRun } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, HttpError, testDataBlock } from "./hive";
import { fakeApps } from "./preview/apps";
import { setAside } from "./preview/localData";
import { fakePorts } from "./preview/ports";
import { RestartGate } from "./restart/gate";
import type { Role, TurnOutcome } from "./sessions/types";
import { FakeProbe, FakeRunner, type FakeTurn, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult, waitsOnYou } from "./testing";
import { LimitHold, type Schedule } from "./usage/limitHold";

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
const review = (bugs: { where: string; problem: string }[] = []) => ({
  status: "done", blockedReason: null, summary: bugs.length ? "Found bugs." : "Looks right.", bugs, issues: [],
});
const clampBug = { where: "src/fonts.ts:4", problem: "Sizes above 48 aren't clamped." };

const BULLETS = [
  "**Open:** the printer settings show a size field.",
  "**Save:** a saved size stays after a reload.",
  "**Clamp:** 60 becomes 48.",
];
const spec = (bullets: string[] = BULLETS) => [
  "# Printer font size", "", "## Outcome", "", "**What you get:**", "", "- A size per printer.", "",
  ...(bullets.length ? ["**How to verify:**", "", ...bullets.map((b) => `- ${b}`), ""] : []),
  "## Design", "", "The spec.", "",
].join("\n");

/** A setup whose app has a page to open on the card's first port. */
const webSetup = (port: number, extra: object[] = []) => ({
  status: "done", blockedReason: null, installed: "npm install", test: "npm test", shared: [], notes: "",
  start: [
    { what: "the app", command: "npm run dev", dir: ".", port, url: `http://localhost:${port}/`, open: true },
    ...extra,
  ],
});

/** The tester's report, one result per bullet in order. */
const tested = (results: ("pass" | "fail" | "cant-verify")[], extra: object = {}) => ({
  status: "done", blockedReason: null, summary: "Checked in a browser.", mockup: "", issues: [], shared: [],
  bullets: results.map((result, i) => ({ n: i + 1, result, evidence: `Bullet ${i + 1}: ${result}.` })),
  ...extra,
});

/** A captured timer: each wait the code asks for, fired by hand. */
function captured() {
  const timers: { fn: () => void; done: boolean }[] = [];
  const timer: Schedule = (_ms, fn) => {
    const t = { fn, done: false };
    timers.push(t);
    return () => (t.done = true);
  };
  const fire = () => {
    const t = timers.filter((x) => !x.done).at(-1);
    if (!t) throw new Error("No timer is pending");
    t.done = true;
    t.fn();
  };
  return { timer, fire };
}

// Windows: a Try it card's app after a restart took up to 48.0 s beside three other full suites, so 2× that, rounded up
// (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
describe("Check's tester", { timeout: process.platform === "win32" ? 100_000 : 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let hub: EventHub;
  let apps: ReturnType<typeof fakeApps>;
  let ports: ReturnType<typeof fakePorts>;
  let dataDir: string;
  let limit: LimitHold;
  let gate: RestartGate;
  let apiTimers: ReturnType<typeof captured>;
  let RESET: string;
  /** The git service the hive uses: the real one, or one whose listing of local files a test holds back. */
  let gitService: typeof git;

  const role = (name: string): Role =>
    ({ name, model: name === "tester" ? "sonnet" : "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = () => {
    apiTimers = captured();
    limit = new LimitHold({ db, timer: captured().timer });
    return new Hive({
      db, hub, git: gitService, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-05",
      apps, ports, dataDir, hiveUrl: "http://localhost:5210", limit, timer: apiTimers.timer, gate,
    });
  };

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    runner.holdSetup = true;
    hub = new EventHub();
    format = makeSpecFormat();
    repo = makeRepo();
    // The app's local database is git-ignored, as a real one is.
    writeFileSync(join(repo.root, ".gitignore"), "data/\n");
    repo.git("add", "-A");
    repo.git("commit", "-q", "-m", "ignore data");
    apps = fakeApps();
    ports = fakePorts();
    gate = new RestartGate();
    gitService = git;
    dataDir = mkdtempSync(join(tmpdir(), "hive-tester-data-"));
    RESET = new Date(Math.ceil((Date.now() + 72 * 60_000) / 60_000) * 60_000).toISOString();
    hive = newHive();
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;
  /** The hive's notes on the card, in every lane or in one, oldest first within a lane. */
  const notes = (id: string, lanes: Lane[] = LANES.map((l) => l.id)) =>
    Object.values(db.chatsByLane(id, lanes)).flat()
      .flatMap((c: ChatItem) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  const errors = (id: string) => hive.card(id).chat.filter((c) => c.kind === "error");
  const lastLine = (id: string) => hive.card(id).chat.at(-1)!;
  const setAsideFolder = (id: string) => join(dataDir, "set-aside", id);
  /** The status and words a call is refused with. */
  async function refusal(call: () => unknown): Promise<[number, string] | null> {
    try {
      await call();
    } catch (error) {
      if (error instanceof HttpError) return [error.status, error.message];
      throw error;
    }
    return null;
  }

  /**
   * A card through Build into Check, its first reviewer running. `setup` is the setup's report for the card's first
   * port; `localDb` is written to the worktree's git-ignored data/dev.db once it's set up.
   */
  async function inCheck(options: { setup?: (port: number) => object; bullets?: string[]; localDb?: string } = {}) {
    const setup = options.setup ?? ((port: number) => webSetup(port));
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => runner.setupTurns.length === 1);
    await runner.setupTurns[0]!.end({ kind: "ok", report: setup(hive.card(card.id).port!) });
    await waitFor(() => hive.card(card.id).setup?.status !== "running");
    // A failed setup reads as one that failed in Build, so Build doesn't run it once more
    // (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
    const ended = hive.card(card.id).setup!;
    if (ended.status === "failed") db.updateCard(card.id, { setup: { ...ended, endedIn: "build" } });
    const worktree = hive.card(card.id).worktreePath!;
    mkdirSync(join(worktree, "data"), { recursive: true });
    writeFileSync(join(worktree, "data", "dev.db"), options.localDb ?? "as the build left it");
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(card.id);
    writeFileSync(join(worktree, detail.spec!.path), withResult(spec(options.bullets)));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(card.id);
    const planner = runner.last;
    planner.handlers.onSessionCreated();
    await planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    await developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer").length === 1);
    const reviewer = lastOf("reviewer");
    reviewer.handlers.onSessionCreated();
    return { id: card.id, worktree, reviewer, developer, localDb: join(worktree, "data", "dev.db") };
  }

  /** The reviewer's turn ends with this report; waits until the tester runs, or the round has landed. */
  async function reviewerEnds(id: string, reviewer: FakeTurn, outcome: TurnOutcome = { kind: "ok", report: review() }) {
    const testers = turnsOf("tester").length;
    await reviewer.end(outcome);
    await waitFor(() =>
      turnsOf("tester").length > testers || hive.card(id).checkRun === null || waitsOnYou(hive.card(id)) ||
      db.getCard(id)!.waiting !== null);
    const tester = turnsOf("tester").length > testers ? lastOf("tester") : null;
    tester?.handlers.onSessionCreated();
    return tester;
  }

  /** A card in Check whose tester runs. */
  async function testing(options: Parameters<typeof inCheck>[0] = {}) {
    const s = await inCheck(options);
    const tester = await reviewerEnds(s.id, s.reviewer);
    if (!tester) throw new Error("The tester didn't start");
    return { ...s, tester };
  }

  /** The tester's turn ends; waits until the hive has routed the card. */
  async function testerEnds(id: string, tester: FakeTurn, outcome: TurnOutcome) {
    await tester.end(outcome);
    await waitFor(() => hive.card(id).lane !== "check" || waitsOnYou(hive.card(id)) || db.getCard(id)!.waiting !== null);
  }

  describe("a passing card", () => {
    it("runs the tester after the reviewer, on the app the hive starts, and lands the round once with both parts", async () => {
      const { id, reviewer, worktree, localDb } = await inCheck();
      const events: string[] = [];
      hub.subscribe((e) => {
        if (e.type === "check.updated" && e.cardId === id) events.push(e.checkRun ? "run" : "landed");
      });
      const tester = (await reviewerEnds(id, reviewer))!;

      // The reviewer's part waits on the card; nothing landed yet.
      const card = hive.card(id);
      expect(card.lane).toBe("check");
      expect(card.check).toBeNull();
      expect(card.checkRun).toMatchObject({
        round: 1, reviewer: { summary: "Looks right.", bugs: [], smallBugs: [], issues: [] },
        bullets: BULLETS.map((b) => ({ markdown: b, key: b })), url: `http://localhost:${card.port}/`,
      });
      expect(events[0]).toBe("run");
      expect(notes(id)).toContain("Round 1: the reviewer found no bugs.");
      // The ports swept from inside the worktree, the data set aside, the app started, the note.
      expect(ports.stopped.some((s) => s.worktree === worktree && s.ports[0] === card.port)).toBe(true);
      expect(existsSync(join(setAsideFolder(id), "entries.json"))).toBe(true);
      expect(apps.started).toHaveLength(1);
      expect(apps.started[0]!.entries[0]).toMatchObject({ what: "the app", port: card.port });
      expect(notes(id)).toContain(
        `The worktree's local data is set aside, and the app is starting on port ${card.port} for the tester.`);
      expect(notes(id)).toContain("The tester is checking the spec's 3 How-to-verify bullets in a browser.");
      expect(card.state).toBe("working");

      // The session: Check's tester, its bullets numbered, its own browser and none of yours.
      expect(db.getSession(tester.request.sessionId)).toMatchObject({ lane: "check", role: "tester", label: "round 1" });
      expect(tester.request.message).toContain(`1. ${BULLETS[0]}`);
      expect(tester.request.message).toContain(`3. ${BULLETS[2]}`);
      expect(tester.request.message).toContain(`the app: http://localhost:${card.port}/ (the one to open)`);
      expect(tester.request.outputFormat).toBeDefined();
      expect(tester.request.strictMcp).toBe(true);
      const browser = tester.request.mcp!.browser!;
      expect(browser.command).toBe(process.execPath);
      expect(browser.args).toEqual(expect.arrayContaining(["--headless", "--isolated", "--output-dir"]));
      const output = browser.args[browser.args.indexOf("--output-dir") + 1]!;
      expect(output.startsWith(worktree)).toBe(false);
      expect(existsSync(output)).toBe(true);

      // The tester saves data in the app meanwhile.
      writeFileSync(localDb, "saved by the tester");
      writeFileSync(join(worktree, "data", "new.db"), "made by the tester");
      const sweeps = ports.stopped.length;
      const clears = apps.calls.filter((c) => c === `clear ${id}`).length;

      await testerEnds(id, tester, { kind: "ok", report: tested(["pass", "pass", "pass"]) });
      const landed = hive.card(id);
      expect(landed.lane).toBe("tryit");
      expect(landed.checkRun).toBeNull();
      expect(landed.check).toMatchObject({
        round: 1, summary: "Looks right.", bugs: [], smallBugs: [],
        tester: { outcome: "checked", summary: "Checked in a browser.", app: [], shared: [] },
      });
      expect(landed.check!.tester!.bullets.map((b) => [b.n, b.key, b.text, b.result])).toEqual([
        [1, BULLETS[0], BULLETS[0], "pass"], [2, BULLETS[1], BULLETS[1], "pass"], [3, BULLETS[2], BULLETS[2], "pass"],
      ]);
      expect(landed.history.checks).toHaveLength(1);
      expect(events.at(-1)).toBe("landed");
      // The app cleared and the ports swept again after the turn.
      expect(apps.calls.filter((c) => c === `clear ${id}`).length).toBeGreaterThan(clears);
      expect(ports.stopped.slice(sweeps).some((s) => s.worktree === worktree && s.ports[0] === card.port)).toBe(true);
      // The data is back as the build left it, the copy and the browser's folder gone.
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
      expect(existsSync(join(worktree, "data", "new.db"))).toBe(false);
      expect(existsSync(setAsideFolder(id))).toBe(false);
      expect(existsSync(output)).toBe(false);
      expect(apps.stopped).toContain(id);
      expect(notes(id)).toContain(
        "The tester is done. The app is stopped, and the worktree's local data is back as the build left it.");
      expect(notes(id)).toContain("Round 1: no bugs. The tester passed 3 bullets.");
      expect(notes(id)).toContain("The tester passed all 3 How-to-verify bullets. The test guide lists them.");
    });

    it("counts what the tester couldn't verify in the round's note, and on the way into Try it", async () => {
      const { id, tester } = await testing();
      await testerEnds(id, tester, { kind: "ok", report: tested(["pass", "cant-verify", "pass"]) });
      expect(notes(id)).toContain("Round 1: no bugs. The tester passed 2 bullets and couldn't verify 1.");
      expect(notes(id)).toContain("The tester passed 2 of the 3 How-to-verify bullets. 1 is yours to try, in the test guide.");
    });

    it("joins the report to the bullets by number: a missing one can't be verified", async () => {
      const { id, tester } = await testing();
      await testerEnds(id, tester, {
        kind: "ok",
        report: { ...tested([]), bullets: [{ n: 2, result: "pass", evidence: "Kept." }, { n: 9, result: "fail", evidence: "?" }] },
      });
      const bullets = hive.card(id).check!.tester!.bullets;
      expect(bullets.map((b) => b.result)).toEqual(["cant-verify", "pass", "cant-verify"]);
      expect(bullets.map((b) => b.key)).toEqual(BULLETS);
      expect(bullets[0]!.evidence).toBe("The tester didn't report on this bullet.");
      expect(hive.card(id).lane).toBe("tryit");
    });

    it("stores both roles' spec issues with the round, and the tester is told the reviewer's", async () => {
      const { id, reviewer } = await inCheck();
      const reviewerIssue = { where: "Design", problem: "The spec names a table that doesn't exist.", guess: "prefs.json" };
      const tester = (await reviewerEnds(id, reviewer, {
        kind: "ok", report: { ...review(), issues: [reviewerIssue] },
      }))!;
      expect(tester.request.message).toContain("Design: The spec names a table that doesn't exist.");
      expect(hive.card(id).issues).toHaveLength(0);
      const testerIssue = { where: "Outcome", problem: "Bullet 3 can't be carried out as written.", guess: "Clamps at 40." };
      await tester.end({ kind: "ok", report: tested(["pass", "pass", "cant-verify"], { issues: [testerIssue] }) });
      // Open issues are judged in Check before the card moves on.
      await waitFor(() => turnsOf("spec-writer").length > 1);
      expect(hive.card(id).issues.map((i) => [i.foundIn, i.where])).toEqual([["check", "Design"], ["check", "Outcome"]]);
      // The round keeps who reported what: the reviewer's are its own, the tester's ride in its part.
      const record = hive.card(id).history.checks[0]!;
      expect(record.issues.map((i) => i.where)).toEqual(["Design"]);
      expect(record.tester!.issues.map((i) => i.where)).toEqual(["Outcome"]);
      expect(hive.card(id).check!.tester!.issues).toEqual([testerIssue]);
      expect(hive.card(id).checkRun).toBeNull();
    });
  });

  describe("a failing bullet", () => {
    it("goes back to Build in one trip with the reviewer's bugs, and the next reviewer checks it's fixed", async () => {
      const { id, reviewer } = await inCheck();
      const tester = (await reviewerEnds(id, reviewer, { kind: "ok", report: review([clampBug]) }))!;
      // The tester runs even after the reviewer found bugs.
      expect(notes(id)).toContain("Round 1: the reviewer found 1 bug.");
      await tester.end({ kind: "ok", report: tested(["pass", "fail", "pass"]) });
      await waitFor(() => turnsOf("developer").length === 2);

      expect(hive.card(id).lane).toBe("build");
      expect(notes(id)).toContain("Round 1 found 2 bugs, 1 from the tester. Back to the developer.");
      const message = lastOf("developer").request.message;
      expect(message).toContain("src/fonts.ts:4: Sizes above 48 aren't clamped.");
      expect(message).toContain(`How to verify 2: ${BULLETS[1]}`);
      expect(message).toContain("Bullet 2: fail.");
      expect(message).toContain("The tester checked the How-to-verify bullets in a browser");

      lastOf("developer").handlers.onSessionCreated();
      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 2);
      const next = lastOf("reviewer").request.message;
      expect(next).toContain("Round 1 found these bugs. Check that each one is fixed");
      expect(next).toContain("How to verify 2");
    });

    it("starts a new reviewer on Retry after a stopped reviewer", async () => {
      const { id, reviewer } = await inCheck();
      await hive.stop(id);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The reviewer was stopped.", actions: ["retry"] });
      hive.retry(id);
      expect(turnsOf("reviewer")).toHaveLength(2);
      expect(turnsOf("tester")).toHaveLength(0);
      expect(reviewer.interrupted).toBe(true);
    });

    it("starts a new tester for the same round on Retry after a stopped one, without the reviewer again", async () => {
      const { id, tester } = await testing();
      await hive.stop(id);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The tester was stopped.", actions: ["retry"] });
      expect(tester.interrupted).toBe(true);
      expect(hive.card(id).checkRun?.reviewer).not.toBeNull();
      expect(existsSync(setAsideFolder(id))).toBe(false);
      expect(apps.status(id)).toEqual([]);

      hive.retry(id);
      await waitFor(() => turnsOf("tester").length === 2);
      expect(turnsOf("reviewer")).toHaveLength(1);
      expect(lastOf("tester").request.sessionId).not.toBe(tester.request.sessionId);
      expect(lastOf("tester").request.message).toContain("Check round 1");
      expect(apps.started).toHaveLength(2);
    });

    it("starts a new tester on Retry after a failed one", async () => {
      const { id, tester } = await testing();
      await testerEnds(id, tester, { kind: "error", message: "Boom" });
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The tester failed: Boom", actions: ["retry"] });
      hive.retry(id);
      await waitFor(() => turnsOf("tester").length === 2);
      expect(turnsOf("reviewer")).toHaveLength(1);
    });

    it("offers Retry and Move on past a blocked tester, and Move on lands the round as it stands, then Try it", async () => {
      const { id, tester, localDb } = await testing();
      writeFileSync(localDb, "changed");
      await testerEnds(id, tester, { kind: "ok", report: { status: "blocked", blockedReason: "No user to log in with." } });
      expect(lastLine(id)).toMatchObject({
        kind: "error", message: "The tester couldn't check the bullets: No user to log in with.", actions: ["retry", "move-on"],
      });
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");

      await hive.moveOn(id);
      await waitFor(() => hive.card(id).lane === "tryit");
      const check = hive.card(id).check!;
      expect(check.tester).toMatchObject({ outcome: "didnt-finish" });
      expect(check.tester!.bullets.every((b) => b.result === "cant-verify")).toBe(true);
      expect(check.tester!.bullets[0]!.evidence).toContain("No user to log in with.");
      expect(hive.card(id).checkRun).toBeNull();
    });

    it("offers Retry and Move on when the tester returns no report", async () => {
      const { id, tester } = await testing();
      await testerEnds(id, tester, { kind: "ok" });
      expect(lastLine(id)).toMatchObject({ message: "The tester didn't return a report.", actions: ["retry", "move-on"] });
    });

    // docs/changelog/2026-12-10-upstream-through-013e445.md: Retry sends the same message, so Move on stays.
    it("says a hook blocked the tester's message, with Retry and Move on", async () => {
      const { id, tester } = await testing();
      const reason = "Sonar detected secrets in prompt";
      await testerEnds(id, tester, { kind: "error", message: `A UserPromptSubmit hook blocked the message: ${reason}`, blockedByHook: reason });
      expect(lastLine(id)).toMatchObject({
        kind: "error",
        message: "A UserPromptSubmit hook blocked the message to the tester, so the tester never started: Sonar detected secrets in prompt.",
        actions: ["retry", "move-on"],
      });
    });

    it("judges the round's open issues as built when Move on passes a tester that didn't finish", async () => {
      const { id, reviewer } = await inCheck();
      const issue = { where: "Design", problem: "The spec names a table that doesn't exist.", guess: "prefs.json" };
      const tester = (await reviewerEnds(id, reviewer, { kind: "ok", report: { ...review(), issues: [issue] } }))!;
      await testerEnds(id, tester, { kind: "ok" });
      const writers = turnsOf("spec-writer").length;
      await hive.moveOn(id);
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      expect(hive.card(id).lane).toBe("check");
      expect(lastOf("spec-writer").request.message).toContain("The spec names a table that doesn't exist.");
      expect(hive.card(id).check!.tester!.outcome).toBe("didnt-finish");
    });
  });

  describe("no page to open", () => {
    it("runs the reviewer alone for a setup with no address, with a note, and lands the round as no-page", async () => {
      const { id, reviewer } = await inCheck({
        setup: (port) => ({ ...webSetup(port), start: [{ what: "the cli", command: "node cli.js", dir: ".", port, url: null }] }),
      });
      await reviewerEnds(id, reviewer);
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(turnsOf("tester")).toHaveLength(0);
      // Nothing was set aside or started for a tester: the one app start is Try it's own.
      expect(existsSync(join(dataDir, "set-aside"))).toBe(false);
      await waitFor(() => apps.started.length === 1);
      expect(notes(id).some((n) => n.includes("for the tester"))).toBe(false);
      expect(notes(id)).toContain("The worktree's setup has no page to open, so the reviewer checks alone.");
      expect(hive.card(id).check!.tester).toMatchObject({ outcome: "no-page", bullets: [] });
    });

    it("lands a failed setup's round with every bullet can't verify and the setup's reason", async () => {
      const { id, reviewer } = await inCheck({
        setup: () => ({ status: "blocked", blockedReason: "npm install failed." }),
      });
      await reviewerEnds(id, reviewer);
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(turnsOf("tester")).toHaveLength(0);
      const tester = hive.card(id).check!.tester!;
      expect(tester.outcome).toBe("setup-failed");
      expect(tester.bullets).toHaveLength(3);
      expect(tester.bullets.map((b) => b.key)).toEqual(BULLETS);
      expect(tester.bullets.every((b) => b.result === "cant-verify" && b.evidence.includes("npm install failed."))).toBe(true);
    });

    it("lands nothing-to-check when the spec has no How-to-verify bullets and there's no kept mockup", async () => {
      const { id, reviewer } = await inCheck({ bullets: [] });
      await reviewerEnds(id, reviewer);
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(turnsOf("tester")).toHaveLength(0);
      expect(hive.card(id).check!.tester!.outcome).toBe("nothing-to-check");
    });

    it("waits for a setup that's still running, and starts once it ends", async () => {
      const { id, reviewer } = await inCheck();
      await hive.stop(id);
      await waitFor(() => waitsOnYou(hive.card(id)));
      // Prepare it again while nothing runs in Check, then Retry: the reviewer runs beside the setup.
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      hive.retry(id);
      const second = lastOf("reviewer");
      second.handlers.onSessionCreated();
      await second.end({ kind: "ok", report: review() });
      await waitFor(() => notes(id).includes("The tester waits for the worktree's setup to finish."));
      expect(turnsOf("tester")).toHaveLength(0);
      expect(hive.card(id).state).toBe("working");
      expect(reviewer.interrupted).toBe(true);

      await runner.setupTurns[1]!.end({ kind: "ok", report: webSetup(hive.card(id).port!) });
      await waitFor(() => turnsOf("tester").length === 1);
      expect(apps.started).toHaveLength(1);
    });

    /** A card whose tester waits for the setup Prepare it again started. */
    async function testerWaitsForSetup() {
      const s = await inCheck();
      await hive.stop(s.id);
      await waitFor(() => waitsOnYou(hive.card(s.id)));
      hive.setupAgain(s.id);
      await waitFor(() => runner.setupTurns.length === 2);
      hive.retry(s.id);
      const second = lastOf("reviewer");
      second.handlers.onSessionCreated();
      await second.end({ kind: "ok", report: review() });
      await waitFor(() => notes(s.id).includes("The tester waits for the worktree's setup to finish."));
      return s;
    }

    it("stops the tester when Stop is pressed while it waits for the setup, ending the setup, and Retry starts it", async () => {
      const { id } = await testerWaitsForSetup();
      const setup = runner.setupTurns[1]!;
      await hive.stop(id);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(setup.interrupted).toBe(true);
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The tester was stopped.", actions: ["retry"] });
      // Nothing moved on and nothing landed: the round waits for its tester.
      expect(hive.card(id).lane).toBe("check");
      expect(hive.card(id).check).toBeNull();
      expect(hive.card(id).checkRun?.reviewer).not.toBeNull();
      expect(turnsOf("tester")).toHaveLength(0);
      expect(apps.started).toHaveLength(0);
      // The setup that worked before stays, so Retry runs the tester.
      expect(hive.card(id).setup?.status).toBe("done");
      hive.retry(id);
      await waitFor(() => turnsOf("tester").length === 1);
      expect(turnsOf("reviewer")).toHaveLength(2);
    });

    // docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md: a Park whose git step fails leaves the card as Stop would.
    it("stops a tester that waits for the setup as Stop does, when Park's git step fails, instead of landing the round", async () => {
      hive.close();
      gitService = {
        ...git,
        commitAll: async (worktree: string, message: string) => {
          if (message.startsWith("Parked")) throw new Error("disk full");
          return git.commitAll(worktree, message);
        },
      };
      hive = newHive();
      const { id } = await testerWaitsForSetup();
      const setup = runner.setupTurns[1]!;
      expect((await refusal(() => hive.park(id)))?.[0]).toBe(409);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(setup.interrupted).toBe(true);
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The tester was stopped.", actions: ["retry"] });
      // Nothing landed untested: the round waits for its tester, and Retry runs it.
      expect(hive.card(id).lane).toBe("check");
      expect(hive.card(id).check).toBeNull();
      expect(hive.card(id).checkRun?.reviewer).not.toBeNull();
      expect(turnsOf("tester")).toHaveLength(0);
      hive.retry(id);
      await waitFor(() => turnsOf("tester").length === 1);
    });
  });

  describe("the app", () => {
    it("starts no tester when the entry to open doesn't come up, and its process is a bug", async () => {
      apps.behave("the app", "fail");
      const { id, reviewer } = await inCheck();
      await reviewerEnds(id, reviewer);
      await waitFor(() => turnsOf("developer").length === 2);
      expect(turnsOf("tester")).toHaveLength(0);
      const tester = hive.card(id).check!.tester!;
      expect(tester.outcome).toBe("app-failed");
      expect(tester.reason).toContain("The app didn't start");
      expect(tester.app).toEqual([{ what: "the app", reason: "Stopped (exit 1).", output: ["Error: listen EADDRINUSE", "at Server.listen"] }]);
      expect(tester.bullets.every((b) => b.result === "cant-verify")).toBe(true);
      expect(lastOf("developer").request.message).toContain("The app: the app: Stopped (exit 1).");
      expect(lastOf("developer").request.message).toContain("Error: listen EADDRINUSE");
      expect(existsSync(setAsideFolder(id))).toBe(false);
    });

    it("lands a refused entry to open as can't verify with the refusal, and no bug", async () => {
      const { id, reviewer } = await inCheck({ setup: () => webSetup(5900) });
      await reviewerEnds(id, reviewer);
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(turnsOf("tester")).toHaveLength(0);
      const tester = hive.card(id).check!.tester!;
      expect(tester.outcome).toBe("app-failed");
      expect(tester.app).toEqual([]);
      expect(tester.reason).toContain("Prepare it again");
      expect(tester.bullets[0]!.evidence).toContain("Its port 5900 is outside the card's ports. Prepare it again.");
    });

    it("runs the tester when another entry doesn't come up, and that process is a bug", async () => {
      apps.behave("the worker", "fail");
      const { id, tester } = await testing({
        setup: (port) => webSetup(port, [{ what: "the worker", command: "node w.js", dir: ".", port: port + 1, url: null }]),
      });
      expect(tester.request.message).toContain("These processes didn't come up.");
      expect(tester.request.message).toContain("- the worker: Stopped (exit 1).");
      await tester.end({ kind: "ok", report: tested(["pass", "pass", "pass"]) });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).check!.tester!.app.map((a) => a.what)).toEqual(["the worker"]);
      expect(notes(id)).toContain("Round 1 found 1 bug, from the tester. Back to the developer.");
    });

    it("never runs the setup's run-once for the tester: only the servers start", async () => {
      const install = { what: "Install the debug build", command: "adb install app.apk", dir: "." };
      const { id } = await testing({ setup: (port) => ({ ...webSetup(port), once: install }) });
      expect(apps.started).toHaveLength(1);
      expect(apps.onceRuns.filter((r) => r.cardId === id)).toEqual([]);
    });
  });

  describe("Claude's API", () => {
    const limitHit: () => TurnOutcome = () => ({
      kind: "error", message: "You've hit your 5-hour limit",
      apiError: { kind: "limit", error: "rate_limit", text: "You've hit your 5-hour limit", limit: { type: "five_hour", resetsAt: RESET } },
    });

    it("stops the app and puts the data back when the tester hits the limit, and begins the run again at the lift", async () => {
      const { id, tester, localDb } = await testing();
      writeFileSync(localDb, "changed");
      await testerEnds(id, tester, limitHit());
      expect(db.getCard(id)!.waiting).toMatchObject({ kind: "limit", what: "turn", sessionId: tester.request.sessionId });
      expect(hive.card(id).state).toBe("working");
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
      expect(apps.status(id)).toEqual([]);
      expect(apps.calls).toContain(`clear ${id}`);
      expect(existsSync(setAsideFolder(id))).toBe(false);

      hive.retryAll();
      await waitFor(() => turnsOf("tester").length === 2);
      const again = lastOf("tester");
      expect(again.request.sessionId).toBe(tester.request.sessionId);
      expect(again.request.message).toContain("Your last turn stopped at the plan's usage limit. Finish checking the bullets, then report.");
      expect(again.request.message).toContain("The hive started the app again");
      expect(apps.started).toHaveLength(2);
      expect(existsSync(join(setAsideFolder(id), "entries.json"))).toBe(true);
      expect(db.getCard(id)!.waiting).toBeNull();
    });

    it("holds the tester back with no app running while the limit holds, and begins its run at the lift", async () => {
      const { id, reviewer } = await inCheck();
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      await reviewerEnds(id, reviewer);
      expect(turnsOf("tester")).toHaveLength(0);
      expect(apps.started).toHaveLength(0);
      expect(existsSync(setAsideFolder(id))).toBe(false);
      expect(db.getCard(id)!.waiting).toMatchObject({ kind: "limit", started: false });
      expect(notes(id, ["check"]).at(-1)).toMatch(/^The 5-hour limit holds, so the tester doesn't start yet\./);

      hive.retryAll();
      await waitFor(() => turnsOf("tester").length === 1);
      expect(apps.started).toHaveLength(1);
      expect(lastOf("tester").request.message).toContain(`1. ${BULLETS[0]}`);
    });

    it("tries a passing failure again the same way: the run ends, and begins again before the same session", async () => {
      const { id, tester } = await testing();
      await testerEnds(id, tester, {
        kind: "error", message: "API Error: Overloaded", apiError: { kind: "passing", error: "overloaded", text: "API Error: Overloaded" },
      });
      expect(db.getCard(id)!.waiting).toMatchObject({ kind: "api", attempt: 1 });
      expect(apps.status(id)).toEqual([]);
      apiTimers.fire();
      await waitFor(() => turnsOf("tester").length === 2);
      expect(lastOf("tester").request.sessionId).toBe(tester.request.sessionId);
      expect(lastOf("tester").request.message).toContain("Your last turn stopped on an API error.");
      expect(apps.started).toHaveLength(2);
    });
  });

  describe("the run's guards", () => {
    it("refuses the tester's questions, and allows its browser", async () => {
      const { tester } = await testing();
      const signal = new AbortController().signal;
      const asked = await tester.handlers.canUseTool("AskUserQuestion", { questions: [] }, signal);
      expect(asked).toMatchObject({ behavior: "deny" });
      expect((asked as { message: string }).message).toContain("nobody to ask");
      expect(await tester.handlers.canUseTool("mcp__browser__browser_navigate", { url: "x" }, signal))
        .toMatchObject({ behavior: "allow" });
    });

    it("refuses Prepare it again while the reviewer runs and while the tester's run is under way", async () => {
      const { id, reviewer } = await inCheck();
      expect(() => hive.setupAgain(id)).toThrow("Check's round is under way");
      const tester = (await reviewerEnds(id, reviewer))!;
      expect(() => hive.setupAgain(id)).toThrow("Check's round is under way");
      await testerEnds(id, tester, { kind: "ok", report: tested(["pass", "pass", "pass"]) });
      expect(() => hive.setupAgain(id)).not.toThrow();
    });

    it("stops a run during its begin: the app's wait ends, the run ends, and Retry starts the tester", async () => {
      apps.behave("the app", "starting");
      const { id, reviewer, localDb } = await inCheck();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => apps.started.length === 1);
      expect(hive.card(id).state).toBe("working");
      expect(turnsOf("tester")).toHaveLength(0);

      await hive.stop(id);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The tester was stopped.", actions: ["retry"] });
      expect(turnsOf("tester")).toHaveLength(0);
      expect(apps.status(id)).toEqual([]);
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
      expect(existsSync(setAsideFolder(id))).toBe(false);

      apps.behave("the app", null);
      hive.retry(id);
      await waitFor(() => turnsOf("tester").length === 1);
    });

    // docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md: a Park whose git step fails leaves the card as Stop would.
    it("ends a run that hadn't reached its turn as Stop does, when Park's git step fails", async () => {
      hive.close();
      gitService = {
        ...git,
        commitAll: async (worktree: string, message: string) => {
          if (message.startsWith("Parked")) throw new Error("disk full");
          return git.commitAll(worktree, message);
        },
      };
      hive = newHive();
      apps.behave("the app", "starting");
      const { id, reviewer, localDb } = await inCheck();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => apps.started.length === 1);
      expect(turnsOf("tester")).toHaveLength(0);

      expect((await refusal(() => hive.park(id)))?.[0]).toBe(409);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The tester was stopped.", actions: ["retry"] });
      expect(hive.card(id)).toMatchObject({ lane: "check", check: null, checkRun: expect.objectContaining({ round: 1 }) });
      expect(apps.status(id)).toEqual([]);
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");

      apps.behave("the app", null);
      hive.retry(id);
      await waitFor(() => turnsOf("tester").length === 1);
    });

    it("drops the copy when the card is deleted during a run, without putting it back", async () => {
      const { id, tester } = await testing();
      expect(existsSync(join(setAsideFolder(id), "entries.json"))).toBe(true);
      await hive.deleteCard(id);
      expect(tester.interrupted).toBe(true);
      expect(existsSync(setAsideFolder(id))).toBe(false);
      expect(apps.stopped).toContain(id);
      expect(db.getCard(id)).toBeUndefined();
    });
  });

  // docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Pause, the restart gate and the limit.
  describe("Pause and Resume", () => {
    it("pauses during the tester's turn: Pause answers after the app stopped, the ports swept and the data put back", async () => {
      const { id, tester, worktree, localDb } = await testing();
      writeFileSync(localDb, "changed by the tester");
      writeFileSync(join(worktree, "data", "new.db"), "made by the tester");
      const sweeps = ports.stopped.length;
      const port = hive.card(id).port!;

      const summary = await hive.pause(id);

      expect(summary.state).toBe("paused");
      expect(tester.interrupted).toBe(true);
      expect(apps.calls).toContain(`clear ${id}`);
      expect(apps.status(id)).toEqual([]);
      expect(ports.stopped.slice(sweeps).some((s) => s.worktree === worktree && s.ports[0] === port)).toBe(true);
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
      expect(existsSync(join(worktree, "data", "new.db"))).toBe(false);
      expect(existsSync(setAsideFolder(id))).toBe(false);
      expect(db.getCard(id)!.paused).toMatchObject({
        turn: { what: "turn", sessionId: tester.request.sessionId, started: true }, stopped: "tester",
      });
      // A paused turn ends quietly: no error line, no Retry, the round not landed.
      expect(errors(id)).toEqual([]);
      expect(db.lastTurnFor(tester.request.sessionId)!.outcome).toBe("paused");
      expect(hive.card(id)).toMatchObject({ lane: "check", check: null, checkRun: expect.objectContaining({ round: 1 }) });
    });

    // docs/changelog/2026-12-23-a-slow-app-gets-a-second-start.md
    it("starts an app that was slow to come up once more, and the tester runs when it comes up", async () => {
      apps.behave("the app", "starting");
      const { id, reviewer } = await inCheck();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => apps.started.length === 1);
      apps.finish(id, "the app", false);
      await waitFor(() => apps.started.length === 2);
      expect(notes(id, ["check"])).toContain("The app didn't come up in time, so the hive starts it once more.");
      expect(turnsOf("tester")).toHaveLength(0);
      apps.finish(id, "the app", true);
      await waitFor(() => turnsOf("tester").length === 1);
    });

    it("reports an app that was slow twice as the bug it is, with no third start", async () => {
      apps.behave("the app", "starting");
      const { id, reviewer } = await inCheck();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => apps.started.length === 1);
      apps.finish(id, "the app", false);
      await waitFor(() => apps.started.length === 2);
      apps.finish(id, "the app", false);
      await waitFor(() => hive.card(id).lane !== "check");
      expect(turnsOf("tester")).toHaveLength(0);
      expect(notes(id, ["check"]).some((n) => n.startsWith("The app didn't start: the app: Didn't come up in"))).toBe(true);
    });

    it("refuses Pause while the tester's run begins, before its turn", async () => {
      apps.behave("the app", "starting");
      const { id, reviewer } = await inCheck();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => apps.started.length === 1);
      expect(turnsOf("tester")).toHaveLength(0);
      expect(await refusal(() => hive.pause(id))).toEqual([409, "The card is moving. Pause it in a moment."]);
      expect(db.getCard(id)!.paused).toBeNull();
      apps.finish(id, "the app", true);
      await waitFor(() => turnsOf("tester").length === 1);
    });

    it("resumes by beginning the run again, then the same session carries on, told it was paused and the app restarted", async () => {
      const { id, tester, localDb } = await testing();
      await hive.pause(id);
      const started = apps.started.length;

      await hive.resume(id);
      await waitFor(() => turnsOf("tester").length === 2);
      const again = lastOf("tester");
      expect(again.request.sessionId).toBe(tester.request.sessionId);
      expect(again.request.resume).toBe(true);
      expect(again.request.message).toContain("Your last turn stopped when the person paused the card.");
      expect(again.request.message).toContain("paused");
      expect(again.request.message).toContain("started the app again");
      expect(apps.started).toHaveLength(started + 1);
      expect(existsSync(join(setAsideFolder(id), "entries.json"))).toBe(true);
      expect(notes(id, ["check"])).toContain("You resumed the card. The tester carries on.");
      expect(db.lastTurnFor(again.request.sessionId)!.label).toBe("Resumed after a pause");

      // The tester carries on and lands the round, with the data back as the build left it.
      writeFileSync(localDb, "changed again");
      again.handlers.onSessionCreated();
      await testerEnds(id, again, { kind: "ok", report: tested(["pass", "pass", "pass"]) });
      expect(hive.card(id).lane).toBe("tryit");
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
    });

    it("holds a tester that would start on a paused card as its paused turn, with no run begun", async () => {
      apps.behave("the app", "starting");
      const { id, reviewer } = await inCheck();
      // The reviewer pauses with the card; Resume runs it, and its end starts the tester through the starter.
      await hive.pause(id);
      expect(reviewer.interrupted).toBe(true);
      expect(apps.started).toHaveLength(0);
      apps.behave("the app", null);
      await hive.resume(id);
      await waitFor(() => turnsOf("reviewer").length === 2);
      const again = lastOf("reviewer");
      again.handlers.onSessionCreated();
      await reviewerEnds(id, again);
      expect(turnsOf("tester")).toHaveLength(1);
      expect(apps.started).toHaveLength(1);
    });
  });

  describe("the restart's gate", () => {
    it("begins no run while the gate is up: the tester's turn is stored as a held row", async () => {
      const { id, reviewer } = await inCheck();
      gate.raise();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => db.heldForCard(id).length === 1);
      expect(turnsOf("tester")).toHaveLength(0);
      expect(apps.started).toHaveLength(0);
      expect(existsSync(setAsideFolder(id))).toBe(false);
      const row = db.heldForCard(id)[0]!;
      expect(db.getSession(row.sessionId!)).toMatchObject({ role: "tester", lane: "check" });
      expect(hive.liveWork().filter((w) => w.id === id)).toEqual([]);

      // Cancel: the held tester starts through its starter, which begins the run first.
      gate.lower();
      expect(hive.carryOnHeld("cancel")).toBe(1);
      await waitFor(() => turnsOf("tester").length === 1);
      expect(apps.started).toHaveLength(1);
      expect(existsSync(join(setAsideFolder(id), "entries.json"))).toBe(true);
      expect(lastOf("tester").request.sessionId).toBe(row.sessionId);
      expect(lastOf("tester").request.message).toContain(`1. ${BULLETS[0]}`);
    });

    it("counts a run with no turn yet in liveWork, and ends it before holding the turn when the gate closes mid-begin", async () => {
      apps.behave("the app", "starting");
      const { id, reviewer, localDb } = await inCheck();
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => apps.started.length === 1);
      expect(hive.liveWork().filter((w) => w.id === id)).toEqual([
        expect.objectContaining({ kind: "card", id, lane: "check", who: "tester", startedAt: null, asks: false, resumes: true }),
      ]);

      gate.raise();
      apps.finish(id, "the app", true);
      await waitFor(() => db.heldForCard(id).length === 1);
      expect(turnsOf("tester")).toHaveLength(0);
      // The run ended before the turn was stored: nothing runs and nothing stays set aside.
      expect(apps.status(id)).toEqual([]);
      expect(existsSync(setAsideFolder(id))).toBe(false);
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
      expect(hive.liveWork().filter((w) => w.id === id)).toEqual([]);
    });
  });

  describe("a restart mid-test", () => {
    it("puts the data back first, starts the app again, and resumes the tester once", async () => {
      const { id, tester, worktree, localDb } = await testing();
      writeFileSync(localDb, "changed by the tester");
      writeFileSync(join(worktree, "data", "new.db"), "made by the tester");
      hive.close();
      apps = fakeApps();
      ports = fakePorts();
      // What the app sees when it starts again: the data as the build left it.
      const seen: string[] = [];
      const start = apps.start.bind(apps);
      apps.start = (...args) => {
        seen.push(readFileSync(localDb, "utf8"));
        start(...args);
      };
      hive = newHive();
      await hive.putBackAfterRestart();
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
      expect(existsSync(setAsideFolder(id))).toBe(false);
      hive.recoverAfterRestart();
      expect(hive.card(id).state).toBe("working");
      await waitFor(() => turnsOf("tester").length === 2);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(turnsOf("tester")).toHaveLength(2);

      expect(ports.stopped.filter((s) => s.worktree === worktree).length).toBeGreaterThanOrEqual(2);
      expect(seen).toEqual(["as the build left it"]);
      expect(existsSync(join(worktree, "data", "new.db"))).toBe(false);
      const resumed = lastOf("tester");
      expect(resumed.request.sessionId).toBe(tester.request.sessionId);
      expect(resumed.request.resume).toBe(true);
      expect(resumed.request.message).toContain("Your last turn was cut off when the hive stopped. Finish checking the bullets, then report.");
      expect(resumed.request.message).toContain("The hive started the app again");
      expect(notes(id)).toContain("The hive stopped while the tester's app ran. The worktree's local data is back as the build left it.");

      resumed.handlers.onSessionCreated();
      await testerEnds(id, resumed, { kind: "ok", report: tested(["pass", "pass", "pass"]) });
      expect(hive.card(id).lane).toBe("tryit");
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
    });

    it("puts a paused card's set-aside folder back at startup, and leaves the card paused", async () => {
      const { id, tester, worktree, localDb } = await testing();
      await hive.pause(id);
      // A copy a failed put back kept, then the data changed while the hive was down.
      await setAside(worktree, setAsideFolder(id));
      writeFileSync(localDb, "changed while the hive was down");
      hive.close();
      hive = newHive();
      await hive.putBackAfterRestart();
      expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
      expect(existsSync(setAsideFolder(id))).toBe(false);
      hive.recoverAfterRestart();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(turnsOf("tester")).toHaveLength(1);
      expect(db.getCard(id)!.paused).toMatchObject({ turn: { sessionId: tester.request.sessionId } });
      expect(apps.started).toHaveLength(1);
    });

    it("offers \"The tester hasn't started yet.\" with Retry and Move on for a round whose tester never started", async () => {
      const { id, tester } = await testing();
      await testerEnds(id, tester, { kind: "ok", interrupted: true });
      db.db.prepare("DELETE FROM events WHERE type = 'error'").run();
      hive.close();
      hive = newHive();
      await hive.putBackAfterRestart();
      hive.recoverAfterRestart();
      expect(lastLine(id)).toMatchObject({ kind: "error", message: "The tester hasn't started yet.", actions: ["retry", "move-on"] });
      hive.retry(id);
      await waitFor(() => turnsOf("tester").length === 2);
      expect(turnsOf("reviewer")).toHaveLength(1);
    });

    it("resumes a cut-off developer on the card's data as the startup put it back", async () => {
      const s = await testing();
      await s.tester.end({ kind: "ok", report: tested(["pass", "fail", "pass"]) });
      await waitFor(() => turnsOf("developer").length === 2);
      const developer = lastOf("developer");
      developer.handlers.onSessionCreated();
      // A copy a failed put back kept, and the data changed in Build since.
      await setAside(s.worktree, setAsideFolder(s.id));
      writeFileSync(s.localDb, "changed in Build");
      hive.close();
      const seen: string[] = [];
      const start = runner.start.bind(runner);
      runner.start = (request, handlers) => {
        if (request.role.name === "developer") seen.push(readFileSync(s.localDb, "utf8"));
        return start(request, handlers);
      };
      hive = newHive();
      await hive.putBackAfterRestart();
      hive.recoverAfterRestart();
      await waitFor(() => turnsOf("developer").length === 3);
      expect(seen).toEqual(["as the build left it"]);
      expect(lastOf("developer").request.sessionId).toBe(developer.request.sessionId);
      expect(lastOf("developer").request.message).toContain("Your last turn was cut off when the hive stopped.");
      expect(existsSync(setAsideFolder(s.id))).toBe(false);
    });

    it("deletes a set-aside folder whose card no longer exists", async () => {
      mkdirSync(join(dataDir, "set-aside", "gone-card", "files"), { recursive: true });
      await hive.putBackAfterRestart();
      expect(existsSync(join(dataDir, "set-aside", "gone-card"))).toBe(false);
    });

    it("starts a Try it card's app only once its kept copy is back", async () => {
      const { id, tester, worktree, localDb } = await testing();
      await testerEnds(id, tester, { kind: "ok", report: tested(["pass", "pass", "pass"]) });
      expect(hive.card(id).lane).toBe("tryit");
      // A copy a failed put back kept, then the data changed.
      await setAside(worktree, setAsideFolder(id));
      writeFileSync(localDb, "changed in Try it");
      hive.close();
      apps = fakeApps();
      const seen: string[] = [];
      const start = apps.start.bind(apps);
      apps.start = (...args) => {
        seen.push(readFileSync(localDb, "utf8"));
        start(...args);
      };
      hive = newHive();
      await hive.putBackAfterRestart();
      hive.recoverAfterRestart();
      await waitFor(() => seen.length === 1);
      expect(seen).toEqual(["as the build left it"]);
      expect(existsSync(setAsideFolder(id))).toBe(false);
    });
  });

  describe("the test data", () => {
    const withData = (data?: object) => (port: number) => ({ ...webSetup(port), ...(data ? { data } : {}) });
    const IN_WORKTREE = { kind: "worktree", where: ".hive-data/" };
    const seeded = { status: "done", blockedReason: null, summary: "Two printers.", made: ["Two printers"], where: ".hive-data/" };

    it("runs no seeder for a round whose reviewer found bugs, and seeds before the tester of the next round that passes", async () => {
      const { id, reviewer } = await inCheck({ setup: withData(IN_WORKTREE) });
      // Round 1: a reviewer bug. The seeder's turn would be wasted on a round that goes back to Build.
      const tester = (await reviewerEnds(id, reviewer, { kind: "ok", report: review([clampBug]) }))!;
      expect(turnsOf("seeder")).toHaveLength(0);
      expect(hive.card(id).seed).toBeNull();
      await tester.end({ kind: "ok", report: tested(["pass", "fail", "pass"]) });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(turnsOf("seeder")).toHaveLength(0);
      expect(hive.card(id).seed).toBeNull();
      lastOf("developer").handlers.onSessionCreated();
      await lastOf("developer").end({ kind: "ok", report: built });

      // Round 2: the reviewer finds no bugs, so the seeder runs first.
      await waitFor(() => turnsOf("reviewer").length === 2);
      await lastOf("reviewer").end({ kind: "ok", report: review() });
      await waitFor(() => turnsOf("seeder").length === 1);
      expect(turnsOf("tester")).toHaveLength(1);
      expect(db.getSession(lastOf("seeder").request.sessionId)).toMatchObject({ lane: "check", label: "Test data" });
      lastOf("seeder").handlers.onSessionCreated();
      await lastOf("seeder").end({ kind: "ok", report: seeded });
      await waitFor(() => turnsOf("tester").length === 2);
      expect(lastOf("tester").request.message).toContain("before your round, the seeder put the app's data");
      expect(hive.card(id).seed).toMatchObject({ state: "ready", lane: "check" });
    });

    it("small bugs don't keep the seeder from running", async () => {
      const { id, reviewer } = await inCheck({ setup: withData(IN_WORKTREE) });
      await reviewer.end({ kind: "ok", report: { ...review(), smallBugs: [clampBug] } });
      await waitFor(() => turnsOf("seeder").length === 1);
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "check" });
    });

    it("runs no seeder in Check for a spec with nothing to check: it runs in Try it, as before", async () => {
      const { id, reviewer } = await inCheck({ setup: withData(IN_WORKTREE), bullets: [] });
      await reviewer.end({ kind: "ok", report: review() });
      await waitFor(() => hive.card(id).lane === "tryit" || turnsOf("seeder").length > 0);
      // docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md, When Check seeds: only once testerPlan()
      // says run; a card whose tester never runs keeps Try it's seeding.
      const inCheckSeeders = turnsOf("seeder").filter((t) => db.getSession(t.request.sessionId)?.lane === "check");
      expect(inCheckSeeders).toHaveLength(0);
      await waitFor(() => hive.card(id).lane === "tryit");
      await waitFor(() => turnsOf("seeder").length === 1);
      expect(db.getSession(lastOf("seeder").request.sessionId)).toMatchObject({ lane: "tryit" });
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "tryit" });
      expect(notes(id, ["tryit"])).toContain(
        "The seeder is putting test data in the app, so the How-to-verify checks start where they should. The app starts when it's done.");
    });

    const none: [string, object | undefined, RegExp][] = [
      ["kept outside the worktree", { kind: "outside", where: "a Postgres server on localhost:5432" }, /outside the worktree/],
      ["with none", { kind: "none", where: "" }, /.+/],
      ["of a setup from before the data field", undefined, /set up before the hive tracked where the app keeps its data/],
    ];
    for (const [what, data, reason] of none) {
      it(`stores no test data in Check for data ${what}, notes why, runs the tester, and adds nothing in Try it`, async () => {
        const { id, reviewer } = await inCheck({ setup: withData(data) });
        const tester = (await reviewerEnds(id, reviewer))!;
        expect(turnsOf("seeder")).toHaveLength(0);
        expect(hive.card(id).seed).toMatchObject({ state: "none", lane: "check" });
        expect(hive.card(id).seed!.reason).toMatch(reason);
        expect(notes(id, ["check"])).toContain(`No test data: ${hive.card(id).seed!.reason}`);
        expect(tester.request.message).toContain("No test data was prepared:");
        await testerEnds(id, tester, { kind: "ok", report: tested(["pass", "pass", "pass"]) });
        expect(hive.card(id).lane).toBe("tryit");
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(turnsOf("seeder")).toHaveLength(0);
        expect(notes(id, ["tryit"]).some((n) => n.startsWith("No test data"))).toBe(false);
        expect(hive.card(id).seed).toMatchObject({ state: "none", lane: "check" });
      });
    }

    describe("what the tester is told (testDataBlock)", () => {
      const seed = (extra: Partial<SeedRun> = {}): SeedRun => ({
        state: "ready", lane: "check", reason: null, summary: "Two printers.", made: ["Two printers", "A login"], where: ".hive-data/",
        rules: [], startedAt: null, endedAt: null, changed: [], ...extra,
      });
      const text = (s: SeedRun | null, seededNow: boolean) => testDataBlock(s, seededNow).join("\n");

      it("says the seeder put the data in place when it ran this round", () => {
        const t = text(seed(), true);
        expect(t).toContain("The test data: before your round, the seeder put the app's data in the state the bullets start from. " +
          "Start from it, and use the logins it lists.");
        expect(t).toContain("A login");
        expect(t).toContain("Two printers.");
      });
      it("says what a seeder that didn't finish made, and why", () => {
        const t = text(seed({ state: "didnt-finish", reason: "The seeder was stopped." }), true);
        expect(t).toContain("The seeder didn't finish the test data. What it made:");
        expect(t).toContain("A login");
        expect(t).toContain("The seeder was stopped.");
      });
      it("warns that data from an earlier round may have changed", () => {
        const t = text(seed(), false);
        expect(t).toContain("Test data was prepared earlier. It may have changed since, in Try it or by the developer, and the bullets " +
          "may have too, so check the state before you rely on it.");
        expect(t).not.toContain("before your round");
      });
      it("says no data was prepared, with the reason", () => {
        expect(text(seed({ state: "none", reason: "It keeps its data outside.", made: [], summary: null }), false))
          .toContain("No test data was prepared: It keeps its data outside.");
      });
      it("says nothing for a card with no seed, or one still running", () => {
        expect(testDataBlock(null, false)).toEqual([]);
        expect(testDataBlock(seed({ state: "running" }), false)).toEqual([]);
      });
    });
  });
});
