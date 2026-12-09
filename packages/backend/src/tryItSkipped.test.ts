// A card whose route leaves out Try it (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Ship: Try it
// skipped, and Key decisions: seed before the tester when Try it is left out): Check seeds before its tester, and the
// round goes from Check to Ship with its results kept on Card.check for Ship's Try it skipped section. Driven through a
// fake runner, a fake app runner and fake ports on a throwaway repo.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LANES, routeSkip, type ChatItem, type Lane, type SkipLane } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role, SizeCardInput } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult } from "./testing";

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

const webSetup = (port: number) => ({
  status: "done", blockedReason: null, installed: "npm install", test: "npm test", shared: [], notes: "",
  start: [{ what: "the app", command: "npm run dev", dir: ".", port, url: `http://localhost:${port}/`, open: true }],
  data: { kind: "worktree", where: ".hive-data/" },
});
const seeded = { status: "done", blockedReason: null, summary: "Two printers.", made: ["Two printers"], where: ".hive-data/" };
const tested = (results: ("pass" | "cant-verify")[]) => ({
  status: "done", blockedReason: null, summary: "Checked.", mockup: "", issues: [], shared: [],
  bullets: results.map((result, i) => ({ n: i + 1, result, evidence: `Bullet ${i + 1}: ${result}.` })),
});
const sizing = (skip: SkipLane[] = []): SizeCardInput => ({
  size: "small", sizeReason: "One setting on one page.", route: "spec", routeReason: "Nothing new to see.",
  skip: skip.map((lane) => ({ lane, reason: `No ${lane} needed.` })),
});

describe("Try it left out", { timeout: 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let apps: ReturnType<typeof fakeApps>;
  let dataDir: string;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    runner.holdSetup = true;
    format = makeSpecFormat();
    repo = makeRepo();
    apps = fakeApps();
    dataDir = mkdtempSync(join(tmpdir(), "hive-skipped-data-"));
    hive = new Hive({
      db, hub: new EventHub(), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-05", apps, ports: fakePorts(), dataDir,
    });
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

  /**
   * A card built and in Check, its first reviewer running. The product owner sizes it with no lane left out, and you
   * switch `skip` off in Refine.
   */
  async function inCheck(skip: SkipLane[]) {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => runner.setupTurns.length === 1);
    await runner.setupTurns[0]!.end({ kind: "ok", report: webSetup(hive.card(card.id).port!) });
    await waitFor(() => hive.card(card.id).setup?.status !== "running");
    const worktree = hive.card(card.id).worktreePath!;
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    await po.request.hiveTools!.sizeCard!(sizing());
    hive.setRoute(card.id, { skip });
    expect(routeSkip(db.getCard(card.id)!.route)).toEqual(skip);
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
    const planner = lastOf("planner");
    planner.handlers.onSessionCreated();
    await planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    await developer.end({ kind: "ok", report: built });
    return { id: card.id, worktree };
  }

  it("seeds before its tester, then goes from Check to Ship with the round's results kept on Card.check", async () => {
    const { id } = await inCheck(["tryit"]);
    await waitFor(() => turnsOf("reviewer").length === 1);
    const docBug = { where: "README.md:3", problem: "A typo." };
    await lastOf("reviewer").end({ kind: "ok", report: { ...review, smallBugs: [docBug] } });

    // The seeder runs in Check, before the tester.
    await waitFor(() => turnsOf("seeder").length === 1);
    expect(turnsOf("tester")).toHaveLength(0);
    expect(db.getSession(lastOf("seeder").request.sessionId)).toMatchObject({ lane: "check" });
    lastOf("seeder").handlers.onSessionCreated();
    await lastOf("seeder").end({ kind: "ok", report: seeded });
    await waitFor(() => turnsOf("tester").length === 1);
    expect(lastOf("tester").request.message).toContain("before your round, the seeder put the app's data");

    lastOf("tester").handlers.onSessionCreated();
    await lastOf("tester").end({ kind: "ok", report: tested(["pass", "cant-verify"]) });
    await waitFor(() => hive.card(id).lane !== "check");

    const card = hive.card(id);
    expect(card.lane).toBe("ship");
    expect(card.check).toMatchObject({
      round: 1, bugs: [], smallBugs: [docBug],
      tester: { outcome: "checked", bullets: [{ n: 1, key: BULLETS[0], result: "pass" }, { n: 2, key: BULLETS[1], result: "cant-verify" }] },
    });
    expect(card.seed).toMatchObject({ state: "ready", lane: "check" });
    // No trip to Build carries the small bugs: Ship's Try it skipped section lists them.
    expect(card.smallBugsSent).toEqual([]);
    expect(notes(id, ["check"]).some((n) => n.startsWith("Round 1: no bugs.") && n.endsWith("Try it is left out, so on to Ship.")))
      .toBe(true);
    expect(turnsOf("seeder")).toHaveLength(1);
    // Nothing of Try it ran: no app was started outside the tester's run.
    expect(apps.started).toHaveLength(1);
  });

  it("goes from Build to Ship with no tester round when Check is left out too", async () => {
    const { id } = await inCheck(["check", "tryit"]);
    await waitFor(() => hive.card(id).lane === "ship");
    expect(turnsOf("reviewer")).toHaveLength(0);
    expect(turnsOf("tester")).toHaveLength(0);
    expect(turnsOf("seeder")).toHaveLength(0);
    expect(hive.card(id).check).toBeNull();
    expect(hive.card(id).seed).toBeNull();
  });

  it("Back to Try it puts Try it back on the route, and opens on the seed Check made", async () => {
    const { id } = await inCheck(["tryit"]);
    await waitFor(() => turnsOf("reviewer").length === 1);
    await lastOf("reviewer").end({ kind: "ok", report: review });
    await waitFor(() => turnsOf("seeder").length === 1);
    lastOf("seeder").handlers.onSessionCreated();
    await lastOf("seeder").end({ kind: "ok", report: seeded });
    await waitFor(() => turnsOf("tester").length === 1);
    lastOf("tester").handlers.onSessionCreated();
    await lastOf("tester").end({ kind: "ok", report: tested(["pass", "pass"]) });
    await waitFor(() => hive.card(id).lane === "ship");

    const starts = apps.started.length;
    await hive.backToTryIt(id);
    expect(hive.card(id).lane).toBe("tryit");
    expect(routeSkip(db.getCard(id)!.route)).toEqual([]);
    await waitFor(() => apps.started.length > starts);
    expect(turnsOf("seeder")).toHaveLength(1);
    expect(hive.card(id).seed).toMatchObject({ state: "ready", lane: "check" });
  });
});
