// The held_turns table (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, Held turns are rows of
// their own).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HiveDb, type CardRow } from "./index";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "refine", state: "working",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

describe("held_turns", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertCard(card("c1"));
    db.insertCard(card("c2"));
    db.insertChat({ id: "chat1", projectId: "p", title: "A chat", sessionId: "s-chat" });
  });
  afterEach(() => {
    vi.useRealTimers();
    db.close();
  });

  it("inserts a held turn and reads it by card, session and chat", () => {
    const row = db.insertHeld({ cardId: "c1", sessionId: "s1", what: "turn", message: "Hello", origin: "hive", background: true });
    expect(row).toMatchObject({ cardId: "c1", chatId: null, sessionId: "s1", what: "turn", message: "Hello", origin: "hive", background: true });
    expect(db.heldForCard("c1").map((r) => r.id)).toEqual([row.id]);
    expect(db.heldForSession("s1")?.id).toBe(row.id);
    expect(db.heldForCard("c2")).toEqual([]);

    const review = db.insertHeld({ cardId: "c2", sessionId: null, what: "review", message: "", origin: "you" });
    expect(review).toMatchObject({ sessionId: null, what: "review", background: false });
    const chat = db.insertHeld({ chatId: "chat1", sessionId: null, what: "turn", message: "Hi", origin: "you" });
    expect(db.heldForChat("chat1")?.id).toBe(chat.id);
  });

  it("appends a message with a blank line, and a message of yours makes the turn yours", () => {
    const row = db.insertHeld({ cardId: "c1", sessionId: "s1", what: "turn", message: "First", origin: "hive" });
    db.appendHeld(row.id, "Second", "hive");
    expect(db.getHeld(row.id)).toMatchObject({ message: "First\n\nSecond", origin: "hive" });
    db.appendHeld(row.id, "Third", "you");
    expect(db.getHeld(row.id)).toMatchObject({ message: "First\n\nSecond\n\nThird", origin: "you" });
    db.appendHeld(row.id, "Fourth", "hive");
    expect(db.getHeld(row.id)?.origin).toBe("you");
  });

  it("lists every held turn oldest first, and deletes one", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T10:00:02Z"));
    const late = db.insertHeld({ cardId: "c1", sessionId: "s1", what: "turn", message: "late", origin: "hive" });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    const early = db.insertHeld({ chatId: "chat1", sessionId: null, what: "turn", message: "early", origin: "you" });
    vi.setSystemTime(new Date("2026-12-02T10:00:01Z"));
    const middle = db.insertHeld({ cardId: "c2", sessionId: null, what: "review", message: "", origin: "hive" });
    expect(db.listHeld().map((r) => r.id)).toEqual([early.id, middle.id, late.id]);
    db.deleteHeld(middle.id);
    expect(db.listHeld().map((r) => r.id)).toEqual([early.id, late.id]);
  });

  it("goes with its card and with its chat", () => {
    db.insertHeld({ cardId: "c1", sessionId: "s1", what: "turn", message: "a", origin: "hive" });
    db.insertHeld({ cardId: "c2", sessionId: "s2", what: "turn", message: "b", origin: "hive" });
    db.insertHeld({ chatId: "chat1", sessionId: null, what: "turn", message: "c", origin: "you" });
    db.deleteCards(["c1"]);
    expect(db.heldForCard("c1")).toEqual([]);
    expect(db.heldForCard("c2")).toHaveLength(1);
    db.deleteChat("chat1");
    expect(db.heldForChat("chat1")).toBeUndefined();
    expect(db.listHeld()).toHaveLength(1);
  });
});
