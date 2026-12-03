// The phones paired over Meshnet (docs/specs/2026-12-01-mobile-view-over-meshnet.md, A paired phone carries a cookie).
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

// A phone's push subscription, switches and reports (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md,
// The phone's row and routes).
describe("a phone's notifications on its row", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hive-phones-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("gains push, notify, app, permission and push_error on an older database, each read as not set", () => {
    const path = join(dir, "hive.db");
    const old = new Database(path);
    old.exec(`CREATE TABLE phones (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, secret_hash TEXT NOT NULL, mockup_key TEXT NOT NULL UNIQUE,
      paired_at TEXT NOT NULL, last_seen_at TEXT NOT NULL
    )`);
    old.prepare("INSERT INTO phones VALUES (?, ?, ?, ?, ?, ?)")
      .run("a", "Android · Chrome", "hash-a", "key-a", "2026-12-01T10:00:00.000Z", "2026-12-01T10:00:00.000Z");
    old.close();

    const db = new HiveDb(path);
    const columns = (db.db.prepare("PRAGMA table_info(phones)").all() as { name: string }[]).map((c) => c.name);
    expect(columns).toEqual(expect.arrayContaining(["push", "notify", "app", "permission", "push_error"]));
    const row = db.phone("a")!;
    expect(row.push).toBeUndefined();
    expect(row.notify).toBeUndefined();
    expect(row.app).toBeUndefined();
    expect(row.permission).toBeUndefined();
    expect(row.pushError).toBeUndefined();
    db.close();
  });

  it("sets each field on one phone only, and deleting the rows deletes the subscriptions", () => {
    const db = new HiveDb(":memory:");
    db.insertPhone(phone("a"));
    db.insertPhone(phone("b", { mockupKey: "key-b" }));
    const push = { endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: "BKey", auth: "auth" };
    expect(db.setPhonePush("a", push)).toBe(true);
    expect(db.setPhoneNotify("a", { enabled: false, projects: { p1: false } })).toBe(true);
    expect(db.setPhoneReport("a", { app: "installed" })).toBe(true);
    expect(db.setPhoneReport("a", { permission: "granted" })).toBe(true);
    expect(db.setPhonePushError("a", "Google's push service refused the last notification (403).")).toBe(true);
    expect(db.phone("a")).toEqual({
      ...phone("a"), push, notify: { enabled: false, projects: { p1: false } }, app: "installed", permission: "granted",
      pushError: "Google's push service refused the last notification (403).",
    });
    expect(db.phone("b")).toEqual(phone("b", { mockupKey: "key-b" }));
    expect(db.setPhonePush("nope", push)).toBe(false);
    expect(db.setPhoneReport("nope", { app: "browser" })).toBe(false);

    db.setPhonePushError("a", null);
    db.setPhonePush("a", null);
    expect(db.phone("a")?.pushError).toBeUndefined();
    expect(db.phone("a")?.push).toBeUndefined();

    db.setPhonePush("a", push);
    db.deletePhones();
    expect(db.db.prepare("SELECT COUNT(*) AS n FROM phones WHERE push IS NOT NULL").get()).toEqual({ n: 0 });
    db.close();
  });

  it("round-trips a Chrome shortcut as the phone's app (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md)", () => {
    const db = new HiveDb(":memory:");
    db.insertPhone(phone("a"));
    expect(db.setPhoneReport("a", { app: "shortcut" })).toBe(true);
    expect(db.phone("a")?.app).toBe("shortcut");
    expect(db.listPhones()[0]?.app).toBe("shortcut");
    expect(db.setPhoneReport("a", { app: "installed" })).toBe(true);
    expect(db.phone("a")?.app).toBe("installed");
    db.close();
  });
});
