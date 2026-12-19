// The stored side of stopped cards and Drop (docs/specs/2026-12-16-way-out-for-stopped-cards.md): `stoppedCards`, one
// query for the board, agrees with `lastChatItem` plus `stoppedBy`; the `dropped` column, its readers, and
// `dropWaitsOn`. Every row's time is set by hand, as in the other database tests.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stoppedBy, type Lane } from "@hive/shared";
import { HiveDb, type CardRow } from "./index";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "build", state: "needs-you",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

const T1 = "2026-12-16T10:00:00.000Z";
const T2 = "2026-12-16T11:00:00.000Z";
const T3 = "2026-12-16T12:00:00.000Z";

describe("stoppedCards", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  const error = (cardId: string, lane: Lane, at: string, extra: Record<string, unknown> = {}) =>
    db.addEvent(cardId, "error", { lane, message: "It failed.", actions: ["retry"], ...extra }, `e-${cardId}-${at}`, at);
  const note = (cardId: string, lane: Lane, at: string) =>
    db.addEvent(cardId, "chat", { lane, from: "hive", text: "A note." }, `n-${cardId}-${at}`, at);

  /** What `cardSummary` reads per card: the same conditions, from `lastChatItem` and `stoppedBy`. */
  function readOne(id: string): boolean {
    const row = db.getCard(id)!;
    const lanes: Lane[] = ["refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship"];
    return row.state === "needs-you" && !row.paused && lanes.includes(row.lane) && !db.openPendingFor(id)
      && stoppedBy(db.lastChatItem(id, row.lane));
  }

  it("agrees with lastChatItem plus stoppedBy on every case", () => {
    // An error line: stopped.
    db.insertCard(card("error"));
    error("error", "build", T1);
    // A plan's wait line: needs you.
    db.insertCard(card("wait", { lane: "plan" }));
    error("wait", "plan", T1, { actions: ["park", "retry", "back-to-spec"], wait: { missing: "The editor.", cardId: null } });
    // A note after an error: needs you.
    db.insertCard(card("noted"));
    error("noted", "build", T1);
    note("noted", "build", T2);
    // An earlier start's error, cut by parked_at: needs you.
    db.insertCard(card("parked"));
    error("parked", "build", T1);
    db.updateCard("parked", { parkedAt: T2 });
    // An open question with the error as the newest line: needs you.
    db.insertCard(card("asking"));
    error("asking", "build", T1);
    db.insertSession({ id: "s-asking", cardId: "asking", lane: "build", role: "developer", kind: "work" });
    db.insertPending({ item: { id: "q", kind: "question", questions: [] }, cardId: "asking", sessionId: "s-asking" });
    // An answered question doesn't hold it: stopped.
    db.insertCard(card("answered"));
    error("answered", "build", T1);
    db.insertSession({ id: "s-answered", cardId: "answered", lane: "build", role: "developer", kind: "work" });
    db.insertPending({ item: { id: "q2", kind: "question", questions: [] }, cardId: "answered", sessionId: "s-answered" });
    db.setPendingAnswer("q2", { answers: {} });
    // A working card, a paused card, an idea and a Done card: not stopped.
    db.insertCard(card("working", { state: "working" }));
    error("working", "build", T1);
    db.insertCard(card("paused"));
    error("paused", "build", T1);
    db.updateCard("paused", { paused: { since: T2, turn: null, leftQueue: false, stopped: null } });
    db.insertCard(card("done", { lane: "done" }));
    error("done", "done", T1);
    // An error in another lane than the card's: not stopped.
    db.insertCard(card("elsewhere", { lane: "check" }));
    error("elsewhere", "build", T1);
    // A row with no lane counts as Refine's.
    db.insertCard(card("old", { lane: "refine" }));
    db.addEvent("old", "error", { message: "Old.", actions: ["retry"] }, "e-old", T1);
    // Two lines at the same time: the later row wins.
    db.insertCard(card("tie"));
    note("tie", "build", T3);
    error("tie", "build", T3);

    const stopped = db.stoppedCards();
    expect([...stopped].sort()).toEqual(["answered", "error", "old", "tie"]);
    for (const row of db.listCards()) expect(stopped.has(row.id), row.id).toBe(readOne(row.id));
  });

  // docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, The way-on line
  it("skips the hive's asides, and reads a row without the flag as a plain line", () => {
    const aside = (cardId: string, lane: Lane, at: string) =>
      db.addEvent(cardId, "chat", { lane, from: "hive", text: "The worktree is set up.", aside: true }, `a-${cardId}-${at}`, at);
    // An aside after an error: still stopped.
    db.insertCard(card("aside"));
    error("aside", "build", T1);
    aside("aside", "build", T2);
    // Two asides after an error, at the same time as it: still stopped.
    db.insertCard(card("asides"));
    error("asides", "build", T1);
    aside("asides", "build", T1);
    aside("asides", "build", T3);
    // A plain note after an error, then an aside: the note ended the stop.
    db.insertCard(card("plain"));
    error("plain", "build", T1);
    note("plain", "build", T2);
    aside("plain", "build", T3);
    // A row stored before the flag, with the same words: a plain line, as today.
    db.insertCard(card("before"));
    error("before", "build", T1);
    db.addEvent("before", "chat", { lane: "build", from: "hive", text: "The worktree is set up." }, "n-before", T2);
    // An aside alone: nothing to stop on.
    db.insertCard(card("alone"));
    aside("alone", "build", T1);

    const stopped = db.stoppedCards();
    expect([...stopped].sort()).toEqual(["aside", "asides"]);
    for (const id of ["aside", "asides", "plain", "before", "alone"]) expect(stopped.has(id), id).toBe(readOne(id));
  });
});

describe("the hive's asides in the chat", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertCard(card("c"));
  });
  afterEach(() => db.close());

  it("lastChatItem returns the error behind an aside, and chatsByLane reads the aside back", () => {
    db.addEvent("c", "error", { lane: "build", message: "It failed.", actions: ["retry"] }, "e1", T1);
    db.addEvent("c", "chat", { lane: "build", from: "hive", text: "The worktree is set up.", aside: true }, "a1", T2);
    expect(db.lastChatItem("c", "build")).toMatchObject({ kind: "error", id: "e1" });
    expect(db.chatsByLane("c", ["build"]).build).toEqual([
      { kind: "error", id: "e1", at: T1, message: "It failed.", actions: ["retry"] },
      { kind: "message", id: "a1", at: T2, from: "hive", text: "The worktree is set up.", aside: true },
    ]);
  });

  it("leaves the flag off a plain line, and lastChatItem is undefined for a chat of asides only", () => {
    db.addEvent("c", "chat", { lane: "build", from: "hive", text: "Building." }, "n1", T1);
    expect(db.chatFor("c", "build")[0]).not.toHaveProperty("aside");
    db.addEvent("c", "chat", { lane: "check", from: "hive", text: "The worktree is set up.", aside: true }, "a1", T2);
    expect(db.lastChatItem("c", "check")).toBeUndefined();
  });
});

describe("the dropped column", () => {
  it("reads null on a card from before Drop, and back as written", () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-dropped-"));
    const file = join(dir, "hive.db");
    try {
      const before = new HiveDb(file);
      before.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
      before.insertCard(card("c"));
      // A database from before Drop: no column at all.
      before.db.prepare("ALTER TABLE cards DROP COLUMN dropped").run();
      before.close();
      const db = new HiveDb(file);
      expect(db.getCard("c")!.dropped).toBeNull();
      const dropped = { at: T1, from: "build" as const, branchesGone: null };
      db.updateCard("c", { lane: "done", dropped });
      expect(db.getCard("c")!.dropped).toEqual(dropped);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Drop's readers", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("leaves a Dropped card out of Next's landed titles", () => {
    db.insertCard(card("landed", { lane: "done" }));
    db.insertCard(card("dropped", { lane: "done" }));
    db.updateCard("dropped", { dropped: { at: T1, from: "check", branchesGone: null } });
    expect(db.landedTitles("p", 20)).toEqual(["landed"]);
  });

  it("takes the card out of every card's waits and returns the cards it changed", () => {
    db.insertCard(card("gone"));
    db.insertCard(card("other"));
    db.insertCard(card("a", { lane: "ideas", waitsFor: ["gone", "other"] }));
    db.insertCard(card("b", { lane: "build", waitsFor: ["gone"] }));
    db.insertCard(card("c", { lane: "ideas", waitsFor: ["other"] }));
    expect(db.dropWaitsOn("gone").sort()).toEqual(["a", "b"]);
    expect(db.getCard("a")!.waitsFor).toEqual(["other"]);
    expect(db.getCard("b")!.waitsFor).toEqual([]);
    expect(db.getCard("c")!.waitsFor).toEqual(["other"]);
  });

  it("reads a severe line's recommended way out, only while the line lists it", () => {
    db.insertCard(card("c", { lane: "check" }));
    db.addEvent("c", "error", { lane: "check", message: "Severe.", actions: ["back-to-spec", "narrow"], recommended: "narrow" }, "e1", T1);
    expect(db.lastChatItem("c", "check")).toMatchObject({ kind: "error", recommended: "narrow" });
    db.addEvent("c", "error", { lane: "check", message: "Severe.", actions: ["back-to-spec"], recommended: "drop" }, "e2", T2);
    expect(db.lastChatItem("c", "check")).not.toHaveProperty("recommended");
  });
});
