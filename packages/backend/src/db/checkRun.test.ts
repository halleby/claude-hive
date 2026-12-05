// The Check round under way, the tester's part of a round, the seed and the small bugs sent, as the database keeps them
// (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, docs/specs/2026-12-03-test-data-for-try-it.md,
// docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Data and API).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CheckRun, SeedRun } from "@hive/shared";
import { HiveDb, testerOf, type CardRow } from "./index";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "ideas", state: "needs-you",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

const run: CheckRun = {
  round: 2,
  reviewer: { summary: "Fine.", bugs: [], smallBugs: [{ where: "README.md:3", problem: "A typo." }], issues: [] },
  bullets: [{ markdown: "**Open:** it opens.", key: "**Open:** it opens.", lead: "Open" }],
  url: "http://localhost:5213/",
  seeded: true,
};

const seed: SeedRun = {
  state: "ready", lane: "check", reason: null, summary: "Two printers.", made: ["Two printers", "A login"], where: ".hive-data/",
  rules: ["Use the admin login."], startedAt: "2026-12-05T10:00:00.000Z", endedAt: "2026-12-05T10:02:00.000Z",
  changed: ["src/stray.ts"],
};

describe("Card.checkRun, seed and smallBugsSent", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("starts a new card with no round under way, no seed and no small bugs sent", () => {
    db.insertCard(card("c1"));
    expect(db.getCard("c1")).toMatchObject({ checkRun: null, seed: null, smallBugsSent: [] });
  });

  it("stores the round under way with its bullets as objects, and keeps it while the card stays in Check", () => {
    db.insertCard(card("c1", { lane: "check" }));
    db.updateCard("c1", { checkRun: run });
    expect(db.getCard("c1")!.checkRun).toEqual(run);
    db.updateCard("c1", { state: "needs-you", lane: "check" });
    expect(db.getCard("c1")!.checkRun).toEqual(run);
  });

  it("clears the round under way whenever the card leaves Check", () => {
    db.insertCard(card("c1", { lane: "check" }));
    db.updateCard("c1", { checkRun: run });
    db.updateCard("c1", { lane: "build" });
    expect(db.getCard("c1")!.checkRun).toBeNull();
  });

  it("lets a patch that changes the lane set the round itself", () => {
    db.insertCard(card("c1", { lane: "build" }));
    db.updateCard("c1", { lane: "check", checkRun: run });
    expect(db.getCard("c1")!.checkRun).toEqual(run);
  });

  it("reads a round under way stored before small bugs as having none", () => {
    db.insertCard(card("c1", { lane: "check" }));
    const { smallBugs: _, ...oldReviewer } = run.reviewer!;
    db.db.prepare("UPDATE cards SET check_run = ? WHERE id = ?").run(JSON.stringify({ ...run, reviewer: oldReviewer }), "c1");
    expect(db.getCard("c1")!.checkRun).toEqual({ ...run, reviewer: { ...run.reviewer!, smallBugs: [] } });
  });

  it("reads a round stored before the tester as tester: null, and one from before small bugs as having none", () => {
    db.insertCard(card("c1", { lane: "check" }));
    db.db.prepare("UPDATE cards SET check_round = ? WHERE id = ?").run(JSON.stringify({ round: 1, summary: "Old.", bugs: [] }), "c1");
    expect(db.getCard("c1")!.check).toEqual({ round: 1, summary: "Old.", bugs: [], smallBugs: [], tester: null });
  });

  it("round-trips the seed, and keeps it across lane changes", () => {
    db.insertCard(card("c1", { lane: "check" }));
    db.updateCard("c1", { seed });
    expect(db.getCard("c1")!.seed).toEqual(seed);
    db.updateCard("c1", { lane: "tryit" });
    expect(db.getCard("c1")!.seed).toEqual(seed);
    db.updateCard("c1", { seed: null });
    expect(db.getCard("c1")!.seed).toBeNull();
  });

  it("reads a seed stored before its lane and changed fields as Try it's, with none changed", () => {
    db.insertCard(card("c1", { lane: "tryit" }));
    const { lane: _lane, changed: _changed, ...old } = seed;
    db.db.prepare("UPDATE cards SET seed = ? WHERE id = ?").run(JSON.stringify(old), "c1");
    expect(db.getCard("c1")!.seed).toEqual({ ...seed, lane: "tryit", changed: [] });
  });

  it("round-trips the small bugs sent, and empties them on request", () => {
    db.insertCard(card("c1", { lane: "build" }));
    const bugs = [{ where: "README.md:3", problem: "A typo." }, { where: "src/a.test.ts:9", problem: "A weak assertion." }];
    db.updateCard("c1", { smallBugsSent: bugs });
    expect(db.getCard("c1")!.smallBugsSent).toEqual(bugs);
    db.updateCard("c1", { lane: "check" });
    expect(db.getCard("c1")!.smallBugsSent).toEqual(bugs);
    db.updateCard("c1", { smallBugsSent: [] });
    expect(db.getCard("c1")!.smallBugsSent).toEqual([]);
  });
});

describe("a round's tester part as stored", () => {
  it("reads a tester part stored without issues as having none, and keeps the ones it has", () => {
    const part = { outcome: "checked", reason: "", summary: "", bullets: [], mockup: null, app: [], shared: [] };
    expect(testerOf(part)).toEqual({ ...part, issues: [] });
    const issue = { where: "Outcome", problem: "Bullet 2 can't be carried out.", guess: "Skipped." };
    expect(testerOf({ ...part, issues: [issue] })!.issues).toEqual([issue]);
    expect(testerOf(null)).toBeNull();
    expect(testerOf(undefined)).toBeNull();
  });
});
