// Web Push on node:crypto (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Web Push in the hive).
import { createPublicKey, verify } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { decryptPush, FakePushService, fakeSubscription } from "../testing";
import {
  createPushKeys, encryptPush, filePushKeyStore, isAllowedEndpoint, loadPushKeys, MAX_PLAINTEXT, memoryPushKeyStore,
  payloadJson, PUSH_TIMEOUT_MS, vapidAuthorization, validPushKeys, WebPush,
} from "./webPush";

const b = (text: string) => Buffer.from(text, "base64url");

// RFC 8291, Appendix A: the worked example.
const RFC = {
  plaintext: "When I grow up, I want to be a watermelon",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_" +
    "yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

describe("aes128gcm (RFC 8291)", () => {
  it("gives the RFC's exact body for its keys, salt and plaintext, and the phone's side reads it back", () => {
    const body = encryptPush(Buffer.from(RFC.plaintext), { p256dh: RFC.uaPublic, auth: RFC.auth }, {
      privateKey: b(RFC.asPrivate), salt: b(RFC.salt),
    });
    expect(body.toString("base64url")).toBe(RFC.body);
    expect(decryptPush(body, b(RFC.uaPrivate), b(RFC.auth)).toString()).toBe(RFC.plaintext);
  });

  it("uses a fresh key and salt for every message, under the 86-byte header with record size 4096", () => {
    const sub = fakeSubscription();
    const one = encryptPush(Buffer.from("hello"), sub);
    const two = encryptPush(Buffer.from("hello"), sub);
    expect(one.subarray(0, 16)).not.toEqual(two.subarray(0, 16));
    expect(one.subarray(21, 86)).not.toEqual(two.subarray(21, 86));
    expect(one.readUInt32BE(16)).toBe(4096);
    expect(one.readUInt8(20)).toBe(65);
    expect(one.length).toBe(86 + 5 + 1 + 16);
    expect(sub.decrypt(one).toString()).toBe("hello");
  });

  it("checks a subscription's keys: a 65-byte point on the curve and a 16-byte secret", () => {
    const sub = fakeSubscription();
    expect(validPushKeys(sub.p256dh, sub.auth)).toBe(true);
    expect(validPushKeys(sub.p256dh, b(sub.auth).subarray(0, 15).toString("base64url"))).toBe(false);
    expect(validPushKeys(b(sub.p256dh).subarray(1).toString("base64url"), sub.auth)).toBe(false);
    const offCurve = Buffer.alloc(65, 1);
    offCurve[0] = 0x04;
    expect(validPushKeys(offCurve.toString("base64url"), sub.auth)).toBe(false);
    expect(validPushKeys("not base64!", sub.auth)).toBe(false);
    expect(validPushKeys(42, sub.auth)).toBe(false);
  });
});

describe("the payload", () => {
  it("stays as it is under 3 KB", () => {
    const payload = { type: "wait" as const, title: "flux", body: "Font\nIdle", path: "/cards/c1", tag: "hive-c1" };
    expect(JSON.parse(payloadJson(payload))).toEqual(payload);
  });

  it("is cut to 3 KB by shortening its text, and stays JSON the worker can read", () => {
    const long = "\u0001".repeat(600) + "é".repeat(2000);
    const json = payloadJson({ type: "wait", title: long, body: long, path: "/cards/c1", tag: "hive-c1", status: long });
    expect(Buffer.byteLength(json)).toBeLessThanOrEqual(MAX_PLAINTEXT);
    const parsed = JSON.parse(json);
    expect(parsed).toMatchObject({ type: "wait", path: "/cards/c1", tag: "hive-c1" });
    expect(typeof parsed.title).toBe("string");
    expect(typeof parsed.body).toBe("string");
  });
});

describe("the VAPID token", () => {
  it("is ES256 in r||s form, verifies against the public key, and carries aud, exp and sub", () => {
    const keys = createPushKeys();
    const now = Date.parse("2026-12-02T10:00:00.000Z");
    const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", keys, now);
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();
    const [, h, c, sig, k] = match!;
    expect(k).toBe(keys.publicKey);
    expect(JSON.parse(b(h!).toString())).toEqual({ typ: "JWT", alg: "ES256" });
    expect(JSON.parse(b(c!).toString())).toEqual({
      aud: "https://fcm.googleapis.com", exp: Math.floor(now / 1000) + 12 * 3600, sub: "mailto:hive@invalid",
    });
    expect(b(sig!).length).toBe(64);
    const point = b(keys.publicKey);
    expect(point.length).toBe(65);
    expect(point[0]).toBe(0x04);
    const publicKey = createPublicKey({
      key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") },
      format: "jwk",
    });
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, b(sig!))).toBe(true);
  });
});

describe("the push services the hive sends to", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://FCM.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com./fcm/send/abc",
    "https://fcm.googleapis.com:443/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/abc",
    "https://x.notify.windows.com/w/?token=abc",
    "https://db5p.wns.notify.windows.com/w/?token=abc",
  ])("accepts %s", (endpoint) => {
    expect(isAllowedEndpoint(endpoint)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
    "https://fcm.googleapis.com:80/fcm/send/abc",
    "https://user@fcm.googleapis.com/fcm/send/abc",
    "https://user:pass@fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com.evil.com/fcm/send/abc",
    "https://fcm.googleapis.com.evil/fcm/send/abc",
    "https://evilfcm.googleapis.com/x",
    "https://notify.windows.com/w",
    "https://.notify.windows.com/w",
    "https://evilnotify.windows.com/w",
    "https://notify.windows.com.evil.com/w",
    "https://fcm.googleapis.com../x",
    "https://127.0.0.1/x",
    "https://100.74.12.9/x",
    "https://[::1]/x",
    "https://0x7f.1/x",
    "https://2130706433/x",
    "https://localhost/x",
    "https://fcm.googleapis.com。evil.com/x",
    "https://fcm․googleapis․com/x",
    "https://evil.com#@fcm.googleapis.com/x",
    "https://evil.com\\@fcm.googleapis.com/x",
    "file:///etc/passwd",
    "data:text/plain,hi",
    "fcm.googleapis.com/fcm/send/abc",
    "",
    `https://fcm.googleapis.com/${"a".repeat(3000)}`,
  ])("refuses %s", (endpoint) => {
    expect(isAllowedEndpoint(endpoint)).toBe(false);
  });

  it("refuses what isn't a string", () => {
    expect(isAllowedEndpoint(null)).toBe(false);
    expect(isAllowedEndpoint({ href: "https://fcm.googleapis.com/x" })).toBe(false);
  });
});

describe("the key file", () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("is made when missing, with mode 0600, and read back the same on the next start", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-push-"));
    const path = join(dir, "remote-push.json");
    const first = loadPushKeys(filePushKeyStore(path));
    expect(first.problem).toBeNull();
    if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600);
    const again = loadPushKeys(filePushKeyStore(path));
    expect(again.keys).toEqual(first.keys);
  });

  it("is never replaced when it can't be parsed: the problem comes back instead", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-push-"));
    const path = join(dir, "remote-push.json");
    writeFileSync(path, "{ not json");
    const logs: string[] = [];
    const state = loadPushKeys(filePushKeyStore(path), (line) => logs.push(line));
    expect(state.keys).toBeNull();
    expect(state.problem).toMatch(/^Couldn't read the hive's push key from .*remote-push\.json: .*It's kept as it is;/);
    expect(readFileSync(path, "utf8")).toBe("{ not json");
    expect(logs).toHaveLength(1);
  });

  it("is never replaced when it holds JSON that isn't a usable key pair", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-push-"));
    const path = join(dir, "remote-push.json");
    const mismatched = { ...createPushKeys(), privateKey: createPushKeys().privateKey };
    writeFileSync(path, JSON.stringify(mismatched));
    const state = loadPushKeys(filePushKeyStore(path));
    expect(state.keys).toBeNull();
    expect(state.problem).toMatch(/isn't a key pair the hive can use/);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(mismatched);
  });

  it("is never replaced when it can't be read, rather than taken for a missing one", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-push-"));
    // A folder where the file should be: reading it fails with EISDIR, as a busy or locked file fails with its own code.
    const path = join(dir, "remote-push.json");
    mkdirSync(path);
    const state = loadPushKeys(filePushKeyStore(path));
    expect(state.problem).toMatch(/^Couldn't read the hive's push key from/);
    expect(statSync(path).isDirectory()).toBe(true);
  });

  it("reads a memory store's pair, and makes one for an empty store", () => {
    const keys = createPushKeys();
    expect(loadPushKeys(memoryPushKeyStore(keys)).keys).toEqual(keys);
    const store = memoryPushKeyStore();
    const made = loadPushKeys(store);
    expect(store.load()).toEqual(made.keys);
  });
});

describe("the send", () => {
  const keys = createPushKeys();
  const wait = { type: "wait" as const, title: "flux", body: "Font", path: "/cards/c1", tag: "hive-c1" };

  it("posts the sealed payload with TTL, aes128gcm, Urgency high and the token, refusing redirects", async () => {
    const service = new FakePushService();
    const sub = fakeSubscription();
    const push = new WebPush({ keys, fetch: service.fetch, now: () => Date.parse("2026-12-02T10:00:00.000Z") });
    expect(await push.send(sub, wait, { urgency: "high" })).toEqual({ ok: true });
    const [request] = service.requests;
    expect(request!.url).toBe(sub.endpoint);
    expect(request!.redirect).toBe("error");
    expect(request!.signal).toBeInstanceOf(AbortSignal);
    expect(request!.headers).toEqual({
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      TTL: "86400",
      Urgency: "high",
      Authorization: expect.stringMatching(new RegExp(`^vapid t=[^,]+, k=${keys.publicKey}$`)),
    });
    expect(service.opened(sub)[0]!.payload).toEqual(wait);
    expect(PUSH_TIMEOUT_MS).toBe(10_000);
  });

  it("sends the status with Urgency normal and Topic hive-status", async () => {
    const service = new FakePushService();
    const sub = fakeSubscription();
    await new WebPush({ keys, fetch: service.fetch }).send(sub, { type: "status", status: "Idle" }, {
      urgency: "normal", topic: "hive-status",
    });
    expect(service.requests[0]!.headers).toMatchObject({ Urgency: "normal", Topic: "hive-status" });
    expect(service.opened(sub)[0]!.payload).toEqual({ type: "status", status: "Idle" });
  });

  it("reads 404 and 410 as gone, and anything else as refused, in the service's own name", async () => {
    const service = new FakePushService();
    const push = new WebPush({ keys, fetch: service.fetch });
    service.answer = () => 410;
    expect(await push.send(fakeSubscription(), wait, { urgency: "high" })).toEqual({ gone: true });
    service.answer = () => 404;
    expect(await push.send(fakeSubscription(), wait, { urgency: "high" })).toEqual({ gone: true });
    service.answer = () => 403;
    expect(await push.send(fakeSubscription(), wait, { urgency: "high" })).toEqual({
      error: "Google's push service refused the last notification (403).",
    });
    expect(await push.send(fakeSubscription("https://updates.push.services.mozilla.com/wpush/v2/x"), wait, {
      urgency: "high",
    })).toEqual({ error: "Mozilla's push service refused the last notification (403)." });
  });

  it("gives up when the service doesn't answer in time", async () => {
    const service = new FakePushService();
    service.answer = () => "hang";
    const push = new WebPush({ keys, fetch: service.fetch, timeoutMs: 30 });
    expect(await push.send(fakeSubscription(), wait, { urgency: "high" })).toEqual({
      error: "Google's push service didn't answer within 10 s.",
    });
  });

  it("reads a failed connection, a redirect included, as unreachable", async () => {
    const push = new WebPush({ keys, fetch: async () => { throw new TypeError("fetch failed"); } });
    expect(await push.send(fakeSubscription(), wait, { urgency: "high" })).toEqual({
      error: "Couldn't reach Google's push service.",
    });
  });

  it("checks the allowlist and the keys again before every send, and posts nothing otherwise", async () => {
    const service = new FakePushService();
    const push = new WebPush({ keys, fetch: service.fetch });
    const sub = fakeSubscription();
    expect(await push.send({ ...sub, endpoint: "https://127.0.0.1:4317/api/cards" }, wait, { urgency: "high" })).toEqual({
      error: "That push service isn't one the hive sends to.",
    });
    expect(await push.send({ ...sub, auth: "AAAA" }, wait, { urgency: "high" })).toEqual({
      error: "The phone's push keys aren't ones the hive can use.",
    });
    expect(service.requests).toEqual([]);
  });
});
