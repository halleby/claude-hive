// Where an item was asked, and closing it when the card leaves that lane
// (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Where an item was asked; Closing on a lane change;
// The startup sweep).
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Lane, PendingItem } from "@hive/shared";
import { HiveDb, type CardRow, type PendingRow } from "./index";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "build", state: "working",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

const question = (id: string, text = "Round up or down?"): PendingItem => ({
  id, kind: "question",
  questions: [{ question: text, header: "Q", options: [{ label: "Up", description: "" }, { label: "Down", description: "" }], multiSelect: false }],
});
const keeperQuestion = (id: string): PendingItem => ({ ...question(id, "1. Keep it?"), issueIds: ["i1"] } as PendingItem);
const permission = (id: string): PendingItem => ({ id, kind: "permission", toolName: "Bash", detail: "{}" });

function seed(db: HiveDb): void {
  db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
}

describe("a pending item's lane", () => {
  let db: HiveDb;
  let calls: { cardId: string; lane: Lane; closed: PendingRow[]; at: string }[];
  beforeEach(() => {
    db = new HiveDb(":memory:");
    seed(db);
    db.insertCard(card("c"));
    db.insertSession({ id: "dev", cardId: "c", lane: "build", role: "developer", kind: "work" });
    db.insertSession({ id: "writer", cardId: "c", lane: "spec", role: "spec-writer", kind: "conversation" });
    calls = [];
    db.onQuestionsClosed = (cardId, lane, closed, at) => calls.push({ cardId, lane, closed, at });
  });
  afterEach(() => db.close());

  it("is the card's lane when the item opened, read from the card's row", () => {
    db.insertPending({ item: question("q1"), cardId: "c", sessionId: "dev" });
    // A keeper item hangs on the spec writer's session, but is asked where the card is.
    db.insertPending({ item: keeperQuestion("k1"), cardId: "c", sessionId: "writer" });
    expect(db.getPending("q1")!.lane).toBe("build");
    expect(db.getPending("k1")!.lane).toBe("build");
    expect(db.getPending("q1")!.left).toBeNull();
  });

  it("shows an open keeper item before a newer one of another session", () => {
    db.insertPending({ item: keeperQuestion("k1"), cardId: "c", sessionId: "writer" });
    db.insertPending({ item: question("q1"), cardId: "c", sessionId: "dev" });
    db.db.prepare("UPDATE pending_items SET created_at = ? WHERE id = ?").run("2026-12-06T10:00:00.000Z", "k1");
    db.db.prepare("UPDATE pending_items SET created_at = ? WHERE id = ?").run("2026-12-06T11:00:00.000Z", "q1");
    expect(db.openPendingFor("c")!.id).toBe("k1");
    expect(db.openKeeperPendingFor("c")!.id).toBe("k1");
    db.setPendingAnswer("k1", { withdrawn: true });
    expect(db.openPendingFor("c")!.id).toBe("q1");
    expect(db.openKeeperPendingFor("c")).toBeUndefined();
  });

  it("shows the question you talk over before a newer one, and a keeper item before both", () => {
    db.insertPending({ item: question("q1"), cardId: "c", sessionId: "dev" });
    db.insertPending({ item: question("q2"), cardId: "c", sessionId: "dev" });
    db.db.prepare("UPDATE pending_items SET created_at = ? WHERE id = ?").run("2026-12-06T10:00:00.000Z", "q1");
    db.db.prepare("UPDATE pending_items SET created_at = ? WHERE id = ?").run("2026-12-06T11:00:00.000Z", "q2");
    expect(db.openPendingFor("c")!.id).toBe("q2");
    db.setPendingTalking("q1");
    expect(db.openPendingFor("c")!.item).toEqual({ ...question("q1"), talking: true });
    db.insertPending({ item: keeperQuestion("k1"), cardId: "c", sessionId: "writer" });
    expect(db.openPendingFor("c")!.id).toBe("k1");
  });

  it("lists one session's open items, oldest first", () => {
    db.insertPending({ item: question("q1"), cardId: "c", sessionId: "dev" });
    db.insertPending({ item: question("q2"), cardId: "c", sessionId: "dev" });
    db.insertPending({ item: keeperQuestion("k1"), cardId: "c", sessionId: "writer" });
    db.setPendingAnswer("q1", { answers: {} });
    db.insertPending({ item: question("q3"), cardId: "c", sessionId: "dev" });
    expect(db.openPendingForSession("dev").map((p) => p.id)).toEqual(["q2", "q3"]);
    expect(db.openPendingForSession("writer").map((p) => p.id)).toEqual(["k1"]);
  });

  it("closes only the items asked in the lane left, and tells the hook once", () => {
    db.insertPending({ item: question("q1"), cardId: "c", sessionId: "dev" });
    db.insertPending({ item: permission("p1"), cardId: "c", sessionId: "dev" });
    // An item asked in another lane, which the card isn't leaving: the move leaves it alone.
    db.insertPending({ item: question("old"), cardId: "c", sessionId: "dev" });
    db.db.prepare("UPDATE pending_items SET lane = 'plan' WHERE id = 'old'").run();
    // A state change alone closes nothing.
    db.updateCard("c", { state: "needs-you" });
    expect(calls).toEqual([]);

    db.updateCard("c", { lane: "check", state: "working" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.cardId).toBe("c");
    expect(calls[0]!.lane).toBe("build");
    expect(calls[0]!.closed.map((p) => p.id)).toEqual(["q1", "p1"]);
    expect(calls[0]!.closed.every((p) => p.answered && p.left === "build")).toBe(true);
    expect(db.getPending("q1")!.answered).toBe(true);
    expect(db.getPending("q1")!.left).toBe("build");
    expect(JSON.parse((db.db.prepare("SELECT answer FROM pending_items WHERE id = 'q1'").get() as { answer: string }).answer))
      .toEqual({ withdrawn: true, left: "build" });
    expect(db.getPending("old")!.answered).toBe(false);
    // The visit closes with it, in the same move.
    expect(db.visitsFor("c").map((v) => [v.lane, v.leftAt === null])).toEqual([["build", false], ["check", true]]);

    // A move with nothing open in the lane left doesn't call the hook.
    db.updateCard("c", { lane: "tryit" });
    expect(calls).toHaveLength(1);
  });

  it("closes, at startup, every open item whose lane isn't its card's lane now, a group per card and lane", () => {
    db.insertCard(card("d", { lane: "tryit" }));
    db.insertSession({ id: "dev-d", cardId: "d", lane: "build", role: "developer", kind: "work" });
    db.insertPending({ item: question("q1"), cardId: "c", sessionId: "dev" });
    db.insertPending({ item: question("d1"), cardId: "d", sessionId: "dev-d" });
    db.insertPending({ item: question("d2"), cardId: "d", sessionId: "dev-d" });
    db.insertPending({ item: question("d3"), cardId: "d", sessionId: "dev-d" });
    // Moved past the hook, as the rows stranded before this fix were.
    db.db.prepare("UPDATE pending_items SET lane = 'build' WHERE card_id = 'd' AND id IN ('d1', 'd2')").run();
    db.db.prepare("UPDATE pending_items SET lane = 'plan' WHERE id = 'd3'").run();

    expect(db.closeLeftQuestions("c")).toEqual([]);
    const closed = db.closeLeftQuestions();
    expect(closed.map((p) => p.id).sort()).toEqual(["d1", "d2", "d3"]);
    expect(calls.map((c) => [c.cardId, c.lane, c.closed.map((p) => p.id)])).toEqual([
      ["d", "build", ["d1", "d2"]],
      ["d", "plan", ["d3"]],
    ]);
    expect(db.getPending("d1")!.left).toBe("build");
    expect(db.getPending("d3")!.left).toBe("plan");
    expect(db.getPending("q1")!.answered).toBe(false);
    expect(db.closeLeftQuestions()).toEqual([]);
  });
});

describe("a database from before the lane column", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "hive-pending-")); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("backfills keeper items to the card's Build or Check, else Check, and others to their session's lane", () => {
    const path = join(dir, "hive.db");
    const db = new HiveDb(path);
    seed(db);
    db.insertCard(card("in-check", { lane: "check" }));
    db.insertCard(card("in-build", { lane: "build" }));
    db.insertCard(card("in-tryit", { lane: "tryit" }));
    for (const id of ["in-check", "in-build", "in-tryit"]) {
      db.insertSession({ id: `dev-${id}`, cardId: id, lane: "build", role: "developer", kind: "work" });
      db.insertSession({ id: `writer-${id}`, cardId: id, lane: "spec", role: "spec-writer", kind: "conversation" });
      db.insertSession({ id: `planner-${id}`, cardId: id, lane: "plan", role: "planner", kind: "work" });
    }
    db.insertPending({ item: keeperQuestion("k-check"), cardId: "in-check", sessionId: "writer-in-check" });
    db.insertPending({ item: keeperQuestion("k-build"), cardId: "in-build", sessionId: "writer-in-build" });
    db.insertPending({ item: keeperQuestion("k-tryit"), cardId: "in-tryit", sessionId: "writer-in-tryit" });
    db.insertPending({ item: question("dev-q"), cardId: "in-tryit", sessionId: "dev-in-tryit" });
    db.insertPending({ item: question("plan-q"), cardId: "in-check", sessionId: "planner-in-check" });
    db.close();

    const raw = new Database(path);
    raw.exec("ALTER TABLE pending_items DROP COLUMN lane");
    raw.close();

    const reopened = new HiveDb(path);
    try {
      expect(reopened.getPending("k-check")!.lane).toBe("check");
      expect(reopened.getPending("k-build")!.lane).toBe("build");
      expect(reopened.getPending("k-tryit")!.lane).toBe("check");
      expect(reopened.getPending("dev-q")!.lane).toBe("build");
      expect(reopened.getPending("plan-q")!.lane).toBe("plan");
    } finally {
      reopened.close();
    }
  });
});
