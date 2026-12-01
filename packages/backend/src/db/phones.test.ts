// The phones paired over Meshnet (docs/specs/2026-12-01-mobile-view-over-meshnet.md, A paired phone carries a cookie).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb, type PhoneRow } from "./index";

const phone = (id: string, over: Partial<PhoneRow> = {}): PhoneRow => ({
  id, name: "iPhone · Safari", secretHash: `hash-${id}`, mockupKey: `key-${id}`,
  pairedAt: "2026-12-01T10:00:00.000Z", lastSeenAt: "2026-12-01T10:00:00.000Z", ...over,
});

describe("the phones table", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
  });
  afterEach(() => db.close());

  it("keeps a phone, finds it by id and by mockup key, and lists phones oldest first", () => {
    db.insertPhone(phone("b", { pairedAt: "2026-12-01T11:00:00.000Z" }));
    db.insertPhone(phone("a"));
    expect(db.phone("a")).toEqual(phone("a"));
    expect(db.phoneByMockupKey("key-b")?.id).toBe("b");
    expect(db.phone("nope")).toBeUndefined();
    expect(db.phoneByMockupKey("nope")).toBeUndefined();
    expect(db.listPhones().map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("refuses a mockup key that another phone has", () => {
    db.insertPhone(phone("a", { mockupKey: "same" }));
    expect(() => db.insertPhone(phone("b", { mockupKey: "same" }))).toThrow();
  });

  it("touches a phone's last seen time", () => {
    db.insertPhone(phone("a"));
    db.touchPhone("a", "2026-12-01T12:34:00.000Z");
    expect(db.phone("a")?.lastSeenAt).toBe("2026-12-01T12:34:00.000Z");
    expect(db.phone("a")?.pairedAt).toBe("2026-12-01T10:00:00.000Z");
  });

  it("signs out every phone at once", () => {
    db.insertPhone(phone("a"));
    db.insertPhone(phone("b"));
    db.deletePhones();
    expect(db.listPhones()).toEqual([]);
    expect(db.phoneByMockupKey("key-a")).toBeUndefined();
  });
});
