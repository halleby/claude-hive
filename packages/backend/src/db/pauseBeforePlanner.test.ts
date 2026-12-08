// Pause before the planner (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md): a card field the sign-off reads
// at its move. It starts off, is stored as 0 or 1, and lasts one Spec visit at most: every lane change turns it off.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb, type CardRow } from "./index";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "spec", state: "needs-you",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

describe("cards.pause_before_planner", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("starts off for a new card, and reads as a boolean", () => {
    db.insertCard(card("c1"));
    expect(db.getCard("c1")!.pauseBeforePlanner).toBe(false);
    db.updateCard("c1", { pauseBeforePlanner: true });
    expect(db.getCard("c1")!.pauseBeforePlanner).toBe(true);
    db.updateCard("c1", { pauseBeforePlanner: false });
    expect(db.getCard("c1")!.pauseBeforePlanner).toBe(false);
  });

  it("stays on through patches that keep the lane", () => {
    db.insertCard(card("c1"));
    db.updateCard("c1", { pauseBeforePlanner: true });
    db.updateCard("c1", { state: "working" });
    db.updateCard("c1", { state: "needs-you", reviewedSpecHash: "abc" });
    expect(db.getCard("c1")!.pauseBeforePlanner).toBe(true);
  });

  it("turns off on every lane change the patch doesn't set it in", () => {
    for (const to of ["plan", "build", "ideas", "refine"] as const) {
      const id = `to-${to}`;
      db.insertCard(card(id));
      db.updateCard(id, { pauseBeforePlanner: true });
      db.updateCard(id, { lane: to });
      expect([to, db.getCard(id)!.pauseBeforePlanner]).toEqual([to, false]);
    }
  });

  it("keeps a value the moving patch sets itself", () => {
    db.insertCard(card("c1"));
    db.updateCard("c1", { lane: "plan", pauseBeforePlanner: true });
    expect(db.getCard("c1")!.pauseBeforePlanner).toBe(true);
  });

  it("adds the column, off, to a database from before it", () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-pause-switch-"));
    try {
      const file = join(dir, "hive.db");
      const first = new HiveDb(file);
      first.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
      first.insertCard(card("old"));
      first.close();
      const raw = new Database(file);
      raw.exec("ALTER TABLE cards DROP COLUMN pause_before_planner");
      raw.close();
      const again = new HiveDb(file);
      expect(again.getCard("old")!.pauseBeforePlanner).toBe(false);
      again.updateCard("old", { pauseBeforePlanner: true });
      expect(again.getCard("old")!.pauseBeforePlanner).toBe(true);
      again.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
