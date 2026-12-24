// The list of waits, its column and its queries (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, The
// link, and docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Key decisions).
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

describe("cards.waits_for", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("is added as null to a database from before it", () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-waits-"));
    const path = join(dir, "hive.db");
    try {
      const first = new HiveDb(path);
      first.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
      first.insertCard(card("old"));
      first.close();
      const raw = new Database(path);
      raw.exec("ALTER TABLE cards DROP COLUMN waits_for");
      raw.close();

      const reopened = new HiveDb(path);
      const columns = (reopened.db.prepare("PRAGMA table_info(cards)").all() as { name: string }[]).map((c) => c.name);
      expect(columns).toContain("waits_for");
      expect(reopened.getCard("old")!.waitsFor).toEqual([]);
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("round-trips through insert and update, and an empty list clears it", () => {
    db.insertCard(card("a", { lane: "build" }));
    db.insertCard(card("b", { waitsFor: ["a"] }));
    db.insertCard(card("c"));
    expect(db.getCard("a")!.waitsFor).toEqual([]);
    expect(db.getCard("b")!.waitsFor).toEqual(["a"]);
    db.updateCard("c", { waitsFor: ["b", "a"] });
    expect(db.getCard("c")!.waitsFor).toEqual(["b", "a"]);
    db.updateCard("c", { waitsFor: [] });
    expect(db.getCard("c")!.waitsFor).toEqual([]);
  });

  it("lists the cards waiting for one, oldest first", () => {
    db.insertCard(card("a", { lane: "build" }));
    db.insertCard(card("b", { waitsFor: ["a"] }));
    db.insertCard(card("c", { waitsFor: ["b"] }));
    db.insertCard(card("d", { waitsFor: ["b", "a"] }));
    expect(db.cardsWaitingFor("a").map((c) => c.id)).toEqual(["b", "d"]);
    expect(db.cardsWaitingFor("c")).toEqual([]);
  });

  it("restartWaiting moves waiting_since for those cards only", () => {
    db.insertCard(card("a"));
    db.insertCard(card("b"));
    db.db.prepare("UPDATE cards SET waiting_since = '2026-01-01T00:00:00.000Z'").run();
    db.restartWaiting(["a"]);
    expect(db.getCard("a")!.waitingSince > "2026-01-01T00:00:00.000Z").toBe(true);
    expect(db.getCard("b")!.waitingSince).toBe("2026-01-01T00:00:00.000Z");
  });

  it("deleteCards removes every listed card and its rows together, and leaves the rest", () => {
    db.insertCard(card("a", { lane: "build" }));
    db.insertCard(card("b", { waitsFor: ["a"] }));
    db.insertCard(card("c", { waitsFor: ["b"] }));
    db.insertCard(card("keep"));
    db.addEvent("a", "chat", { from: "you", text: "Hi" }, "e1");
    db.addEvent("b", "chat", { from: "you", text: "Hi" }, "e2");
    db.deleteCards(["a", "b", "c"]);
    expect(db.listCards().map((c) => c.id)).toEqual(["keep"]);
    const left = (table: string) =>
      (db.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE card_id IN ('a', 'b', 'c')`).get() as { n: number }).n;
    expect(left("events")).toBe(0);
    expect(left("lane_visits")).toBe(0);
    expect(db.visitsFor("keep")).toHaveLength(1);
  });

  // docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Key decisions
  it("deleteCards takes a card that isn't on main out of every other list, and leaves one that is", () => {
    db.insertCard(card("build", { lane: "build" }));
    db.insertCard(card("done", { lane: "done" }));
    db.insertCard(card("owed", { lane: "ship", landed: { commit: "abc", subject: "Owed", base: "main", remote: false, checkout: "updated" } }));
    db.insertCard(card("idea", { waitsFor: ["done", "build", "owed"] }));
    db.insertCard(card("other", { waitsFor: ["done"] }));
    db.insertCard(card("gone-too", { waitsFor: ["build"] }));
    expect(db.deleteCards(["build", "gone-too", "done", "owed"])).toEqual(["idea"]);
    expect(db.getCard("idea")!.waitsFor).toEqual(["done", "owed"]);
    expect(db.getCard("other")!.waitsFor).toEqual(["done"]);
    expect(db.deleteCards(["other"])).toEqual([]);
  });

  it("turns an old database's one link into a list, on every open, and keeps the old column", () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-waits-"));
    const path = join(dir, "hive.db");
    const oldLink = (id: string, value: string | null) => {
      const raw = new Database(path);
      raw.prepare("UPDATE cards SET waits_for = ?, waits = NULL WHERE id = ?").run(value, id);
      raw.close();
    };
    try {
      const first = new HiveDb(path);
      first.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
      for (const id of ["a", "linked", "free", "later"]) first.insertCard(card(id));
      first.close();
      // As the one-link version left it: a link, and no `waits` column yet.
      oldLink("linked", "a");
      const raw = new Database(path);
      raw.exec("ALTER TABLE cards DROP COLUMN waits");
      raw.close();

      const updated = new HiveDb(path);
      expect(updated.getCard("linked")!.waitsFor).toEqual(["a"]);
      expect(updated.getCard("free")!.waitsFor).toEqual([]);
      expect(updated.db.prepare("SELECT waits_for FROM cards WHERE id = 'linked'").get()).toEqual({ waits_for: "a" });
      expect(updated.cardsWaitingFor("a").map((c) => c.id)).toEqual(["linked"]);
      // Cleared here: the old column keeps its value, and the next open doesn't bring the link back.
      updated.updateCard("linked", { waitsFor: [] });
      updated.close();
      // The old version ran again, after an update that failed, and gave another idea a link.
      oldLink("later", "a");

      const reopened = new HiveDb(path);
      expect(reopened.getCard("linked")!.waitsFor).toEqual([]);
      expect(reopened.db.prepare("SELECT waits_for FROM cards WHERE id = 'linked'").get()).toEqual({ waits_for: "a" });
      expect(reopened.getCard("later")!.waitsFor).toEqual(["a"]);
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // docs/changelog/2026-12-24-pieces-that-met.md
  it("reads a landing that waits when the hive is updated as pressed", () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-pressed-"));
    const path = join(dir, "hive.db");
    try {
      const first = new HiveDb(path);
      first.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
      for (const id of ["queued", "limit", "idle"]) first.insertCard(card(id, { lane: "ship" }));
      first.updateCard("queued", { queueTicket: 1 });
      first.updateCard("limit", { waiting: { kind: "limit", what: "landing", sessionId: null, started: true, since: "2026-12-23T10:00:00.000Z" } });
      // As the version before the column left it.
      first.db.exec("ALTER TABLE cards DROP COLUMN land_pressed");
      first.close();
      const updated = new HiveDb(path);
      expect(updated.listCards().filter((c) => c.landPressed).map((c) => c.id).sort()).toEqual(["limit", "queued"]);
      updated.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads a stored draft without a kind as an idea's, with no phases", () => {
    db.insertChat({ id: "chat", projectId: "p", title: "Hi", sessionId: "s" });
    db.db.prepare("UPDATE chats SET draft = ? WHERE id = 'chat'")
      .run(JSON.stringify({ status: "ready", title: "T", text: "X", reason: "" }));
    expect(db.getChat("chat")!.draft).toEqual({ status: "ready", kind: "idea", title: "T", text: "X", reason: "", phases: [] });
  });
});
