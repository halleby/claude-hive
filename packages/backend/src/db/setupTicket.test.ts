// The card's ticket in the hive's one setup queue, and the hook that tells the hive a card changed lane
// (docs/specs/2026-12-18-worktree-setups-take-turns.md).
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

describe("Card.setupTicket and onLaneChanged", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("starts a new card with no setup ticket, and keeps the one written until it's cleared", () => {
    db.insertCard(card("c1"));
    expect(db.getCard("c1")!.setupTicket).toBeNull();
    db.updateCard("c1", { setupTicket: 4 });
    expect(db.getCard("c1")!.setupTicket).toBe(4);
    db.updateCard("c1", { lane: "refine" });
    expect(db.getCard("c1")!.setupTicket).toBe(4);
    db.updateCard("c1", { setupTicket: null });
    expect(db.getCard("c1")!.setupTicket).toBeNull();
  });

  it("hands out 1 on an empty board, then one more than the highest ticket any card holds", () => {
    expect(db.nextSetupTicket()).toBe(1);
    db.insertCard(card("c1"));
    db.insertCard(card("c2"));
    expect(db.nextSetupTicket()).toBe(1);
    db.updateCard("c1", { setupTicket: 3 });
    db.updateCard("c2", { setupTicket: 7 });
    expect(db.nextSetupTicket()).toBe(8);
    // The Land on main queue's tickets are their own count.
    db.updateCard("c1", { queueTicket: 40 });
    expect(db.nextSetupTicket()).toBe(8);
  });

  it("calls onLaneChanged once on a lane change, with the row after the patch, and not on other patches", () => {
    db.insertCard(card("c1", { lane: "refine", state: "working" }));
    const seen: CardRow[] = [];
    db.onLaneChanged = (c) => seen.push(c);
    db.updateCard("c1", { state: "needs-you" });
    db.updateCard("c1", { setupTicket: 2 });
    db.updateCard("c1", { lane: "refine" });
    expect(seen).toEqual([]);
    db.updateCard("c1", { lane: "spec", state: "working" });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ id: "c1", lane: "spec", state: "working", setupTicket: 2 });
  });
});
