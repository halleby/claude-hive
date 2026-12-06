// The Board's Done cell shows the newest landed card (docs/changelog/2026-12-06-done-shows-the-latest-landed-card.md):
// a card in Done carries `landedAt`, when it last entered Done, from its lane visits. The board and every
// `card.updated` carry it; a card from before lane visits were recorded has null.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb, type CardRow } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { cardSummary, Hive } from "./hive";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeSpecFormat } from "./testing";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "ideas", state: "needs-you",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

/** Sets when a card's Done visits began, by hand, so the order is exact. */
function doneAt(db: HiveDb, cardId: string, at: string): void {
  db.db.prepare("UPDATE lane_visits SET entered_at = ? WHERE card_id = ? AND lane = 'done'").run(at, cardId);
}

describe("doneTimes and doneTime", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("reads when each card entered Done, and nothing for a card that never did", () => {
    db.insertCard(card("a"));
    db.insertCard(card("b"));
    db.insertCard(card("never"));
    db.updateCard("a", { lane: "ship" });
    db.updateCard("a", { lane: "done" });
    db.updateCard("b", { lane: "done" });
    db.updateCard("never", { lane: "build" });
    doneAt(db, "a", "2026-12-01T10:00:00.000Z");
    doneAt(db, "b", "2026-12-03T10:00:00.000Z");
    expect(db.doneTimes()).toEqual(new Map([["a", "2026-12-01T10:00:00.000Z"], ["b", "2026-12-03T10:00:00.000Z"]]));
    expect(db.doneTime("a")).toBe("2026-12-01T10:00:00.000Z");
    expect(db.doneTime("never")).toBeNull();
  });

  it("has nothing for a card in Done from before lane visits were recorded", () => {
    db.insertCard(card("old"));
    db.updateCard("old", { lane: "done" });
    db.db.prepare("DELETE FROM lane_visits WHERE card_id = 'old' AND lane = 'done'").run();
    expect(db.doneTimes().has("old")).toBe(false);
    expect(db.doneTime("old")).toBeNull();
  });
});

describe("cardSummary's landedAt", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("carries it only for a card in Done, null when unknown", () => {
    db.insertCard(card("done", { lane: "done" }));
    db.insertCard(card("build", { lane: "build" }));
    const at = "2026-12-02T10:00:00.000Z";
    expect(cardSummary(db.getCard("done")!, null, null, null, [], 0, at).landedAt).toBe(at);
    expect(cardSummary(db.getCard("done")!, null).landedAt).toBeNull();
    expect("landedAt" in cardSummary(db.getCard("build")!, null, null, null, [], 0, at)).toBe(false);
  });
});

describe("the board's landedAt", () => {
  let db: HiveDb;
  let hive: Hive;
  let format: ReturnType<typeof makeSpecFormat>;
  const role = (name: string): Role => ({ name, model: "opus", kind: "work", instructions: `Be the ${name}.` });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    format = makeSpecFormat();
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    hive = new Hive({
      db, hub: new EventHub(), git, runner: new FakeRunner(), probe: new FakeProbe(), role, log: () => {},
      specFormatDir: format.dir, today: () => "2026-12-06",
    });
  });
  afterEach(() => {
    hive.close();
    format.cleanup();
    db.close();
  });

  it("gives each landed card on the board its last entry to Done", () => {
    db.insertCard(card("a"));
    db.insertCard(card("b"));
    db.updateCard("a", { lane: "done" });
    db.updateCard("b", { lane: "build" });
    doneAt(db, "a", "2026-12-04T09:00:00.000Z");
    const cards = hive.board().cards;
    expect(cards.find((c) => c.id === "a")!.landedAt).toBe("2026-12-04T09:00:00.000Z");
    expect(cards.find((c) => c.id === "b")!.landedAt).toBeUndefined();
  });
});
