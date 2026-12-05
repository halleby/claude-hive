// Needs-you spans (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Recording when a card waits for
// you): written in updateCard under the condition that restarts waiting_since, closed once the card works or moves.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb, type CardPause, type CardRow } from "./index";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "ideas", state: "needs-you",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

/** Each span as [the lane of its visit, open or closed]. */
function spans(db: HiveDb, cardId: string): [string | null, "open" | "closed"][] {
  const lanes = new Map(db.visitsFor(cardId).map((v) => [v.id, v.lane]));
  return db.spansFor(cardId).map((s) => [s.visitId ? lanes.get(s.visitId) ?? null : null, s.toAt === null ? "open" : "closed"]);
}

describe("needs-you spans", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("opens one with a new idea, on its Ideas visit, from the moment it's added", () => {
    db.insertCard(card("c1"));
    expect(spans(db, "c1")).toEqual([["ideas", "open"]]);
    const [span] = db.spansFor("c1");
    expect(span!.fromAt).toBe(db.visitsFor("c1")[0]!.enteredAt);
  });

  it("opens one when the card becomes needs-you, and closes it when it works again", () => {
    db.insertCard(card("c1"));
    db.updateCard("c1", { lane: "refine", state: "working" });
    expect(spans(db, "c1")).toEqual([["ideas", "closed"]]);
    db.updateCard("c1", { state: "needs-you" });
    expect(spans(db, "c1")).toEqual([["ideas", "closed"], ["refine", "open"]]);
    db.updateCard("c1", { state: "working" });
    expect(spans(db, "c1")).toEqual([["ideas", "closed"], ["refine", "closed"]]);
    const refine = db.spansFor("c1")[1]!;
    expect(refine.toAt! >= refine.fromAt).toBe(true);
    expect(db.getCard("c1")!.waitingSince).toBe(refine.fromAt);
  });

  it("closes the span on a lane change while needs-you, and opens the next on the new visit at the same moment", () => {
    db.insertCard(card("c1"));
    db.updateCard("c1", { lane: "refine" });
    expect(spans(db, "c1")).toEqual([["ideas", "closed"], ["refine", "open"]]);
    const [ideas, refine] = db.spansFor("c1");
    const visit = db.visitsFor("c1")[1]!;
    expect(ideas!.toAt).toBe(visit.enteredAt);
    expect(refine!.fromAt).toBe(visit.enteredAt);
  });

  it("closes the span on a lane change into working, and opens none", () => {
    db.insertCard(card("c1"));
    db.updateCard("c1", { lane: "plan", state: "working" });
    expect(spans(db, "c1")).toEqual([["ideas", "closed"]]);
    db.updateCard("c1", { lane: "build" });
    expect(spans(db, "c1")).toEqual([["ideas", "closed"]]);
  });

  it("opens nothing for a needs-you patch in the same lane, or a patch that names no state or lane", () => {
    db.insertCard(card("c1"));
    db.updateCard("c1", { state: "needs-you" });
    db.updateCard("c1", { lane: "ideas", state: "needs-you" });
    db.updateCard("c1", { title: "Renamed" });
    expect(spans(db, "c1")).toEqual([["ideas", "open"]]);
  });

  it("keeps at most one span open", () => {
    db.insertCard(card("c1"));
    for (const lane of ["refine", "mockup", "spec"] as const) db.updateCard("c1", { lane });
    expect(db.spansFor("c1").filter((s) => s.toAt === null)).toHaveLength(1);
  });

  it("goes with its card when the card is deleted", () => {
    db.insertCard(card("c1"));
    db.insertCard(card("c2"));
    db.updateCard("c1", { lane: "refine" });
    db.deleteCards(["c1"]);
    expect(db.spansFor("c1")).toEqual([]);
    expect(spans(db, "c2")).toEqual([["ideas", "open"]]);
    const left = db.db.prepare("SELECT COUNT(*) AS n FROM needs_you_spans WHERE card_id = 'c1'").get() as { n: number };
    expect(left.n).toBe(0);
  });
});

describe("needsYouSince", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hive-spans-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("is written on the first open of a database and kept on every open after", async () => {
    const path = join(dir, "hive.db");
    const first = new HiveDb(path);
    const since = first.getSetting<string>("needsYouSince");
    first.close();
    expect(since).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const again = new HiveDb(path);
    expect(again.getSetting<string>("needsYouSince")).toBe(since);
    expect(again.needsYouSince()).toBe(since);
    again.close();
  });
});

// docs/specs/2026-12-04-pause-a-card.md, While paused: Time
describe("paused spans", () => {
  let db: HiveDb;
  const pause = (since = "2026-12-04T10:00:00.000Z"): CardPause => ({ since, turn: null, stopped: null, leftQueue: false });
  /** Each paused span as [the lane of its visit, open or closed]. */
  const paused = (cardId: string): [string | null, "open" | "closed"][] => {
    const lanes = new Map(db.visitsFor(cardId).map((v) => [v.id, v.lane]));
    return db.pausedSpansFor(cardId)
      .map((s) => [s.visitId ? lanes.get(s.visitId) ?? null : null, s.toAt === null ? "open" : "closed"]);
  };
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertCard(card("c1"));
    db.updateCard("c1", { lane: "build", state: "needs-you" });
  });
  afterEach(() => db.close());

  it("closes the needs-you span and opens a paused span on the open visit when a patch sets paused", () => {
    expect(spans(db, "c1")).toEqual([["ideas", "closed"], ["build", "open"]]);
    db.updateCard("c1", { paused: pause() });
    expect(spans(db, "c1")).toEqual([["ideas", "closed"], ["build", "closed"]]);
    expect(paused("c1")).toEqual([["build", "open"]]);
    const [span] = db.pausedSpansFor("c1");
    expect(db.spansFor("c1")[1]!.toAt).toBe(span!.fromAt);
    expect(db.getCard("c1")!.paused).toEqual(pause());
  });

  it("opens no needs-you span and keeps waiting_since while paused, whatever the state", () => {
    db.updateCard("c1", { paused: pause() });
    const since = db.getCard("c1")!.waitingSince;
    db.updateCard("c1", { state: "working" });
    db.updateCard("c1", { state: "needs-you" });
    expect(spans(db, "c1")).toEqual([["ideas", "closed"], ["build", "closed"]]);
    expect(db.getCard("c1")!.waitingSince).toBe(since);
    // Writing the pause again (its turn) changes no span.
    db.updateCard("c1", { paused: { ...pause(), turn: { what: "turn", sessionId: "s1", started: false } } });
    expect(paused("c1")).toEqual([["build", "open"]]);
  });

  it("closes the paused span when a patch clears paused, and opens a needs-you span with a new waiting_since", async () => {
    db.updateCard("c1", { paused: pause() });
    const before = db.getCard("c1")!.waitingSince;
    await new Promise((resolve) => setTimeout(resolve, 5));
    db.updateCard("c1", { paused: null, state: "needs-you" });
    expect(paused("c1")).toEqual([["build", "closed"]]);
    expect(spans(db, "c1")).toEqual([["ideas", "closed"], ["build", "closed"], ["build", "open"]]);
    const card = db.getCard("c1")!;
    expect(card.paused).toBeNull();
    expect(card.waitingSince > before).toBe(true);
    expect(card.waitingSince).toBe(db.pausedSpansFor("c1")[0]!.toAt);
    expect(db.spansFor("c1")[2]!.fromAt).toBe(card.waitingSince);
  });

  it("opens no needs-you span when a patch clears paused and leaves the card working", () => {
    db.updateCard("c1", { paused: pause() });
    db.updateCard("c1", { paused: null, state: "working" });
    expect(paused("c1")).toEqual([["build", "closed"]]);
    expect(spans(db, "c1")).toEqual([["ideas", "closed"], ["build", "closed"]]);
  });

  it("goes with its card when the card is deleted", () => {
    db.updateCard("c1", { paused: pause() });
    db.deleteCard("c1");
    const left = db.db.prepare("SELECT COUNT(*) AS n FROM paused_spans WHERE card_id = 'c1'").get() as { n: number };
    expect(left.n).toBe(0);
  });
});

describe("the paused column on an old database", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hive-paused-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("is added on open, null for every card, with the paused_spans table", () => {
    const path = join(dir, "hive.db");
    const old = new HiveDb(path);
    old.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    old.insertCard(card("c1", { lane: "build", state: "working" }));
    old.close();
    // As the database was before this change: no paused column, no paused_spans table.
    const raw = new Database(path);
    raw.exec("DROP TABLE paused_spans; ALTER TABLE cards DROP COLUMN paused");
    raw.close();

    const reopened = new HiveDb(path);
    expect(reopened.getCard("c1")!.paused).toBeNull();
    expect(reopened.pausedSpansFor("c1")).toEqual([]);
    reopened.updateCard("c1", { paused: { since: "2026-12-04T10:00:00.000Z", turn: null, stopped: null, leftQueue: false } });
    expect(reopened.pausedSpansFor("c1")).toHaveLength(1);
    reopened.close();
  });
});
