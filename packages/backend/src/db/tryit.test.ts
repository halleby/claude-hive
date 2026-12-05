// The two Try it columns (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md): the ticks start empty on
// every move into Try it, and the run-once's claim on a restart ends with any lane change, whoever moves the card.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb, type CardRow } from "./index";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "ideas", state: "needs-you",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

describe("a card's ticks and onceActive", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertCard(card("c1"));
  });
  afterEach(() => db.close());

  it("starts with no ticks and no run-once claim", () => {
    expect(db.getCard("c1")).toMatchObject({ ticks: {}, onceActive: false });
  });

  it("keeps ticks on any patch but a move into Try it, which empties them", () => {
    db.updateCard("c1", { lane: "tryit" });
    db.updateCard("c1", { ticks: { "The first check.": "pass", "The second check.": "fail" } });
    db.updateCard("c1", { state: "working" });
    db.updateCard("c1", { appStopped: true, onceActive: true });
    expect(db.getCard("c1")!.ticks).toEqual({ "The first check.": "pass", "The second check.": "fail" });

    // Leaving Try it keeps them, unseen; coming back empties them, even when the patch carries some.
    db.updateCard("c1", { lane: "build" });
    expect(db.getCard("c1")!.ticks).toEqual({ "The first check.": "pass", "The second check.": "fail" });
    db.updateCard("c1", { lane: "tryit", ticks: { "The first check.": "fail" } });
    expect(db.getCard("c1")!.ticks).toEqual({});
  });

  it("clears onceActive on every lane change, and keeps it on any other patch", () => {
    db.updateCard("c1", { lane: "tryit" });
    db.updateCard("c1", { onceActive: true });
    db.updateCard("c1", { state: "working", feedback: "x" });
    expect(db.getCard("c1")!.onceActive).toBe(true);
    db.updateCard("c1", { lane: "ship" });
    expect(db.getCard("c1")!.onceActive).toBe(false);
    db.updateCard("c1", { onceActive: true });
    db.updateCard("c1", { lane: "tryit", onceActive: true });
    expect(db.getCard("c1")!.onceActive).toBe(false);
    // The same lane again is no change.
    db.updateCard("c1", { onceActive: true });
    db.updateCard("c1", { lane: "tryit" });
    expect(db.getCard("c1")!.onceActive).toBe(true);
  });
});
