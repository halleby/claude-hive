// The worktree's setup and Try it (docs/specs/2026-11-27-worktree-setup-and-try-it.md), driven through a fake runner on
// a throwaway repo with git-ignored local files.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FeedbackBody, HiveEvent } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { FAIL_LINE, Hive } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role } from "./sessions/types";
import { SEND_BACK_SCHEMA, SETUP_SCHEMA } from "./spec/reports";
import { FakeProbe, FakeRunner, type FakeTurn, keeperReport, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult, waitsOnYou } from "./testing";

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
const built = {
  status: "done", blockedReason: null, summary: "Added a font size per printer.", departures: [], issues: [],
  decisions: [],
};
const clean = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const setupDone = {
  status: "done", blockedReason: null, installed: "npm install",
  start: [{ what: "the app", command: "PORT=5200 npm run dev", url: "http://localhost:5200" }],
  test: "npm test", shared: ["the Postgres database in .env"], notes: "",
};

// Windows: a bug sent back from Try it took up to 26.3 s beside three other full suites, so 2× that, rounded up;
// elsewhere the config's default (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
describe("worktree setup and Try it", { timeout: process.platform === "win32" ? 60_000 : 5_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let ports: ReturnType<typeof fakePorts>;
  let apps: ReturnType<typeof fakeApps>;
  let events: HiveEvent[];
  let brokenRoles: Set<string>;
  let setupLimitMs: number;

  const role = (name: string): Role => {
    if (brokenRoles.has(name)) throw new Error(`roles/${name}.md is broken`);
    return { name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` };
  };
  const newHive = () => {
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    return new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-11-27", ports, setupLimitMs, apps,
    });
  };

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    runner.holdSetup = true;
    brokenRoles = new Set();
    format = makeSpecFormat();
    repo = makeRepo();
    // Local files: two the app needs, and junk.
    writeFileSync(join(repo.root, ".gitignore"), ".env\ndata/\nnode_modules/\n");
    repo.git("add", ".gitignore");
    repo.git("commit", "-q", "-m", "ignore local files");
    writeFileSync(join(repo.root, ".env"), "PORT=3000\n");
    mkdirSync(join(repo.root, "data"));
    writeFileSync(join(repo.root, "data", "dev.db"), "rows");
    mkdirSync(join(repo.root, "node_modules"));
    writeFileSync(join(repo.root, "node_modules", "x.js"), "");
    ports = fakePorts();
    apps = fakeApps();
    events = [];
    setupLimitMs = 10 * 60_000;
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
  const lastSetup = () => runner.setupTurns.at(-1)!;

  /** A blocked build's spec keeper turn finds the block isn't about the spec, so Retry and Back to Spec are offered. */
  async function keeperFallsBack(id: string) {
    await waitFor(() => turnsOf("spec-writer").at(-1)?.request.message.includes("The developer is blocked") ?? false);
    const keeper = lastOf("spec-writer");
    await keeper.end({ kind: "ok", report: keeperReport(keeper.request.message) });
    await waitFor(() => waitsOnYou(hive.card(id)));
  }
  const notes = (id: string) => hive.card(id).chat.flatMap((c) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));

  /** A card in Refine, with its setup turn running. */
  async function inRefine() {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => runner.setupTurns.length === 1);
    return { id: card.id, po: lastOf("product-owner"), setup: lastSetup(), worktree: hive.card(card.id).worktreePath! };
  }

  /** A card whose spec is signed off and whose planner is running; its setup is done unless asked otherwise. */
  async function inPlan(opts: { finishSetup?: boolean; setup?: Record<string, unknown> } = {}) {
    const s = await inRefine();
    if (opts.finishSetup !== false) await s.setup.end({ kind: "ok", report: opts.setup ?? setupDone });
    await s.po.request.hiveTools!.writeBrief!(brief);
    s.po.handlers.onSessionCreated();
    await s.po.end();
    await hive.good(s.id, { skipMockup: true });
    const writer = runner.last;
    writeFileSync(join(s.worktree, hive.card(s.id).spec!.path), withResult("# Printer font size\n\n## Outcome\n\n- It works.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(s.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(s.id);
    const planner = runner.last;
    planner.handlers.onSessionCreated();
    return { ...s, planner };
  }

  /** A card in Try it: built, and a clean Check round. */
  async function inTryIt(opts: { setup?: Record<string, unknown> } = {}) {
    const s = await inPlan(opts);
    await s.planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    await developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer").length === 1);
    await lastOf("reviewer").end({ kind: "ok", report: clean });
    await waitFor(() => hive.card(s.id).lane === "tryit");
    return { ...s, developer };
  }

  describe("the setup", () => {
    it("starts in the background when the card enters Refine, with its ports and the local files to choose from", async () => {
      const { id, po, setup } = await inRefine();
      const card = hive.card(id);
      expect(card.port).toBe(5200);
      expect(card.setup).toMatchObject({ status: "running", copied: [] });
      expect(card.setup!.leftOut).toEqual([".env", "data/", "node_modules/"]);
      expect(setup.request.outputFormat).toBe(SETUP_SCHEMA);
      expect(setup.request.message).toContain(`The checkout: ${hive.board().projects[0]!.path}`);
      expect(setup.request.message).toContain("The card's ports: 5200–5209");
      expect(setup.request.message).toMatch(/- \.env \(\d+ B\)/);
      expect(setup.request.message).toMatch(/- data\/ \(\d+ B\)/);
      expect(setup.request.message).toContain("Left out already as junk: node_modules/.");
      expect(setup.request.hiveTools?.copyLocalFiles).toBeDefined();
      expect(setup.request.hiveTools?.writeBrief).toBeUndefined();

      // The badge follows your chat, not the setup.
      await po.end();
      expect(hive.card(id)).toMatchObject({ state: "needs-you", turnRunning: false });
      setup.handlers.onTextBlock("Copying .env now.");
      expect(hive.card(id).chat.some((c) => c.kind === "message" && c.text === "Copying .env now.")).toBe(false);
    });

    it("copies through the hive's tool, and keeps track of what's in the worktree", async () => {
      const { id, setup, worktree } = await inRefine();
      const reply = await setup.request.hiveTools!.copyLocalFiles!([".env", "data/", "app.txt"]);
      expect(reply).toContain(".env: copied (1 file)");
      expect(reply).toContain("data/: copied (1 file)");
      expect(reply).toMatch(/app\.txt: refused/);
      expect(readFileSync(join(worktree, ".env"), "utf8")).toBe("PORT=3000\n");
      expect(existsSync(join(worktree, "data", "dev.db"))).toBe(true);
      expect(hive.card(id).setup).toMatchObject({ copied: [".env", "data/"], leftOut: ["node_modules/"] });
      expect(events.some((e) => e.type === "setup.updated")).toBe(true);
      expect(repo.git("status", "--porcelain")).toBe("");
    });

    it("stores a done report, with a note listing what was copied, left out and shared", async () => {
      const { id, setup } = await inRefine();
      await setup.request.hiveTools!.copyLocalFiles!([".env"]);
      await setup.end({ kind: "ok", report: setupDone });
      expect(hive.card(id).setup).toMatchObject({
        status: "done", installed: "npm install", test: "npm test", start: setupDone.start, copied: [".env"],
      });
      expect(notes(id).at(-1)).toBe(
        "The worktree is set up. Copied: .env. Left out: data/, node_modules/. " +
          "Shared with your checkout: the Postgres database in .env.",
      );
    });

    it("stores the mark of the process you open, keeps reports without it, and refuses a non-boolean mark", async () => {
      expect(SETUP_SCHEMA.properties.start.items.required).toContain("open");
      const { id, setup } = await inRefine();
      const marked = [
        { what: "backend", command: "PORT=5200 npm start", dir: "api", port: 5200, url: "http://localhost:5200", open: false },
        { what: "frontend", command: "npm run dev -- --port 5201", dir: ".", port: 5201, url: "http://localhost:5201", open: true },
      ];
      await setup.end({ kind: "ok", report: { ...setupDone, start: marked } });
      expect(hive.card(id).setup!.start).toEqual(marked);

      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      await lastSetup().end({ kind: "ok", report: { ...setupDone, start: [{ ...marked[1]!, open: "yes" }] } });
      await waitFor(() => notes(id).some((n) => n.startsWith("Preparing the worktree again didn't finish")));
      expect(notes(id).at(-1)).toBe("Preparing the worktree again didn't finish: It didn't return a report. The earlier setup stays.");
      expect(hive.card(id).setup!.start).toEqual(marked);
    });

    it("ends as failed, with a note, when it's blocked, reports nothing, or fails", async () => {
      const { id, setup } = await inRefine();
      await setup.end({ kind: "ok", report: { ...setupDone, status: "blocked", blockedReason: "The checkout is unreadable." } });
      expect(hive.card(id).setup).toMatchObject({ status: "failed", reason: "The checkout is unreadable." });
      expect(notes(id).at(-1)).toBe(
        "The worktree's setup didn't finish: The checkout is unreadable. The developer installs what it needs itself.",
      );

      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      await lastSetup().end({ kind: "ok" });
      expect(hive.card(id).setup).toMatchObject({ status: "failed", reason: "It didn't return a report." });
    });

    it("keeps the setup that worked when preparing it again fails", async () => {
      const { id, setup } = await inRefine();
      await setup.end({ kind: "ok", report: setupDone });
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      await lastSetup().end({ kind: "ok", report: { ...setupDone, status: "blocked", blockedReason: "The install hung." } });
      await waitFor(() => notes(id).some((n) => n.startsWith("Preparing the worktree again didn't finish")));
      expect(hive.card(id).setup).toMatchObject({ status: "done", start: setupDone.start, test: "npm test" });
      expect(notes(id).at(-1)).toBe("Preparing the worktree again didn't finish: The install hung. The earlier setup stays.");
    });

    it("refuses the setup's questions", async () => {
      const { setup } = await inRefine();
      await expect(setup.handlers.canUseTool("AskUserQuestion", { questions: [] }, new AbortController().signal))
        .resolves.toMatchObject({ behavior: "deny" });
    });

    it("stops a setup that runs past its time limit", async () => {
      setupLimitMs = 50;
      hive.close();
      hive = newHive();
      // The limit starts with the setup's run, so it may fall in the git steps before the session or in its turn
      // (docs/specs/2026-12-18-worktree-setups-take-turns.md, The pump).
      await hive.addProject(repo.root);
      const card = hive.createCard(hive.board().projects[0]!.id, "Font", "Make the printer font adjustable.");
      await hive.moveCard(card.id, "refine");
      await waitFor(() => hive.card(card.id).setup?.status === "failed");
      expect(hive.card(card.id).setup!.reason).toBe("It ran longer than 20 minutes and was stopped.");
      expect(runner.setupTurns.every((t) => t.interrupted)).toBe(true);
    });

    it("fails when no block of ports is free", async () => {
      const taken = Array.from({ length: 80 }, (_, i) => 5200 + i * 10);
      ports.assign = async (used) => (taken.every((p) => used.includes(p)) ? null : 5200);
      for (const p of taken) db.db.prepare("INSERT INTO projects (id, name, path, created_at) VALUES (?, ?, ?, ?)").run(`p${p}`, "x", `/x/${p}`, "t");
      for (const p of taken) {
        db.insertCard({
          id: `c${p}`, projectId: `p${p}`, title: "x", ideaTitle: "x", ideaText: "x", lane: "ideas", state: "needs-you", branch: null,
          worktreePath: null, brief: null, moveError: null, specPath: null, reviewedSpecHash: null, reviewApplying: false,
          plan: null, build: null, check: null, setup: null, port: p, feedback: null, appStopped: false,
          landing: null, landed: null, shipAfterCheck: false,
        });
      }
      await hive.addProject(repo.root);
      const project = hive.board().projects.find((p) => !p.path.startsWith("/x/"))!;
      const card = hive.createCard(project.id, "Font", "One too many.");
      await hive.moveCard(card.id, "refine");
      await waitFor(() => hive.card(card.id).setup?.status === "failed");
      expect(hive.card(card.id).setup!.reason).toMatch(/No free ports/);
      expect(runner.setupTurns).toHaveLength(0);
    });

    it("gives two cards whose setups join together different blocks of ports", async () => {
      ports.assign = async (taken) => {
        await new Promise((r) => setTimeout(r, 20)); // lsof takes a while
        return [5200, 5210].find((p) => !taken.includes(p)) ?? null;
      };
      await hive.addProject(repo.root);
      const project = hive.board().projects[0]!;
      const a = hive.createCard(project.id, "Font", "First idea.");
      const b = hive.createCard(project.id, "Font", "Second idea.");
      await Promise.all([hive.moveCard(a.id, "refine"), hive.moveCard(b.id, "refine")]);
      // One setup runs at a time across the hive (docs/specs/2026-12-18-worktree-setups-take-turns.md).
      await waitFor(() => runner.setupTurns.length === 1);
      await lastSetup().end({ kind: "ok", report: setupDone });
      await waitFor(() => runner.setupTurns.length === 2);
      expect(new Set([hive.card(a.id).port, hive.card(b.id).port])).toEqual(new Set([5200, 5210]));
    });

    // docs/changelog/2026-12-23-security-review-fixes.md
    it("still knows what an earlier setup copied after a second one, so a checkpoint leaves it out", async () => {
      const { id, setup } = await inRefine();
      await setup.request.hiveTools!.copyLocalFiles!([".env"]);
      await setup.end({ kind: "ok", report: setupDone });
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      expect(hive.card(id).setup).toMatchObject({ copied: [".env"], leftOut: ["data/", "node_modules/"] });
      await lastSetup().request.hiveTools!.copyLocalFiles!(["data/"]);
      await lastSetup().end({ kind: "error", message: "boom" });
      expect(hive.card(id).setup).toMatchObject({ status: "done", copied: [".env", "data/"] });
    });

    it("records a path copied from inside a listed folder", async () => {
      const { id, setup } = await inRefine();
      await setup.request.hiveTools!.copyLocalFiles!(["data/dev.db"]);
      expect(hive.card(id).setup).toMatchObject({ copied: ["data/dev.db"] });
    });

    it("can be run again from Try it, but not while one runs", async () => {
      const { id, setup } = await inRefine();
      expect(() => hive.setupAgain(id)).toThrow(/being set up already/);
      await setup.end({ kind: "ok", report: setupDone });
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      expect(lastSetup().request.sessionId).not.toBe(setup.request.sessionId);
      expect(hive.card(id).port).toBe(5200); // the card keeps its block
    });
  });

  describe("Build and setup", () => {
    it("waits for a setup still running, then starts the developer with the ports and commands", async () => {
      const { id, planner, setup } = await inPlan({ finishSetup: false });
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => notes(id).includes("Build waits for the worktree's setup. Stop ends it, and Build goes ahead."));
      expect(turnsOf("developer")).toHaveLength(0);
      expect(hive.card(id)).toMatchObject({ lane: "build", state: "working", turnRunning: true });

      await setup.end({ kind: "ok", report: setupDone });
      await waitFor(() => turnsOf("developer").length === 1);
      const message = lastOf("developer").request.message;
      expect(message).toContain("use only the card's ports, 5200–5209");
      expect(message).toContain("- Start the app: `PORT=5200 npm run dev` (http://localhost:5200)");
      expect(message).toContain("- Tests: npm test");
      expect(message).toContain("- Still shared with the person's checkout: the Postgres database in .env");
    });

    it("lets Stop end the setup Build waits for, and then goes ahead", async () => {
      const { id, planner, setup } = await inPlan({ finishSetup: false });
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => hive.card(id).turnRunning);
      await hive.stop(id);
      expect(setup.interrupted).toBe(true);
      await waitFor(() => turnsOf("developer").length === 1);
      expect(hive.card(id).setup).toMatchObject({ status: "failed", reason: "It was stopped." });
      // Without a finished setup, the developer still gets the card's ports.
      expect(lastOf("developer").request.message).toContain("use only the card's ports, 5200–5209");
      expect(lastOf("developer").request.message).not.toContain("- Start ");
    });

    it("runs a setup first for a worktree that never had one", async () => {
      const { id, planner, setup } = await inPlan({ finishSetup: false });
      await setup.end({ kind: "ok", report: setupDone });
      db.updateCard(id, { setup: null }); // as for a worktree made before setup existed
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => runner.setupTurns.length === 2);
      expect(turnsOf("developer")).toHaveLength(0);
      await lastSetup().end({ kind: "ok", report: setupDone });
      await waitFor(() => turnsOf("developer").length === 1);
    });

    it("starts the same developer after the setup when a re-plan brings the card back to a worktree with no setup", async () => {
      const s = await inPlan();
      await s.planner.end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer").length === 1);
      lastOf("developer").handlers.onSessionCreated();
      await lastOf("developer").end({ kind: "ok", report: { ...built, status: "blocked", blockedReason: "No printers table." } });
      await keeperFallsBack(s.id);
      await hive.backToSpec(s.id);
      await runner.last.end();
      hive.review(s.id);
      await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
      await hive.signoff(s.id);
      db.updateCard(s.id, { setup: null }); // as for a worktree made before setup existed
      await runner.last.end({ kind: "ok", report: plan });
      await waitFor(() => runner.setupTurns.length === 2);
      await lastSetup().end({ kind: "ok", report: setupDone });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(lastOf("developer").request.message).toContain("The spec was revised and signed off again");
    });

    it("lets Stop end a setup Build waits for even before its turn has started", async () => {
      // Listing the checkout's files is held once Build starts waiting, so Stop comes before the setup's turn.
      let gate: Promise<void> | null = null;
      let release!: () => void;
      const slowGit = { ...git, listLocalFiles: async (root: string) => (await gate, git.listLocalFiles(root)) };
      hive.close();
      hive = new Hive({
        db, hub: new EventHub(), git: slowGit, runner, probe: new FakeProbe(), role, log: () => {},
        specFormatDir: format.dir, today: () => "2026-11-27", ports, setupLimitMs, apps,
      });
      const { id, planner, setup } = await inPlan({ finishSetup: false });
      await setup.end({ kind: "ok", report: setupDone });
      db.updateCard(id, { setup: null });
      gate = new Promise<void>((r) => (release = r));
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => hive.card(id).setup?.status === "running");
      await hive.stop(id);
      release();
      await waitFor(() => turnsOf("developer").length === 1);
      expect(hive.card(id).setup).toMatchObject({ status: "failed", reason: "It was stopped." });
      expect(runner.setupTurns).toHaveLength(1);
    });

    // A setup that failed before Build runs once more as the card enters Build
    // (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
    const again = "The worktree's setup didn't finish before Build. Build runs it once more and waits for it. Stop ends it, and Build goes ahead.";
    const blocked = { ...setupDone, status: "blocked", blockedReason: "The install hung." };
    const bug = { status: "done", blockedReason: null, summary: "Found a bug.", bugs: [{ where: "a.ts:1", problem: "No clamp." }], issues: [] };

    it("runs a setup that failed in Plan once more as the card enters Build, and starts the developer after it", async () => {
      const { id, planner, setup } = await inPlan({ finishSetup: false });
      await setup.end({ kind: "ok", report: blocked });
      expect(hive.card(id).setup).toMatchObject({ status: "failed", reason: "The install hung.", endedIn: "plan" });
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => notes(id).includes(again));
      await waitFor(() => runner.setupTurns.length === 2);
      expect(turnsOf("developer")).toHaveLength(0);
      expect(hive.card(id)).toMatchObject({ lane: "build", state: "working", turnRunning: true });

      await lastSetup().end({ kind: "ok", report: setupDone });
      await waitFor(() => turnsOf("developer").length === 1);
      expect(hive.card(id).setup).toMatchObject({ status: "done", test: "npm test", endedIn: "build" });
      const message = lastOf("developer").request.message;
      expect(message).toContain("- Start the app: `PORT=5200 npm run dev` (http://localhost:5200)");
      expect(message).toContain("- Tests: npm test");
    });

    it("runs a failed setup stored before endedIn once more on the card's Build entry", async () => {
      const { id, planner, setup } = await inPlan({ finishSetup: false });
      await setup.end({ kind: "ok", report: blocked });
      const { endedIn: _, ...stored } = hive.card(id).setup!;
      db.updateCard(id, { setup: stored }); // as for a setup that failed before the field existed
      expect(hive.card(id).setup!.endedIn).toBeUndefined();
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => runner.setupTurns.length === 2);
      expect(notes(id)).toContain(again);
      expect(turnsOf("developer")).toHaveLength(0);
      await lastSetup().end({ kind: "ok", report: setupDone });
      await waitFor(() => turnsOf("developer").length === 1);
    });

    it("lets Stop end the second setup, starts the developer at once, and runs no setup on a later Build visit", async () => {
      const { id, planner, setup } = await inPlan({ finishSetup: false });
      await setup.end({ kind: "ok", report: blocked });
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => runner.setupTurns.length === 2);
      await hive.stop(id);
      expect(lastSetup().interrupted).toBe(true);
      await waitFor(() => turnsOf("developer").length === 1);
      expect(hive.card(id).setup).toMatchObject({ status: "failed", reason: "It was stopped.", endedIn: "build" });
      // The developer installs what it needs itself.
      expect(lastOf("developer").request.message).not.toContain("- Start ");

      // Check's bugs send the card back to Build: the setup that failed in Build doesn't run a third time.
      lastOf("developer").handlers.onSessionCreated();
      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      await lastOf("reviewer").end({ kind: "ok", report: bug });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).lane).toBe("build");
      expect(runner.setupTurns).toHaveLength(2);
      expect(notes(id).filter((n) => n === again)).toHaveLength(1);
    });

    it("runs no setup in Build for a setup that failed after Prepare it again in Try it", async () => {
      const { id } = await inTryIt();
      // Its earlier setup failed in Build, so Prepare it again keeps no setup that worked.
      db.updateCard(id, { setup: { ...hive.card(id).setup!, status: "failed", reason: "It was stopped.", endedIn: "build" } });
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      await lastSetup().end({ kind: "ok", report: blocked });
      await waitFor(() => hive.card(id).setup?.status === "failed");
      expect(hive.card(id).setup).toMatchObject({ reason: "The install hung.", endedIn: "tryit" });

      await hive.feedback(id, { text: "It crashes with no printers.", lane: "build" });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(hive.card(id).lane).toBe("build");
      expect(runner.setupTurns).toHaveLength(2);
      expect(notes(id)).not.toContain(again);
    });

    it("gives the reviewer the card's ports and commands too", async () => {
      const s = await inPlan();
      await s.planner.end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer").length === 1);
      await lastOf("developer").end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      expect(lastOf("reviewer").request.message).toContain("- Start the app: `PORT=5200 npm run dev`");
      expect(ports.stopped.at(-1)).toEqual({ ports: [5200, 5201, 5202, 5203, 5204, 5205, 5206, 5207, 5208, 5209], worktree: s.worktree });
    });
  });

  describe("Try it", () => {
    it("sends a bug to the same developer once the keeper reads it, clearing the build report and Check, after stopping the card's servers", async () => {
      const { id, developer } = await inTryIt();
      const stops = ports.stopped.length;
      await hive.feedback(id, { text: "It crashes with no printers." });
      // Send back: the spec keeper reads your words first (docs/specs/2026-11-28-try-it-send-back.md).
      const reader = lastOf("spec-writer");
      expect(reader.request.outputFormat).toBe(SEND_BACK_SCHEMA);
      expect(hive.card(id)).toMatchObject({ lane: "tryit", sendBack: { text: "It crashes with no printers." } });
      await reader.end({
        kind: "ok",
        report: {
          status: "done", blockedReason: null, reason: "A crash is a bug.",
          points: [{ what: "It crashes with no printers", kind: "bug", why: "The spec already covers no printers." }],
        },
      });
      await waitFor(() => turnsOf("developer").length === 2);
      expect(ports.stopped.length).toBe(stops + 1);
      const card = hive.card(id);
      expect(card).toMatchObject({ lane: "build", build: null, check: null, feedback: "It crashes with no printers." });
      const fixer = lastOf("developer");
      expect(fixer.request.sessionId).toBe(developer.request.sessionId);
      expect(fixer.request.message).toMatch(/^The person tried the card's build and found this:\n\nIt crashes with no printers\./);
      expect(fixer.request.message).toContain("`git status` may show files left from trying the app");
      expect(fixer.request.message).toContain("describe the whole build as it stands now");
      expect(notes(id)).toContain("Sent back from Try it: It crashes with no printers.");

      await fixer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 2);
      expect(hive.card(id).feedback).toBeNull();
      expect(lastOf("reviewer").request.message).toContain("Check round 1");
      await lastOf("reviewer").end({ kind: "ok", report: clean });
      await waitFor(() => hive.card(id).lane === "tryit");
    });

    it("refuses empty feedback, another lane, and a card outside Try it", async () => {
      const { id } = await inTryIt();
      await expect(hive.feedback(id, { text: "  " })).rejects.toMatchObject({ status: 400 });
      await expect(hive.feedback(id, { text: "Wrong look.", lane: "mockup" } as unknown as FeedbackBody)).rejects.toMatchObject({ status: 400 });
      await hive.accept(id);
      await expect(hive.feedback(id, { text: "Late bug." })).rejects.toMatchObject({ status: 409 });
    });

    it("accepts the card into Ship, stopping its servers, and Back to Try it brings it back", async () => {
      const { id } = await inTryIt();
      const stops = ports.stopped.length;
      await hive.accept(id);
      expect(hive.card(id).lane).toBe("ship");
      expect(ports.stopped.length).toBe(stops + 1);
      expect(db.db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'accept'").get()).toEqual({ n: 1 });
      await expect(hive.accept(id)).rejects.toMatchObject({ status: 409 });
      await hive.backToTryIt(id);
      expect(hive.card(id).lane).toBe("tryit");
    });

    it("clears the feedback when the developer's build goes back to Spec", async () => {
      const { id } = await inTryIt();
      await hive.feedback(id, { text: "It crashes with no printers.", lane: "build" });
      await waitFor(() => turnsOf("developer").length === 2);
      await lastOf("developer").end({ kind: "ok", report: { ...built, status: "blocked", blockedReason: "Needs a printers table." } });
      await keeperFallsBack(id);
      await hive.backToSpec(id);
      expect(hive.card(id)).toMatchObject({ lane: "spec", feedback: null });
    });
  });

  describe("the app in Try it", () => {
    it("starts when the card enters Try it, from the setup's entries, with the port read from an old setup's URL", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      expect(apps.started[0]!.entries).toEqual([
        { what: "the app", command: "PORT=5200 npm run dev", dir: ".", port: 5200, url: "http://localhost:5200" },
      ]);
      expect(hive.card(id).apps).toEqual([
        { what: "the app", port: 5200, url: "http://localhost:5200", state: "running", reason: null, output: [] },
      ]);
      expect(events.some((e) => e.type === "app.updated")).toBe(true);
      // The ports it's about to use were swept first.
      expect(ports.stopped.some((s) => s.ports.length === 1 && s.ports[0] === 5200)).toBe(true);
    });

    it("refuses entries outside the card's ports or the worktree, and two on one port", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      const setup = hive.card(id).setup!;
      db.updateCard(id, {
        setup: {
          ...setup,
          start: [
            { what: "backend", command: "x", dir: "api", port: 5201, url: null },
            { what: "frontend", command: "y", dir: ".", port: 5201, url: null },
            { what: "stray", command: "z", dir: "../elsewhere", port: 5202, url: null },
            { what: "default port", command: "w", dir: ".", port: 3000, url: null },
          ],
        },
      });
      await hive.appRestart(id);
      expect(hive.card(id).apps.map((a) => [a.what, a.state, a.reason])).toEqual([
        ["backend", "running", null],
        ["frontend", "stopped", "Another process already uses port 5201. Prepare it again."],
        ["stray", "stopped", "Its folder is outside the worktree. Prepare it again."],
        ["default port", "stopped", "Its port 3000 is outside the card's ports. Prepare it again."],
      ]);
    });

    it("remembers your Stop across a hive restart, until you press Start", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      await hive.appStop(id);
      expect(hive.card(id)).toMatchObject({ appStopped: true, apps: [{ state: "stopped" }] });

      const restarted = newHive();
      restarted.recoverAfterRestart();
      await new Promise((r) => setTimeout(r, 50));
      expect(apps.started).toHaveLength(1);

      await restarted.appStart(id);
      expect(apps.started).toHaveLength(2);
      expect(restarted.card(id)).toMatchObject({ appStopped: false, apps: [{ state: "running" }] });
      restarted.close();
    });

    it("leaves the app stopped when you press Stop while its ports are being cleared", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      ports.stopListeners = async () => (await gate, []);
      const restarting = hive.appRestart(id);
      await new Promise((r) => setTimeout(r, 10));
      await hive.appStop(id);
      release();
      await restarting;
      expect(apps.started).toHaveLength(1);
      expect(hive.card(id)).toMatchObject({ appStopped: true, apps: [{ state: "stopped" }] });
    });

    it("starts the app again after a hive restart", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      const restarted = newHive();
      restarted.recoverAfterRestart();
      await waitFor(() => apps.started.length === 2);
      expect(apps.started[1]!.cardId).toBe(id);
      restarted.close();
    });

    it("stops the app as the card leaves Try it, and forgets your Stop", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      await hive.appStop(id);
      await hive.accept(id);
      expect(apps.stopped.filter((c) => c === id).length).toBeGreaterThanOrEqual(2);
      expect(hive.card(id)).toMatchObject({ lane: "ship", apps: [], appStopped: false });
      await hive.backToTryIt(id);
      await waitFor(() => apps.started.length === 2);
    });

    it("stops the app while a setup runs in Try it, and starts it with the new commands when it's done", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      hive.setupAgain(id);
      await waitFor(() => apps.stopped.includes(id));
      await waitFor(() => runner.setupTurns.length === 2);
      await lastSetup().end({
        kind: "ok",
        report: { ...setupDone, start: [{ what: "the app", command: "npm run dev -- --port 5203", dir: ".", port: 5203, url: null }] },
      });
      await waitFor(() => apps.started.length === 2);
      expect(apps.started[1]!.entries[0]).toMatchObject({ command: "npm run dev -- --port 5203", port: 5203 });
    });

    it("links a loopback address as localhost, for a stored setup and a new one", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      db.updateCard(id, {
        setup: { ...hive.card(id).setup!, start: [{ what: "the app", command: "x", dir: ".", port: 5201, url: "http://127.0.0.1:5201/" }] },
      });
      await hive.appRestart(id);
      expect(hive.card(id).apps[0]!.url).toBe("http://localhost:5201/");

      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      await lastSetup().end({
        kind: "ok",
        report: { ...setupDone, start: [{ what: "the app", command: "y", dir: ".", port: 5203, url: "http://[::1]:5203/app" }] },
      });
      await waitFor(() => apps.started.length === 3);
      expect(hive.card(id).setup!.start[0]!.url).toBe("http://localhost:5203/app");
      expect(apps.started[2]!.entries[0]!.url).toBe("http://localhost:5203/app");
    });

    it("gives For you's Try it entry Accept and the open process's link, follows Stop, Start and Prepare it again, and becomes the Ship entry after Accept", async () => {
      const { id } = await inTryIt();
      await waitFor(() => apps.started.length === 1);
      const start = [
        { what: "backend", command: "PORT=5200 npm start", dir: "api", port: 5200, url: "http://localhost:5200", open: false },
        { what: "frontend", command: "npm run dev -- --port 5201", dir: ".", port: 5201, url: "http://127.0.0.1:5201", open: true },
      ];
      db.updateCard(id, { setup: { ...hive.card(id).setup!, start } });
      await hive.appRestart(id);
      const entry = () => hive.forYou().items.find((i) => i.card.id === id)!;
      expect(entry()).toMatchObject({
        kind: "try-it", text: "Ready to test.", app: { url: "http://localhost:5201/" },
        actions: [
          { id: "accept-land", label: "Accept & land on main", primary: true, enabled: true, reason: null },
          { id: "accept", label: "Accept", enabled: true, reason: null }, { id: "pause" },
        ],
      });

      await hive.appStop(id);
      expect(entry().app).toEqual({ line: "App stopped" });
      await hive.appStart(id);
      expect(entry().app).toEqual({ url: "http://localhost:5201/" });

      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      expect(entry().app).toEqual({ line: "App starting…" });
      await lastSetup().end({ kind: "ok", report: { ...setupDone, start } });
      await waitFor(() => apps.started.length === 4);
      expect(entry().app).toEqual({ url: "http://localhost:5201/" });

      const before = entry().since;
      await new Promise((r) => setTimeout(r, 5));
      await hive.accept(id);
      expect(entry()).toMatchObject({
        kind: "land", text: "Ready to land on main.", app: null, actions: [{ id: "land", label: "Land on main" }, { id: "back-to-tryit" }, { id: "pause" }],
      });
      expect(entry().since > before).toBe(true);
    });

    it("refuses Start, Stop and Restart outside Try it, and Start without a finished setup", async () => {
      const { id } = await inTryIt();
      db.updateCard(id, { setup: { ...hive.card(id).setup!, status: "failed", reason: "x" } });
      await expect(hive.appStart(id)).rejects.toMatchObject({ status: 409 });
      await hive.accept(id);
      await expect(hive.appStop(id)).rejects.toMatchObject({ status: 409 });
    });
  });

  // The setup's command that runs once, and the How to verify ticks
  // (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
  describe("the run-once in Try it", () => {
    const install = { what: "Install the debug build on the phone", command: "sleep 3 && echo installed", dir: "." };
    const onceOnly = { ...setupDone, start: [], once: install };
    const withServer = { ...setupDone, once: install };
    const onceOf = (id: string) => hive.card(id).once;
    const active = (id: string) => db.getCard(id)!.onceActive;
    const onceEvents = (id: string) =>
      events.flatMap((e) => (e.type === "app.updated" && e.cardId === id && e.once ? [e.once] : []));

    /** A second card of the same project, put straight into Try it with a done setup. */
    function anotherInTryIt(projectId: string, cardId: string) {
      db.insertCard({
        id: cardId, projectId, title: cardId, ideaTitle: cardId, ideaText: "x", lane: "tryit", state: "needs-you",
        branch: null, worktreePath: repo.root, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
        reviewApplying: false, plan: null, build: null, check: null, port: 5290, feedback: null,
        setup: { ...noSetupDone, once: { ...install, what: `Install ${cardId}` } },
        appStopped: false, landing: null, landed: null, shipAfterCheck: false,
      });
    }
    const noSetupDone = {
      status: "done" as const, reason: null, copied: [], leftOut: [], installed: "", start: [], test: "", shared: [], notes: "",
    };

    it("keeps the setup's once when it stores the report, and a report without one stores none", async () => {
      const { id, setup } = await inRefine();
      await setup.end({ kind: "ok", report: onceOnly });
      expect(hive.card(id).setup).toMatchObject({ status: "done", start: [], once: install });
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      await lastSetup().end({ kind: "ok", report: setupDone });
      await waitFor(() => hive.card(id).setup?.status === "done");
      expect(hive.card(id).setup!.once).toBeNull();
    });

    it("runs by itself as the card enters Try it with no servers, and its state reaches the card and app.updated", async () => {
      const { id } = await inTryIt({ setup: onceOnly });
      await waitFor(() => apps.onceRuns.length === 1);
      expect(apps.onceRuns[0]).toEqual({ cardId: id, entry: install, afterServers: true });
      expect(apps.started.at(-1)!.entries).toEqual([]);
      expect(onceOf(id)).toMatchObject({ what: install.what, command: install.command, state: "running", outOfDate: false });
      expect(active(id)).toBe(true);
      expect(onceEvents(id).at(-1)).toMatchObject({ state: "running" });

      apps.finishOnce(id, 0);
      expect(onceOf(id)).toMatchObject({ state: "done", reason: null });
      expect(active(id)).toBe(false);
      expect(onceEvents(id).at(-1)).toMatchObject({ state: "done" });
      // No servers: For you has no app line, only the run-once's.
      const entry = hive.forYou().items.find((i) => i.card.id === id)!;
      expect(entry).toMatchObject({ app: null, once: { line: `${install.what}: done`, alert: false } });
    });

    it("runs again by Run, and ends by Stop; both refused outside Try it and before a done setup, and Run without one", async () => {
      const { id } = await inTryIt({ setup: onceOnly });
      await waitFor(() => onceOf(id)?.state === "running");
      apps.finishOnce(id, 1);
      expect(onceOf(id)).toMatchObject({ state: "failed", reason: "It exited with 1." });
      expect(hive.forYou().items.find((i) => i.card.id === id)!.once).toEqual({ line: `${install.what}: failed`, alert: true });

      await hive.onceRun(id);
      expect(apps.onceRuns.at(-1)).toMatchObject({ cardId: id, afterServers: false });
      expect(onceOf(id)!.state).toBe("running");
      expect(active(id)).toBe(true);
      await hive.onceStop(id);
      expect(onceOf(id)).toMatchObject({ state: "stopped", reason: "You stopped it." });
      expect(active(id)).toBe(false);

      const setup = hive.card(id).setup!;
      db.updateCard(id, { setup: { ...setup, once: null } });
      await expect(hive.onceRun(id)).rejects.toMatchObject({ status: 409, message: "This card has no command that runs once." });
      db.updateCard(id, { setup: { ...setup, status: "failed", reason: "x" } });
      await expect(hive.onceRun(id)).rejects.toMatchObject({ status: 409 });
      await expect(hive.onceStop(id)).rejects.toMatchObject({ status: 409 });
      db.updateCard(id, { setup });
      await hive.accept(id);
      await expect(hive.onceRun(id)).rejects.toMatchObject({ status: 409 });
      await expect(hive.onceStop(id)).rejects.toMatchObject({ status: 409 });
    });

    it("never runs a run-once whose folder is outside the worktree, and reads a worktree path with forward slashes as itself", async () => {
      const { id, worktree } = await inTryIt({ setup: { ...onceOnly, once: { ...install, dir: "../elsewhere" } } });
      await waitFor(() => apps.onceRuns.length === 1);
      const refused = "Its folder is outside the worktree. Prepare it again.";
      expect(apps.onceRuns[0]!.entry.refused).toBe(refused);
      expect(onceOf(id)).toMatchObject({ state: "idle", reason: refused });
      expect(active(id)).toBe(false);

      db.updateCard(id, { worktreePath: worktree.replace(/\\/g, "/"), setup: { ...hive.card(id).setup!, once: install } });
      await hive.onceRun(id);
      expect(apps.onceRuns.at(-1)!.entry).toEqual(install);
      expect(onceOf(id)!.state).toBe("running");
    });

    it("is ended by Accept while it runs, leaving onceActive false and Ship's card with no run-once", async () => {
      const { id } = await inTryIt({ setup: onceOnly });
      await waitFor(() => onceOf(id)?.state === "running");
      expect(active(id)).toBe(true);
      await hive.accept(id);
      expect(apps.onceStatus(id)).toBeNull();
      expect(apps.stopped).toContain(id);
      expect(hive.card(id)).toMatchObject({ lane: "ship", once: null });
      expect(active(id)).toBe(false);
      expect(hive.forYou().items.find((i) => i.card.id === id)!.once).toBeNull();
    });

    it("waits for the servers, started first; the servers' Start and Restart never run it", async () => {
      apps.holdServers(true);
      const { id } = await inTryIt({ setup: withServer });
      await waitFor(() => apps.onceRuns.length === 1);
      expect(apps.calls.indexOf(`start ${id}`)).toBeLessThan(apps.calls.indexOf(`runOnce ${id} afterServers`));
      expect(onceOf(id)!.state).toBe("waiting");
      expect(active(id)).toBe(true);
      expect(hive.forYou().items.find((i) => i.card.id === id)!.once).toEqual({ line: `${install.what}: waiting`, alert: false });
      apps.serversUp(id);
      expect(onceOf(id)!.state).toBe("running");

      apps.holdServers(false);
      apps.finishOnce(id, 0);
      await hive.appRestart(id);
      await hive.appStop(id);
      await hive.appStart(id);
      expect(apps.onceRuns).toHaveLength(1);
      expect(onceOf(id)!.state).toBe("done");
    });

    it("drops a run-once still waiting when you stop the servers", async () => {
      apps.holdServers(true);
      const { id } = await inTryIt({ setup: withServer });
      await waitFor(() => onceOf(id)?.state === "waiting");
      await hive.appStop(id);
      expect(onceOf(id)).toMatchObject({ state: "idle", reason: "Didn't run: you stopped the servers." });
      expect(active(id)).toBe(false);
      expect(hive.forYou().items.find((i) => i.card.id === id)!.once).toEqual({ line: `${install.what}: not run`, alert: false });
    });

    it("puts another card of the project out of date when its command runs, until that card runs again", async () => {
      const { id } = await inTryIt({ setup: onceOnly });
      await waitFor(() => onceOf(id)?.state === "running");
      apps.finishOnce(id, 0);
      const projectId = hive.card(id).projectId;
      anotherInTryIt(projectId, "b");
      // A card of another project, whose command has run too.
      db.insertProject({ id: "p2", name: "other", path: "/other", trustWarning: false, color: "green", icon: "anchor", notify: true });
      anotherInTryIt("p2", "c");
      await hive.onceRun("c");
      apps.finishOnce("c", 0);

      const before = onceEvents(id).length;
      await hive.onceRun("b");
      expect(onceOf(id)).toMatchObject({ state: "done", outOfDate: true });
      expect(onceEvents(id).length).toBe(before + 1);
      expect(onceEvents(id).at(-1)).toMatchObject({ outOfDate: true });
      expect(hive.forYou().items.find((i) => i.card.id === id)!.once).toEqual({
        line: "Another card's command has run since. Run again before you test.", alert: true,
      });
      expect(hive.card("c").once).toMatchObject({ state: "done", outOfDate: false });

      await hive.onceRun(id);
      expect(onceOf(id)).toMatchObject({ state: "running", outOfDate: false });
      expect(hive.card("b").once).toMatchObject({ state: "running", outOfDate: true });
      expect(hive.card("c").once!.outOfDate).toBe(false);
    });

    it("after a restart, runs again only what the exit cut off, and nothing while you've stopped the servers", async () => {
      const { id } = await inTryIt({ setup: onceOnly });
      await waitFor(() => onceOf(id)?.state === "running");
      // The hive's exit ends the runner's children and forgets them, but leaves onceActive set.
      hive.close();
      apps = fakeApps();
      hive = newHive();
      hive.recoverAfterRestart();
      await waitFor(() => apps.onceRuns.length === 1);
      expect(apps.onceRuns[0]).toEqual({ cardId: id, entry: install, afterServers: true });
      apps.finishOnce(id, 0);
      expect(active(id)).toBe(false);

      // A run that finished isn't run again: the build is still on the phone.
      hive.close();
      apps = fakeApps();
      hive = newHive();
      hive.recoverAfterRestart();
      await waitFor(() => apps.started.length === 1);
      expect(apps.onceRuns).toHaveLength(0);
      expect(hive.card(id).once).toBeNull();
      expect(hive.forYou().items.find((i) => i.card.id === id)!.once).toEqual({ line: `${install.what}: not run`, alert: false });

      // You stopped the servers while it ran: nothing runs, and the claim is let go.
      db.updateCard(id, { appStopped: true, onceActive: true });
      hive.close();
      apps = fakeApps();
      hive = newHive();
      hive.recoverAfterRestart();
      await new Promise((r) => setTimeout(r, 50));
      expect(apps.started).toHaveLength(0);
      expect(apps.onceRuns).toHaveLength(0);
      expect(active(id)).toBe(false);
    });

    it("tells Prepare it again what failed, leaves it not run, and runs it again only if the setup ends done", async () => {
      const { id } = await inTryIt({ setup: onceOnly });
      await waitFor(() => onceOf(id)?.state === "running");
      apps.onceOutput(id, "adb: no devices/emulators found");
      apps.finishOnce(id, 1);

      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      const message = lastSetup().request.message;
      expect(message).toContain("The command that runs once failed when the hive ran it in Try it:");
      expect(message).toContain(`- Command: ${install.command}`);
      expect(message).toContain("- How it ended: It exited with 1.");
      expect(message).toContain("adb: no devices/emulators found");
      expect(message).toContain("Fix the command from them.");
      expect(onceOf(id)).toMatchObject({ state: "idle", reason: null });
      expect(active(id)).toBe(false);

      await lastSetup().end({ kind: "ok", report: onceOnly });
      await waitFor(() => apps.onceRuns.length === 2);
      expect(apps.onceRuns[1]).toMatchObject({ cardId: id, afterServers: true });
      expect(onceOf(id)!.state).toBe("running");

      // A setup that runs while nothing failed says nothing of it; one that fails keeps the earlier setup and starts
      // the servers, not the run-once.
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 3);
      expect(lastSetup().request.message).not.toContain("The command that runs once failed");
      const starts = apps.started.length;
      await lastSetup().end({ kind: "ok", report: { status: "blocked", blockedReason: "No phone." } });
      await waitFor(() => apps.started.length === starts + 1);
      expect(apps.onceRuns).toHaveLength(2);
      expect(onceOf(id)).toMatchObject({ state: "idle" });
    });

    it("says nothing to run: no app line and no run-once line on For you", async () => {
      const { id } = await inTryIt({ setup: { ...setupDone, start: [], once: null } });
      await waitFor(() => apps.started.length === 1);
      expect(apps.onceRuns).toHaveLength(0);
      expect(hive.card(id).once).toBeNull();
      expect(hive.forYou().items.find((i) => i.card.id === id)!).toMatchObject({ app: null, once: null });
    });
  });

  describe("ticks", () => {
    const first = "The panel shows Running, then Done.";
    const second = "Accept works with bullets unticked or failed.";

    it("sets and clears one bullet without touching the others, in ticks.updated and never card.updated", async () => {
      const { id } = await inTryIt();
      hive.setTick(id, { bullet: first, mark: "pass" });
      const mark = events.length;
      hive.setTick(id, { bullet: second, mark: "fail" });
      expect(events.slice(mark)).toEqual([{ type: "ticks.updated", cardId: id, ticks: { [first]: "pass", [second]: "fail" } }]);
      hive.setTick(id, { bullet: first, mark: null });
      expect(hive.card(id).ticks).toEqual({ [second]: "fail" });
      hive.setTick(id, { bullet: second, mark: "pass" });
      // Read again from the database, as a reload does.
      expect(db.getCard(id)!.ticks).toEqual({ [second]: "pass" });
      hive.setTick(id, { bullet: "__proto__", mark: "fail" });
      expect(hive.card(id).ticks).toEqual({ [second]: "pass", ["__proto__"]: "fail" });
    });

    it("refuses a tick outside Try it, a bad bullet or mark, and a 200th tick", async () => {
      const { id } = await inTryIt();
      expect(() => hive.setTick(id, { bullet: "x".repeat(2001), mark: "pass" })).toThrow(
        expect.objectContaining({ status: 400 }));
      expect(() => hive.setTick(id, { bullet: " ", mark: "pass" })).toThrow(expect.objectContaining({ status: 400 }));
      expect(() => hive.setTick(id, { bullet: first, mark: "maybe" })).toThrow(expect.objectContaining({ status: 400 }));
      expect(() => hive.setTick(id, { bullet: first })).toThrow(expect.objectContaining({ status: 400 }));
      hive.setTick(id, { bullet: "x".repeat(2000), mark: "pass" });
      for (let i = 1; i < 199; i++) hive.setTick(id, { bullet: `check ${i}`, mark: "pass" });
      expect(Object.keys(hive.card(id).ticks)).toHaveLength(199);
      expect(() => hive.setTick(id, { bullet: "one more", mark: "pass" })).toThrow(expect.objectContaining({ status: 400 }));
      // Changing or clearing a tick already kept is still allowed.
      hive.setTick(id, { bullet: "check 1", mark: "fail" });
      hive.setTick(id, { bullet: "check 2", mark: null });
      await hive.accept(id);
      expect(() => hive.setTick(id, { bullet: first, mark: "pass" })).toThrow(expect.objectContaining({ status: 409 }));
    });

    it("starts empty when the card comes back to Try it, and never holds back Accept", async () => {
      const { id } = await inTryIt();
      hive.setTick(id, { bullet: first, mark: "fail" });
      await hive.feedback(id, { text: `✗ 1. The panel shows Running — it never did.`, lane: "build" });
      await waitFor(() => turnsOf("developer").length === 2);
      const fixer = lastOf("developer");
      expect(fixer.request.message).toContain(FAIL_LINE);
      await fixer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 2);
      await lastOf("reviewer").end({ kind: "ok", report: clean });
      await waitFor(() => hive.card(id).lane === "tryit");
      expect(hive.card(id).ticks).toEqual({});

      hive.setTick(id, { bullet: first, mark: "fail" });
      await hive.accept(id);
      expect(hive.card(id).lane).toBe("ship");
      await hive.backToTryIt(id);
      expect(hive.card(id).ticks).toEqual({});
      await hive.accept(id);
      expect(hive.card(id).lane).toBe("ship");
    });
  });

  describe("after a restart", () => {
    it("resumes a cut-off setup turn in the background", async () => {
      const { id, setup } = await inRefine();
      setup.handlers.onSessionCreated();
      await lastOf("product-owner").end();
      const restarted = newHive();
      restarted.recoverAfterRestart();
      expect(runner.setupTurns).toHaveLength(2);
      expect(lastSetup().request.sessionId).toBe(setup.request.sessionId);
      expect(lastSetup().request.message).toMatch(/Finish setting up the worktree and report/);
      expect(restarted.card(id)).toMatchObject({ state: "needs-you", turnRunning: false });
      restarted.close();
    });

    it("marks a setup the hive never got to start as failed, without starting a waiting Build", async () => {
      const { id, planner, setup } = await inPlan({ finishSetup: false });
      await planner.end({ kind: "ok", report: plan });
      await waitFor(() => hive.card(id).lane === "build");
      db.db.prepare("UPDATE sessions SET turn_running = 0 WHERE id = ?").run(setup.request.sessionId);
      const developers = turnsOf("developer").length;
      const restarted = newHive();
      restarted.recoverAfterRestart();
      expect(restarted.card(id).setup).toMatchObject({ status: "failed", reason: "The hive stopped before it finished." });
      expect(turnsOf("developer")).toHaveLength(developers);
      expect(restarted.card(id).chat.at(-1)).toMatchObject({ kind: "error", message: "Build hasn't started yet.", actions: ["retry"] });
      restarted.close();
    });
  });

  // Every place that starts Try it's app on entry calls openTryIt (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md,
  // Try it): the seeder runs first when seederPlan says run and no seed is made yet, and the app starts after it.
  describe("entering Try it through openTryIt", () => {
    const withData = { ...setupDone, data: { kind: "worktree", where: ".hive-data/" } };
    const seeded = { status: "done", blockedReason: null, summary: "Two printers.", made: ["Two printers"], where: ".hive-data/" };
    const appStarts = (id: string) => apps.started.filter((s) => s.cardId === id).length;
    const seedersIn = (lane: string) =>
      turnsOf("seeder").filter((t) => db.getSession(t.request.sessionId)?.lane === lane);

    /** A card in Check whose reviewer returned no report: Retry and Move on, no round under way, no seed. */
    async function reviewerGaveNoReport(setup: Record<string, unknown> = withData) {
      const s = await inPlan({ setup });
      await s.planner.end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer").length === 1);
      const developer = lastOf("developer");
      developer.handlers.onSessionCreated();
      await developer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      await lastOf("reviewer").end({ kind: "ok" });
      await waitFor(() => waitsOnYou(hive.card(s.id)));
      expect(hive.card(s.id).chat.at(-1)).toMatchObject({ kind: "error", actions: ["retry", "move-on"] });
      expect(hive.card(s.id).seed).toBeNull();
      return { ...s, developer };
    }

    /** Try it's seeder ends ready; waits until the app has started after it. */
    async function seederEndsReady(id: string) {
      const seeder = lastOf("seeder");
      seeder.handlers.onSessionCreated();
      const starts = appStarts(id);
      await seeder.end({ kind: "ok", report: seeded });
      await waitFor(() => appStarts(id) > starts);
      expect(hive.card(id).seed).toMatchObject({ state: "ready", lane: "tryit" });
    }

    it("Move on: the seeder runs before the app, and the app starts after it", async () => {
      const { id } = await reviewerGaveNoReport();
      await hive.moveOn(id);
      await waitFor(() => turnsOf("seeder").length === 1);
      expect(hive.card(id).lane).toBe("tryit");
      expect(seedersIn("tryit")).toHaveLength(1);
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "tryit" });
      expect(appStarts(id)).toBe(0);
      await seederEndsReady(id);
    });

    it("Back to Try it: no second seeder for a seed made this start, and the app starts", async () => {
      const { id } = await reviewerGaveNoReport();
      await hive.moveOn(id);
      await waitFor(() => turnsOf("seeder").length === 1);
      await seederEndsReady(id);
      await hive.accept(id);
      expect(hive.card(id).lane).toBe("ship");
      const starts = appStarts(id);
      await hive.backToTryIt(id);
      await waitFor(() => appStarts(id) > starts);
      expect(turnsOf("seeder")).toHaveLength(1);
    });

    it("Back to Try it: the seeder runs for a card with no seed made yet", async () => {
      const { id } = await reviewerGaveNoReport();
      await hive.moveOn(id);
      await waitFor(() => turnsOf("seeder").length === 1);
      await seederEndsReady(id);
      await hive.accept(id);
      db.updateCard(id, { seed: null });
      const starts = appStarts(id);
      await hive.backToTryIt(id);
      await waitFor(() => turnsOf("seeder").length === 2);
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "tryit" });
      expect(appStarts(id)).toBe(starts);
      await seederEndsReady(id);
    });

    it("a setup's end opens Try it for a card that entered while it ran: the seeder runs, then the app", async () => {
      const { id } = await reviewerGaveNoReport();
      runner.holdSetup = true;
      hive.setupAgain(id);
      await waitFor(() => runner.setupTurns.length === 2);
      await hive.moveOn(id);
      expect(hive.card(id).lane).toBe("tryit");
      await new Promise((resolve) => setTimeout(resolve, 50));
      // Nothing starts while the setup runs: the seeder waits for it.
      expect(turnsOf("seeder")).toHaveLength(0);
      expect(appStarts(id)).toBe(0);
      await lastSetup().end({ kind: "ok", report: withData });
      await waitFor(() => turnsOf("seeder").length === 1);
      expect(hive.card(id).seed).toMatchObject({ state: "running", lane: "tryit" });
      await seederEndsReady(id);
    });

    it("the round's landing opens Try it: with no data to seed, the app starts at once", async () => {
      const { id } = await inTryIt();
      await waitFor(() => appStarts(id) > 0);
      expect(turnsOf("seeder")).toHaveLength(0);
      expect(hive.card(id).seed).toMatchObject({ state: "none" });
    });
  });

  // Check's small bugs ride along on a Send back's trip to Build (Martin's 795550a).
  describe("small bugs on a Send back", () => {
    it("sends Check's small bugs along with a bug, and the next reviewer checks them", async () => {
      const docBug = { where: "docs/ARCHITECTURE.md:12", problem: "The table still names the old column." };
      const s = await inPlan();
      await s.planner.end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer").length === 1);
      const developer = lastOf("developer");
      developer.handlers.onSessionCreated();
      await developer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      await lastOf("reviewer").end({ kind: "ok", report: { ...clean, smallBugs: [docBug] } });
      await waitFor(() => hive.card(s.id).lane === "tryit");

      await hive.feedback(s.id, { text: "It crashes with no printers." });
      await lastOf("spec-writer").end({
        kind: "ok",
        report: {
          status: "done", blockedReason: null, reason: "A crash is a bug.",
          points: [{ what: "It crashes with no printers", kind: "bug", why: "The spec already covers no printers." }],
        },
      });
      await waitFor(() => turnsOf("developer").length === 2);
      const fixer = lastOf("developer");
      expect(fixer.request.message).toContain("Check round 1's reviewer also noted these small bugs");
      expect(fixer.request.message).toContain(`${docBug.where}: ${docBug.problem}`);
      expect(hive.card(s.id).smallBugsSent).toEqual([docBug]);
      expect(notes(s.id)).toContain("1 small bug from Check rides along.");

      await fixer.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 2);
      expect(lastOf("reviewer").request.message).toContain("Check's last reviewer also noted these small bugs");
      expect(lastOf("reviewer").request.message).toContain(docBug.problem);
    });
  });
});
