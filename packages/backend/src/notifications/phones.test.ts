// The phones' notifier on its own, on fake timers (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md,
// Delivering to phones; The status notification). The test plays the Notifier: it calls deliver and check, and its
// wake listener runs a check with what the test says is current.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent, PhoneNotifyPatch } from "@hive/shared";
import { HiveDb } from "../db";
import { EventHub } from "../events";
import { FakePushService, fakeSubscription, type FakeSubscription } from "../testing";
import { HOLD_MS, PhoneNotifier, SIGNED_OUT_STATUS, STATUS_GAP_MS, statusText, type PhoneWait } from "./phones";
import { createPushKeys, loadPushKeys, memoryPushKeyStore } from "./webPush";

const SETTLE = 3000;
const keys = loadPushKeys(memoryPushKeyStore(createPushKeys()));

const wait = (id: string, over: Partial<PhoneWait> = {}): PhoneWait => ({
  key: `card:${id}@2026-12-02T10:00:00.000Z`, kind: "your-turn", projectId: "p1",
  values: { project: "flux", card: `Card ${id}`, what: "Reply to the product owner, or say Good.", lane: "Refine", kind: "Your turn in a chat" },
  path: `/cards/${id}`, group: `hive-${id}`, ...over,
});

describe("statusText", () => {
  it.each([
    [0, 0, "Idle"], [2, 0, "2 working"], [1, 0, "1 working"], [0, 1, "1 needs you"], [0, 2, "2 need you"],
    [2, 1, "2 working · 1 needs you"], [1, 3, "1 working · 3 need you"],
  ])("reads %i working and %i needing you as %s", (working, needsYou, text) => {
    expect(statusText(working, needsYou)).toBe(text);
  });

  it("holds 5 minutes at most, and sends the status at most every 30 s", () => {
    expect(HOLD_MS).toBe(5 * 60_000);
    expect(STATUS_GAP_MS).toBe(30_000);
  });
});

describe("the phones' notifier", () => {
  let db: HiveDb;
  let hub: EventHub;
  let events: HiveEvent[];
  let service: FakePushService;
  let phones: PhoneNotifier;
  let current: { keys: Set<string>; quiet: boolean; status: string };

  const make = () => {
    const made = new PhoneNotifier({ db, hub, keys, fetch: service.fetch, settleMs: SETTLE, log: () => {} });
    made.onWake(() => made.check(current));
    return made;
  };
  const addPhone = (id: string, notify?: PhoneNotifyPatch): FakeSubscription => {
    db.insertPhone({
      id, name: "Android · Chrome", secretHash: `h-${id}`, mockupKey: `k-${id}`, pairedAt: "2026-12-02T09:00:00.000Z",
      lastSeenAt: "2026-12-02T09:00:00.000Z",
    });
    const sub = fakeSubscription();
    db.setPhonePush(id, { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth });
    if (notify) db.setPhoneNotify(id, notify);
    return sub;
  };
  const opened = (sub: FakeSubscription) => service.opened(sub).map((o) => o.payload);
  const statuses = (sub: FakeSubscription) => opened(sub).filter((p) => p.type === "status").map((p) => p.status);
  const waits = (sub: FakeSubscription) => opened(sub).filter((p) => p.type === "wait");
  const flush = async () => {
    await vi.advanceTimersByTimeAsync(0);
    await phones.idle();
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse("2026-12-02T10:00:00.000Z") });
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "flux", path: "/x/flux", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertProject({ id: "p2", name: "hive", path: "/x/hive", trustWarning: false, color: "teal", icon: "anchor", notify: true });
    hub = new EventHub();
    events = [];
    hub.subscribe((e) => events.push(e));
    service = new FakePushService();
    current = { keys: new Set(), quiet: false, status: "Idle" };
    phones = make();
  });
  afterEach(() => {
    phones.close();
    db.close();
    vi.useRealTimers();
  });

  describe("a wait", () => {
    it("goes to each phone whose switches allow it, in the desktop's words, with the status for the line", async () => {
      const on = addPhone("a");
      const noStatus = addPhone("b", { status: false });
      const kindOff = addPhone("c", { kinds: { "your-turn": false } });
      const projectOff = addPhone("d", { projects: { p1: false } });
      const off = addPhone("e", { enabled: false });
      current = { keys: new Set([wait("1").key]), quiet: false, status: "1 needs you" };
      phones.check(current);
      phones.deliver(wait("1"), { quiet: false });
      await flush();
      expect(waits(on)).toEqual([{
        type: "wait", title: "flux", body: "Card 1\nReply to the product owner, or say Good.", path: "/cards/1", tag: "hive-1",
        status: "1 needs you",
      }]);
      expect(service.opened(on)[0]!.request.headers).toMatchObject({ Urgency: "high" });
      expect(service.opened(on)[0]!.request.headers.Topic).toBeUndefined();
      // No status field for a phone with the line off, so the worker never brings it back.
      expect(waits(noStatus)).toEqual([{
        type: "wait", title: "flux", body: "Card 1\nReply to the product owner, or say Good.", path: "/cards/1", tag: "hive-1",
      }]);
      expect(opened(kindOff)).toEqual([]);
      // The stored projects switch is kept but not read: this phone gets the wait.
      expect(waits(projectOff)).toHaveLength(1);
      expect(opened(off)).toEqual([]);
      // The wait carried the status: no status-only push for it follows.
      await vi.advanceTimersByTimeAsync(SETTLE * 2);
      await phones.idle();
      expect(statuses(on)).toEqual([]);
    });

    it("uses the saved texts, leaving out an empty subtitle and message", async () => {
      const sub = addPhone("a", { status: false });
      db.setSetting("notifications", { texts: { title: "{lane}: {card}", subtitle: "", message: "" } });
      phones.deliver(wait("1"), { quiet: false });
      await flush();
      // An empty message reads the default line, as on the desktop.
      expect(waits(sub)[0]).toEqual({
        type: "wait", title: "Refine: Card 1", body: "Open the hive to see what it needs.", path: "/cards/1", tag: "hive-1",
      });
    });

    it("never goes to a phone without a subscription", async () => {
      addPhone("a");
      db.setPhonePush("a", null);
      phones.deliver(wait("1"), { quiet: false });
      await flush();
      expect(service.requests).toEqual([]);
    });
  });

  describe("held back by Stay quiet", () => {
    it("is kept while quiet holds, and goes at the next check once it doesn't", async () => {
      const sub = addPhone("a", { status: false });
      current = { keys: new Set([wait("1").key]), quiet: true, status: "Idle" };
      phones.deliver(wait("1"), { quiet: true });
      await flush();
      phones.check(current);
      await flush();
      expect(waits(sub)).toEqual([]);
      current = { ...current, quiet: false };
      phones.check(current);
      await flush();
      expect(waits(sub).map((w) => w.tag)).toEqual(["hive-1"]);
      phones.check(current);
      await flush();
      expect(waits(sub)).toHaveLength(1);
    });

    it("goes after 5 minutes held with the page still in front, by the timer alone", async () => {
      const sub = addPhone("a", { status: false });
      current = { keys: new Set([wait("1").key]), quiet: true, status: "Idle" };
      phones.deliver(wait("1"), { quiet: true });
      await vi.advanceTimersByTimeAsync(HOLD_MS - 1);
      await phones.idle();
      expect(waits(sub)).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      await phones.idle();
      expect(waits(sub).map((w) => w.tag)).toEqual(["hive-1"]);
    });

    it("is never sent once it has ended", async () => {
      const sub = addPhone("a", { status: false });
      current = { keys: new Set([wait("1").key]), quiet: true, status: "Idle" };
      phones.deliver(wait("1"), { quiet: true });
      current = { keys: new Set(), quiet: false, status: "Idle" };
      phones.check(current);
      await vi.advanceTimersByTimeAsync(HOLD_MS * 2);
      await phones.idle();
      expect(waits(sub)).toEqual([]);
    });

    it("reads the phone's switches again when it goes, and a phone signed out meanwhile gets nothing", async () => {
      const turnedOff = addPhone("a", { status: false });
      const gone = addPhone("b", { status: false });
      const stays = addPhone("c", { status: false });
      current = { keys: new Set([wait("1").key]), quiet: true, status: "Idle" };
      phones.deliver(wait("1"), { quiet: true });
      db.setPhoneNotify("a", { status: false, enabled: false });
      db.db.prepare("DELETE FROM phones WHERE id = 'b'").run();
      current = { ...current, quiet: false };
      phones.check(current);
      await flush();
      expect(waits(turnedOff)).toEqual([]);
      expect(waits(gone)).toEqual([]);
      expect(waits(stays)).toHaveLength(1);
    });
  });

  describe("the status line", () => {
    it("goes out once it has held for the settle delay, silent and under hive-status, and keeps going while quiet", async () => {
      const sub = addPhone("a");
      current = { keys: new Set(), quiet: true, status: "2 working" };
      phones.check(current);
      await flush();
      expect(statuses(sub)).toEqual([]);
      await vi.advanceTimersByTimeAsync(SETTLE);
      await phones.idle();
      expect(statuses(sub)).toEqual(["2 working"]);
      expect(service.opened(sub)[0]!.request.headers).toMatchObject({ Urgency: "normal", Topic: "hive-status" });
      // The same text isn't sent again.
      phones.check(current);
      await vi.advanceTimersByTimeAsync(STATUS_GAP_MS * 2);
      await phones.idle();
      expect(statuses(sub)).toEqual(["2 working"]);
    });

    it("goes at most once every 30 s, with the latest text at the end of the window", async () => {
      const sub = addPhone("a");
      current = { keys: new Set(), quiet: false, status: "Idle" };
      phones.check(current);
      await vi.advanceTimersByTimeAsync(SETTLE);
      await phones.idle();
      expect(statuses(sub)).toEqual(["Idle"]);
      const sentAt = Date.now();
      for (const text of ["1 working", "2 working", "2 working · 1 needs you"]) {
        await vi.advanceTimersByTimeAsync(SETTLE + 1000);
        current = { ...current, status: text };
        phones.check(current);
        await phones.idle();
      }
      expect(statuses(sub)).toEqual(["Idle"]);
      await vi.advanceTimersByTimeAsync(sentAt + STATUS_GAP_MS - Date.now() - 1);
      await phones.idle();
      expect(statuses(sub)).toEqual(["Idle"]);
      await vi.advanceTimersByTimeAsync(1);
      await phones.idle();
      expect(statuses(sub)).toEqual(["Idle", "2 working · 1 needs you"]);
    });

    it("never goes to a phone with the line off, or with its notifications off", async () => {
      const lineOff = addPhone("a", { status: false });
      const off = addPhone("b", { enabled: false });
      current = { keys: new Set(), quiet: false, status: "1 working" };
      phones.check(current);
      await vi.advanceTimersByTimeAsync(STATUS_GAP_MS * 2);
      await phones.idle();
      expect(opened(lineOff)).toEqual([]);
      expect(opened(off)).toEqual([]);
    });

    it("goes to each phone once after a restart", async () => {
      const sub = addPhone("a");
      current = { keys: new Set(), quiet: false, status: "Idle" };
      phones.check(current);
      await vi.advanceTimersByTimeAsync(SETTLE);
      await phones.idle();
      phones.close();
      phones = make();
      phones.check(current);
      await vi.advanceTimersByTimeAsync(SETTLE);
      await phones.idle();
      expect(statuses(sub)).toEqual(["Idle", "Idle"]);
    });
  });

  describe("signed out", () => {
    it("sends each phone with the line on one last status, then forgets what it held for them", async () => {
      const lineOn = addPhone("a", { kinds: { "your-turn": true } });
      const lineOff = addPhone("b", { status: false });
      current = { keys: new Set([wait("1").key]), quiet: true, status: "1 needs you" };
      phones.deliver(wait("1"), { quiet: true });
      phones.signedOut(db.listPhones());
      db.deletePhones();
      await flush();
      expect(service.opened(lineOn).map((o) => o.payload)).toEqual([{ type: "status", status: SIGNED_OUT_STATUS }]);
      expect(service.opened(lineOn)[0]!.request.headers).toMatchObject({ Topic: "hive-status", Urgency: "normal" });
      expect(opened(lineOff)).toEqual([]);
      current = { ...current, quiet: false, status: "2 working" };
      phones.check(current);
      await vi.advanceTimersByTimeAsync(HOLD_MS * 2);
      await phones.idle();
      expect(service.requests).toHaveLength(1);
    });
  });

  describe("what a push service answers", () => {
    it("gone clears the subscription and tells the pages; the next wait goes nowhere", async () => {
      const sub = addPhone("a", { status: false });
      service.answer = () => 410;
      phones.deliver(wait("1"), { quiet: false });
      await flush();
      expect(db.phone("a")!.push).toBeUndefined();
      expect(events).toContainEqual({ type: "remote.updated" });
      phones.deliver(wait("2"), { quiet: false });
      await flush();
      expect(service.opened(sub)).toHaveLength(1);
    });

    it("a refusal is kept as the phone's problem, isn't sent again, and the next push that goes through clears it", async () => {
      addPhone("a", { status: false });
      service.answer = () => 403;
      phones.deliver(wait("1"), { quiet: false });
      await flush();
      expect(db.phone("a")!.pushError).toBe("Google's push service refused the last notification (403).");
      expect(events.filter((e) => e.type === "remote.updated")).toHaveLength(1);
      current = { keys: new Set([wait("1").key]), quiet: false, status: "Idle" };
      phones.check(current);
      await flush();
      expect(service.requests).toHaveLength(1);
      service.answer = () => 201;
      phones.deliver(wait("2"), { quiet: false });
      await flush();
      expect(db.phone("a")!.pushError).toBeUndefined();
      expect(events.filter((e) => e.type === "remote.updated")).toHaveLength(2);
    });
  });

  it("sends nothing at all while the key file has a problem", async () => {
    phones.close();
    phones = new PhoneNotifier({ db, hub, keys: { keys: null, problem: "busy" }, fetch: service.fetch, log: () => {} });
    addPhone("a");
    phones.deliver(wait("1"), { quiet: false });
    phones.check({ keys: new Set(), quiet: false, status: "Idle" });
    phones.signedOut(db.listPhones());
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    expect(service.requests).toEqual([]);
  });
});
