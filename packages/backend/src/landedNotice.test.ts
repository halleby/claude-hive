// One notification each time a card lands (docs/changelog/2026-12-25-landed-on-main-notification.md): what the database
// calls a landing, and what the notifier sends for it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NOTIFY_EXAMPLES, NOTIFY_KINDS } from "@hive/shared";
import { HiveDb, type CardRow } from "./db";
import { EventHub } from "./events";
import { Notifier, type LandedNotice } from "./notifications";
import { Presence } from "./notifications/presence";
import { ProjectChats } from "./chats";
import { FakeRunner, FakeSender, FakeSounds, waitFor } from "./testing";

const landing = { commit: "abc1234def", subject: "s", base: "origin/main", remote: true, checkout: "updated" };
const LONG_AGO = "2000-01-01T00:00:00.000Z";

describe("landedSince", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  function inShip(id: string) {
    const over: Partial<CardRow> = {};
    db.insertCard({
      id, projectId: "p", title: `Card ${id}`, ideaTitle: id, ideaText: "An idea.", lane: "ideas", state: "needs-you",
      branch: null, worktreePath: null, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
      reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null, appStopped: false,
      landing: null, landed: null, shipAfterCheck: false, ...over,
    });
    db.updateCard(id, { lane: "ship" });
  }
  const land = (id: string) => {
    db.updateCard(id, { lane: "done", landed: landing });
    db.addEvent(id, "landed", landing, `e-${id}`);
  };
  const ids = (since = LONG_AGO) => db.landedSince(since).map((c) => c.cardId);

  it("lists a card that landed, with its title and commit, and none before the cutoff", () => {
    inShip("a");
    expect(ids()).toEqual([]);
    land("a");
    expect(db.landedSince(LONG_AGO)).toEqual([
      { cardId: "a", projectId: "p", title: "Card a", at: expect.any(String), commit: "abc1234def" },
    ]);
    expect(ids("2999-01-01T00:00:00.000Z")).toEqual([]);
  });

  it("leaves out a card that landed with a step owed, since Home told you of it", async () => {
    inShip("a");
    db.updateCard("a", { landed: landing });
    db.addEvent("a", "landed", landing, "e-a");
    expect(ids()).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    db.updateCard("a", { lane: "done" });
    expect(ids()).toEqual([]);
  });

  it("leaves out a Done card with no commit on main, as a Dropped one", () => {
    inShip("a");
    db.updateCard("a", { lane: "done" });
    expect(ids()).toEqual([]);
  });
});

describe("the landed notification", () => {
  let db: HiveDb;
  let notifier: Notifier;
  let landed: LandedNotice[];
  let hub: EventHub;
  let sender: FakeSender;
  const tick = () => hub.emit({ type: "turn.ended", cardId: "a" });
  const quiet = () => new Promise((resolve) => setTimeout(resolve, 80));
  const notice = (id: string): LandedNotice => ({
    key: `landed:${id}@now`, cardId: id, projectId: "p", project: "repo", card: "Printer font size", what: "Landed on main as abc1234.",
  });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    hub = new EventHub();
    landed = [notice("old")];
    sender = new FakeSender();
    const chats = new ProjectChats({
      db, hub, runner: new FakeRunner(), role: (name) => ({ name, model: "opus", kind: "work", instructions: "" }), log: () => {},
    });
    notifier = new Notifier({
      hive: { forYou: () => ({ items: [] }) } as never, chats, db, hub, sender, sounds: new FakeSounds(),
      presence: new Presence(), ports: [4317], hivePort: 4317, settleMs: 10, log: () => {}, landed: { notices: () => landed },
    });
  });
  afterEach(() => {
    notifier.close();
    db.close();
  });

  it("sends one per landing, and none for what had landed before the hive started", async () => {
    landed = [notice("old"), notice("a")];
    tick();
    await waitFor(() => sender.sent.length === 1);
    expect(sender.sent[0]).toMatchObject({
      title: "repo", subtitle: "Printer font size", message: "Landed on main as abc1234.",
      open: "http://127.0.0.1:4317/cards/a", group: "hive-a",
    });
    tick();
    await quiet();
    expect(sender.sent).toHaveLength(1);
  });

  it("sends no second one when the card comes back from the bin", async () => {
    landed = [notice("a")];
    tick();
    await waitFor(() => sender.sent.length === 1);
    landed = [];
    tick();
    await quiet();
    landed = [notice("a")];
    tick();
    await quiet();
    expect(sender.sent).toHaveLength(1);
  });

  it("has a switch of its own, last in Settings, and an example", async () => {
    expect(NOTIFY_KINDS.at(-1)).toMatchObject({ id: "landed", label: "Landed on main" });
    expect(NOTIFY_EXAMPLES.some((e) => e.values.kind === "Landed on main")).toBe(true);
    await notifier.patchSettings({ kinds: { landed: false } });
    landed = [notice("a")];
    tick();
    await quiet();
    expect(sender.sent).toEqual([]);
  });
});
