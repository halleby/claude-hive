// The subscription store (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription).
import type { UsageAccount, UsageWindow } from "@hive/shared";
import { describe, expect, it } from "vitest";
import { HiveDb } from "../db";
import { SUBSCRIPTIONS_SETTING, SubscriptionStore } from "./subscriptions";

const window = (percent: number, resetsAt: string | null = "2026-12-06T15:50:00.000Z"): UsageWindow => ({
  kind: "session",
  label: "Current session",
  percent,
  resetsAt,
  severity: "normal",
});
const corvus: UsageAccount = { id: "aaaaaaaaaaaaaaaa", name: "FOSS (Corvus)", plan: "Team plan" };
const acme: UsageAccount = { id: "bbbbbbbbbbbbbbbb", name: "Acme", plan: "Max plan" };

describe("SubscriptionStore", () => {
  it("keeps what it's given across a restart, keyed by id", () => {
    const db = new HiveDb(":memory:");
    new SubscriptionStore(db).put(corvus, [window(16)], "2026-12-06T13:05:00.000Z");
    // A second store over the same db is what a restart builds.
    expect(new SubscriptionStore(db).list()).toEqual([{ ...corvus, windows: [window(16)], readAt: "2026-12-06T13:05:00.000Z" }]);
    expect(new SubscriptionStore(db).get(corvus.id)?.readAt).toBe("2026-12-06T13:05:00.000Z");
    expect(new SubscriptionStore(db).get(acme.id)).toBeUndefined();
    expect(new SubscriptionStore(db).get("FOSS (Corvus)")).toBeUndefined();
  });

  it("refreshes the name, plan, windows and time on each put", () => {
    const db = new HiveDb(":memory:");
    const store = new SubscriptionStore(db);
    store.put(corvus, [window(16)], "2026-12-06T13:05:00.000Z");
    store.put({ ...corvus, name: "FOSS", plan: null }, [window(40, null)], "2026-12-06T14:00:00.000Z");
    const expected = { id: corvus.id, name: "FOSS", plan: null, windows: [window(40, null)], readAt: "2026-12-06T14:00:00.000Z" };
    expect(store.list()).toEqual([expected]);
    expect(new SubscriptionStore(db).list()).toEqual([expected]);
  });

  it("forgets a subscription once, and says so", () => {
    const db = new HiveDb(":memory:");
    const store = new SubscriptionStore(db);
    store.put(corvus, [window(16)], "2026-12-06T13:05:00.000Z");
    expect(store.forget(corvus.id)).toBe(true);
    expect(store.forget(corvus.id)).toBe(false);
    expect(store.list()).toEqual([]);
    expect(new SubscriptionStore(db).list()).toEqual([]);
  });

  it("lists subscriptions by name", () => {
    const store = new SubscriptionStore(new HiveDb(":memory:"));
    store.put(corvus, [window(16)], "2026-12-06T13:05:00.000Z");
    store.put({ ...acme, id: "cccccccccccccccc", name: "beta" }, [], "2026-12-06T13:00:00.000Z");
    store.put(acme, [window(2)], "2026-12-06T12:00:00.000Z");
    expect(store.list().map((s) => s.name)).toEqual(["Acme", "beta", "FOSS (Corvus)"]);
  });

  it("starts empty on a setting that isn't a record", () => {
    for (const value of ["text", 3, null, [corvus.id]]) {
      const db = new HiveDb(":memory:");
      db.setSetting(SUBSCRIPTIONS_SETTING, value);
      expect(new SubscriptionStore(db).list()).toEqual([]);
    }
  });

  it("keeps only the valid entries of a damaged setting", () => {
    const db = new HiveDb(":memory:");
    db.setSetting(SUBSCRIPTIONS_SETTING, {
      [acme.id]: { name: "Acme", plan: "Max plan", windows: [window(2)], readAt: "2026-12-06T12:00:00.000Z" },
      NoTime: { name: "x", plan: null, windows: [] },
      NoName: { plan: null, windows: [], readAt: "2026-12-06T12:00:00.000Z" },
      BadWindow: { name: "x", plan: null, windows: [{ kind: "session" }], readAt: "2026-12-06T12:00:00.000Z" },
      NotAnObject: 7,
      "  ": { name: "x", plan: null, windows: [], readAt: "2026-12-06T12:00:00.000Z" },
    });
    const store = new SubscriptionStore(db);
    expect(store.list()).toEqual([{ ...acme, windows: [window(2)], readAt: "2026-12-06T12:00:00.000Z" }]);
    // The next write keeps only what the store holds.
    store.put(corvus, [], "2026-12-06T13:05:00.000Z");
    expect(Object.keys(db.getSetting<Record<string, unknown>>(SUBSCRIPTIONS_SETTING) ?? {}).sort()).toEqual([corvus.id, acme.id].sort());
  });

  it("stores no email field", () => {
    const db = new HiveDb(":memory:");
    new SubscriptionStore(db).put(corvus, [window(1)], "2026-12-06T13:05:00.000Z");
    expect(JSON.stringify(db.getSetting(SUBSCRIPTIONS_SETTING))).not.toMatch(/@|email/i);
  });
});
