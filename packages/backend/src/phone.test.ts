// A paired phone's own notifications through /api/phone, the desktop's view of them, and the app's files over Meshnet
// (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The phone's row and routes; The app on the phone).
// Through the harness: a real Meshnet listener over TLS, and a fake push service.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NOTIFY_KINDS } from "@hive/shared";
import { startHarness, type Harness } from "./remote/harness";
import { fakeSubscription } from "./testing";

const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0 Mobile Safari/537.36";
const ALL_ON = {
  enabled: true, status: true, projects: {}, kinds: Object.fromEntries(NOTIFY_KINDS.map((k) => [k.id, true])),
};

describe("a paired phone's notifications", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness({ remoteOn: true });
  });
  afterEach(async () => {
    await h.close();
  });

  describe("GET /api/phone", () => {
    it("gives a paired phone the hive's public key, whether it's subscribed, its switches and no problem", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      const r = await h.phone("GET", "/api/phone", { cookie });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ publicKey: expect.stringMatching(/^[A-Za-z0-9_-]{87}$/), subscribed: false, notify: ALL_ON, problem: null });
      expect(Buffer.from(r.body.publicKey, "base64url")[0]).toBe(0x04);
    });

    it("answers 404 on loopback, for every route, paired phone or not", async () => {
      await h.pairPhone(ANDROID);
      for (const [method, path] of [
        ["GET", "/api/phone"], ["PATCH", "/api/phone"], ["PUT", "/api/phone/push"], ["DELETE", "/api/phone/push"],
        ["POST", "/api/phone/test"],
      ] as const) {
        const r = await h.local(method, path, { json: {} });
        expect(r.status, `${method} ${path}`).toBe(404);
        expect(r.body, `${method} ${path}`).toEqual({ error: "Only a paired phone has these." });
      }
    });

    it("gets 401 from the guard without a cookie, before any route runs", async () => {
      await h.pairPhone(ANDROID);
      const r = await h.phone("GET", "/api/phone");
      expect(r.status).toBe(401);
      expect(r.body).toMatchObject({ paired: false });
      expect((await h.phone("PUT", "/api/phone/push", { json: fakeSubscription().json })).status).toBe(401);
    });

    it("answers 404 to a phone signed out between its request and the route, as its row is gone", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      h.remote.signOutAll();
      // The guard reads the cookie first: a signed-out phone is a 401 there.
      expect((await h.phone("GET", "/api/phone", { cookie })).status).toBe(401);
    });
  });

  describe("PATCH /api/phone", () => {
    it.each([
      ["an unknown key", { colour: "blue" }],
      ["a non-object", [true]],
      ["notify that isn't an object", { notify: true }],
      ["a non-boolean switch", { notify: { enabled: "yes" } }],
      ["a non-boolean status", { notify: { status: 1 } }],
      ["an unknown kind", { notify: { kinds: { gossip: true } } }],
      ["a non-boolean kind", { notify: { kinds: { questions: "on" } } }],
      ["an unknown notify key", { notify: { sound: true } }],
      ["an unknown project id", { notify: { projects: { nope: false } } }],
      ["a non-boolean project", { notify: { projects: { p1: 0 } } }],
      ["projects that aren't an object", { notify: { projects: ["p1"] } }],
      ["a bad app", { app: "native" }],
      ["a bad permission", { permission: "prompt" }],
    ])("refuses %s with 400 and changes nothing", async (_what, body) => {
      const { cookie } = await h.pairPhone(ANDROID);
      const before = h.db.listPhones();
      const r = await h.phone("PATCH", "/api/phone", { cookie, json: body });
      expect(r.status).toBe(400);
      expect(r.body.error).toEqual(expect.any(String));
      expect(h.db.listPhones()).toEqual(before);
    });

    it("changes only the caller's row, and tells the pages only when something changed", async () => {
      const a = await h.pairPhone(ANDROID);
      const b = await h.pairPhone(ANDROID);
      const bBefore = (await h.phone("GET", "/api/phone", { cookie: b.cookie })).body;
      h.events.length = 0;
      const r = await h.phone("PATCH", "/api/phone", {
        cookie: a.cookie,
        json: { notify: { enabled: false, kinds: { stuck: false }, projects: { p1: false }, status: false }, app: "installed", permission: "granted" },
      });
      expect(r.status).toBe(200);
      expect(r.body.notify).toEqual({
        ...ALL_ON, enabled: false, status: false, projects: { p1: false }, kinds: { ...ALL_ON.kinds, stuck: false },
      });
      expect(h.events.filter((e) => e.type === "remote.updated")).toHaveLength(1);
      expect((await h.phone("GET", "/api/phone", { cookie: b.cookie })).body).toEqual(bBefore);
      const phones = h.remote.info().phones;
      expect(phones[0]).toMatchObject({ app: "installed" });
      expect(phones[1]).toMatchObject({ app: null });

      h.events.length = 0;
      const again = await h.phone("PATCH", "/api/phone", {
        cookie: a.cookie, json: { notify: { enabled: false }, app: "installed", permission: "granted" },
      });
      expect(again.status).toBe(200);
      expect(h.events.filter((e) => e.type === "remote.updated")).toEqual([]);
      expect((await h.phone("PATCH", "/api/phone", { cookie: a.cookie, json: {} })).status).toBe(200);
      expect(h.events.filter((e) => e.type === "remote.updated")).toEqual([]);
    });
  });

  describe("PATCH /api/phone app: shortcut (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md)", () => {
    it("stores a Chrome shortcut, and GET /api/remote lists it", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      const r = await h.phone("PATCH", "/api/phone", { cookie, json: { app: "shortcut", permission: "default" } });
      expect(r.status).toBe(200);
      expect(h.db.listPhones()[0]!.app).toBe("shortcut");
      expect((await h.local("GET", "/api/remote")).body.phones[0]).toMatchObject({ app: "shortcut" });
    });

    it("refuses an unknown app with 400 \"app must be installed, shortcut or browser.\"", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      const r = await h.phone("PATCH", "/api/phone", { cookie, json: { app: "other" } });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: "app must be installed, shortcut or browser." });
      expect(h.db.listPhones()[0]!.app).toBeUndefined();
    });
  });

  describe("PUT and DELETE /api/phone/push", () => {
    it.each([
      "http://fcm.googleapis.com/fcm/send/x",
      "https://127.0.0.1:4317/api/cards",
      "https://100.74.12.9:4317/api/remote",
      "https://fcm.googleapis.com.evil.com/x",
      "https://user@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://notify.windows.com/x",
    ])("refuses %s with 400 \"That push service isn't one the hive sends to.\"", async (endpoint) => {
      const { cookie } = await h.pairPhone(ANDROID);
      const sub = fakeSubscription();
      const r = await h.phone("PUT", "/api/phone/push", { cookie, json: { ...sub.json, endpoint } });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: "That push service isn't one the hive sends to." });
      expect(h.db.listPhones()[0]!.push).toBeUndefined();
    });

    it("refuses a bad p256dh or auth, and a body that isn't a subscription, with 400", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      const sub = fakeSubscription();
      for (const json of [
        { ...sub.json, keys: { ...sub.json.keys, p256dh: "BAAA" } },
        { ...sub.json, keys: { ...sub.json.keys, auth: Buffer.alloc(15).toString("base64url") } },
        { ...sub.json, keys: { ...sub.json.keys, auth: 42 } },
        { endpoint: sub.endpoint },
        [sub.json],
      ]) {
        const r = await h.phone("PUT", "/api/phone/push", { cookie, json });
        expect(r.status, JSON.stringify(json)).toBe(400);
      }
      expect(h.db.listPhones()[0]!.push).toBeUndefined();
    });

    it("stores the subscription, and DELETE drops it; the desktop sees on, off, blocked and not asked", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      expect(h.remote.info().phones[0]).toMatchObject({ app: null, notifications: "not-asked" });
      const sub = fakeSubscription();
      const r = await h.phone("PUT", "/api/phone/push", { cookie, json: sub.json });
      expect(r.status).toBe(200);
      expect(r.body.subscribed).toBe(true);
      expect(h.db.listPhones()[0]!.push).toEqual({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth });
      expect(h.remote.info().phones[0]).toMatchObject({ notifications: "on" });

      await h.phone("PATCH", "/api/phone", { cookie, json: { notify: { enabled: false }, app: "browser" } });
      expect(h.remote.info().phones[0]).toMatchObject({ app: "browser", notifications: "off" });
      await h.phone("PATCH", "/api/phone", { cookie, json: { permission: "denied" } });
      expect(h.remote.info().phones[0]).toMatchObject({ notifications: "blocked" });
      await h.phone("PATCH", "/api/phone", { cookie, json: { permission: "granted", app: "installed" } });
      expect(h.remote.info().phones[0]).toMatchObject({ app: "installed", notifications: "off" });

      const dropped = await h.phone("DELETE", "/api/phone/push", { cookie });
      expect(dropped.status).toBe(200);
      expect(dropped.body.subscribed).toBe(false);
      expect(h.remote.info().phones[0]).toMatchObject({ notifications: "not-asked" });
      expect((await h.local("GET", "/api/remote")).body.phones[0]).toMatchObject({ app: "installed", notifications: "not-asked" });
    });

    it("never lets one phone read or change another phone's row, through any route", async () => {
      const a = await h.pairPhone(ANDROID);
      const b = await h.pairSubscribedPhone(ANDROID);
      const bRow = () => h.db.listPhones().find((p) => p.push)!;
      const before = bRow();
      const subA = fakeSubscription();
      await h.phone("PUT", "/api/phone/push", { cookie: a.cookie, json: subA.json });
      await h.phone("PATCH", "/api/phone", { cookie: a.cookie, json: { notify: { enabled: false }, app: "browser" } });
      await h.phone("DELETE", "/api/phone/push", { cookie: a.cookie });
      await h.phone("POST", "/api/phone/test", { cookie: a.cookie });
      // An id in the path, the query or the body names nothing: the cookie decides.
      for (const path of [`/api/phone?id=${before.id}`, `/api/phone/${before.id}`]) {
        await h.phone("PATCH", path, { cookie: a.cookie, json: { notify: { enabled: false } } });
      }
      await h.phone("PATCH", "/api/phone", { cookie: a.cookie, json: { id: before.id, notify: { enabled: false } } });
      expect(bRow()).toEqual(before);
      expect(h.pushService.opened(b.sub)).toEqual([]);
      const read = await h.phone("GET", "/api/phone", { cookie: a.cookie });
      expect(read.body.subscribed).toBe(false);
    });
  });

  describe("POST /api/phone/test", () => {
    it("pushes the saved texts filled with the first example, opening Settings, which the phone decrypts", async () => {
      const { cookie, sub } = await h.pairSubscribedPhone();
      await h.local("PATCH", "/api/settings", { json: { notifications: { texts: { title: "[{project}]", subtitle: "{card}", message: "{kind}: {what}" } } } });
      const r = await h.phone("POST", "/api/phone/test", { cookie });
      expect(r.body).toEqual({ ok: true });
      const [sent] = h.pushService.opened(sub);
      expect(sent!.payload).toEqual({
        type: "wait", title: "[flux]", body: "Adjustable printer font size\nQuestions: Round the font size up or down?",
        path: "/settings", tag: "hive-test",
      });
      expect(sent!.request.headers).toMatchObject({ Urgency: "high", TTL: "86400", "Content-Encoding": "aes128gcm" });
    });

    it("says why it didn't send: no subscription, a refused push, or a subscription that's gone", async () => {
      const plain = await h.pairPhone(ANDROID);
      expect((await h.phone("POST", "/api/phone/test", { cookie: plain.cookie })).body).toEqual({
        ok: false, message: "This phone hasn't turned notifications on.",
      });

      const { cookie } = await h.pairSubscribedPhone();
      h.pushService.answer = () => 403;
      h.events.length = 0;
      expect((await h.phone("POST", "/api/phone/test", { cookie })).body).toEqual({
        ok: false, message: "Google's push service refused the last notification (403).",
      });
      // The refusal is the phone's problem until a push goes through.
      expect((await h.phone("GET", "/api/phone", { cookie })).body.problem).toBe(
        "Google's push service refused the last notification (403).",
      );
      expect(h.events.filter((e) => e.type === "remote.updated")).toHaveLength(1);
      h.pushService.answer = () => 201;
      expect((await h.phone("POST", "/api/phone/test", { cookie })).body).toEqual({ ok: true });
      expect((await h.phone("GET", "/api/phone", { cookie })).body.problem).toBeNull();

      h.pushService.answer = () => 410;
      h.events.length = 0;
      expect((await h.phone("POST", "/api/phone/test", { cookie })).body).toEqual({
        ok: false, message: "The push service says this phone's subscription is gone. Turn notifications on again.",
      });
      expect((await h.phone("GET", "/api/phone", { cookie })).body.subscribed).toBe(false);
      expect(h.events.filter((e) => e.type === "remote.updated")).toHaveLength(1);
    });
  });

  describe("the app's files over Meshnet", () => {
    it("serves the manifest, the worker and the icons over https with no cookie", async () => {
      writeFileSync(join(h.pageDir, "manifest.webmanifest"), JSON.stringify({ name: "Claude Hive" }));
      writeFileSync(join(h.pageDir, "sw.js"), "self.addEventListener('push', () => {});");
      for (const icon of ["hive-icon-192.png", "hive-icon-512.png", "hive-icon-maskable-512.png", "hive-badge-96.png"]) {
        writeFileSync(join(h.pageDir, icon), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      }
      const manifest = await h.phone("GET", "/manifest.webmanifest");
      expect(manifest.status).toBe(200);
      expect(manifest.headers["content-type"]).toMatch(/^application\/manifest\+json/);
      const worker = await h.phone("GET", "/sw.js");
      expect(worker.status).toBe(200);
      expect(worker.headers["content-type"]).toMatch(/javascript/);
      for (const icon of ["hive-icon-192.png", "hive-icon-512.png", "hive-icon-maskable-512.png", "hive-badge-96.png"]) {
        const r = await h.phone("GET", `/${icon}`);
        expect(r.status, icon).toBe(200);
        expect(r.headers["content-type"], icon).toMatch(/^image\/png/);
      }
      // The API still needs the cookie.
      expect((await h.phone("GET", "/api/phone")).status).toBe(401);
    });
  });

  describe("a problem with the key file", () => {
    it("is every phone's problem, and nothing is sent", async () => {
      await h.close();
      h = await startHarness({ remoteOn: true, pushKeys: { keys: null, problem: "Couldn't read the hive's push key from x: busy." } });
      const { cookie } = await h.pairPhone(ANDROID);
      const sub = fakeSubscription();
      expect((await h.phone("PUT", "/api/phone/push", { cookie, json: sub.json })).status).toBe(200);
      expect((await h.phone("GET", "/api/phone", { cookie })).body).toMatchObject({
        publicKey: "", subscribed: true, problem: "Couldn't read the hive's push key from x: busy.",
      });
      expect((await h.phone("POST", "/api/phone/test", { cookie })).body).toEqual({
        ok: false, message: "Couldn't read the hive's push key from x: busy.",
      });
      expect(h.pushService.requests).toEqual([]);
    });
  });
});
