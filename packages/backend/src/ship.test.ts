// The Ship lane (docs/specs/2026-11-27-ship-lane.md), driven through a fake runner on a throwaway repo with a bare repo as
// its origin.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAND_UNTESTED_QUESTION, type SetupReport } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import type { MainWrites } from "./git/mainWrites";
import type { TestQueue } from "./preview/testQueue";
import { isDocFile } from "./git";
import { Hive, resetWhen } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role, TurnOutcome, TurnUsage } from "./sessions/types";
import type { Schedule } from "./usage/limitHold";
import { COMMIT_SCHEMA } from "./spec/reports";
import {
  addOrigin, FakeProbe, FakeRunner, FakeTranscripts, type FakeTurn, makeRepo, makeSpecFormat, settle, waitFor, waitForAsync, type TempRepo, withResult, waitsOnYou } from "./testing";

const brief = {
  title: "Printer font size", problem: "Labels are too small.", whoItsFor: "People with low vision",
  whatDoneLooksLike: ["Each printer has a size"], outOfScope: [], openPoints: [],
};
const plan = {
  status: "done", blockedReason: null,
  steps: [{ title: "Add the setting", detail: "A size per printer.", chunk: "core", check: "unit test" }],
  chunks: [{ name: "core", owns: ["fonts.txt"], model: "opus" }],
  tests: ["clamps"],
};
const built = { status: "done", blockedReason: null, summary: "Added fonts.", departures: [], issues: [], decisions: [] };
const clean = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const message = { status: "done", blockedReason: null, subject: "Printers get their own font size", body: "Each printer keeps a size of its own." };

const sh = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();

// Each landing fetches, squashes, tests and pushes with real git, which outruns vitest's default 5 seconds on a busy
// machine, such as when Ship runs this suite on a squash (the same limit as queue.test.ts).
// Windows: a conflict's trip to Build and back took up to 70.7 s beside three other full suites, so 2× that, rounded up
// (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
describe("Ship lane", { timeout: process.platform === "win32" ? 150_000 : 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let bare: string;
  let other: string;
  let transcripts: FakeTranscripts;
  let hub: EventHub;
  let apps: ReturnType<typeof fakeApps>;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: ["spec-reviewer", "committer"].includes(name) ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = () =>
    new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-11-27", ports: fakePorts(), apps: (apps = fakeApps()), transcripts,
    });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    transcripts = new FakeTranscripts();
    hub = new EventHub();
    format = makeSpecFormat();
    repo = makeRepo();
    const base = mkdtempSync(join(tmpdir(), "hive-origin-"));
    bare = join(base, "origin.git");
    other = join(base, "other");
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

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;
  const shipChat = (id: string) =>
    db.chatFor(id, "ship").map((c) => (c.kind === "message" ? c.text : `ERROR ${c.message} [${c.actions.join(",")}]`));

  /** Someone else pushes to origin/main. */
  function pushFromElsewhere(file: string, content: string) {
    // A fresh clone is already up to date: only a clone from an earlier push pulls.
    if (!existsSync(other)) sh(join(bare, ".."), "clone", "-q", bare, other);
    else sh(other, "pull", "-q", "origin", "main");
    writeFileSync(join(other, file), content);
    sh(other, "add", "-A");
    sh(other, "commit", "-q", "-m", `elsewhere: ${file}`);
    sh(other, "push", "-q", "origin", "main");
  }

  /** A card built (fonts.txt), checked and accepted: in Ship. With `accept: false` it stays in Try it. */
  async function inShip(opts: { test?: string; accept?: boolean } = {}) {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = runner.last;
    const worktree = hive.card(card.id).worktreePath!;
    writeFileSync(join(worktree, hive.card(card.id).spec!.path),
      withResult("# Printer font size\n\n## Outcome\n\n**What you get:**\n\n- **Sizes:** each printer has its own.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(card.id);
    await runner.last.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    writeFileSync(join(worktree, "fonts.txt"), "12 pt\n");
    await developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer").length === 1);
    await lastOf("reviewer").end({ kind: "ok", report: clean });
    await waitFor(() => hive.card(card.id).lane === "tryit");
    db.updateCard(card.id, { setup: { ...hive.card(card.id).setup!, test: opts.test ?? "echo tests ok" } });
    if (opts.accept !== false) await hive.accept(card.id);
    return { id: card.id, worktree, branch: hive.card(card.id).branch!, developer };
  }

  /** Press Land on main and answer the committer. */
  async function land(id: string, body: { discard?: boolean } = {}, report: object = message, usage?: TurnUsage) {
    const committers = turnsOf("committer").length;
    await hive.land(id, body);
    await waitFor(() => turnsOf("committer").length === committers + 1);
    const committer = lastOf("committer");
    await committer.end({ kind: "ok", report, ...(usage ? { usage } : {}) });
    return committer;
  }

  // docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md: the committer sends no turn.ended.
  it("records what the committer used in Ship's round, and tells the Tokens page", async () => {
    const { id } = await inShip();
    const updates: string[] = [];
    hub.subscribe((e) => {
      if (e.type === "tokens.updated") updates.push(e.cardId);
    });
    const usage: TurnUsage = {
      own: { "claude-sonnet-5-5": { input: 12, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 300, output: 40 } }, subagents: [],
    };
    const committer = await land(id, {}, message, usage);
    await waitFor(() => hive.card(id).lane === "done");
    expect(updates).toContain(id);
    const ship = hive.cardTokens(id).lanes.find((l) => l.lane === "ship")!;
    expect(ship.rounds).toHaveLength(1);
    expect(ship.rounds[0]!.rows).toEqual([expect.objectContaining({
      role: "committer", sessionId: committer.request.sessionId, turns: 1, running: 0, models: usage.own,
    })]);
  });

  it("squashes, tests and pushes one commit, brings your checkout's main along, and cleans up", async () => {
    const { id, worktree, branch } = await inShip();
    const committer = await land(id);
    await waitFor(() => hive.card(id).lane === "done");

    expect(committer.request.outputFormat).toBe(COMMIT_SCHEMA);
    // Kept on disk, so the card's Sessions page has its feed (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md).
    expect(committer.request.persist).toBeUndefined();
    expect(committer.request.message).toContain("fonts.txt");
    const pushed = sh(bare, "log", "-1", "--format=%B", "main");
    expect(pushed).toContain("Printers get their own font size\n\nEach printer keeps a size of its own.");
    expect(pushed).toContain(`Hive-Card: ${id}`);
    expect(pushed).toMatch(/Spec: docs\/specs\/.*\.md/);
    expect(sh(bare, "rev-list", "--count", "main")).toBe("2"); // one commit on top, no merges
    expect(sh(bare, "show", "main:fonts.txt")).toBe("12 pt");

    const card = hive.card(id);
    expect(card.landed).toMatchObject({ base: "origin/main", remote: true, checkout: "updated", subject: "Printers get their own font size" });
    expect(card.port).toBeNull();
    expect(existsSync(worktree)).toBe(false);
    expect(repo.git("branch", "--list", branch)).toBe("");
    expect(readFileSync(join(repo.root, "fonts.txt"), "utf8")).toBe("12 pt\n");
    expect(shipChat(id)).toEqual(expect.arrayContaining([
      expect.stringMatching(/^Squashed onto origin\/main as [0-9a-f]{7}\.$/),
      "Running the tests on it: echo tests ok",
      "The tests passed.",
      expect.stringMatching(/^Pushed to origin\/main as/),
      expect.stringMatching(/^Landed on origin\/main as/),
    ]));
  });

  // docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Ready, on Home.
  it("turns the ideas that wait for the card ready when it lands: their wait restarts, and the page is told", async () => {
    const { id } = await inShip();
    const projectId = hive.card(id).projectId;
    const next = hive.createCard(projectId, "Phase 2", "Builds on the font.", null, undefined, [id]).id;
    db.db.prepare("UPDATE cards SET waiting_since = '2026-01-01T00:00:00.000Z' WHERE id = ?").run(next);
    expect(hive.forYou().items.map((i) => i.card.id)).not.toContain(next);
    const updated: string[] = [];
    hub.subscribe((e) => {
      if (e.type === "card.updated") updated.push(e.card.id);
    });
    await land(id);
    await waitFor(() => hive.card(id).lane === "done");
    expect(db.getCard(next)!.waitingSince > "2026-01-01T00:00:00.000Z").toBe(true);
    expect(updated).toContain(next);
    expect(hive.forYou().items.find((i) => i.card.id === next)).toMatchObject({
      kind: "ready", text: "“Printer font size” is on main. Start it when you're ready.",
    });
  });

  // docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Key decisions
  it.each(["finishLanding", "finishLandingOwed"] as const)(
    "turns only the ideas ready that wait for nothing more when the last of their cards lands, from another project too (%s)", async (finish) => {
      const elsewhere = makeRepo();
      try {
        await hive.addProject(repo.root);
        await hive.addProject(elsewhere.root);
        const [one, two] = hive.board().projects.map((p) => p.id) as [string, string];
        const inLane = (project: string, title: string, lane: "done" | "ship" | "build") => {
          const { id } = hive.createCard(project, title, "A card.");
          db.updateCard(id, { lane, state: "needs-you" });
          return id;
        };
        const landing = inLane(one, "Landing", "ship");
        const landed = inLane(one, "Landed", "done");
        const building = inLane(two, "Building", "build");
        const idea = (project: string, title: string, ...waitsFor: string[]) => {
          const { id } = hive.createCard(project, title, "An idea.");
          db.updateCard(id, { waitsFor });
          return id;
        };
        const alone = idea(one, "Alone", landing);
        const last = idea(two, "Last", landed, landing);
        const waits = idea(two, "Waits", landing, building);
        const old = "2026-01-01T00:00:00.000Z";
        db.db.prepare("UPDATE cards SET waiting_since = ?").run(old);
        const landedAs = { commit: "abc1234def", subject: "Landing", base: "main", remote: false, checkout: "updated" };
        const step = { key: "Post it", name: "Post it", when: "yes", readBack: "The post." };
        await (hive as unknown as Record<typeof finish, (id: string, as: object, step: object) => Promise<void>>)[finish](landing, landedAs, step);
        const restarted = (id: string) => db.getCard(id)!.waitingSince > old;
        expect([alone, last, waits].map(restarted)).toEqual([true, true, false]);
        const ready = hive.forYou().items.filter((i) => i.kind === "ready");
        expect(ready.map((i) => [i.card.id, i.text])).toEqual([
          [alone, "“Landing” is on main. Start it when you're ready."],
          [last, "Both cards it waited for are on main. Start it when you're ready."],
        ]);
      } finally {
        elsewhere.cleanup();
      }
    });

  it("reads a landed card's spec from the commit it landed as, and keeps every lane's rounds", async () => {
    const { id } = await inShip();
    await land(id);
    await waitFor(() => hive.card(id).lane === "done");
    expect(hive.card(id).worktreePath).toBeNull();

    // A read that fails isn't kept: once the commit can be read, the next fetch has the spec.
    const landed = hive.card(id).landed!;
    db.updateCard(id, { landed: { ...landed, commit: "0".repeat(40) } });
    expect((await hive.cardForPage(id)).spec).toBeNull();
    db.updateCard(id, { landed });
    const card = await hive.cardForPage(id);
    expect(card.spec).toMatchObject({ path: expect.stringMatching(/^docs\/specs\/.*\.md$/), review: "fresh" });
    expect(card.spec!.text).toContain("- **Sizes:** each printer has its own.");

    expect(card.history.plans).toEqual([expect.objectContaining({ tests: plan.tests, chunks: plan.chunks })]);
    expect(card.history.builds).toEqual([
      { summary: built.summary, departures: built.departures, issues: built.issues, decisions: built.decisions },
    ]);
    // Each round keeps the tester's part since the tester came in (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
    expect(card.history.checks).toEqual([{
      round: 1, summary: clean.summary, bugs: [], smallBugs: [], issues: [],
      tester: expect.objectContaining({ outcome: "no-page", bullets: [] }),
    }]);
    expect(card.history.tryit).toEqual([{ kind: "accepted" }]);

    // A restarted hive reads it from git again.
    hive.close();
    hive = newHive();
    expect((await hive.cardForPage(id)).spec?.text).toContain("each printer has its own");
  });

  it("leaves your dirty checkout alone, and says its main is behind", async () => {
    const { id } = await inShip();
    writeFileSync(join(repo.root, "app.txt"), "your edit\n");
    await land(id);
    await waitFor(() => hive.card(id).lane === "done");
    expect(readFileSync(join(repo.root, "app.txt"), "utf8")).toBe("your edit\n");
    expect(hive.card(id).landed!.checkout).toMatch(/^behind origin\/main: it has main checked out with uncommitted changes/);
    expect(repo.git("rev-parse", "main")).not.toBe(sh(bare, "rev-parse", "main"));
  });

  it("refuses uncommitted work in the worktree unless you discard it, and keeps git-ignored files", async () => {
    const { id, worktree } = await inShip();
    writeFileSync(join(worktree, "scratch.txt"), "left from trying\n");
    expect((await hive.shipPlan(id)).uncommitted).toEqual(["?? scratch.txt"]);
    await expect(hive.land(id, {})).rejects.toMatchObject({ status: 409 });
    await land(id, { discard: true });
    await waitFor(() => hive.card(id).lane === "done");
    expect(sh(bare, "ls-tree", "--name-only", "main")).not.toContain("scratch.txt");
  });

  it("refuses while your local main has commits origin lacks", async () => {
    const { id } = await inShip();
    writeFileSync(join(repo.root, "local.txt"), "mine\n");
    repo.git("add", "local.txt");
    repo.git("commit", "-q", "-m", "local only");
    expect((await hive.shipPlan(id)).unpushed).toBe(1);
    await expect(hive.land(id, {})).rejects.toThrow(/Push them first/);
  });

  it("sends a conflict back to Build, and the card comes straight back to Ship after Check", async () => {
    const { id, worktree } = await inShip();
    pushFromElsewhere("fonts.txt", "10 pt\n");
    await hive.land(id, {});
    await waitFor(() => hive.card(id).lane === "build");
    const card = hive.card(id);
    expect(card.feedback).toMatch(/^Landing on main stopped on conflicts with origin\/main in fonts\.txt/);
    expect(turnsOf("committer")).toHaveLength(0);

    await waitFor(() => turnsOf("developer").length === 2);
    const fixer = lastOf("developer");
    expect(fixer.request.message).toMatch(/^Landing the card on main stopped:/);
    expect(fixer.request.message).toContain("Bringing in origin/main: the merge of origin/main stopped on conflicts in fonts.txt");
    // The developer resolves the merge.
    writeFileSync(join(worktree, "fonts.txt"), "12 pt\n");
    sh(worktree, "add", "fonts.txt");
    sh(worktree, "commit", "-q", "--no-edit");
    await fixer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer").length === 2);
    await lastOf("reviewer").end({ kind: "ok", report: clean });
    await waitFor(() => hive.card(id).lane === "ship");
    expect(hive.card(id).feedback).toBeNull();

    await land(id);
    await waitFor(() => hive.card(id).lane === "done");
    expect(sh(bare, "show", "main:fonts.txt")).toBe("12 pt");
  });

  // docs/changelog/2026-12-23-a-docs-conflict-skips-check.md
  describe("a conflict in docs only", () => {
    /** A card in Ship whose branch and main both wrote docs/notes.md, sent back to Build, with the merge resolved. */
    async function docsConflict() {
      const s = await inShip();
      mkdirSync(join(s.worktree, "docs"), { recursive: true });
      writeFileSync(join(s.worktree, "docs", "notes.md"), "Sizes: 12 pt\n");
      sh(s.worktree, "add", "docs/notes.md");
      sh(s.worktree, "commit", "-q", "-m", "Notes");
      pushFromElsewhere("main.txt", "code from main\n");
      mkdirSync(join(other, "docs"), { recursive: true });
      pushFromElsewhere("docs/notes.md", "Colours: red\n");
      await hive.land(s.id, {});
      await waitFor(() => turnsOf("developer").length === 2);
      writeFileSync(join(s.worktree, "docs", "notes.md"), "Sizes: 12 pt\nColours: red\n");
      sh(s.worktree, "add", "-A");
      sh(s.worktree, "commit", "-q", "--no-edit");
      return { ...s, fixer: lastOf("developer") };
    }

    it("goes straight back to Ship, with no second Check round", async () => {
      const { id, fixer } = await docsConflict();
      await fixer.end({ kind: "ok", report: built });
      await waitFor(() => hive.card(id).lane === "ship");
      expect(turnsOf("reviewer")).toHaveLength(1);
      expect(db.getCard(id)).toMatchObject({ shipAfterCheck: false, docsConflict: null });
      await land(id);
      await waitFor(() => hive.card(id).lane === "done");
      expect(sh(bare, "show", "main:docs/notes.md")).toBe("Sizes: 12 pt\nColours: red");
      expect(sh(bare, "show", "main:main.txt")).toBe("code from main");
    });

    it("goes through Check when the developer changed code too", async () => {
      const { id, fixer, worktree } = await docsConflict();
      writeFileSync(join(worktree, "fonts.txt"), "14 pt\n");
      await fixer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 2);
      expect(hive.card(id)).toMatchObject({ lane: "check", shipAfterCheck: true });
    });

    it("goes through Check when the developer reports a spec issue", async () => {
      const { fixer } = await docsConflict();
      await fixer.end({ kind: "ok", report: { ...built, issues: [{ where: "Outcome", problem: "Silent on units.", guess: "pt" }] } });
      await waitFor(() => turnsOf("reviewer").length === 2);
    });
  });

  it("knows a doc from a file somebody runs or obeys", () => {
    for (const path of ["docs/notes.md", "packages/a/docs/x.txt", "README.md"]) expect(isDocFile(path)).toBe(true);
    for (const path of ["CLAUDE.md", "docs/hive/rulebook.md", "roles/planner.md", "docs/build.js", "requirements.txt", "src/a.ts"]) {
      expect(isDocFile(path)).toBe(false);
    }
  });

  it("stops on a failing test with Retry and Back to Build, putting the worktree back on its branch", async () => {
    const { id, worktree, branch } = await inShip({ test: "echo boom; exit 3" });
    await land(id);
    await waitFor(() => waitsOnYou(hive.card(id)) && shipChat(id).some((l) => l.startsWith("ERROR")));
    expect(shipChat(id).at(-1)).toMatch(/^ERROR The tests failed on the squash\. It exited with 3\.\n\nboom \[retry,prepare-and-land,back-to-build\]$/);
    expect(sh(worktree, "rev-parse", "--abbrev-ref", "HEAD")).toBe(branch);
    expect(hive.card(id).lane).toBe("ship");
    expect(sh(bare, "rev-list", "--count", "main")).toBe("1");

    await hive.backToBuild(id);
    expect(hive.card(id)).toMatchObject({ lane: "build", feedback: expect.stringMatching(/^The tests failed on the squash/) });
  });

  // docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md, How to verify: Stop ends a hung test run at once.
  it("ends a hung test run with Stop, puts the worktree back on its branch, and Back to Try it works", async () => {
    const { id, worktree, branch } = await inShip({ test: "sleep 600" });
    const seen: { landing?: boolean; pushing?: boolean; state: string }[] = [];
    hub.subscribe((e) => {
      if (e.type === "card.updated" && e.card.id === id) seen.push({ landing: e.card.landing, pushing: e.card.pushing, state: e.card.state });
    });
    await land(id);
    await waitFor(() => shipChat(id).includes("Running the tests on it: sleep 600"));
    expect(hive.card(id)).toMatchObject({ landing: true, pushing: false });
    await hive.stop(id);
    expect(shipChat(id).at(-1)).toBe("ERROR Landing was stopped. Nothing reached main. [retry,back-to-build]");
    expect(shipChat(id).some((l) => l.startsWith("The tests failed."))).toBe(false);
    expect(sh(worktree, "branch", "--show-current")).toBe(branch);
    expect(hive.card(id)).toMatchObject({ lane: "ship", state: "stopped", landing: false, pushing: false });
    // The page hears the end of the landing, with no reload.
    expect(seen.at(-1)).toMatchObject({ landing: false, pushing: false, state: "stopped" });
    expect(sh(bare, "rev-list", "--count", "main")).toBe("1");

    await hive.backToTryIt(id);
    expect(hive.card(id).lane).toBe("tryit");
  });

  // docs/specs/2026-12-18-a-test-command-of-quotes-means-no-tests.md: a saved test command of only quotes and white
  // space runs nothing, so Ship lands the card without tests and never sends it to Build.
  for (const test of ['""', "''", '" "']) {
    it(`lands with no tests for the saved test command ${test}`, async () => {
      const { id } = await inShip({ test });
      expect(await hive.shipPlan(id)).toMatchObject({ tests: null, noTestsReason: "the setup found no test command" });
      await land(id);
      await waitFor(() => hive.card(id).lane === "done");
      expect(shipChat(id)).toContain("No tests ran: the setup found no test command.");
      expect(shipChat(id).some((l) => l.startsWith("Running the tests on it"))).toBe(false);
      expect(sh(bare, "show", "main:fonts.txt")).toBe("12 pt");
    });
  }

  // docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md: with no finished setup the landing runs no tests,
  // so Land on main asks first, and the server refuses without your yes.
  describe("Land on main with no finished setup", () => {
    const failed = (id: string): SetupReport => ({
      ...hive.card(id).setup!, status: "failed", reason: "It ran longer than 20 minutes and was stopped.", endedIn: "build",
    });
    const stopsWithRetry = (id: string) => waitsOnYou(hive.card(id)) && shipChat(id).some((l) => l.startsWith("ERROR"));

    it.each(["none", "failed"])("refuses Land on main with the question for a setup that is %s, and lands on your yes with no tests", async (kind) => {
      const { id } = await inShip();
      db.updateCard(id, { setup: kind === "none" ? null : failed(id) });
      expect(await hive.shipPlan(id)).toMatchObject({ untested: true, tests: null, noTestsReason: "the worktree has no finished setup" });
      await expect(hive.land(id, {})).rejects.toMatchObject({ status: 409, message: LAND_UNTESTED_QUESTION });
      expect(hive.card(id)).toMatchObject({ lane: "ship", landing: false, queuePlace: null });
      expect(turnsOf("committer")).toHaveLength(0);

      await hive.land(id, { untested: true });
      await waitFor(() => turnsOf("committer").length === 1);
      await lastOf("committer").end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).lane === "done");
      expect(shipChat(id)).toContain("No tests ran: the worktree has no finished setup.");
      expect(shipChat(id).some((l) => l.startsWith("Running the tests on it"))).toBe(false);
      expect(sh(bare, "show", "main:fonts.txt")).toBe("12 pt");
    });

    it("plans a done setup as tested, and lands it with no question, running its tests on the squash", async () => {
      const { id } = await inShip();
      expect(await hive.shipPlan(id)).toMatchObject({ untested: false, tests: "echo tests ok", noTestsReason: null });
      await land(id);
      await waitFor(() => hive.card(id).lane === "done");
      expect(shipChat(id)).toEqual(expect.arrayContaining(["Running the tests on it: echo tests ok", "The tests passed."]));
    });

    it("lands again on Retry after a failed landing, with no question", async () => {
      const { id } = await inShip();
      db.updateCard(id, { setup: null });
      await hive.land(id, { untested: true });
      await waitFor(() => turnsOf("committer").length === 1);
      await lastOf("committer").end({
        kind: "error", message: "Not logged in · Please run /login",
        apiError: { kind: "other", error: "authentication_failed", text: "Not logged in · Please run /login" },
      });
      await waitFor(() => stopsWithRetry(id));
      await hive.retry(id);
      await waitFor(() => turnsOf("committer").length === 2);
      await lastOf("committer").end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).lane === "done");
      expect(shipChat(id)).toContain("No tests ran: the worktree has no finished setup.");
    });
  });

  // docs/changelog/2026-12-03-ship-runs-failing-tests-once-more.md: a run that exits failing goes once more on the same
  // squash, and the error line names the failures from the whole output.
  describe("a failing test run, once more", () => {
    /** A test command that runs `first` the first time and `then` every time after, by a mark beside the origin repo. */
    const firstThen = (first: string, then: string) => {
      const mark = join(bare, "..", "tests-ran").replace(/\\/g, "/");
      return `if [ -f '${mark}' ]; then ${then}; else touch '${mark}'; ${first}; fi`;
    };
    const failedOnce = "The tests failed. It exited with 1. Running them once more on the same squash.";
    const stopped = (id: string) => waitsOnYou(hive.card(id)) && shipChat(id).some((l) => l.startsWith("ERROR"));

    it("lands when the second run passes, with a note naming the first run's failures", async () => {
      const { id } = await inShip({
        test: firstThen("echo ' FAIL  src/flaky.test.ts > flakes under load'; echo 'Tests  1 failed | 9 passed (10)'; exit 1",
          "echo tests ok"),
      });
      await land(id);
      await waitFor(() => hive.card(id).lane === "done", 30_000);
      expect(sh(bare, "rev-list", "--count", "main")).toBe("2");
      const chat = shipChat(id);
      const flaky = "The tests passed on the second run, so a test may be flaky.\n\nFailed in the first run:\n" +
        "FAIL  src/flaky.test.ts > flakes under load\nTests  1 failed | 9 passed (10)";
      expect(chat.indexOf(failedOnce)).toBeGreaterThan(-1);
      expect(chat.indexOf(flaky)).toBeGreaterThan(chat.indexOf(failedOnce));
      expect(chat).not.toContain("The tests passed.");
      expect(chat.some((l) => l.startsWith("ERROR"))).toBe(false);
    }, 60_000);

    // docs/changelog/2026-12-08-ship-lands-when-no-test-file-fails-twice.md: the two runs are judged per test file.
    it("lands when the second run fails on other test files, with a note naming each run's failures", async () => {
      const { id } = await inShip({
        test: firstThen("echo ' FAIL  src/a.test.ts > breaks first'; exit 1", "echo ' FAIL  src/b.test.ts > breaks second'; exit 1"),
      });
      await land(id);
      await waitFor(() => hive.card(id).lane === "done", 30_000);
      expect(sh(bare, "rev-list", "--count", "main")).toBe("2");
      const chat = shipChat(id);
      const flaky = "The tests failed in both runs, but every test file that failed passed in the other run, so a test may " +
        "be flaky.\n\nFailed in the first run:\nFAIL  src/a.test.ts > breaks first\n\n" +
        "Failed in the second run:\nFAIL  src/b.test.ts > breaks second";
      expect(chat.indexOf(failedOnce)).toBeGreaterThan(-1);
      expect(chat.indexOf(flaky)).toBeGreaterThan(chat.indexOf(failedOnce));
      expect(chat).not.toContain("The tests passed.");
      expect(chat.some((l) => l.startsWith("ERROR"))).toBe(false);
    }, 60_000);

    it("stops when a test file fails in both runs, naming it", async () => {
      const { id, worktree, branch } = await inShip({ test: "echo ' FAIL  src/always.test.ts > always breaks'; exit 1" });
      await land(id);
      await waitFor(() => stopped(id), 30_000);
      expect(shipChat(id)).toContain(failedOnce);
      expect(shipChat(id).at(-1)).toBe(
        "ERROR The tests failed on the squash. It exited with 1.\n\nFailed:\nFAIL  src/always.test.ts > always breaks\n\n" +
        "Failed in both runs: src/always.test.ts\n\n FAIL  src/always.test.ts > always breaks [retry,prepare-and-land,back-to-build]",
      );
      expect(sh(worktree, "rev-parse", "--abbrev-ref", "HEAD")).toBe(branch);
      expect(sh(bare, "rev-list", "--count", "main")).toBe("1");
    }, 60_000);

    it("stops when the second run names no test file, naming its failures and the first run's that differ", async () => {
      const { id, worktree, branch } = await inShip({
        test: firstThen("echo ' FAIL  src/a.test.ts > breaks first'; exit 1", "echo 'Tests  1 failed | 9 passed (10)'; exit 1"),
      });
      await land(id);
      await waitFor(() => stopped(id), 30_000);
      expect(shipChat(id)).toContain(failedOnce);
      expect(shipChat(id).at(-1)).toBe(
        "ERROR The tests failed on the squash. It exited with 1.\n\nFailed:\nTests  1 failed | 9 passed (10)\n\n" +
        "Failed in the first run:\nFAIL  src/a.test.ts > breaks first\n\nTests  1 failed | 9 passed (10) [retry,prepare-and-land,back-to-build]",
      );
      expect(sh(worktree, "rev-parse", "--abbrev-ref", "HEAD")).toBe(branch);
      expect(sh(bare, "rev-list", "--count", "main")).toBe("1");
    }, 60_000);

    it("names a failure from early in a long output, and not the first run's when only its time differs", async () => {
      const noise = "i=0; while [ $i -lt 300 ]; do echo \"line $i\"; i=$((i+1)); done";
      const failing = (time: string) => `echo ' FAIL  src/early.test.ts > breaks early ${time}'; ${noise}; exit 1`;
      const { id } = await inShip({ test: firstThen(failing("12ms"), failing("34ms")) });
      await land(id);
      await waitFor(() => stopped(id), 30_000);
      const error = shipChat(id).at(-1)!;
      expect(error).toMatch(
        /^ERROR The tests failed on the squash\. It exited with 1\.\n\nFailed:\nFAIL {2}src\/early\.test\.ts > breaks early 34ms\n\nFailed in both runs: src\/early\.test\.ts\n\n FAIL {2}src\/early\.test\.ts > breaks early 34ms\nline 0\n/,
      );
      expect(error).toMatch(/\nline 299 \[retry,prepare-and-land,back-to-build\]$/);
      expect(error).not.toContain("first run");
    }, 60_000);

    // docs/changelog/2026-12-10-upstream-through-013e445.md, The failing test: Martin's test, with the two runs the fork makes.
    it("shows a long run's failure, not only its last lines, and hands the same to the developer", async () => {
      const test = "echo ' FAIL  src/a.test.ts > breaks'; echo 'AssertionError: expected 1 to be 2'; "
        + "i=0; while [ $i -lt 60 ]; do echo \" ✓ src/later$i.test.ts\"; i=$((i+1)); done; exit 1";
      const { id } = await inShip({ test });
      await land(id);
      await waitFor(() => stopped(id), 30_000);
      const line = shipChat(id).at(-1)!;
      expect(line).toContain("Failed in both runs: src/a.test.ts");
      expect(line).toContain(" FAIL  src/a.test.ts > breaks\nAssertionError: expected 1 to be 2");
      expect(line).toMatch(/… \d+ lines left out …/);
      expect(line).toContain(" ✓ src/later59.test.ts");

      await hive.backToBuild(id);
      expect(hive.card(id).feedback).toContain(" FAIL  src/a.test.ts > breaks\nAssertionError: expected 1 to be 2");
    }, 60_000);
  });

  it("writes the message from the card when the committer fails", async () => {
    const { id } = await inShip();
    await land(id, {}, { status: "blocked", blockedReason: "x", subject: "", body: "" });
    await waitFor(() => hive.card(id).lane === "done");
    const pushed = sh(bare, "log", "-1", "--format=%B", "main");
    expect(pushed).toMatch(/^Printer font size\n\nSizes: each printer has its own\.\n\nSpec: /);
    expect(shipChat(id).some((l) => l.startsWith("The commit message was written from the card"))).toBe(true);
  });

  it("without a remote, moves your local main when it's safe, and refuses while your checkout is dirty", async () => {
    repo.git("remote", "remove", "origin");
    const { id } = await inShip();
    writeFileSync(join(repo.root, "app.txt"), "your edit\n");
    await expect(hive.land(id, {})).rejects.toThrow(/Commit or stash them/);
    expect((await hive.shipPlan(id)).checkoutBlocks).toBe(true);
    repo.git("checkout", "-q", "--", "app.txt");
    await land(id);
    await waitFor(() => hive.card(id).lane === "done");
    expect(hive.card(id).landed).toMatchObject({ base: "main", remote: false, checkout: "updated" });
    expect(repo.git("log", "-1", "--format=%s")).toBe("Printers get their own font size");
  });

  it("after a restart, finishes a landing that reached main, and undoes one that didn't", async () => {
    const { id, worktree } = await inShip();
    db.updateCard(id, { landing: { base: "origin/main", commit: repo.git("rev-parse", "main"), pushed: false } });
    const restarted = newHive();
    restarted.recoverAfterRestart();
    await waitFor(() => restarted.card(id).lane === "done");
    expect(existsSync(worktree)).toBe(false);
    restarted.close();
  });

  it("undoes a cut-off landing whose commit never reached main", async () => {
    const { id, worktree, branch } = await inShip();
    const stray = sh(worktree, "commit-tree", sh(worktree, "rev-parse", "HEAD^{tree}"), "-p", "HEAD", "-m", "stray");
    sh(worktree, "checkout", "-q", "--detach", stray);
    db.updateCard(id, { landing: { base: "origin/main", commit: stray, pushed: false } });
    const restarted = newHive();
    restarted.recoverAfterRestart();
    await waitFor(() => restarted.card(id).chat.at(-1)?.kind === "error");
    expect(restarted.card(id).chat.at(-1)).toMatchObject({ message: "Landing was cut off. Nothing reached main.", actions: ["retry"] });
    expect(sh(worktree, "rev-parse", "--abbrev-ref", "HEAD")).toBe(branch);
    expect(db.getCard(id)!.landing).toBeNull();
    restarted.close();
  });

  // docs/changelog/2026-12-23-a-failed-landing-never-loses-later-work.md
  describe("a fix after a landing that failed", () => {
    /** The developer's turn that just started fixes fonts.txt, Check passes, and the card lands. */
    async function fixAndLand(h: Hive, id: string, worktree: string, developers: number) {
      await waitFor(() => turnsOf("developer").length === developers + 1);
      const reviewers = turnsOf("reviewer").length;
      writeFileSync(join(worktree, "fonts.txt"), "fixed\n");
      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === reviewers + 1);
      await lastOf("reviewer").end({ kind: "ok", report: clean });
      await waitFor(() => ["ship", "tryit"].includes(h.card(id).lane));
      if (h.card(id).lane === "tryit") await h.accept(id);
      const committers = turnsOf("committer").length;
      await h.land(id, {});
      await waitFor(() => turnsOf("committer").length === committers + 1);
      await lastOf("committer").end({ kind: "ok", report: message });
      await waitFor(() => h.card(id).lane === "done");
    }

    it("lands after a restart cut the landing off while origin couldn't be reached", async () => {
      const { id, worktree, branch } = await inShip();
      const squash = sh(worktree, "commit-tree", sh(worktree, "rev-parse", "HEAD^{tree}"), "-p", "main", "-m", "squash");
      sh(worktree, "checkout", "-q", "--detach", squash);
      db.updateCard(id, { landing: { base: "origin/main", commit: squash, pushed: false } });
      repo.git("remote", "set-url", "origin", `${bare}-gone`);
      const restarted = newHive();
      restarted.recoverAfterRestart();
      await waitFor(() => restarted.card(id).chat.at(-1)?.kind === "error");
      await expect(restarted.backToTryIt(id)).rejects.toThrow(/can't reach origin/);
      expect(restarted.card(id).lane).toBe("ship");
      repo.git("remote", "set-url", "origin", bare);
      await restarted.backToTryIt(id);
      expect(sh(worktree, "branch", "--show-current")).toBe(branch);
      expect(db.getCard(id)!.landing).toBeNull();
      const developers = turnsOf("developer").length;
      await restarted.feedback(id, { text: "It crashes", lane: "build" });
      await fixAndLand(restarted, id, worktree, developers);
      expect(sh(bare, "show", "main:fonts.txt")).toBe("fixed");
      restarted.close();
    });

    it("lands after the tests changed a file that stood in the way of the branch", async () => {
      const failing = "echo dirty > app.txt; exit 3";
      const { id, worktree, branch } = await inShip({ test: failing });
      pushFromElsewhere("app.txt", "main moved\n");
      await land(id);
      await waitFor(() => hive.card(id).chat.at(-1)?.kind === "error");
      expect(sh(worktree, "branch", "--show-current")).toBe(branch);
      expect(sh(worktree, "status", "--porcelain")).toBe("");
      db.updateCard(id, { setup: { ...hive.card(id).setup!, test: "echo tests ok" } });
      const developers = turnsOf("developer").length;
      await hive.backToBuild(id);
      await fixAndLand(hive, id, worktree, developers);
      expect(sh(bare, "show", "main:fonts.txt")).toBe("fixed");
      expect(sh(bare, "show", "main:app.txt")).toBe("main moved");
    });

    it("refuses to land a worktree whose work isn't on the branch", async () => {
      const { id, worktree } = await inShip();
      sh(worktree, "checkout", "-q", "--detach");
      writeFileSync(join(worktree, "fonts.txt"), "fixed\n");
      sh(worktree, "commit", "-q", "-am", "Build: Font");
      await hive.land(id, {});
      await waitFor(() => hive.card(id).chat.at(-1)?.kind === "error");
      expect(shipChat(id).at(-1)).toMatch(/isn't on hive\/.* Nothing reached main\./);
      expect(turnsOf("committer")).toHaveLength(0);
      expect(readFileSync(join(worktree, "fonts.txt"), "utf8")).toBe("fixed\n");
    });
  });

  // docs/changelog/2026-12-23-a-landing-never-leaves-the-branch.md
  it("runs the tests on what would land with the worktree on its branch the whole way", async () => {
    const seen = join(bare, "..", "seen").replace(/\\/g, "/");
    const { id, worktree, branch } = await inShip({
      test: `{ git branch --show-current; cat app.txt fonts.txt; } > '${seen}'; exit 3`,
    });
    pushFromElsewhere("app.txt", "main moved\n");
    await land(id);
    await waitFor(() => hive.card(id).state === "stopped");
    expect(readFileSync(seen, "utf8")).toBe(`${branch}\nmain moved\n12 pt\n`);
    expect(sh(worktree, "branch", "--show-current")).toBe(branch);
    expect(hive.card(id).lane).toBe("ship");
  });

  // docs/changelog/2026-12-23-one-test-suite-at-a-time.md
  describe("run_tests", () => {
    /** A card in Build with its developer's turn running, and the suite `test`. */
    async function building(test: string) {
      const { id } = await inShip({ accept: false });
      db.updateCard(id, { setup: { ...hive.card(id).setup!, test } });
      const developers = turnsOf("developer").length;
      await hive.feedback(id, { text: "It crashes", lane: "build" });
      await waitFor(() => turnsOf("developer").length === developers + 1);
      return { id, turn: lastOf("developer") };
    }

    it("hands the developer the suite's result, and says where a long run stands until it ends", async () => {
      (hive as unknown as { deps: { testsWaitMs: number } }).deps.testsWaitMs = 200;
      const go = join(bare, "..", "go").replace(/\\/g, "/");
      const { turn } = await building(`until [ -f '${go}' ]; do sleep 0.1; done; echo 'FAIL src/a.test.ts > breaks'; exit 1`);
      expect(turn.request.message).toContain("The whole suite: call the run_tests tool");
      const tools = turn.request.hiveTools!;
      expect(await tools.runTests!()).toBe("Still running. Call run_tests again to go on waiting.");
      writeFileSync(go, "");
      let answer = "";
      await waitForAsync(async () => !(answer = await tools.runTests!()).startsWith("Still running"));
      expect(answer).toMatch(/^The tests failed\. It exited with 1\.\n\nFailed:\nFAIL src\/a\.test\.ts > breaks/);
    });

    it("waits for a landing's suite, and ends with the turn that asked", async () => {
      (hive as unknown as { deps: { testsWaitMs: number } }).deps.testsWaitMs = 100;
      const { id, turn } = await building("sleep 600");
      const queue = (hive as unknown as { testQueue: TestQueue }).testQueue;
      const landing = new AbortController();
      const held = queue.run({ command: "sleep 600", cwd: repo.root, timeoutMs: 60_000, signal: landing.signal, landing: true });
      const tools = turn.request.hiveTools!;
      expect(await tools.runTests!()).toBe("Not started yet: another card's tests are running. Call run_tests again to go on waiting.");
      const stopped = hive.stop(id);
      await turn.end({ kind: "ok", interrupted: true });
      await stopped;
      expect((queue as unknown as { waiting: unknown[] }).waiting).toHaveLength(0);
      expect(await tools.runTests!()).toBe("No tests ran: the turn has ended.");
      landing.abort();
      expect(await held).toMatchObject({ ok: false });
    });
  });

  // docs/changelog/2026-12-23-one-write-to-main-at-a-time.md
  it("keeps the tests' result when only the hive itself wrote to main meanwhile, and runs them again otherwise", async () => {
    const runs = join(bare, "..", "runs").replace(/\\/g, "/");
    const go = join(bare, "..", "go").replace(/\\/g, "/");
    const { id } = await inShip({ test: `echo run >> '${runs}'; until [ -f '${go}' ]; do sleep 0.2; done` });
    const projectId = hive.card(id).projectId;
    await land(id);
    await waitFor(() => existsSync(runs));
    const own = await git.recordOnMain(repo.root, "docs/record.md", "- 2026-12-23: done", "Font", "Record the step");
    if (own.kind !== "recorded") throw new Error("expected a commit");
    (hive as unknown as { mainWrites: MainWrites }).mainWrites.wrote(projectId, own.commit);
    writeFileSync(go, "");
    await waitFor(() => hive.card(id).lane === "done");
    expect(readFileSync(runs, "utf8").trim().split("\n")).toHaveLength(1);
    expect(shipChat(id)).toEqual(expect.arrayContaining([
      "Main moved on meanwhile. Squashing again.",
      "Only a rulebook's Save or a step's line reached main meanwhile, so the tests still count.",
    ]));
    expect(sh(bare, "log", "-2", "--format=%s", "main").split("\n")).toEqual(["Printers get their own font size", "Record the step"]);
    expect(sh(bare, "show", "main:docs/record.md")).toContain("- 2026-12-23: done");
  });

  it("squashes again when main moves during the tests in a project with no remote", async () => {
    repo.git("remote", "remove", "origin");
    const marker = join(bare, "..", "marker").replace(/\\/g, "/");
    const root = repo.root.replace(/\\/g, "/");
    const { id } = await inShip({ test: `[ -f '${marker}' ] || { touch '${marker}'; git -C '${root}' commit -q --allow-empty -m moved; }` });
    await land(id);
    await waitFor(() => hive.card(id).lane === "done");
    expect(shipChat(id)).toContain("Main moved on meanwhile. Squashing again.");
    expect(repo.git("log", "-2", "--format=%s").split("\n")).toEqual(["Printers get their own font size", "moved"]);
  });

  it("lists only the card's files in Build when your local main is behind origin", async () => {
    const { id } = await inShip({ accept: false });
    pushFromElsewhere("other.txt", "someone else\n");
    const developers = turnsOf("developer").length;
    await hive.feedback(id, { text: "It crashes", lane: "build" });
    await waitFor(() => turnsOf("developer").length === developers + 1);
    await lastOf("developer").end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer").length === 2);
    expect(hive.card(id).build!.files.map((f) => f.path)).not.toContain("other.txt");
    expect(hive.card(id).build!.files.map((f) => f.path)).toContain("fonts.txt");
  });

  // ---------- Accept & land on main (docs/changelog/2026-12-10-upstream-through-013e445.md) ----------

  describe("Accept & land on main", () => {
    const forYouIds = () => hive.forYou().items.map((i) => i.card.id);
    const accepts = (id: string) => db.eventsOf(id, ["accept"]);
    const NOTE = "Accepted in Try it with Accept & land on main.";

    /** Asserts that pressing Accept & land on main is refused with `words`, and that nothing moved. */
    async function refusedInTryIt(id: string, words: string | RegExp) {
      const stops = apps.stopped.length;
      const pressed = hive.accept(id, { land: true });
      await expect(pressed).rejects.toMatchObject({ status: 409 });
      await expect(pressed).rejects.toThrow(words);
      expect(hive.card(id)).toMatchObject({ lane: "tryit", state: "needs-you", appStopped: false });
      expect(accepts(id)).toEqual([]);
      expect(shipChat(id)).toEqual([]);
      // The app was never touched: its link still opens it.
      expect(apps.stopped.length).toBe(stops);
      expect(apps.stopped).not.toContain(id);
      expect(turnsOf("committer")).toHaveLength(0);
    }

    it("accepts and lands in one press, and the card is never a Ship entry on Home", async () => {
      const { id } = await inShip({ accept: false });
      // Every card event, and Home as it reads at each one: never Ship waiting for you.
      const seen: { lane: string; state: string; listed: boolean }[] = [];
      hub.subscribe((e) => {
        if (e.type === "card.updated" && e.card.id === id) {
          seen.push({ lane: e.card.lane, state: e.card.state, listed: forYouIds().includes(id) });
        }
      });

      const summary = await hive.accept(id, { land: true });
      expect(summary).toMatchObject({ lane: "ship", state: "working" });
      expect(forYouIds()).not.toContain(id);
      expect(accepts(id)).toHaveLength(1);
      await waitFor(() => turnsOf("committer").length === 1);
      expect(hive.card(id)).toMatchObject({ lane: "ship", state: "working", landing: true, queuePlace: null });
      expect(forYouIds()).not.toContain(id);

      await lastOf("committer").end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).lane === "done");
      expect(forYouIds()).not.toContain(id);
      expect(sh(bare, "show", "main:fonts.txt")).toBe("12 pt");
      expect(sh(bare, "log", "-1", "--format=%B", "main")).toContain(`Hive-Card: ${id}`);
      expect(seen.filter((s) => s.lane === "ship").every((s) => s.state === "working" && !s.listed)).toBe(true);
      expect(seen.some((s) => s.listed && s.lane !== "tryit")).toBe(false);

      // Ship's chat says why it's landing, then Land on main's own lines.
      const chat = shipChat(id);
      expect(chat[0]).toBe(NOTE);
      expect(chat).toEqual(expect.arrayContaining([
        expect.stringMatching(/^Squashed onto origin\/main as [0-9a-f]{7}\.$/),
        "The tests passed.",
        expect.stringMatching(/^Landed on origin\/main as/),
      ]));
      // History reads it as an accept, as it reads plain Accept.
      expect((await hive.cardForPage(id)).history.tryit).toEqual([{ kind: "accepted" }]);
    });

    it("is refused at the press while your local main has commits origin lacks, and nothing moves", async () => {
      const { id } = await inShip({ accept: false });
      writeFileSync(join(repo.root, "local.txt"), "mine\n");
      repo.git("add", "local.txt");
      repo.git("commit", "-q", "-m", "local only");
      await refusedInTryIt(id, "Your local main has 1 commit that isn't on origin. Push them first, then press Accept & land on main.");
    });

    it("is refused at the press for uncommitted work in the worktree, with words for Try it", async () => {
      const { id, worktree } = await inShip({ accept: false });
      writeFileSync(join(worktree, "scratch.txt"), "left from trying\n");
      await refusedInTryIt(id,
        "The card's worktree has uncommitted work that wouldn't land. Press Accept, then Discard them and land in Ship, or send the card back.");
    });

    it("with discard, throws the uncommitted work away once the app stops, and lands in the same press", async () => {
      const { id, worktree } = await inShip({ accept: false });
      writeFileSync(join(worktree, "after.png"), "a screenshot\n");
      // An app that writes a file as it stops: the discard comes after, so that goes too.
      const clear = apps.clear.bind(apps);
      apps.clear = async (cardId) => {
        await clear(cardId);
        writeFileSync(join(worktree, "shutdown.log"), "bye\n");
      };
      const summary = await hive.accept(id, { land: true, discard: true });
      expect(summary).toMatchObject({ lane: "ship", state: "working" });
      expect(existsSync(join(worktree, "after.png"))).toBe(false);
      expect(existsSync(join(worktree, "shutdown.log"))).toBe(false);
      expect(shipChat(id).slice(0, 2)).toEqual([NOTE, "Discarded the uncommitted work in the card's worktree."]);
      await waitFor(() => turnsOf("committer").length === 1);
      await lastOf("committer").end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).lane === "done");
      expect(sh(bare, "show", "main:fonts.txt")).toBe("12 pt");
    });

    it("with discard, discards nothing when another check refuses", async () => {
      const { id, worktree } = await inShip({ accept: false });
      writeFileSync(join(worktree, "after.png"), "a screenshot\n");
      writeFileSync(join(repo.root, "local.txt"), "mine\n");
      repo.git("add", "local.txt");
      repo.git("commit", "-q", "-m", "local only");
      await expect(hive.accept(id, { land: true, discard: true })).rejects.toMatchObject({
        status: 409, message: "Your local main has 1 commit that isn't on origin. Push them first, then press Accept & land on main.",
      });
      expect(existsSync(join(worktree, "after.png"))).toBe(true);
      expect(hive.card(id)).toMatchObject({ lane: "tryit", state: "needs-you", appStopped: false });
      expect(apps.stopped).not.toContain(id);
    });

    it.each([
      [{ discard: true }, "discard comes only with land."],
      [{ land: false, discard: true }, "discard comes only with land."],
      [{ land: true, discard: "yes" }, "discard must be true or false."],
    ])("refuses %j with 400", async (body, words) => {
      const { id, worktree } = await inShip({ accept: false });
      writeFileSync(join(worktree, "after.png"), "a screenshot\n");
      await expect(hive.accept(id, body as never)).rejects.toMatchObject({ status: 400, message: words });
      expect(hive.card(id).lane).toBe("tryit");
      expect(existsSync(join(worktree, "after.png"))).toBe(true);
    });

    it("is refused at the press without a remote while your checkout is dirty", async () => {
      repo.git("remote", "remove", "origin");
      const { id } = await inShip({ accept: false });
      writeFileSync(join(repo.root, "app.txt"), "your edit\n");
      await refusedInTryIt(id,
        "Your checkout has main checked out with uncommitted changes, and without a remote main can only move through it. " +
        "Commit or stash them, then press Accept & land on main again.");
      // Once it's clean, the same press lands.
      repo.git("checkout", "-q", "--", "app.txt");
      await hive.accept(id, { land: true });
      await waitFor(() => turnsOf("committer").length === 1);
      await lastOf("committer").end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).lane === "done");
      expect(hive.card(id).landed).toMatchObject({ base: "main", remote: false });
    });

    // docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md: Accept & land on main asks what Land on main asks.
    it("is refused at the press with no finished setup, and lands on your yes with no tests", async () => {
      const { id } = await inShip({ accept: false });
      db.updateCard(id, { setup: null });
      await refusedInTryIt(id, LAND_UNTESTED_QUESTION);
      const summary = await hive.accept(id, { land: true, untested: true });
      expect(summary).toMatchObject({ lane: "ship", state: "working" });
      await waitFor(() => turnsOf("committer").length === 1);
      await lastOf("committer").end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).lane === "done");
      expect(shipChat(id)).toContain("No tests ran: the worktree has no finished setup.");
    });

    it("refuses a land that isn't true or false with 400", async () => {
      const { id } = await inShip({ accept: false });
      await expect(hive.accept(id, { land: "yes" } as never)).rejects.toMatchObject({ status: 400, message: "land must be true or false." });
      expect(hive.card(id).lane).toBe("tryit");
    });

    it.each([{}, { land: false }])("leaves plain Accept as it was, with %j: Ship, waiting for Land on main", async (body) => {
      const { id } = await inShip({ accept: false });
      const summary = await hive.accept(id, body);
      expect(summary).toMatchObject({ lane: "ship", state: "needs-you", queuePlace: null });
      await settle();
      expect(turnsOf("committer")).toHaveLength(0);
      expect(shipChat(id)).not.toContain(NOTE);
      expect(hive.forYou().items.find((i) => i.card.id === id)).toMatchObject({ kind: "land" });
    });

    it("runs Accept's own refusals before the git checks", async () => {
      const { id } = await inShip({ accept: false });
      db.updateCard(id, { sendBack: { text: "The label overlaps." } });
      writeFileSync(join(repo.root, "local.txt"), "mine\n");
      repo.git("add", "local.txt");
      repo.git("commit", "-q", "-m", "local only");
      await expect(hive.accept(id, { land: true })).rejects.toMatchObject({
        status: 409, message: "Send your feedback, or edit it away first.",
      });
      expect(hive.card(id).lane).toBe("tryit");
    });

    it("plans the landing for a card in Try it, and still refuses one in Build", async () => {
      const { id } = await inShip({ accept: false });
      expect(await hive.shipPlan(id)).toMatchObject({
        base: "origin/main", uncommitted: [], unpushed: 0, tests: "echo tests ok", checkoutBlocks: false, wouldQueue: null,
      });
      const other = hive.createCard(hive.card(id).projectId, "Other", "Something else.");
      db.updateCard(other.id, { lane: "build", state: "working" });
      await expect(hive.shipPlan(other.id)).rejects.toMatchObject({
        status: 409, message: "Only a card in Try it or Ship has a landing to plan.",
      });
    });

    it("after a conflict, brings the card back to Ship to wait for Land on main", async () => {
      const { id, worktree } = await inShip({ accept: false });
      pushFromElsewhere("fonts.txt", "10 pt\n");
      await hive.accept(id, { land: true });
      await waitFor(() => hive.card(id).lane === "build");
      expect(turnsOf("committer")).toHaveLength(0);
      await waitFor(() => turnsOf("developer").length === 2);
      writeFileSync(join(worktree, "fonts.txt"), "12 pt\n");
      sh(worktree, "add", "fonts.txt");
      sh(worktree, "commit", "-q", "--no-edit");
      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 2);
      await lastOf("reviewer").end({ kind: "ok", report: clean });
      await waitFor(() => hive.card(id).lane === "ship" && waitsOnYou(hive.card(id)));
      await settle();
      // The code changed since you tried it, so the second landing is your press.
      expect(turnsOf("committer")).toHaveLength(0);
      expect(hive.forYou().items.find((i) => i.card.id === id)).toMatchObject({ kind: "land" });
      await land(id);
      await waitFor(() => hive.card(id).lane === "done");
      expect(sh(bare, "show", "main:fonts.txt")).toBe("12 pt");
    });
  });

  // ---------- the committer's session (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md) ----------

  it("keeps the committer as a session of the card, with its turn ended by its report", async () => {
    const { id, worktree } = await inShip();
    await hive.land(id, {});
    await waitFor(() => turnsOf("committer").length === 1);
    const committer = lastOf("committer");
    const row = db.sessionsFor(id).find((s) => s.role === "committer")!;
    expect(row).toMatchObject({ lane: "ship", kind: "one-off", turnRunning: true, existsYet: false, cwd: worktree });
    expect(committer.request.sessionId).toBe(row.id);
    expect(db.turnsFor(row.id)).toMatchObject([{ n: 1, origin: "hive", label: null, outcome: null }]);
    committer.handlers.onSessionCreated();
    await committer.end({ kind: "ok", report: message });
    await waitFor(() => hive.card(id).lane === "done");
    expect(db.getSession(row.id)).toMatchObject({ turnRunning: false, existsYet: true });
    expect(db.turnsFor(row.id)).toMatchObject([{ outcome: "report: done" }]);
    expect(hive.card(id).sessionCount).toBe(db.sessionsFor(id).length);

    // On the Done card, the committer is listed with its feed, and can't be resumed: its worktree is gone.
    transcripts.put(row.id, [{
      type: "assistant", uuid: "m1", session_id: row.id, parent_tool_use_id: null, parent_agent_id: null,
      message: { role: "assistant", model: "claude-sonnet-5-5", content: [{ type: "text", text: "Printers get their own font size" }] },
    }], "Commit message: font size");
    expect((await hive.sessionList(id)).at(-1)).toMatchObject({ id: row.id, role: "committer", lane: "ship", transcript: "there" });
    const feed = await hive.sessionFeed(id, row.id);
    expect(feed).toMatchObject({
      cwd: worktree, resumable: false,
      notResumable: "The worktree is gone, and Claude Code files a session under the folder it ran in.",
    });
    expect(feed.entries.map((e) => e.kind)).toEqual(["text"]);
  });

  it("clears a committer cut off by a restart without a line of its own, and keeps the landing's cut-off line", async () => {
    const { id } = await inShip();
    await hive.land(id, {});
    await waitFor(() => turnsOf("committer").length === 1);
    const row = db.sessionsFor(id).find((s) => s.role === "committer")!;
    expect(db.getCard(id)!.state).toBe("working");

    const restarted = newHive();
    restarted.recoverAfterRestart();
    await waitFor(() => restarted.card(id).chat.at(-1)?.kind === "error");
    expect(db.getSession(row.id)!.turnRunning).toBe(false);
    expect(db.turnsFor(row.id)).toMatchObject([{ outcome: "cut off" }]);
    const errors = restarted.card(id).chat.filter((c) => c.kind === "error");
    expect(errors).toMatchObject([{ message: "Landing was cut off. Nothing reached main.", actions: ["retry"] }]);
    expect(turnsOf("committer")).toHaveLength(1); // never resumed
    restarted.close();
  });
});

// docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, Ship's committer. Cards go straight into Ship on a
// branch of their own, as in queue.test.ts; the hive's own waits run on a captured timer, fired by hand.
// Windows: two landings took up to 31.4 s beside two other full suites, so 2× that, rounded up
// (docs/changelog/2026-12-19-backend-tests-beside-two-suites.md).
describe("Ship's committer and Claude's API", { timeout: process.platform === "win32" ? 70_000 : 30_000 }, () => {
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let base: string;
  let bare: string;
  let projectId: string;
  let n = 0;
  let timers: { ms: number; fn: () => void; done: boolean }[];
  const RESET = new Date(Date.now() + 72 * 60_000).toISOString();
  const LIMIT_TEXT = "You've hit your 5-hour limit · resets 3:50pm (Europe/Copenhagen)";

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "committer" ? "one-off" : "work", instructions: `Be the ${name}.` });
  const timer: Schedule = (ms, fn) => {
    const t = { ms, fn, done: false };
    timers.push(t);
    return () => (t.done = true);
  };
  const fire = (ms: number) => {
    const t = timers.find((x) => !x.done && x.ms === ms);
    if (!t) throw new Error(`No ${ms} ms timer is pending`);
    t.done = true;
    t.fn();
  };
  const setup: SetupReport = {
    status: "done", reason: null, copied: [], leftOut: [], installed: "", start: [], test: "", shared: [], notes: "",
  };
  const report = (subject: string) => ({ status: "done", blockedReason: null, subject, body: "" });
  const limitHit: TurnOutcome = {
    kind: "error", message: LIMIT_TEXT,
    apiError: { kind: "limit", error: "rate_limit", text: LIMIT_TEXT, limit: { type: "five_hour", resetsAt: RESET } },
  };
  const overloaded: TurnOutcome = {
    kind: "error", message: "API Error: Overloaded", apiError: { kind: "passing", error: "overloaded", text: "API Error: Overloaded" },
  };

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    appendFileSync(join(repo.root, ".git", "config"), "[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n");
    base = mkdtempSync(join(tmpdir(), "hive-limit-ship-"));
    bare = join(base, "origin.git");
    addOrigin(repo.root, bare);
    timers = [];
    hive = new Hive({
      db, hub: (hub = new EventHub()), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-11-30", ports: fakePorts(), apps: fakeApps(), timer,
    });
    await hive.addProject(repo.root);
    projectId = hive.board().projects[0]!.id;
  });
  afterEach(() => {
    vi.useRealTimers();
    hive.close();
    repo.cleanup();
    format.cleanup();
    rmSync(base, { recursive: true, force: true });
    db.close();
  });

  const committers = () => runner.turns.filter((t) => t.request.role.name === "committer");
  const shipChat = (id: string) =>
    db.chatFor(id, "ship").map((c) => (c.kind === "message" ? c.text : `ERROR ${c.message} [${c.actions.join(",")}]`));
  const originLog = () => sh(bare, "log", "--format=%s", "main").split("\n");

  function inShipQuick(file: string): { id: string } {
    const card = hive.createCard(projectId, `Change ${file}`, `Write ${file}.`);
    const branch = `hive/l${++n}`;
    const worktree = join(base, `l${n}`);
    repo.git("worktree", "add", "-q", "-b", branch, worktree, "main");
    writeFileSync(join(worktree, file), `${file}\n`);
    sh(worktree, "add", "-A");
    sh(worktree, "commit", "-q", "-m", `write ${file}`);
    db.updateCard(card.id, { lane: "ship", state: "needs-you", worktreePath: worktree, branch, setup });
    return { id: card.id };
  }

  it("waits in Ship when the committer hits the limit, lets the next card wait too, and lands both with their own messages", async () => {
    const a = inShipQuick("a.txt");
    const b = inShipQuick("b.txt");
    await hive.land(a.id, {});
    await waitFor(() => committers().length === 1);
    await hive.land(b.id, {});
    await committers()[0]!.end(limitHit);
    await waitFor(() => db.getCard(b.id)!.waiting !== null);

    expect(originLog()).toEqual(["init"]); // nothing reached main
    expect(hive.card(a.id)).toMatchObject({ lane: "ship", state: "working", landing: false, waiting: { kind: "limit", name: "5-hour limit" } });
    expect(db.getCard(a.id)).toMatchObject({ landing: null, waiting: { kind: "limit", what: "landing", started: true } });
    expect(shipChat(a.id).at(-1)).toBe(
      `The committer hit the 5-hour limit, so nothing has reached main. Landing carries on by itself ${resetWhen(RESET)}, or as soon as the limit lifts.`);
    expect(shipChat(a.id).some((l) => l.startsWith("The commit message was written from the card"))).toBe(false);
    // The lock went to the next card, whose turn came while the limit held: it waits without its committer.
    expect(committers()).toHaveLength(1);
    expect(db.getCard(b.id)).toMatchObject({ state: "working", queueTicket: null, waiting: { kind: "limit", what: "landing", started: false } });
    expect(shipChat(b.id).at(-1)).toBe(
      `The 5-hour limit holds, so the committer doesn't start yet. Landing carries on by itself ${resetWhen(RESET)}, or as soon as the limit lifts.`);
    expect(hive.limitWaiting()).toBe(2);
    expect(hive.forYou().items).toEqual([]);

    hive.retryAll();
    expect(shipChat(a.id)).toContain("You pressed Retry all. Landing carries on.");
    await waitFor(() => committers().length === 2);
    // The card that waited longest presses first.
    expect(db.getSession(committers()[1]!.request.sessionId)!.cardId).toBe(a.id);
    await committers()[1]!.end({ kind: "ok", report: report("Land A") });
    await waitFor(() => committers().length === 3);
    await committers()[2]!.end({ kind: "ok", report: report("Land B") });
    await waitFor(() => hive.card(b.id).lane === "done");
    expect(originLog()).toEqual(["Land B", "Land A", "init"]);
    expect([...shipChat(a.id), ...shipChat(b.id)].some((l) => l.startsWith("The commit message was written from the card"))).toBe(false);
  });

  it("stops a landing that waits for the limit when you press Stop, with Retry", async () => {
    const a = inShipQuick("a.txt");
    await hive.land(a.id, {});
    await waitFor(() => committers().length === 1);
    await committers()[0]!.end(limitHit);
    await waitFor(() => db.getCard(a.id)!.waiting !== null);
    await hive.stop(a.id);
    expect(shipChat(a.id).at(-1)).toBe("ERROR Landing was stopped while it waited for the 5-hour limit. Nothing reached main. [retry]");
    expect(hive.card(a.id)).toMatchObject({ state: "stopped", waiting: null });
  });

  // docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md: the bar is back to normal when the landing ends, with no
  // reload. A landing that waits for the limit emits while it still holds the lock, so its end must emit again.
  it("tells the page the landing ended when it waits for the limit, so Pause and Back to Try it aren't greyed", async () => {
    const seen = new Map<string, { landing?: boolean; waiting: unknown }[]>();
    hub.subscribe((e) => {
      if (e.type === "card.updated") seen.set(e.card.id, [...(seen.get(e.card.id) ?? []), { landing: e.card.landing, waiting: e.card.waiting }]);
    });
    const a = inShipQuick("a.txt");
    await hive.land(a.id, {});
    await waitFor(() => committers().length === 1);
    await committers()[0]!.end(limitHit);
    await waitFor(() => db.getCard(a.id)!.waiting !== null && hive.card(a.id).landing === false);
    await settle();
    expect(seen.get(a.id)!.at(-1)).toMatchObject({ landing: false, waiting: { kind: "limit" } });

    // Land on main pressed while the limit holds waits without its committer, and the page hears that too.
    const b = inShipQuick("b.txt");
    await hive.land(b.id, {});
    await waitFor(() => db.getCard(b.id)!.waiting !== null && hive.card(b.id).landing === false);
    await settle();
    expect(committers()).toHaveLength(1);
    expect(seen.get(b.id)!.at(-1)).toMatchObject({ landing: false, waiting: { kind: "limit" } });
  });

  it("tries an overloaded committer again inside the landing, then stops with Retry and no fallback", async () => {
    const a = inShipQuick("a.txt");
    const activity: { text: string | null; wait?: true }[] = [];
    hub.subscribe((e) => {
      if (e.type === "chat.activity" && e.cardId === a.id) activity.push({ text: e.text, ...(e.wait ? { wait: true } : {}) });
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now());
    await hive.land(a.id, {});
    const waits = [30_000, 120_000, 300_000];
    for (let i = 0; i < 4; i++) {
      await waitFor(() => committers().length === i + 1);
      await committers()[i]!.end(overloaded);
      if (i === 3) break;
      await waitFor(() => timers.some((t) => !t.done && t.ms === waits[i]));
      // The landing keeps the project's lock meanwhile, and the card reads ▶ working.
      expect(hive.card(a.id)).toMatchObject({ state: "working", landing: true, waiting: null });
      vi.setSystemTime(Date.now() + waits[i]!);
      fire(waits[i]!);
    }
    await waitFor(() => waitsOnYou(hive.card(a.id)));
    const chat = shipChat(a.id);
    expect(chat).toEqual(expect.arrayContaining([
      "Claude's API is overloaded. Trying the committer again in 30 s, retry 1 of 3.",
      "Still overloaded. Trying again in 2 min, retry 2 of 3.",
      "Still overloaded. Trying again in 5 min, retry 3 of 3.",
    ]));
    expect(chat.at(-1)).toBe(
      "ERROR Landing didn't finish: the committer failed 4 times in 8 min, Claude's API is overloaded. Nothing reached main. [retry]");
    expect(chat.some((l) => l.startsWith("The commit message was written from the card"))).toBe(false);
    // The retry line is flagged as a wait; the null that clears it is not.
    expect(activity.slice(0, 2)).toEqual([{ text: "Trying the committer again in 30 s", wait: true }, { text: null }]);
    expect(originLog()).toEqual(["init"]);
  });

  it("stops on a committer's other API failure, and still falls back for no report and the time limit", async () => {
    const a = inShipQuick("a.txt");
    await hive.land(a.id, {});
    await waitFor(() => committers().length === 1);
    await committers()[0]!.end({
      kind: "error", message: "Not logged in · Please run /login",
      apiError: { kind: "other", error: "authentication_failed", text: "Not logged in · Please run /login" },
    });
    await waitFor(() => waitsOnYou(hive.card(a.id)));
    expect(shipChat(a.id).at(-1)).toBe(
      "ERROR Landing didn't finish: the committer failed: Not logged in · Please run /login. Nothing reached main. [retry]");
    expect(originLog()).toEqual(["init"]);

    // No report: the message from the card, as before.
    await hive.retry(a.id);
    await waitFor(() => committers().length === 2);
    await committers()[1]!.end({ kind: "ok", report: undefined });
    await waitFor(() => hive.card(a.id).lane === "done");
    expect(shipChat(a.id).some((l) => l.startsWith("The commit message was written from the card: the session returned no message."))).toBe(true);

    // The time limit: the committer's turn is stopped, and the card's message lands.
    const b = inShipQuick("b.txt");
    await hive.land(b.id, {});
    await waitFor(() => committers().length === 3);
    await committers()[2]!.end({ kind: "ok", interrupted: true });
    await waitFor(() => hive.card(b.id).lane === "done");
    expect(shipChat(b.id).some((l) => l === "The commit message was written from the card: the session took longer than 3 minutes.")).toBe(true);
  });
});
