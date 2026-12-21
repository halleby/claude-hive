// The seeder (docs/specs/2026-12-03-test-data-for-try-it.md, docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md)
// as the fork runs it (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md): once per start, before Check's
// tester or as Try it opens, with Pause, the route and the plan's limit. Driven through a fake runner, a fake app runner
// and fake ports on a throwaway repo, with real git for the worktree and its data folder. Ported from Martin's
// seeder.test.ts; a card reaches Try it unseeded here through a route that leaves out Check.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LANES, type ChatItem, type Lane, type RulebookGroup, type SkipLane } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { HttpError, Hive, resetWhen } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role, SizeCardInput, TurnOutcome } from "./sessions/types";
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
const review = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };

const BULLETS = ["**Open:** the printer settings show a size field.", "**Clamp:** 60 becomes 48."];
const SPEC = withResult([
  "# Printer font size", "", "## Outcome", "", "**What you get:**", "", "- A size per printer.", "",
  "**How to verify:**", "", ...BULLETS.map((b) => `- ${b}`), "", "## Design", "", "The spec.", "",
].join("\n"));


type Data = { kind: "worktree" | "outside" | "none"; where: string } | null;
const IN_WORKTREE: Data = { kind: "worktree", where: ".hive-data/" };

/** A setup whose app has a page to open on the card's first port, and keeps its data where `data` says. */
const webSetup = (port: number, data: Data = IN_WORKTREE) => ({
  status: "done", blockedReason: null, installed: "npm install", test: "npm test", shared: ["the Redis on 6379"], notes: "",
  start: [{ what: "the app", command: `PORT=${port} npm run dev`, dir: ".", port, url: `http://localhost:${port}/`, open: true }],
  ...(data === null ? {} : { data }),
});
const tested = { status: "done", blockedReason: null, summary: "Checked.", mockup: "", issues: [], shared: [],
  bullets: BULLETS.map((_, i) => ({ n: i + 1, result: "pass", evidence: "Seen." })) };
const seeded = (extra: object = {}) => ({
  status: "done", blockedReason: null, summary: "Two printers, one at 60.", made: ["Two printers", "One printer at size 60"],
  where: ".hive-data/", ...extra,
});
/** size_card's input, recommending these lanes left out. */
const sizing = (skip: SkipLane[]): SizeCardInput => ({
  size: "small", sizeReason: "One setting on one page.", route: "spec", routeReason: "Nothing new to see.",
  skip: skip.map((lane) => ({ lane, reason: `No ${lane} needed.` })),
});

const SEEDER_WORKS = "The seeder is preparing the test data. Wait for it, or Stop it to try the app as it is.";
const CHECK_START_NOTE =
  "The seeder is putting test data in the app, so the tester's How-to-verify checks start where they should. The tester starts " +
  "when it's done.";
const START_NOTE =
  "The seeder is putting test data in the app, so the How-to-verify checks start where they should. The app starts when it's done.";
const FROM_CHECK_NOTE =
  "The test data was prepared before Check's tester. The tester worked on it and its changes were put back, so the app opens " +
  "on the seeder's data.";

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

describe("the seeder", { timeout: 30_000 }, () => {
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
  let rules: RulebookGroup[];
  let setupLimitMs: number | undefined;
  let RESET: string;
  let apiTimers: ReturnType<typeof captured>;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = () => {
    limit = new LimitHold({ db, timer: captured().timer });
    apiTimers = captured();
    return new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-12-05",
      apps, ports, dataDir, limit, timer: apiTimers.timer,
      // Read as each setup's run or seeder turn starts, so a test can set it between the two.
      get setupLimitMs() {
        return setupLimitMs;
      },
      rulebooks: {
        get: () => (rules.length ? { path: "docs/hive/rulebook.md", blob: "b", groups: rules, unread: 0, changed: null } : null),
        refresh: async () => undefined,
        forget: () => undefined,
      } as never,
    });
  };

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    runner.holdSetup = true;
    hub = new EventHub();
    format = makeSpecFormat();
    repo = makeRepo();
    apps = fakeApps();
    ports = fakePorts();
    rules = [];
    setupLimitMs = undefined;
    dataDir = mkdtempSync(join(tmpdir(), "hive-seeder-data-"));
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
  const notes = (id: string, lanes: Lane[] = LANES.map((l) => l.id)) =>
    Object.values(db.chatsByLane(id, lanes)).flat()
      .flatMap((c: ChatItem) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  const lastLine = (id: string) => {
    const last = hive.card(id).chat.at(-1)!;
    return last.kind === "error" ? { error: last.message, actions: last.actions } : { note: last.text };
  };
  const appUp = (id: string) => hive.card(id).apps.some((a) => a.state === "running");
  const appStarts = (id: string) => apps.started.filter((s) => s.cardId === id).length;
  const refusal = async (fn: () => unknown): Promise<[number, string] | null> => {
    try {
      await fn();
      return null;
    } catch (error) {
      if (error instanceof HttpError) return [error.status, error.message];
      throw error;
    }
  };

  /**
   * A card through Build, its developer's done report in: in Check with its first reviewer running, or, with `skip`
   * leaving out Check, on its way into Try it. With `setupFails`, the worktree's first setup returns no report.
   */
  async function built_(data: Data = IN_WORKTREE, skip: SkipLane[] = [], setupFails = false) {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => runner.setupTurns.length === 1);
    await runner.setupTurns[0]!.end(setupFails ? { kind: "ok" } : { kind: "ok", report: webSetup(hive.card(card.id).port!, data) });
    await waitFor(() => hive.card(card.id).setup?.status !== "running");
    // A failed setup reads as one that failed in Build, so Build doesn't run it once more
    // (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
    if (setupFails) db.updateCard(card.id, { setup: { ...hive.card(card.id).setup!, endedIn: "build" } });
    const worktree = hive.card(card.id).worktreePath!;
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    if (skip.length) await po.request.hiveTools!.sizeCard!(sizing(skip));
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = runner.last;
    writeFileSync(join(worktree, hive.card(card.id).spec!.path), SPEC);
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
    return { id: card.id, worktree, port: hive.card(card.id).port!, developer };
  }

  /** A card in Try it with no seed made yet: its route leaves out Check, so no tester and no seeder ran. */
  async function inTryIt(data: Data = IN_WORKTREE, setupFails = false) {
    const s = await built_(data, ["check"], setupFails);
    await waitFor(() => hive.card(s.id).lane === "tryit");
    return s;
  }

  /** A card in Try it whose seeder runs. */
  async function seeding(data: Data = IN_WORKTREE) {
    const s = await inTryIt(data);
    await waitFor(() => turnsOf("seeder").length === 1);
    const seeder = lastOf("seeder");
    seeder.handlers.onSessionCreated();
    return { ...s, seeder };
  }

  /** A card in Check whose reviewer passed round 1 and whose seeder runs, before the tester. */
  async function checkSeeding(data: Data = IN_WORKTREE) {
    const s = await built_(data);
    await waitFor(() => turnsOf("reviewer").length === 1);
    const reviewer = lastOf("reviewer");
    reviewer.handlers.onSessionCreated();
    await reviewer.end({ kind: "ok", report: review });
    await waitFor(() => turnsOf("seeder").length === 1);
    const seeder = lastOf("seeder");
    seeder.handlers.onSessionCreated();
    return { ...s, reviewer, seeder };
  }

  /** Check's tester of `round` runs and passes every bullet; returns once the card is in Try it. */
  async function testerPasses(id: string, round = 1) {
    await waitFor(() => turnsOf("tester").length === round);
    const tester = lastOf("tester");
    tester.handlers.onSessionCreated();
    await tester.end({ kind: "ok", report: tested });
    await waitFor(() => hive.card(id).lane === "tryit");
  }

  /** A card in Try it, by way of Check's seeder and tester, with the seeder's end `outcome`. */
  async function inTryItSeededInCheck(outcome: TurnOutcome = { kind: "ok", report: seeded() }) {
    const s = await checkSeeding();
    await s.seeder.end(outcome);
    if (outcome.kind === "ok" && (outcome.report as { status?: string } | undefined)?.status === "done") {
      await testerPasses(s.id);
    } else {
      await waitFor(() => waitsOnYou(hive.card(s.id)));
      await hive.moveOn(s.id);
      await testerPasses(s.id);
    }
    await waitFor(() => appUp(s.id));
    return s;
  }

  /** The seeder's turn ends; waits until the card has settled. */
  async function seederEnds(id: string, seeder: FakeTurn, outcome: TurnOutcome) {
    await seeder.end(outcome);
    await waitFor(() => waitsOnYou(hive.card(id)));
  }

  describe("Try it's seeder, on a first visit", () => {
    it("runs the seeder before the app, in a Try it session labelled Test data, told what the data is for", async () => {
      const { id, seeder, worktree, port } = await seeding();
      const card = hive.card(id);
      expect(card.lane).toBe("tryit");
      expect(card.state).toBe("working");
      expect(card.turnRunning).toBe(true);
      expect(card.seed).toMatchObject({ state: "running", lane: "tryit", made: [], rules: [], endedAt: null, laterVisit: false });
      expect(card.seed!.startedAt).not.toBeNull();
      // No tester ran, and the app doesn't start until the seeder is done.
      expect(card.apps).toEqual([]);
      expect(appStarts(id)).toBe(0);
      expect(turnsOf("tester")).toHaveLength(0);
      expect(notes(id, ["tryit"])).toContain(START_NOTE);
      expect(db.getSession(seeder.request.sessionId)).toMatchObject({ lane: "tryit", role: "seeder", label: "Test data" });
      expect(seeder.request.resume).toBe(false);
      expect(seeder.request.outputFormat).toBeDefined();
      expect(seeder.request.mcp).toBeUndefined();
      const message = seeder.request.message;
      expect(message).toContain(`The spec is at ${card.specPath}.`);
      expect(message).toContain("- A size per printer.");
      expect(message).toContain(`1. ${BULLETS[0]}`);
      expect(message).toContain("enters Try it");
      expect(message).toContain(`The data folder: ${join(worktree, ".hive-data")}.`);
      expect(message).toContain(".hive-data/, in this worktree");
      expect(message).toContain(`- the app: \`PORT=${port} npm run dev\` in ., on port ${port} (http://localhost:${port}/)`);
      expect(message).toContain("- the Redis on 6379");
      expect(message).not.toContain("This is another run.");
      // The data folder is there, and git ignores it.
      expect(readFileSync(join(worktree, ".hive-data", ".gitignore"), "utf8")).toBe("*\n");
    });

    it("gives the seeder the project's rules for it, and stores them on the seed", async () => {
      rules = [{ role: null, rules: ["Write in British English"] }, { role: "seeder", rules: ["Add cards in all lanes"] }];
      const { id, seeder } = await seeding();
      expect(seeder.request.extraInstructions).toContain("- Add cards in all lanes");
      expect(seeder.request.extraInstructions).toContain("- Write in British English");
      expect(hive.card(id).seed!.rules).toEqual(["Add cards in all lanes"]);
    });

    it("refuses Accept, Send back, the app's Start and Restart and Prepare test data again while it seeds", async () => {
      const { id } = await seeding();
      expect(await refusal(() => hive.accept(id))).toEqual([409, SEEDER_WORKS]);
      expect(await refusal(() => hive.feedback(id, { text: "It crashes." }))).toEqual([409, SEEDER_WORKS]);
      expect(await refusal(() => hive.appStart(id))).toEqual([409, "The app starts once the seeder is done."]);
      expect(await refusal(() => hive.appRestart(id))).toEqual([409, "The app starts once the seeder is done."]);
      expect(await refusal(() => hive.prepareTestData(id))).toEqual([409, "The seeder is preparing the test data already."]);
      // A setup's end, or anything else that starts the app, does nothing mid-seed.
      await (hive as unknown as { startApp(id: string, o: { once: boolean }): Promise<void> }).startApp(id, { once: true });
      expect(hive.card(id).apps).toEqual([]);
    });

    it("refuses the seeder's questions", async () => {
      const { id, seeder } = await seeding();
      const decision = await seeder.handlers.canUseTool("AskUserQuestion", { questions: [] }, new AbortController().signal);
      expect(decision).toMatchObject({ behavior: "deny" });
      expect(hive.card(id).pending).toBeNull();
    });

    it("on done: stores what it made, sweeps the ports, says so last, starts the app, and needs you", async () => {
      const { id, seeder, worktree, port } = await seeding();
      const swept = ports.stopped.length;
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      const card = hive.card(id);
      expect(card.seed).toMatchObject({
        state: "ready", lane: "tryit", reason: null, summary: "Two printers, one at 60.",
        made: ["Two printers", "One printer at size 60"], where: ".hive-data/", laterVisit: false,
      });
      expect(card.seed!.endedAt).not.toBeNull();
      expect(ports.stopped.slice(swept).some((s) => s.worktree === worktree && s.ports[0] === port)).toBe(true);
      expect(lastLine(id)).toEqual({ note: `The test data is ready. The app is starting at http://localhost:${port}/.` });
      await waitFor(() => appUp(id));
      expect(card.state).toBe("needs-you");
    });
  });

  describe("Try it's seeder, an end that doesn't finish", () => {
    it("Stop: the line with Retry, and the app starts on the data as it was left", async () => {
      const { id, seeder } = await seeding();
      await hive.stop(id);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(seeder.interrupted).toBe(true);
      expect(hive.card(id).seed).toMatchObject({ state: "didnt-finish", reason: "The seeder was stopped.", where: ".hive-data/" });
      expect(lastLine(id)).toEqual({ error: "The seeder was stopped.", actions: ["retry"] });
      await waitFor(() => appUp(id));
    });

    it("Retry stops the app, resumes the same seeder session with the again paragraph, and starts the app after", async () => {
      const { id, seeder } = await seeding();
      await hive.stop(id);
      await waitFor(() => appUp(id));
      const stops = apps.stopped.length;
      await hive.retry(id);
      expect(apps.stopped.length).toBeGreaterThan(stops);
      expect(hive.card(id).apps).toEqual([]);
      await waitFor(() => turnsOf("seeder").length === 2);
      const again = lastOf("seeder");
      expect(again.request.sessionId).toBe(seeder.request.sessionId);
      expect(again.request.resume).toBe(true);
      expect(again.request.message).toContain("This is another run.");
      expect(hive.card(id).seed!.state).toBe("running");
      await seederEnds(id, again, { kind: "ok", report: seeded() });
      expect(hive.card(id).seed!.state).toBe("ready");
      await waitFor(() => appUp(id));
    });

    const ends: [string, () => TurnOutcome, string][] = [
      ["blocked", () => ({ kind: "ok", report: { ...seeded({ made: ["One printer"] }), status: "blocked", blockedReason: "No way to set a size 60." } }),
        "The seeder couldn't finish the test data: No way to set a size 60. Try it opened anyway, on the data as it left it."],
      ["no report", () => ({ kind: "ok" }), "The seeder didn't return a report. Try it opened anyway, on the data as it left it."],
      ["a failure", () => ({ kind: "error", message: "process exited" }), "The seeder failed: process exited."],
    ];
    for (const [what, outcome, line] of ends) {
      it(`${what}: didn't finish, with its line and Retry, and the app starts`, async () => {
        const { id, seeder } = await seeding();
        await seederEnds(id, seeder, outcome());
        expect(hive.card(id).seed!.state).toBe("didnt-finish");
        expect(lastLine(id)).toEqual({ error: line, actions: ["retry"] });
        await waitFor(() => appUp(id));
      });
    }

    it("stops a seeder that runs longer than the setup's limit", async () => {
      // The setup's run starts with the default limit, and the seeder with 50 ms: the limit is set once the setup is
      // done, since the setup's 10 minutes also cover its git steps (docs/specs/2026-12-18-worktree-setups-take-turns.md).
      hub.subscribe((e) => {
        if (e.type === "setup.updated" && e.setup.status === "done") setupLimitMs = 50;
      });
      const { id, seeder } = await seeding();
      await waitFor(() => seeder.interrupted);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(lastLine(id)).toEqual({ error: "The seeder ran longer than 10 minutes and was stopped.", actions: ["retry"] });
      await waitFor(() => appUp(id));
    });

    // docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, The 26 commits: Try it's seeder on the limit.
    it("on the plan's limit: the plain line with Retry, the hold isn't set, and the app starts", async () => {
      const { id, seeder } = await seeding();
      await seederEnds(id, seeder, {
        kind: "error", message: "You've hit your 5-hour limit",
        apiError: { kind: "limit", error: "rate_limit", text: "You've hit your 5-hour limit", limit: { type: "five_hour", resetsAt: RESET } },
      });
      expect(db.getCard(id)!.waiting).toBeNull();
      expect(limit.standing()).toBeNull();
      const last = lastLine(id) as { error: string; actions: string[] };
      expect(last.actions).toEqual(["retry"]);
      expect(last.error).toBe(`The seeder hit the 5-hour limit. It resets ${resetWhen(RESET)}. Retry then, or after you switch account.`);
      expect(hive.card(id).seed).toMatchObject({ state: "didnt-finish", lane: "tryit" });
      await waitFor(() => appUp(id));
      // With no hold set, Retry runs the seeder again at once.
      await hive.retry(id);
      await waitFor(() => turnsOf("seeder").length === 2);
    });

    it("doesn't start while a hold stands: its line says so with Retry, and Try it opens on the data as it is", async () => {
      const { id, seeder } = await seeding();
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      await waitFor(() => appUp(id));
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      await hive.prepareTestData(id);
      await waitFor(() => waitsOnYou(hive.card(id)) && hive.card(id).seed!.state !== "running");
      expect(turnsOf("seeder")).toHaveLength(1);
      expect(hive.card(id).seed).toMatchObject({ state: "didnt-finish", lane: "tryit" });
      const last = lastLine(id) as { error: string; actions: string[] };
      expect(last.actions).toEqual(["retry"]);
      expect(last.error).toBe(`The seeder didn't run: the 5-hour limit holds. It resets ${resetWhen(RESET)}. Retry then.`);
      expect(db.getCard(id)!.waiting).toBeNull();
      await waitFor(() => appUp(id));
    });
  });

  describe("Try it's seeder, a later visit and Prepare test data again", () => {
    it("starts the app on the data as it was left when a bug brings the card back, with no second seeder", async () => {
      const { id, seeder, developer } = await seeding();
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      await hive.feedback(id, { text: "It crashes with no printers.", lane: "build" });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.sessionId).toBe(developer.request.sessionId);
      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => hive.card(id).lane === "tryit");
      await waitFor(() => appUp(id));
      expect(turnsOf("seeder")).toHaveLength(1);
      expect(notes(id, ["tryit"]).some((n) => n.startsWith("The test data is as you left it: the seeder runs"))).toBe(true);
      expect(hive.card(id).seed).toMatchObject({ state: "ready", laterVisit: true });
    });

    // docs/specs/2026-12-03-test-data-for-try-it.md, When the seeder runs, quotes the later visit's note.
    it("words the later visit's note as Martin's spec gives it", async () => {
      const { id, seeder } = await seeding();
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      await hive.feedback(id, { text: "It crashes with no printers.", lane: "build" });
      await waitFor(() => turnsOf("developer").length === 2);
      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => hive.card(id).lane === "tryit");
      await waitFor(() => appUp(id));
      expect(notes(id, ["tryit"]))
        .toContain("The test data is as you left it: the seeder runs only the first time a card enters Try it.");
    });

    it("Back to Try it from Ship starts the app on the seed as it is; Prepare test data again is refused outside Try it", async () => {
      const { id, seeder } = await seeding();
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      await waitFor(() => appUp(id));
      await hive.accept(id);
      expect(await refusal(() => hive.prepareTestData(id))).toEqual([409, "Test data is prepared only in Try it."]);
      const starts = appStarts(id);
      await hive.backToTryIt(id);
      await waitFor(() => appStarts(id) > starts);
      expect(turnsOf("seeder")).toHaveLength(1);
      expect(hive.card(id).seed).toMatchObject({ state: "ready", laterVisit: true });
    });

    it("Prepare test data again stops the app, resumes the seeder, and starts the app after", async () => {
      const { id, seeder } = await seeding();
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      await waitFor(() => appUp(id));
      await hive.prepareTestData(id);
      expect(hive.card(id).apps).toEqual([]);
      await waitFor(() => turnsOf("seeder").length === 2);
      const again = lastOf("seeder");
      expect(again.request.sessionId).toBe(seeder.request.sessionId);
      expect(again.request.message).toContain("This is another run.");
      expect(again.request.message).toContain("What the last run made:");
      expect(hive.card(id).state).toBe("working");
      await seederEnds(id, again, { kind: "ok", report: seeded({ made: ["Three printers"] }) });
      expect(hive.card(id).seed).toMatchObject({ state: "ready", made: ["Three printers"], laterVisit: false });
      await waitFor(() => appUp(id));
    });

    it("refuses Prepare test data again while it seeds, while a turn runs, while the setup runs, and while it moves", async () => {
      const { id, seeder } = await seeding();
      expect(await refusal(() => hive.prepareTestData(id))).toEqual([409, "The seeder is preparing the test data already."]);
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      await hive.feedback(id, { text: "The label overlaps." });
      expect(await refusal(() => hive.prepareTestData(id))).toEqual([409, "Wait for the running turn to finish."]);
      await hive.stop(id);
      await waitFor(() => !hive.card(id).turnRunning);
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      expect(await refusal(() => hive.prepareTestData(id)))
        .toEqual([409, "The worktree is being prepared. Prepare test data again once it's done."]);
      await runner.setupTurns[1]!.end({ kind: "ok", report: webSetup(hive.card(id).port!) });
      await waitFor(() => hive.card(id).setup?.status === "done");
      (hive as unknown as { moving: Set<string> }).moving.add(id);
      expect(await refusal(() => hive.prepareTestData(id))).toEqual([409, "This card is moving. Try again in a moment."]);
      (hive as unknown as { moving: Set<string> }).moving.delete(id);
    });

    it("seeds a Try it card that has no seed on Prepare test data again", async () => {
      const { id, seeder } = await seeding();
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      await waitFor(() => appUp(id));
      db.updateCard(id, { seed: null });
      await hive.prepareTestData(id);
      await waitFor(() => turnsOf("seeder").length === 2);
      expect(hive.card(id).seed!.state).toBe("running");
      await seederEnds(id, lastOf("seeder"), { kind: "ok", report: seeded() });
      expect(hive.card(id).seed!.state).toBe("ready");
    });
  });

  describe("no data inside the worktree", () => {
    it("enters Try it with no seeder for data kept outside, a note saying why, and the app at once", async () => {
      const { id } = await inTryIt({ kind: "outside", where: "a Postgres server on localhost:5432" });
      await waitFor(() => appUp(id));
      expect(turnsOf("seeder")).toHaveLength(0);
      const project = hive.card(id).projectName;
      const reason = `${project} keeps its data in a Postgres server on localhost:5432, outside the worktree, so the seeder didn't run.`;
      expect(hive.card(id).seed).toMatchObject({ state: "none", lane: "tryit", reason });
      expect(notes(id, ["tryit"])).toContain(`No test data: ${reason}`);
      expect(hive.card(id).state).toBe("needs-you");
    });

    it("says a setup from before the data field needs preparing again, and Prepare test data again reads the plan again", async () => {
      const { id } = await inTryIt(null);
      await waitFor(() => appUp(id));
      expect(turnsOf("seeder")).toHaveLength(0);
      expect(notes(id, ["tryit"])).toContain("No test data: this worktree was set up before the hive tracked where the app " +
        "keeps its data. Prepare it again, then Prepare test data again.");
      await hive.prepareTestData(id);
      expect(turnsOf("seeder")).toHaveLength(0);
      expect(hive.card(id).seed!.state).toBe("none");
    });
  });

  // docs/specs/2026-12-19-test-data-comes-once-a-late-setup-finish.md
  describe("a setup that ends done after a none seed", () => {
    const SETUP_FAILED = "the worktree's setup didn't finish.";
    const NO_DATA = "the app keeps no data.";

    /** Prepare it again; its setup turn ends with `outcome`, and the setup is no longer running. */
    async function prepareAgain(id: string, outcome: TurnOutcome) {
      const setups = runner.setupTurns.length;
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === setups + 1);
      await runner.setupTurns.at(-1)!.end(outcome);
      await waitFor(() => hive.card(id).setup?.status !== "running");
    }

    it("seeds at once in Try it when Prepare it again ends done after a failed setup, then starts the app", async () => {
      const { id, port } = await inTryIt(IN_WORKTREE, true);
      await waitFor(() => hive.card(id).seed?.state === "none");
      expect(hive.card(id).seed).toMatchObject({ state: "none", lane: "tryit", reason: SETUP_FAILED });
      expect(turnsOf("seeder")).toHaveLength(0);

      await prepareAgain(id, { kind: "ok", report: webSetup(port) });
      await waitFor(() => turnsOf("seeder").length === 1);
      const seeder = lastOf("seeder");
      seeder.handlers.onSessionCreated();
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "tryit" });
      expect(hive.card(id).state).toBe("working");
      expect(appUp(id)).toBe(false);
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      expect(hive.card(id).seed).toMatchObject({ state: "ready", lane: "tryit", made: ["Two printers", "One printer at size 60"] });
      await waitFor(() => appUp(id));
    });

    it("seeds before the next Check round's tester when the setup ends done while the card is in Build", async () => {
      const { id, port } = await built_(IN_WORKTREE, [], true);
      await waitFor(() => turnsOf("reviewer").length === 1);
      const reviewer = lastOf("reviewer");
      reviewer.handlers.onSessionCreated();
      await reviewer.end({ kind: "ok", report: review });
      await waitFor(() => hive.card(id).lane === "tryit");
      await waitFor(() => hive.card(id).seed?.state === "none");
      expect(hive.card(id).check!.tester!.outcome).toBe("setup-failed");
      expect(turnsOf("seeder")).toHaveLength(0);

      // Prepare it, then a Send back with a bug while the setup runs: Build waits for the setup.
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      await hive.feedback(id, { text: "It crashes with no printers.", lane: "build" });
      await waitFor(() => notes(id, ["build"]).includes("Build waits for the worktree's setup. Stop ends it, and Build goes ahead."));
      expect(turnsOf("developer")).toHaveLength(1);
      await runner.setupTurns[1]!.end({ kind: "ok", report: webSetup(port) });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).seed).toBeNull();

      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 2);
      const second = lastOf("reviewer");
      second.handlers.onSessionCreated();
      await second.end({ kind: "ok", report: review });
      await waitFor(() => turnsOf("seeder").length === 1);
      const seeder = lastOf("seeder");
      seeder.handlers.onSessionCreated();
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "check" });
      expect(turnsOf("tester")).toHaveLength(0);
      await seeder.end({ kind: "ok", report: seeded() });
      await waitFor(() => turnsOf("tester").length === 1);
      expect(hive.card(id).checkRun).toMatchObject({ seeded: true });
      expect(lastOf("tester").request.message).toContain("One printer at size 60");
    });

    it("keeps a seed the seeder made: Prepare it again starts the app on the same data, with no seeder", async () => {
      const { id, seeder } = await seeding();
      await seederEnds(id, seeder, { kind: "ok", report: seeded() });
      await waitFor(() => appUp(id));
      const seed = db.getCard(id)!.seed;
      const starts = appStarts(id);
      await prepareAgain(id, { kind: "ok", report: webSetup(hive.card(id).port!) });
      await waitFor(() => appStarts(id) > starts);
      expect(turnsOf("seeder")).toHaveLength(1);
      expect(db.getCard(id)!.seed).toEqual(seed);
    });

    it("keeps a none seed, and runs no seeder, when Prepare it again fails", async () => {
      // No earlier setup that worked: the setup ends failed.
      const failed = await inTryIt(IN_WORKTREE, true);
      await waitFor(() => hive.card(failed.id).seed?.state === "none");
      const seed = db.getCard(failed.id)!.seed;
      await prepareAgain(failed.id, { kind: "ok" });
      expect(hive.card(failed.id).setup).toMatchObject({ status: "failed" });
      expect(db.getCard(failed.id)!.seed).toEqual(seed);
      expect(turnsOf("seeder")).toHaveLength(0);
    });

    it("keeps a none seed, and runs no seeder, when Prepare it again fails and the earlier setup stays", async () => {
      const { id } = await inTryIt({ kind: "none", where: "" });
      await waitFor(() => appUp(id));
      const seed = db.getCard(id)!.seed;
      expect(seed).toMatchObject({ state: "none", reason: NO_DATA });
      await prepareAgain(id, { kind: "ok" });
      await waitFor(() => notes(id, ["tryit"]).some((n) => n.startsWith("Preparing the worktree again didn't finish")));
      expect(hive.card(id).setup).toMatchObject({ status: "done" });
      expect(db.getCard(id)!.seed).toEqual(seed);
      expect(turnsOf("seeder")).toHaveLength(0);
    });

    it("seeds a data-unknown card by itself once Prepare it again ends done with the data's place", async () => {
      const { id, port } = await inTryIt(null);
      await waitFor(() => appUp(id));
      expect(hive.card(id).seed).toMatchObject({ state: "none" });
      await prepareAgain(id, { kind: "ok", report: webSetup(port) });
      await waitFor(() => turnsOf("seeder").length === 1);
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "tryit" });
    });

    it("stores a fresh none seed and repeats its note for an app with no data, and starts the app", async () => {
      const { id, port } = await inTryIt({ kind: "none", where: "" });
      await waitFor(() => appUp(id));
      const first = db.getCard(id)!.seed!;
      const starts = appStarts(id);
      await prepareAgain(id, { kind: "ok", report: webSetup(port, { kind: "none", where: "" }) });
      await waitFor(() => appStarts(id) > starts);
      expect(turnsOf("seeder")).toHaveLength(0);
      expect(hive.card(id).seed).toMatchObject({ state: "none", lane: "tryit", reason: NO_DATA });
      expect(db.getCard(id)!.seed!.endedAt! >= first.endedAt!).toBe(true);
      expect(notes(id, ["tryit"]).filter((n) => n === `No test data: ${NO_DATA}`)).toHaveLength(2);
    });
  });

  describe("Pause", () => {
    it("pauses a Try it seeder as the paused turn, and Resume starts no app while the seed runs", async () => {
      const { id, seeder } = await seeding();
      await hive.pause(id);
      expect(seeder.interrupted).toBe(true);
      expect(db.getCard(id)!.paused).toMatchObject({ turn: { what: "turn", sessionId: seeder.request.sessionId, started: true } });
      // The seed stays running: the paused turn is the seeder's, and no line or app comes of it.
      expect(hive.card(id).seed!.state).toBe("running");
      expect(hive.card(id).chat.filter((c) => c.kind === "error")).toEqual([]);
      expect(appStarts(id)).toBe(0);

      await hive.resume(id);
      await waitFor(() => turnsOf("seeder").length === 2);
      const again = lastOf("seeder");
      expect(again.request.sessionId).toBe(seeder.request.sessionId);
      expect(again.request.message).toContain("Your last turn stopped when the person paused the card.");
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(appStarts(id)).toBe(0);
      expect(hive.card(id).apps).toEqual([]);

      // The app starts once the seeder is done.
      again.handlers.onSessionCreated();
      await seederEnds(id, again, { kind: "ok", report: seeded() });
      await waitFor(() => appUp(id));
    });

    it("stops the paused seeder's 10 minutes, and Resume's turn gets a fresh limit of its own", async () => {
      // The seeder's 600 ms limit is set once the setup is done, as in "stops a seeder that runs longer than the
      // setup's limit": set at the start, it also covered the setup's run with its git steps, which outran it beside
      // three other full suites, and no seeder started (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
      hub.subscribe((e) => {
        if (e.type === "setup.updated" && e.setup.status === "done") setupLimitMs = 600;
      });
      hive.close();
      hive = newHive();
      const { id, seeder } = await seeding();
      await hive.pause(id);
      // Longer than the limit: a timer that kept running would have written the timeout line by now.
      await new Promise((resolve) => setTimeout(resolve, 900));
      expect(hive.card(id).chat.filter((c) => c.kind === "error")).toEqual([]);
      expect(db.getCard(id)!.paused).not.toBeNull();
      expect(seeder.interrupted).toBe(true);

      await hive.resume(id);
      await waitFor(() => turnsOf("seeder").length === 2);
      const again = lastOf("seeder");
      again.handlers.onSessionCreated();
      expect(again.interrupted).toBe(false);
      // The resumed turn's own limit stops it.
      await waitFor(() => again.interrupted, 5_000);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(lastLine(id)).toEqual({ error: "The seeder ran longer than 10 minutes and was stopped.", actions: ["retry"] });
    });

    it("pauses Check's seeder as the paused turn, and Resume carries it on in the same session, then the tester", async () => {
      const { id, seeder } = await checkSeeding();
      await hive.pause(id);
      expect(db.getCard(id)!.paused).toMatchObject({ turn: { sessionId: seeder.request.sessionId } });
      await hive.resume(id);
      await waitFor(() => turnsOf("seeder").length === 2);
      const again = lastOf("seeder");
      expect(again.request.sessionId).toBe(seeder.request.sessionId);
      again.handlers.onSessionCreated();
      await again.end({ kind: "ok", report: seeded() });
      await waitFor(() => turnsOf("tester").length === 1);
      expect(hive.card(id).seed).toMatchObject({ state: "ready", lane: "check" });
    });
  });

  describe("Check's seeder", () => {
    const limitHit = (): TurnOutcome => ({
      kind: "error", message: "You've hit your 5-hour limit",
      apiError: { kind: "limit", error: "rate_limit", text: "You've hit your 5-hour limit", limit: { type: "five_hour", resetsAt: RESET } },
    });
    const blocked = (): TurnOutcome => ({
      kind: "ok", report: { ...seeded({ made: ["One printer"] }), status: "blocked", blockedReason: "No way to set a size 60." },
    });
    const WAY_ON = ["retry", "move-on"];

    it("runs once before the tester, in a Check session labelled Test data, and starts the tester when it's done", async () => {
      const { id, seeder, worktree } = await checkSeeding();
      const card = hive.card(id);
      expect(card.lane).toBe("check");
      expect(card.state).toBe("working");
      expect(turnsOf("tester")).toHaveLength(0);
      expect(card.seed).toMatchObject({ state: "running", lane: "check", made: [], endedAt: null });
      expect(notes(id, ["check"])).toContain(CHECK_START_NOTE);
      expect(db.getSession(seeder.request.sessionId)).toMatchObject({ lane: "check", role: "seeder", label: "Test data" });
      expect(seeder.request.message).toContain(`The card "${card.title}" is in Check.`);
      expect(seeder.request.message).toContain(`1. ${BULLETS[0]}`);
      expect(seeder.request.message).toContain(`The data folder: ${join(worktree, ".hive-data")}.`);

      await seeder.end({ kind: "ok", report: seeded() });
      await waitFor(() => turnsOf("tester").length === 1);
      const after = hive.card(id);
      expect(after.seed).toMatchObject({
        state: "ready", lane: "check", made: ["Two printers", "One printer at size 60"], summary: "Two printers, one at 60.",
      });
      expect(after.checkRun).toMatchObject({ round: 1, seeded: true });
      expect(notes(id, ["check"])).toContain("The test data is ready. The tester starts.");
      const message = lastOf("tester").request.message;
      expect(message).toContain("The test data: before your round, the seeder put the app's data in the state the bullets start from.");
      expect(message).toContain("One printer at size 60");
    });

    it("seeds before the tester's set-aside, so the put back leaves the seeder's data", async () => {
      const { id, seeder, worktree } = await checkSeeding();
      writeFileSync(join(worktree, ".hive-data", "db.json"), "seeded");
      await seeder.end({ kind: "ok", report: seeded() });
      await waitFor(() => turnsOf("tester").length === 1);
      const tester = lastOf("tester");
      tester.handlers.onSessionCreated();
      writeFileSync(join(worktree, ".hive-data", "db.json"), "changed by the tester");
      await tester.end({ kind: "ok", report: tested });
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(readFileSync(join(worktree, ".hive-data", "db.json"), "utf8")).toBe("seeded");
      expect(existsSync(join(dataDir, "set-aside", id))).toBe(false);
    });

    it("Stop while its turn runs gives the stopped line with Retry and Move on, and the round isn't landed", async () => {
      const { id, seeder } = await checkSeeding();
      await hive.stop(id);
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(seeder.interrupted).toBe(true);
      expect(lastLine(id)).toEqual({ error: "The seeder was stopped.", actions: WAY_ON });
      expect(hive.card(id)).toMatchObject({ lane: "check", check: null });
      expect(hive.card(id).checkRun).not.toBeNull();
      expect(turnsOf("tester")).toHaveLength(0);
    });

    it("a blocked report: its line with Retry and Move on, without Try it's tail, and no tester", async () => {
      const { id, seeder } = await checkSeeding();
      await seederEnds(id, seeder, blocked());
      expect(lastLine(id)).toEqual({ error: "The seeder couldn't finish the test data: No way to set a size 60.", actions: WAY_ON });
      expect(hive.card(id).seed).toMatchObject({ state: "didnt-finish", lane: "check", made: ["One printer"] });
      expect(turnsOf("tester")).toHaveLength(0);
      expect(apps.started).toHaveLength(0);
    });

    it("Retry runs it again in the same Check session, told what the last run made, and its done end starts the tester", async () => {
      const { id, seeder } = await checkSeeding();
      await seederEnds(id, seeder, blocked());
      await hive.retry(id);
      await waitFor(() => turnsOf("seeder").length === 2);
      const again = lastOf("seeder");
      expect(again.request.sessionId).toBe(seeder.request.sessionId);
      expect(again.request.message).toContain("This is another run.");
      expect(again.request.message).toContain("One printer");
      expect(again.request.message).toContain("is in Check");
      again.handlers.onSessionCreated();
      await again.end({ kind: "ok", report: seeded() });
      await waitFor(() => turnsOf("tester").length === 1);
      expect(hive.card(id).seed).toMatchObject({ state: "ready", lane: "check" });
    });

    it("Move on runs the tester on the data as it was left, and lands the round", async () => {
      const { id, seeder } = await checkSeeding();
      await seederEnds(id, seeder, blocked());
      await hive.moveOn(id);
      await waitFor(() => turnsOf("tester").length === 1);
      expect(notes(id, ["check"])).toContain("You moved on without the test data. The tester runs on the data as the seeder left it.");
      await testerPasses(id);
      expect(hive.card(id).check).toMatchObject({ round: 1 });
      expect(turnsOf("seeder")).toHaveLength(1);
    });

    // docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md: Check's seeder waits like any hands-off turn.
    it("waits for the plan's limit when it hits it, and carries on in the same session at the lift", async () => {
      const { id, seeder } = await checkSeeding();
      await seeder.end(limitHit());
      await waitFor(() => db.getCard(id)!.waiting !== null);
      expect(db.getCard(id)!.waiting).toMatchObject({ kind: "limit", what: "turn", sessionId: seeder.request.sessionId });
      expect(hive.card(id).state).toBe("working");
      expect(limit.standing()).toMatchObject({ type: "five_hour" });
      hive.retryAll();
      await waitFor(() => turnsOf("seeder").length === 2);
      const again = lastOf("seeder");
      expect(again.request.sessionId).toBe(seeder.request.sessionId);
      expect(again.request.message).toContain("Your last turn stopped at the plan's usage limit.");
      expect(db.getCard(id)!.waiting).toBeNull();
      again.handlers.onSessionCreated();
      await again.end({ kind: "ok", report: seeded() });
      await waitFor(() => turnsOf("tester").length === 1);
    });

    it("is held back while the limit holds, and starts at the lift", async () => {
      const s = await built_();
      await waitFor(() => turnsOf("reviewer").length === 1);
      const reviewer = lastOf("reviewer");
      reviewer.handlers.onSessionCreated();
      limit.hit({ type: "five_hour", resetsAt: RESET, cardId: null });
      await reviewer.end({ kind: "ok", report: review });
      await waitFor(() => db.getCard(s.id)!.waiting !== null);
      expect(turnsOf("seeder")).toHaveLength(0);
      expect(db.getCard(s.id)!.waiting).toMatchObject({ kind: "limit", started: false });
      hive.retryAll();
      await waitFor(() => turnsOf("seeder").length === 1);
      expect(lastOf("seeder").request.message).toContain("is in Check");
    });

    it("leaves changes outside the data folder noted, and told to the developer on the next entry to Build", async () => {
      const { id, seeder, worktree, developer } = await checkSeeding();
      writeFileSync(join(worktree, "app.txt"), "changed by the seeder\n");
      await seeder.end({ kind: "ok", report: seeded() });
      await waitFor(() => turnsOf("tester").length === 1);
      expect(notes(id, ["check"]).some((n) => n.startsWith("The seeder left changes outside its data folder:") && n.includes("app.txt")))
        .toBe(true);
      const tester = lastOf("tester");
      tester.handlers.onSessionCreated();
      await tester.end({ kind: "ok", report: { ...tested, bullets: [{ n: 1, result: "fail", evidence: "No." }, { n: 2, result: "pass", evidence: "Seen." }] } });
      await waitFor(() => turnsOf("developer").length === 2);
      const message = lastOf("developer").request.message;
      expect(lastOf("developer").request.sessionId).toBe(developer.request.sessionId);
      expect(message).toContain("Before Check's tester, the seeder left these changes outside its data folder");
      expect(message).toContain("app.txt");
      expect(hive.card(id).seed!.changed).toEqual([]);
    });
  });

  describe("Try it after a seed in Check", () => {
    it("starts no second seeder, reads ready in Check's lane, and notes the data came from before Check's tester", async () => {
      const { id } = await inTryItSeededInCheck();
      expect(turnsOf("seeder")).toHaveLength(1);
      expect(notes(id, ["tryit"])).toContain(FROM_CHECK_NOTE);
      expect(hive.card(id).seed).toMatchObject({ state: "ready", lane: "check", laterVisit: false });
      expect(hive.card(id).state).toBe("needs-you");
    });

    it("after a seeder that didn't finish and Move on, opens with its own note and seed didnt-finish in Check's lane", async () => {
      const { id } = await inTryItSeededInCheck({ kind: "error", message: "process exited" });
      expect(turnsOf("seeder")).toHaveLength(1);
      expect(hive.card(id).seed).toMatchObject({ state: "didnt-finish", lane: "check", laterVisit: false });
      expect(notes(id, ["tryit"])).toContain(
        "The seeder didn't finish before Check's tester, so the app opens on the data as it left it. Prepare test data again runs it again.");
    });

    it("Prepare test data again runs a new Try it seeder session, told what the Check run made", async () => {
      const { id, seeder } = await inTryItSeededInCheck();
      await hive.prepareTestData(id);
      await waitFor(() => turnsOf("seeder").length === 2);
      const again = lastOf("seeder");
      expect(again.request.sessionId).not.toBe(seeder.request.sessionId);
      expect(db.getSession(again.request.sessionId)).toMatchObject({ lane: "tryit", role: "seeder" });
      expect(again.request.message).toContain("This is another run.");
      expect(again.request.message).toContain("Two printers");
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "tryit" });
      await seederEnds(id, again, { kind: "ok", report: seeded() });
      expect(hive.card(id).seed).toMatchObject({ state: "ready", lane: "tryit" });
    });
  });

  describe("a restart", () => {
    it("ends a Try it seeder the restart cut off with Retry, without resuming it, and starts the app", async () => {
      const { id } = await seeding();
      hive.close();
      apps = fakeApps();
      hive = newHive();
      await hive.putBackAfterRestart();
      hive.recoverAfterRestart();
      await waitFor(() => appUp(id));
      expect(turnsOf("seeder")).toHaveLength(1);
      expect(hive.card(id).seed!.state).toBe("didnt-finish");
      expect(lastLine(id)).toEqual({ error: "The seeder was cut off by a restart.", actions: ["retry"] });
      expect(hive.card(id).state).toBe("stopped");
    });

    it("resumes a Check seeder's running turn once, with the restart's lead", async () => {
      const { id, seeder } = await checkSeeding();
      hive.close();
      hive = newHive();
      await hive.putBackAfterRestart();
      hive.recoverAfterRestart();
      await waitFor(() => turnsOf("seeder").length === 2);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(turnsOf("seeder")).toHaveLength(2);
      const resumed = lastOf("seeder");
      expect(resumed.request.sessionId).toBe(seeder.request.sessionId);
      expect(resumed.request.resume).toBe(true);
      expect(resumed.request.message).toContain("Your last turn was cut off when the hive stopped.");
      expect(hive.card(id).state).toBe("working");
    });

    // docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md, The seeder's turn in Check, quotes RESUMED.seeder.
    it("words the seeder's carry-on as Martin's spec gives it", async () => {
      await checkSeeding();
      hive.close();
      hive = newHive();
      await hive.putBackAfterRestart();
      hive.recoverAfterRestart();
      await waitFor(() => turnsOf("seeder").length === 2);
      expect(lastOf("seeder").request.message).toContain(
        "Your last turn was cut off when the hive stopped. Finish putting the app's data in the state the bullets start from, " +
          "then end with your report.");
    });

    it("ends a Check seed that has no turn and no wait with Retry and Move on, and no tester line", async () => {
      const { id, seeder } = await checkSeeding();
      hive.close();
      db.updateSession(seeder.request.sessionId, { turnRunning: false });
      hive = newHive();
      await hive.putBackAfterRestart();
      hive.recoverAfterRestart();
      await waitFor(() => waitsOnYou(hive.card(id)));
      expect(turnsOf("seeder")).toHaveLength(1);
      expect(hive.card(id).seed).toMatchObject({ state: "didnt-finish", lane: "check" });
      const errors = hive.card(id).chat.filter((c) => c.kind === "error");
      expect(errors.at(-1)).toMatchObject({ message: "The seeder was cut off by a restart.", actions: ["retry", "move-on"] });
      expect(errors.some((c) => c.kind === "error" && c.message === "The tester hasn't started yet.")).toBe(false);
    });
  });

  describe("Park and Delete", () => {
    it("Park clears the seed, so a new start seeds afresh", async () => {
      const { id } = await seeding();
      await hive.park(id);
      expect(db.getCard(id)!.seed).toBeNull();
      expect(hive.card(id).seed).toBeNull();
    });

    it("Delete while it seeds stands its turn down", async () => {
      const { id, seeder, worktree } = await seeding();
      await hive.deleteCard(id);
      expect(seeder.interrupted).toBe(true);
      expect(db.getCard(id)).toBeUndefined();
      expect(existsSync(worktree)).toBe(false);
    });
  });
});
