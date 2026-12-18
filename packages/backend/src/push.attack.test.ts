// Attacks on phone notifications through Web Push (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md):
// what a paired phone, another paired phone, an unpaired Meshnet peer, the push service and a damaged key file or
// database can try against the endpoint allowlist, the send, the key file, sign-out, /api/phone and the guard's
// `phoneOf`. A test marked HOLE failed when the review wrote it: it showed something an attacker could do or learn, and
// its fix landed in the same build, so it now guards that fix. Every other test is a probe that passed, kept as a
// regression guard.
//
// Three set-ups. The harness (remote/harness.ts) runs a real 127.0.0.1 listener and a real Meshnet listener over TLS,
// with a fake push service in place of fetch. The "unit" tests drive a PhoneNotifier on fake timers, playing the
// Notifier as notifications/phones.test.ts does. And "on the wire" gives the send Node's own fetch against two servers
// on 127.0.0.1, to see what really leaves the hive and that a redirect is never followed. No test reaches a real push
// service, and none opens ~/.claude-hive.
import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { isIP, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent, PhoneNotifyPatch } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import { PhoneNotifier } from "./notifications";
import {
  HOLD_MS, NOT_A_PHONE, OFF_ALLOWLIST, SIGNED_OUT_STATUS, STATUS_GAP_MS, type PhoneWait,
} from "./notifications/phones";
import {
  createPushKeys, filePushKeyStore, isAllowedEndpoint, loadPushKeys, MAX_PLAINTEXT, memoryPushKeyStore, VAPID_SUBJECT,
  VAPID_TTL_S, validPushKeys, WebPush, type PushFetch,
} from "./notifications/webPush";
import { NOT_PAIRED, RemoteAccess } from "./remote/access";
import { MESHNET_IP, startHarness, type Harness, type Reply } from "./remote/harness";
import { FakePushService, fakeSubscription, waitFor, type FakeSubscription, type PushRequest } from "./testing";

const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0 Mobile Safari/537.36";
const GOOD = "fcm.googleapis.com";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A rejection nobody handles ends the hive: Node exits on one, and server.ts has no handler of its own. Every test
// below may add to this list, and the tests that throw things at the hive check that it stayed empty.
const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => void unhandled.push(reason);
beforeAll(() => void process.on("unhandledRejection", onUnhandled));
afterAll(() => void process.off("unhandledRejection", onUnhandled));

/** The parts of `Authorization: vapid t=<jwt>, k=<key>`, decoded; throws when it has any other shape. */
function readVapid(authorization: string) {
  const m = /^vapid t=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+), k=([A-Za-z0-9_-]+)$/.exec(authorization);
  if (!m) throw new Error(`not a VAPID header: ${authorization.slice(0, 40)}`);
  const json = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
  return { header: json(m[1]!), claims: json(m[2]!), signed: `${m[1]}.${m[2]}`, signature: Buffer.from(m[3]!, "base64url"), k: m[4]! };
}

/** A value written straight into a phone's row, past every setter and check: what an edited or damaged database holds. */
function writeColumn(db: HiveDb, id: string, column: "push" | "notify" | "app" | "permission", value: string | null): void {
  db.db.prepare(`UPDATE phones SET ${column} = ? WHERE id = ?`).run(value, id);
}

// ---------- The endpoint allowlist ----------

describe("attacks on the endpoint allowlist", () => {
  const EXACT = new Set([GOOD, "updates.push.services.mozilla.com", "web.push.apple.com"]);

  /** Where a POST to this endpoint would really go, read from the URL fetch is given, apart from the hive's own check. */
  function goesToAPushService(endpoint: string): boolean {
    const url = new URL(new URL(endpoint).href);
    const host = url.hostname.replace(/\.$/, "");
    // DNS splits a name at its dots and nowhere else, so the last labels say whose name it is.
    const labels = host.split(".");
    return url.protocol === "https:" && url.port === "" && url.username === "" && url.password === "" &&
      isIP(host) === 0 && !host.startsWith("[") && !/[\s/\\?#@:%]/.test(host) &&
      (EXACT.has(host) || (labels.length > 3 && labels.slice(-3).join(".") === "notify.windows.com"));
  }

  it.each([
    // The hive's own listeners and your network, as IP literals in every spelling.
    "https://127.0.0.1/x", "https://127.0.0.1:443/x", "https://127.1/x", "https://0x7f.0.0.1/x", "https://0x7f.1/x",
    "https://0177.0.0.1/x", "https://017700000001/x", "https://2130706433/x", "https://0x7f000001/x", "https://0/x",
    "https://0.0.0.0/x", "https://127.0.0.1./x", "https://100.74.12.9/x", "https://100.74.12.9:443/api/remote",
    "https://169.254.169.254/latest/meta-data", "https://192.168.1.1/x", "https://10.0.0.1/x",
    "https://[::1]/x", "https://[::]/x", "https://[::ffff:127.0.0.1]/x", "https://[::ffff:7f00:1]/x",
    "https://[0:0:0:0:0:ffff:127.0.0.1]/x", "https://[fe80::1]/x", "https://[fd00::1]/x", "https://[64:ff9b::7f00:1]/x",
    "https://localhost/x", "https://localhost./x", "https://LOCALHOST/x", "https://hive.local/x",
    // An IP or a private name dressed as a push service.
    "https://127.0.0.1#@fcm.googleapis.com/x", "https://127.0.0.1?@fcm.googleapis.com/x",
    "https://127.0.0.1/@fcm.googleapis.com/x", "https://127.0.0.1\\@fcm.googleapis.com/x",
    "https://fcm.googleapis.com@127.0.0.1/x", "https://fcm.googleapis.com:443@127.0.0.1/x",
    "https://fcm.googleapis.com%40127.0.0.1/x", "https://fcm.googleapis.com%2f@127.0.0.1/x",
    "https://fcm.googleapis.com\t@127.0.0.1/x", "https://fcm.googleapis.com\n@127.0.0.1/x",
    "https://fcm.googleapis.com@evil.example/x", "https://fcm.googleapis.com:pw@evil.example/x",
    "https://x.notify.windows.com@evil.example/x", "https://evil.example\\.notify.windows.com/x",
    "https://evil.example/.notify.windows.com", "https://evil.example?.notify.windows.com",
    "https://evil.example#.notify.windows.com", "https://evil.example%5c.notify.windows.com/x",
    // User and password, and every port but 443.
    "https://user@fcm.googleapis.com/x", "https://user:pw@fcm.googleapis.com/x", "https://:pw@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:80/x", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com:4317/x",
    "https://fcm.googleapis.com:0/x", "https://fcm.googleapis.com:65535/x", "https://fcm.googleapis.com:4430/x",
    "https://x.notify.windows.com:8080/x", "https://web.push.apple.com:444/x",
    // Anything but https.
    "http://fcm.googleapis.com/x", "HTTP://fcm.googleapis.com/x", "ws://fcm.googleapis.com/x", "wss://fcm.googleapis.com/x",
    "ftp://fcm.googleapis.com/x", "file://fcm.googleapis.com/x", "blob:https://fcm.googleapis.com/x",
    "javascript://fcm.googleapis.com/%0aalert(1)", "data:text/plain,https://fcm.googleapis.com/x",
    "//fcm.googleapis.com/x", "fcm.googleapis.com/x", "https://", "https:///x", "",
    // Lookalikes: more labels, fewer labels, other dots, other letters.
    "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com.evil/x", "https://evilfcm.googleapis.com/x",
    "https://googleapis.com/x", "https://www.googleapis.com/x", "https://a.fcm.googleapis.com/x",
    "https://fcm.googleapis.co/x", "https://fcm-googleapis.com/x", "https://fcm.googleapis.com../x",
    "https://notify.windows.com/x", "https://.notify.windows.com/x", "https://evilnotify.windows.com/x",
    "https://notify.windows.com.evil.example/x", "https://x.notify.windows.com.evil.example/x",
    "https://x.notify.windows.co/x", "https://windows.com/x", "https://push.apple.com/x", "https://apple.com/x",
    "https://mozilla.com/x", "https://push.services.mozilla.com/x",
    "https://fcm.googleapis.com%2eevil.example/x", "https://fcm.googleapis.com%00.evil.example/x",
    "https://fcm.googleapis.com%09/x", "https://fcm.googleapis.com%20/x", "https://fcm.googleapis.com /x",
    "https://fcm.googleapis.com\u3002evil.example/x", "https://fcm.googleapis.com\uFF0Eevil.example/x",
    "https://fcm.googleapis.com\uFF61evil.example/x", "https://fcm.googleapis.com\u2024evil.example/x",
    "https://fcm.googleapis.com\u200B.evil.example/x", "https://fcm.googleapis.com\u0000.evil.example/x",
    "https://fcm.googleapis.com\r\n.evil.example/x", "https://fcm.googleapis.com\t.evil.example/x",
    "https://f\u0441m.googleapis.com/x", "https://fcm.g\u043E\u043Egleapis.com/x", "https://fcm.googleapis.c\u043Em/x",
    "https://fcm.googleap\u0131s.com/x", "https://xn--fm-omc.googleapis.com/x", "https://fcm.googleapis.com\u0338/x",
    // Too long to keep.
    `https://fcm.googleapis.com/${"a".repeat(2048)}`, `https://${"a".repeat(2040)}.notify.windows.com/x`,
  ])("refuses %j", (endpoint) => {
    expect(isAllowedEndpoint(endpoint)).toBe(false);
  });

  it("takes an odd spelling only when the POST would still go to a push service's own host over https on 443", () => {
    // Every way to write a scheme, a host and what sits around it, crossed: whatever the check lets through is parsed
    // again here, as fetch will parse it, and must name a push service.
    const schemes = ["https://", "https:", "https:/", "https:\\\\", "https:/\\", "HTTPS://", "hTtPs://", "\thttps://", " https://", "ht\ttps://", "http://", "https://https://"];
    const others = ["evil.example", "127.0.0.1", "localhost", MESHNET_IP, "[::1]", "[::ffff:127.0.0.1]", "0x7f.1", "2130706433", "169.254.169.254"];
    const goods = [GOOD, "FCM.GoogleAPIs.com", "fcm.googleapis.com.", "\uFF46\uFF43\uFF4D.googleapis.com", "fcm%2egoogleapis%2ecom", "%66cm.googleapis.com", "fcm.goo\tgleapis.com", "fcm.google\u00ADapis.com", "x.notify.windows.com", "web.push.apple.com", "updates.push.services.mozilla.com"];
    const shapes: ((good: string, other: string) => string)[] = [
      (g) => `${g}/x`, (g) => `${g}:443/x`, (g) => `${g}:0443/x`, (g) => `${g}:/x`, (g) => `@${g}/x`, (g) => `:@${g}/x`,
      (g) => `${g}/x#https://evil.example`, (g) => `${g}/../../x`, (g) => `${g}/x\r\nHost: evil.example`, (g) => `${g}\\x`,
      (g, o) => `${o}#@${g}/x`, (g, o) => `${o}?@${g}/x`, (g, o) => `${o}/@${g}/x`, (g, o) => `${o}\\@${g}/x`, (g, o) => `${o}%23@${g}/x`,
      (g, o) => `${g}@${o}/x`, (g, o) => `${g}:443@${o}/x`, (g, o) => `${g}%40${o}/x`, (g, o) => `${g}.${o}/x`, (g, o) => `${o}.${g}/x`,
      (g, o) => `${g}\t@${o}/x`, (g, o) => `${g}\n.${o}/x`, (g, o) => `${g}%2e${o}/x`, (g, o) => `${g}\u3002${o}/x`, (g, o) => `${g};.${o}/x`,
      (g, o) => `${o}/${g}`, (g, o) => `${o}:443/${g}`, (g, o) => `${g}:${o}/x`, (g, o) => `${o}&${g}/x`, (g, o) => `${g},${o}/x`,
    ];
    let taken = 0;
    for (const scheme of schemes) {
      for (const good of goods) {
        for (const other of others) {
          for (const shape of shapes) {
            const endpoint = scheme + shape(good, other);
            if (!isAllowedEndpoint(endpoint)) continue;
            taken++;
            expect(goesToAPushService(endpoint), JSON.stringify(endpoint)).toBe(true);
          }
        }
      }
    }
    // The sweep did meet spellings the check takes: it isn't passing by refusing everything.
    expect(taken).toBeGreaterThan(100);
    // A host under Windows' suffix that is no real name is still only a name Microsoft's DNS answers for: an address
    // or another host in front of it, or a label with `&`, `,` or `;` in it, which a URL's host may hold.
    for (const endpoint of [
      "https://127.0.0.1.notify.windows.com/x", "https://localhost.notify.windows.com/x", "https://fcm.googleapis.com.notify.windows.com/x",
      "https://evil.example&x.notify.windows.com/x", "https://evil.example,x.notify.windows.com/x", "https://evil.example;.x.notify.windows.com/x",
    ]) {
      expect(isAllowedEndpoint(endpoint)).toBe(true);
      expect(new URL(endpoint).hostname.endsWith(".notify.windows.com")).toBe(true);
    }
  });

  it("refuses everything that isn't a string, whatever it would read as", () => {
    const href = `https://${GOOD}/x`;
    for (const value of [null, undefined, 0, true, [href], { href }, { toString: () => href }, new URL(href), new String(href), Symbol.iterator]) {
      expect(isAllowedEndpoint(value)).toBe(false);
    }
  });
});

// ---------- On the wire ----------

describe("attacks on the send, on the wire", () => {
  const keys = createPushKeys();
  let pushServer: Server;
  let internal: Server;
  let pushPort = 0;
  let internalPort = 0;
  /** What reached the stand-in push service, and what reached the stand-in for something on your own network. */
  let received: { method: string; url: string; headers: IncomingHttpHeaders; body: Buffer }[];
  let internalHits: string[];
  let answer: { status: number; location?: string };

  const listen = (server: Server) =>
    new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));

  /** Node's own fetch with the hive's own init, pointed at the stand-in: the URL's host is all that's swapped. */
  const viaLoopback: PushFetch = (url, init) =>
    globalThis.fetch(`http://127.0.0.1:${pushPort}${new URL(url).pathname}`, init as never) as unknown as ReturnType<PushFetch>;

  beforeEach(async () => {
    received = [];
    internalHits = [];
    answer = { status: 201 };
    pushServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        received.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) });
        res.writeHead(answer.status, answer.location ? { Location: answer.location } : {});
        res.end();
      });
    });
    internal = createServer((req, res) => {
      internalHits.push(`${req.method} ${req.url}`);
      res.end("secret");
    });
    pushPort = await listen(pushServer);
    internalPort = await listen(internal);
  });
  afterEach(async () => {
    for (const server of [pushServer, internal]) {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it.each([301, 302, 303, 307, 308])("never follows a %i from the push service to an address on your own network", async (status) => {
    answer = { status, location: `http://127.0.0.1:${internalPort}/api/cards` };
    const sub = fakeSubscription(`https://${GOOD}/fcm/send/abc`);
    const result = await new WebPush({ keys, fetch: viaLoopback }).send(sub, { type: "status", status: "Idle" }, { urgency: "normal", topic: "hive-status" });
    expect(result).toEqual({ error: "Couldn't reach Google's push service." });
    expect(received).toHaveLength(1);
    expect(internalHits).toEqual([]);
  });

  it("puts only the sealed body, the token and the push headers on the wire", async () => {
    const sub = fakeSubscription(`https://${GOOD}/fcm/send/abc`);
    const payload = { type: "wait" as const, title: "flux-secret-project", body: "Zebra card\nReply to the product owner", path: "/cards/card-9", tag: "hive-card-9", status: "1 needs you" };
    expect(await new WebPush({ keys, fetch: viaLoopback }).send(sub, payload, { urgency: "high" })).toEqual({ ok: true });
    expect(received).toHaveLength(1);
    const [got] = received;
    expect(got!.method).toBe("POST");
    expect(got!.url).toBe("/fcm/send/abc");
    const allowed = new Set([
      "host", "connection", "content-length", "content-type", "content-encoding", "ttl", "urgency", "authorization",
      // What Node's fetch adds by itself: none of it says anything about the hive.
      "accept", "accept-language", "accept-encoding", "sec-fetch-mode", "user-agent",
    ]);
    expect(Object.keys(got!.headers).filter((name) => !allowed.has(name))).toEqual([]);
    expect(got!.headers["user-agent"]).not.toMatch(/hive|claude/i);
    expect(got!.headers).toMatchObject({ "content-type": "application/octet-stream", "content-encoding": "aes128gcm", ttl: "86400", urgency: "high" });
    // The body is what was sealed for the phone, and nothing in it or beside it reads as the notification.
    expect(JSON.parse(sub.decrypt(got!.body).toString("utf8"))).toEqual(payload);
    const wire = JSON.stringify(got!.headers) + got!.body.toString("latin1");
    for (const secret of ["flux-secret-project", "Zebra", "product owner", "card-9", "needs you", MESHNET_IP]) expect(wire).not.toContain(secret);
  });

  it("posts nothing at all to an endpoint off the allowlist, with Node's own fetch behind it", async () => {
    // No fetch is given: were the check to let one of these through, the POST would land on the stand-in below.
    const push = new WebPush({ keys });
    const sub = fakeSubscription();
    for (const endpoint of [
      `http://127.0.0.1:${internalPort}/api/cards`, `https://127.0.0.1:${internalPort}/api/cards`, `http://localhost:${internalPort}/x`,
      `http://[::1]:${internalPort}/x`, `https://${GOOD}@127.0.0.1:${internalPort}/x`, `https://127.0.0.1:${internalPort}#@${GOOD}/x`,
      `http://${GOOD}:${internalPort}/x`,
    ]) {
      expect(await push.send({ ...sub, endpoint }, { type: "status", status: "Idle" }, { urgency: "normal" })).toEqual({ error: OFF_ALLOWLIST });
    }
    expect(internalHits).toEqual([]);
    expect(received).toEqual([]);
  });
});

// ---------- The key file ----------

describe("attacks on the key file", () => {
  let dir: string;
  let path: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hive-push-attack-"));
    path = join(dir, "remote-push.json");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const good = createPushKeys();
  const other = createPushKeys();
  const point = Buffer.from(good.publicKey, "base64url");
  const offCurve = Buffer.from(point);
  offCurve[64] = offCurve[64]! ^ 1;
  const compressed = (() => {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(good.privateKey, "base64url"));
    return ecdh.getPublicKey("base64url", "compressed");
  })();

  it.each([
    ["a write cut off half way", JSON.stringify(good).slice(0, 60)],
    ["the whole pair with its last brace missing", JSON.stringify(good).slice(0, -1)],
    ["nothing", ""],
    ["white space", " \n"],
    ["null", "null"],
    ["an empty object", "{}"],
    ["the two keys as a list", JSON.stringify([good.publicKey, good.privateKey])],
    ["only the public half", JSON.stringify({ publicKey: good.publicKey })],
    ["only the private half", JSON.stringify({ privateKey: good.privateKey })],
    ["one pair's public key and another's private key", JSON.stringify({ publicKey: good.publicKey, privateKey: other.privateKey })],
    ["a private key of zeros", JSON.stringify({ publicKey: good.publicKey, privateKey: Buffer.alloc(32).toString("base64url") })],
    ["a private key cut short", JSON.stringify({ publicKey: good.publicKey, privateKey: good.privateKey.slice(0, 20) })],
    ["a private key with a character too many", JSON.stringify({ publicKey: good.publicKey, privateKey: `${good.privateKey}A` })],
    ["a public key off the curve", JSON.stringify({ publicKey: offCurve.toString("base64url"), privateKey: good.privateKey })],
    ["a compressed public key", JSON.stringify({ publicKey: compressed, privateKey: good.privateKey })],
    ["the pair in plain base64", JSON.stringify({ publicKey: point.toString("base64"), privateKey: `${good.privateKey}=` })],
    ["numbers for keys", JSON.stringify({ publicKey: 1, privateKey: 2 })],
    ["the pair one level down", JSON.stringify({ keys: good })],
    ["the pair as a string of JSON", JSON.stringify(JSON.stringify(good))],
    ["the right pair behind a byte-order mark", `\uFEFF${JSON.stringify(good)}`],
    ["two pairs, one after the other", JSON.stringify(good) + JSON.stringify(other)],
  ])("is kept byte for byte, with phones' notifications off, when it holds %s", (_what, text) => {
    writeFileSync(path, text);
    const logs: string[] = [];
    const state = loadPushKeys(filePushKeyStore(path), (line) => logs.push(line));
    expect(state.keys).toBeNull();
    expect(state.problem).toMatch(/^Couldn't read the hive's push key from .*remote-push\.json: /);
    expect(readFileSync(path, "utf8")).toBe(text);
    // No temporary file is left beside it, and no new key was written anywhere.
    expect(readdirSync(dir)).toEqual(["remote-push.json"]);
    // What phones are shown, and what the log gets, never holds a key.
    for (const said of [state.problem!, ...logs]) {
      expect(said).not.toContain(good.privateKey);
      expect(said).not.toContain(other.privateKey);
      expect(said).not.toContain(good.privateKey.slice(0, 20));
    }
    // And the next start says the same, rather than repairing it.
    expect(loadPushKeys(filePushKeyStore(path)).keys).toBeNull();
    expect(readFileSync(path, "utf8")).toBe(text);
  });

  it("reads a good file back as it is on every start, and never writes it again", () => {
    const first = loadPushKeys(filePushKeyStore(path));
    expect(first.problem).toBeNull();
    const bytes = readFileSync(path);
    const written = statSync(path).mtimeMs;
    for (let start = 0; start < 5; start++) expect(loadPushKeys(filePushKeyStore(path)).keys).toEqual(first.keys);
    expect(readFileSync(path).equals(bytes)).toBe(true);
    expect(statSync(path).mtimeMs).toBe(written);
    expect(readdirSync(dir)).toEqual(["remote-push.json"]);
    // The file holds the pair and nothing else, and the pair signs a token its own public key verifies.
    expect(Object.keys(JSON.parse(bytes.toString("utf8"))).sort()).toEqual(["privateKey", "publicKey"]);
    const authorization = readVapid(
      // The send's own header, taken from a push to a fake service.
      (() => {
        const service = new FakePushService();
        void new WebPush({ keys: first.keys!, fetch: service.fetch }).send(fakeSubscription(), { type: "status", status: "Idle" }, { urgency: "normal" });
        return service.requests[0]!.headers.Authorization!;
      })(),
    );
    const pub = Buffer.from(authorization.k, "base64url");
    const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") }, format: "jwk" });
    expect(verify("sha256", Buffer.from(authorization.signed), { key, dsaEncoding: "ieee-p1363" }, authorization.signature)).toBe(true);
  });

  it("takes a folder, or a file under a file, for a file it can't read, never for a missing one", () => {
    mkdirSync(path);
    expect(loadPushKeys(filePushKeyStore(path)).keys).toBeNull();
    expect(statSync(path).isDirectory()).toBe(true);
    const under = join(dir, "a-file");
    writeFileSync(under, "x");
    const state = loadPushKeys(filePushKeyStore(join(under, "remote-push.json")));
    expect(state.keys).toBeNull();
    expect(readFileSync(under, "utf8")).toBe("x");
  });

  it("starts the hive with a damaged file: every phone is told why, nothing is sent, and the file stays", async () => {
    const text = JSON.stringify({ publicKey: good.publicKey, privateKey: other.privateKey });
    writeFileSync(path, text);
    const h = await startHarness({ remoteOn: true, settleMs: 25, pushKeys: loadPushKeys(filePushKeyStore(path)) });
    try {
      const { cookie } = await h.pairPhone(ANDROID);
      const sub = fakeSubscription();
      expect((await h.phone("PUT", "/api/phone/push", { cookie, json: sub.json })).status).toBe(200);
      const read = await h.phone("GET", "/api/phone", { cookie });
      expect(read.body).toMatchObject({ publicKey: "", subscribed: true });
      expect(read.body.problem).toMatch(/^Couldn't read the hive's push key from /);
      expect((await h.phone("POST", "/api/phone/test", { cookie })).body).toMatchObject({ ok: false });
      newWait(h);
      await pause(200);
      h.remote.signOutAll();
      await pause(100);
      expect(h.pushService.requests).toEqual([]);
      expect(readFileSync(path, "utf8")).toBe(text);
      expect(unhandled).toEqual([]);
    } finally {
      await h.close();
    }
  });
});

// ---------- The harness ----------

/** A new wait on Home: the harness's card stops needing you and needs you again, as a turn ending does. */
function newWait(h: Harness): void {
  h.db.updateCard(h.card.id, { state: "working" });
  h.db.updateCard(h.card.id, { state: "needs-you" });
  h.hub.emit({ type: "remote.updated" });
}

describe("attacks on a paired phone's notifications", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness({ remoteOn: true, settleMs: 25 });
  });
  afterEach(async () => {
    await h.close();
  });

  const opened = (sub: FakeSubscription) => h.pushService.opened(sub).map((o) => o.payload);
  const waits = (sub: FakeSubscription) => opened(sub).filter((p) => p.type === "wait");
  const statuses = (sub: FakeSubscription) => opened(sub).filter((p) => p.type === "status").map((p) => p.status as string);
  const rowOf = (sub: FakeSubscription) => h.db.listPhones().find((p) => p.push?.endpoint === sub.endpoint)!;
  const secretOf = (cookie: string) => cookie.slice(cookie.indexOf(".") + 1);
  const idOf = (cookie: string) => cookie.slice(0, cookie.indexOf("."));

  describe("the endpoint a phone hands in", () => {
    it("refuses what the allowlist refuses with 400, stores nothing, and posts nothing", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      const sub = fakeSubscription();
      for (const endpoint of [
        `http://127.0.0.1:${h.localPort}/api/cards`, `https://127.0.0.1:${h.localPort}/api/cards`,
        `https://${MESHNET_IP}:${h.remotePort}/api/remote`, `https://[::ffff:127.0.0.1]/x`, "https://2130706433/x",
        `https://${GOOD}@127.0.0.1:${h.localPort}/x`, `https://127.0.0.1:${h.localPort}#@${GOOD}/x`, `https://${GOOD}:${h.localPort}/x`,
        `https://${GOOD}.evil.example/x`, "https://notify.windows.com/x", `https://user:pw@${GOOD}/x`, `http://${GOOD}/x`,
        `https://${GOOD}/${"a".repeat(2048)}`, `https://${GOOD}/${"a".repeat(900_000)}`,
      ]) {
        const r = await h.phone("PUT", "/api/phone/push", { cookie, json: { ...sub.json, endpoint } });
        expect(r.status, endpoint.slice(0, 80)).toBe(400);
        expect(r.body, endpoint.slice(0, 80)).toEqual({ error: OFF_ALLOWLIST });
      }
      for (const endpoint of [null, 7, true, [`https://${GOOD}/x`], { href: `https://${GOOD}/x` }]) {
        const r = await h.phone("PUT", "/api/phone/push", { cookie, json: { ...sub.json, endpoint } });
        expect(r.status, JSON.stringify(endpoint)).toBe(400);
      }
      expect(h.db.listPhones()[0]!.push).toBeUndefined();
      expect((await h.phone("POST", "/api/phone/test", { cookie })).body).toEqual({ ok: false, message: "This phone hasn't turned notifications on." });
      expect(h.pushService.requests).toEqual([]);
    });

    it("posts an oddly spelled endpoint only to the push service's own host, as the normalised URL", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      for (const endpoint of [
        ` https://${GOOD}/fcm/send/a `, "\thttps://fcm.goo\tgleapis.com/fcm/send/b\n", `https:\\\\${GOOD}\\fcm\\send\\c`,
        "https://fcm%2egoogleapis%2ecom/fcm/send/d", "https://\uFF46\uFF43\uFF4D.googleapis.com:443/fcm/send/e",
        `https://@${GOOD}./fcm/send/f`, `https://${GOOD}/fcm/send/g\r\nHost: 127.0.0.1\r\nX-Injected: 1`,
      ]) {
        const sub = fakeSubscription(endpoint);
        const before = h.pushService.requests.length;
        expect((await h.phone("PUT", "/api/phone/push", { cookie, json: sub.json })).status, JSON.stringify(endpoint)).toBe(200);
        expect((await h.phone("POST", "/api/phone/test", { cookie })).body, JSON.stringify(endpoint)).toEqual({ ok: true });
        // A new subscription also gets the status once; the test push is the one sent as a wait.
        const sent = h.pushService.requests.slice(before).filter((r) => r.headers.Urgency === "high");
        expect(sent).toHaveLength(1);
        const url = new URL(sent[0]!.url);
        expect(sent[0]!.url).toBe(new URL(endpoint).href);
        expect([url.protocol, url.hostname.replace(/\.$/, ""), url.port, url.username]).toEqual(["https:", GOOD, "", ""]);
        // Nothing of the endpoint's text becomes a header: only the six the send sets.
        expect(Object.keys(sent[0]!.headers).sort()).toEqual(["Authorization", "Content-Encoding", "Content-Type", "TTL", "Urgency"]);
        expect(readVapid(sent[0]!.headers.Authorization!).claims.aud).toBe(url.origin);
      }
      await h.phones.idle();
      for (const request of h.pushService.requests) expect(new URL(request.url).hostname.replace(/\.$/, "")).toBe(GOOD);
    });

    it("never posts to a row whose endpoint was written some other way, through any of the four sends", async () => {
      const bad = [
        `http://127.0.0.1:${h.localPort}/api/cards`, `https://127.0.0.1:${h.localPort}/api/cards`,
        `https://${MESHNET_IP}:${h.remotePort}/api/remote/phones`, "https://evil.example/collect", `https://${GOOD}@evil.example/x`,
        "https://[::1]/x",
      ];
      const cookies: string[] = [];
      for (const endpoint of bad) {
        const { cookie } = await h.pairPhone(ANDROID);
        cookies.push(cookie);
        const keys = fakeSubscription();
        // The setter checks nothing: this is the row as an edited database would hold it, with keys that are good.
        h.db.setPhonePush(idOf(cookie), { endpoint, p256dh: keys.p256dh, auth: keys.auth });
      }
      // A good phone beside them, so each send is known to have run.
      const ok = await h.pairSubscribedPhone();
      await waitFor(() => statuses(ok.sub).length === 1);
      newWait(h);
      await waitFor(() => waits(ok.sub).length === 1);
      for (const cookie of cookies) {
        expect((await h.phone("POST", "/api/phone/test", { cookie })).body).toEqual({ ok: false, message: OFF_ALLOWLIST });
        expect((await h.phone("GET", "/api/phone", { cookie })).body.problem).toBe(OFF_ALLOWLIST);
      }
      h.remote.signOutAll();
      await h.phones.idle();
      expect(statuses(ok.sub).at(-1)).toBe(SIGNED_OUT_STATUS);
      expect(h.pushService.requests.map((r) => r.url)).toEqual(h.pushService.requests.map(() => new URL(ok.sub.endpoint).href));
      expect(unhandled).toEqual([]);
    });

    it("sends nothing, and stays up, when a row's push or switches hold something no setter writes", async () => {
      const ok = await h.pairSubscribedPhone();
      const damaged: string[] = [];
      const sub = fakeSubscription();
      for (const push of [
        "5", "null", "[]", "{}", "\"https://fcm.googleapis.com/x\"", "{ not json", JSON.stringify({ endpoint: sub.endpoint }),
        JSON.stringify({ endpoint: [sub.endpoint], p256dh: sub.p256dh, auth: sub.auth }),
        JSON.stringify({ endpoint: sub.endpoint, p256dh: "BAAA", auth: sub.auth }),
        JSON.stringify({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: "AAAA" }),
        JSON.stringify({ endpoint: sub.endpoint, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString("base64url"), auth: sub.auth }),
      ]) {
        const { cookie } = await h.pairPhone(ANDROID);
        damaged.push(cookie);
        writeColumn(h.db, idOf(cookie), "push", push);
      }
      for (const notify of ["5", "null", "[]", "\"on\"", "{ not json", JSON.stringify({ kinds: 5, projects: "abc", enabled: "no", status: 0 }),
        JSON.stringify({ kinds: null, projects: null }), JSON.stringify({ kinds: ["questions"], projects: [false] }),
        "{\"__proto__\":{\"enabled\":false},\"kinds\":{\"__proto__\":{\"your-turn\":false}},\"projects\":{\"__proto__\":{\"p1\":false}}}",
      ]) {
        const { cookie } = await h.pairSubscribedPhone();
        damaged.push(cookie);
        writeColumn(h.db, idOf(cookie), "notify", notify);
        writeColumn(h.db, idOf(cookie), "app", "native");
        writeColumn(h.db, idOf(cookie), "permission", "prompt");
      }
      await waitFor(() => statuses(ok.sub).length === 1);
      newWait(h);
      await waitFor(() => waits(ok.sub).length === 1);
      for (const cookie of damaged) {
        for (const [method, route, json] of [
          ["GET", "/api/phone", undefined], ["PATCH", "/api/phone", { notify: { kinds: { stuck: false }, projects: { p1: true } }, app: "browser" }],
          ["POST", "/api/phone/test", undefined], ["DELETE", "/api/phone/push", undefined],
        ] as const) {
          const r = await h.phone(method, route, { cookie, ...(json ? { json } : {}) });
          expect(r.status, `${method} ${route}`).toBe(200);
        }
      }
      expect((await h.local("GET", "/api/remote")).status).toBe(200);
      // A damaged key never became a request: every one went to a subscription a phone handed in through the route.
      const edited = new URL(sub.endpoint).href;
      expect(h.pushService.requests.filter((r) => r.url === edited)).toEqual([]);
      expect(({} as Record<string, unknown>).enabled).toBeUndefined();
      expect(({} as Record<string, unknown>).p1).toBeUndefined();
      expect(unhandled).toEqual([]);
    });
  });

  describe("sign-out", () => {
    it("sends a phone nothing after Sign out all phones: not the wait Stay quiet held, and not once it's paired again", async () => {
      const one = await h.pairSubscribedPhone();
      await waitFor(() => statuses(one.sub).length === 1);
      // The desktop's page is in front, so the wait is held back for the phone.
      h.presence.open("tab");
      h.notifier.reportPresence("tab", true, undefined);
      newWait(h);
      await pause(200);
      expect(waits(one.sub)).toEqual([]);

      h.remote.signOutAll();
      await h.phones.idle();
      expect(statuses(one.sub)).toEqual(["1 needs you", SIGNED_OUT_STATUS]);
      const after = h.pushService.requests.length;
      // The page leaves the front: a held wait would go now.
      h.notifier.reportPresence("tab", false, undefined);
      await pause(200);
      expect(h.pushService.requests).toHaveLength(after);

      // The old cookie is no phone any more, on any route.
      for (const [method, route] of [["GET", "/api/phone"], ["PATCH", "/api/phone"], ["PUT", "/api/phone/push"], ["DELETE", "/api/phone/push"], ["POST", "/api/phone/test"]] as const) {
        const r = await h.phone(method, route, { cookie: one.cookie, json: one.sub.json });
        expect(r.status, `${method} ${route}`).toBe(401);
        expect(r.body, `${method} ${route}`).toEqual({ error: NOT_PAIRED, paired: false, signedOut: true });
      }

      // Paired again, the same phone starts with no subscription, and gets nothing until it hands one in.
      const two = await h.pairPhone(ANDROID);
      expect((await h.phone("GET", "/api/phone", { cookie: two.cookie })).body).toMatchObject({ subscribed: false, problem: null });
      expect(h.remote.info().phones).toEqual([expect.objectContaining({ app: null, notifications: "not-asked" })]);
      newWait(h);
      await pause(200);
      expect(h.pushService.requests).toHaveLength(after);
      expect((await h.phone("POST", "/api/phone/test", { cookie: two.cookie })).body).toEqual({ ok: false, message: "This phone hasn't turned notifications on." });
      expect(h.pushService.requests).toHaveLength(after);
      expect(unhandled).toEqual([]);
    });

    it("sends nothing for a wait that was still settling when the phones were signed out, or when Remote access went off", async () => {
      const one = await h.pairSubscribedPhone();
      await waitFor(() => statuses(one.sub).length === 1);
      newWait(h);
      h.remote.signOutAll();
      await pause(200);
      expect(opened(one.sub)).toEqual([{ type: "status", status: "1 needs you" }, { type: "status", status: SIGNED_OUT_STATUS }]);

      const two = await h.pairSubscribedPhone();
      await waitFor(() => statuses(two.sub).length === 1);
      newWait(h);
      await h.remote.setOn(false);
      await pause(200);
      expect(h.db.listPhones()).toEqual([]);
      expect(opened(two.sub)).toEqual([{ type: "status", status: "1 needs you" }, { type: "status", status: SIGNED_OUT_STATUS }]);
      const after = h.pushService.requests.length;
      newWait(h);
      await pause(200);
      expect(h.pushService.requests).toHaveLength(after);
      // The loopback page can't stand in for a phone either, before or after.
      expect((await h.local("POST", "/api/phone/test", { cookie: two.cookie })).status).toBe(404);
      expect(unhandled).toEqual([]);
    });

    it("gives the last status only to a phone with its line on, and no phone a wait's words", async () => {
      const lineOn = await h.pairSubscribedPhone();
      const lineOff = await h.pairSubscribedPhone();
      const off = await h.pairSubscribedPhone();
      await h.phone("PATCH", "/api/phone", { cookie: lineOff.cookie, json: { notify: { status: false } } });
      await h.phone("PATCH", "/api/phone", { cookie: off.cookie, json: { notify: { enabled: false } } });
      await waitFor(() => statuses(lineOn.sub).length === 1);
      const before = { lineOff: opened(lineOff.sub).length, off: opened(off.sub).length };
      await h.remote.setOn(false);
      await h.phones.idle();
      expect(opened(lineOn.sub).at(-1)).toEqual({ type: "status", status: SIGNED_OUT_STATUS });
      expect(opened(lineOff.sub)).toHaveLength(before.lineOff);
      expect(opened(off.sub)).toHaveLength(before.off);
      const last = h.pushService.requests.at(-1)!;
      expect(last.headers).toMatchObject({ Topic: "hive-status", Urgency: "normal" });
    });
  });

  describe("one phone reaching another", () => {
    it("never lets a phone read or change another's row by naming it in the path, the query, the body, a header or a cookie", async () => {
      const a = await h.pairSubscribedPhone();
      const b = await h.pairSubscribedPhone();
      await waitFor(() => statuses(a.sub).length === 1 && statuses(b.sub).length === 1);
      const idB = idOf(b.cookie);
      const before = h.db.phone(idB)!;
      const sentToB = opened(b.sub).length;
      const mine = fakeSubscription();
      const replies: Reply[] = [];
      const routes = [
        "/api/phone", "/api/phone/push", "/api/phone/test", `/api/phone/${idB}`, `/api/phone/${idB}/push`, `/api/phone/push/${idB}`,
        `/api/phone/test/${idB}`, `/api/phones/${idB}`, `/api/phone?id=${idB}`, `/api/phone?phone=${idB}&phoneId=${idB}`,
        `/api/phone/push?id=${idB}`, `/api/phone/test?id=${idB}`, `/api/phone;id=${idB}`, `/api/phone/push;${idB}`,
        `/api/phone%2F${idB}`, `/api/phone/../phone/${idB}`, `/API/Phone/Push?id=${idB}`, `/api//phone///push?id=${idB}`,
        `/api/phone/push/?id=${idB}`, `/api/phone/#${idB}`,
      ];
      const body = {
        id: idB, phoneId: idB, phone: idB, endpoint: mine.endpoint, keys: mine.json.keys,
        notify: { enabled: false, status: false, kinds: { "your-turn": false }, projects: { p1: false } }, app: "browser", permission: "denied",
      };
      const headers = {
        "x-phone-id": idB, "x-phone": idB, "x-http-method-override": "DELETE", "x-original-url": `/api/phone/${idB}`,
        "x-rewrite-url": `/api/phone/${idB}`, "x-forwarded-for": "127.0.0.1", forwarded: "for=127.0.0.1", authorization: `Bearer ${idB}`,
      };
      for (const route of routes) {
        for (const method of ["GET", "HEAD", "PATCH", "PUT", "DELETE", "POST"]) {
          const withBody = method !== "GET" && method !== "HEAD";
          replies.push(await h.phone(method, route, { cookie: a.cookie, headers, ...(withBody ? { json: body } : {}) }));
          replies.push(await h.phone(method, route, { cookie: a.cookie, ...(withBody ? { json: { notify: { enabled: false } } } : {}) }));
        }
      }
      // Cookies that name the other phone: its id with this phone's secret, alone and beside this phone's own.
      const name = h.cookieName;
      const forged = `${idB}.${secretOf(a.cookie)}`;
      for (const cookieHeader of [
        `${name}=${forged}`, `${name}=${idB}.`, `${name}=${idB}`, `${name}=.${secretOf(a.cookie)}`, `${name}=${idB}.${idB}`,
        `${name}=${idB}.${b.mockupKey}`, `${name}="${forged}"`, `${name}=${forged}; ${name}=${idB}.x`,
      ]) {
        for (const [method, route] of [["GET", "/api/phone"], ["PATCH", "/api/phone"], ["DELETE", "/api/phone/push"], ["POST", "/api/phone/test"]] as const) {
          const r = await h.phone(method, route, { headers: { cookie: cookieHeader }, ...(method === "PATCH" ? { json: { notify: { enabled: false } } } : {}) });
          expect(r.status, `${method} ${route} ${cookieHeader.slice(name.length, name.length + 12)}`).toBe(401);
          replies.push(r);
        }
      }
      for (const cookieHeader of [`${name}=${forged}; ${name}=${a.cookie}`, `${name}=${a.cookie}; ${name}=${forged}`, `other=${b.cookie}; ${name}=${a.cookie}`]) {
        replies.push(await h.phone("PATCH", "/api/phone", { headers: { cookie: cookieHeader }, json: { notify: { enabled: false } } }));
        replies.push(await h.phone("DELETE", "/api/phone/push", { headers: { cookie: cookieHeader } }));
        replies.push(await h.phone("POST", "/api/phone/test", { headers: { cookie: cookieHeader } }));
      }
      await h.phones.idle();

      // The other phone's row is as it was, apart from when it was last seen, and it was sent nothing.
      expect({ ...h.db.phone(idB)!, lastSeenAt: "" }).toEqual({ ...before, lastSeenAt: "" });
      expect(opened(b.sub)).toHaveLength(sentToB);
      expect((await h.phone("GET", "/api/phone", { cookie: b.cookie })).body).toMatchObject({ subscribed: true, problem: null });
      expect(h.remote.info().phones.find((p) => p.id === idB)).toMatchObject({ app: null, notifications: "on" });
      // And nothing this phone was answered holds the other's subscription, secret or key.
      const said = replies.map((r) => r.text + JSON.stringify(r.headers)).join("\n");
      for (const secret of [b.sub.endpoint, b.sub.p256dh, b.sub.auth, secretOf(b.cookie), b.mockupKey, before.secretHash]) expect(said).not.toContain(secret);
      for (const r of replies) expect(r.status, r.text.slice(0, 80)).toBeLessThan(500);
      expect(unhandled).toEqual([]);
    });

    describe("with no status push", () => {
      // The count below is every push sealed for this phone's keys. With the group's 25 ms settle delay, a test that
      // runs longer (a loaded machine) also sends this phone a status push, sealed for the same keys, before the test
      // push: two, not one. A delay the test can't reach leaves the test push alone.
      beforeEach(async () => {
        await h.close();
        h = await startHarness({ remoteOn: true, settleMs: 3_600_000 });
      });

      it("keeps another phone's endpoint, handed in as this phone's own, on this phone's row alone", async () => {
        const a = await h.pairPhone(ANDROID);
        const b = await h.pairSubscribedPhone();
        const mine = fakeSubscription(b.sub.endpoint);
        const before = h.db.phone(idOf(b.cookie))!;
        expect((await h.phone("PUT", "/api/phone/push", { cookie: a.cookie, json: mine.json })).status).toBe(200);
        // The push service turns away what isn't sealed for the endpoint's own phone.
        h.pushService.answer = (request: PushRequest) => {
          try {
            b.sub.decrypt(request.body);
            return 201;
          } catch {
            return 410;
          }
        };
        expect((await h.phone("POST", "/api/phone/test", { cookie: a.cookie })).body).toMatchObject({ ok: false });
        expect((await h.phone("GET", "/api/phone", { cookie: a.cookie })).body.subscribed).toBe(false);
        expect((await h.phone("POST", "/api/phone/test", { cookie: b.cookie })).body).toEqual({ ok: true });
        expect({ ...h.db.phone(idOf(b.cookie))!, lastSeenAt: "" }).toEqual({ ...before, lastSeenAt: "" });
        // What was sealed for this phone's keys is nothing the other phone's keys open.
        const sealedForA = h.pushService.requests.filter((r) => {
          try {
            mine.decrypt(r.body);
            return true;
          } catch {
            return false;
          }
        });
        expect(sealedForA).toHaveLength(1);
        expect(() => b.sub.decrypt(sealedForA[0]!.body)).toThrow();
      });
    });

    it("shows no phone, the desktop's page or the event stream another phone's subscription, secret or mockup key", async () => {
      const a = await h.pairSubscribedPhone();
      const b = await h.pairSubscribedPhone();
      await h.phone("PATCH", "/api/phone", { cookie: b.cookie, json: { app: "installed", permission: "granted" } });
      await waitFor(() => statuses(a.sub).length === 1 && statuses(b.sub).length === 1);
      const row = h.db.phone(idOf(b.cookie))!;
      const secrets = [b.sub.endpoint, b.sub.p256dh, b.sub.auth, secretOf(b.cookie), b.mockupKey, row.secretHash];
      const fromPhone: string[] = [];
      for (const route of [
        "/api/phone", "/api/pair", "/api/board", "/api/for-you", "/api/settings", "/api/projects", "/api/health", "/api/usage",
        "/api/roles", "/api/remote", "/api/remote/phones", `/api/cards/${h.card.id}`, "/api/projects/p1/chats", "/api/folders?path=",
      ]) {
        const r = await h.phone("GET", route, { cookie: a.cookie });
        expect(r.status, route).toBeLessThan(500);
        fromPhone.push(r.text + JSON.stringify(r.headers));
      }
      for (const secret of secrets) expect(fromPhone.join("\n")).not.toContain(secret);
      // The desktop's panel gets each phone's chips, never its subscription or what its cookie is checked against.
      const panel = await h.local("GET", "/api/remote");
      expect(panel.body.phones).toHaveLength(2);
      for (const secret of [...secrets, a.sub.endpoint, a.sub.p256dh, a.sub.auth, secretOf(a.cookie), a.mockupKey]) {
        expect(panel.text).not.toContain(secret);
        expect(JSON.stringify(h.events)).not.toContain(secret);
        expect(h.logs.join("\n")).not.toContain(secret);
      }
    });
  });

  describe("what a phone sends in", () => {
    const point = () => {
      const ecdh = createECDH("prime256v1");
      ecdh.generateKeys();
      return ecdh;
    };

    it("refuses keys that aren't a point on the curve and a 16-byte secret, with 400, and stores nothing", async () => {
      const { cookie } = await h.pairPhone(ANDROID);
      const sub = fakeSubscription();
      const ecdh = point();
      const good = ecdh.getPublicKey();
      const flipped = Buffer.from(good);
      flipped[64] = flipped[64]! ^ 1;
      const hybrid = Buffer.from(good);
      hybrid[0] = 0x06 + (good[64]! & 1);
      const p256dh: unknown[] = [
        flipped.toString("base64url"), hybrid.toString("base64url"), ecdh.getPublicKey("base64url", "compressed"),
        good.subarray(0, 64).toString("base64url"), Buffer.concat([good, Buffer.from([0])]).toString("base64url"),
        Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString("base64url"), Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 0xff)]).toString("base64url"),
        Buffer.from([0]).toString("base64url"), good.toString("base64"), `${good.toString("base64url")}=`, ` ${good.toString("base64url")}`,
        `${good.toString("base64url")}\n`, good.toString("hex"), "", "A".repeat(900_000), 7, null, true, [good.toString("base64url")],
        { toString: "x" }, createECDH("secp256k1").generateKeys("base64url"), createECDH("secp384r1").generateKeys("base64url"),
      ];
      const auth: unknown[] = [
        randomBytes(15).toString("base64url"), randomBytes(17).toString("base64url"), randomBytes(32).toString("base64url"), "",
        randomBytes(16).toString("base64"), `${sub.auth}=`, `${sub.auth} `, randomBytes(16).toString("hex"), "A".repeat(900_000), 16, null, [sub.auth],
      ];
      const bodies: unknown[] = [
        ...p256dh.map((value) => ({ endpoint: sub.endpoint, keys: { p256dh: value, auth: sub.auth } })),
        ...auth.map((value) => ({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: value } })),
        { endpoint: sub.endpoint }, { endpoint: sub.endpoint, keys: null }, { endpoint: sub.endpoint, keys: "x" },
        { endpoint: sub.endpoint, keys: [sub.p256dh, sub.auth] }, { endpoint: sub.endpoint, keys: {} },
        { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, { keys: sub.json.keys }, {}, [], [sub.json],
      ];
      for (const json of bodies) {
        const r = await h.phone("PUT", "/api/phone/push", { cookie, json });
        expect(r.status, JSON.stringify(json).slice(0, 120)).toBe(400);
      }
      // Bodies JSON.stringify can't write: other top-level values, and keys an object would take for its prototype.
      for (const body of [
        "null", "7", "\"x\"", "true", "", "{", `{"__proto__":${JSON.stringify(sub.json)}}`,
        `{"endpoint":${JSON.stringify(sub.endpoint)},"keys":{"__proto__":${JSON.stringify(sub.json.keys)}}}`,
        `{"endpoint":${JSON.stringify(sub.endpoint)},"keys":{"constructor":{"prototype":${JSON.stringify(sub.json.keys)}}}}`,
        `{"endpoint":${JSON.stringify(sub.endpoint)},"keys":{"p256dh":${JSON.stringify(sub.p256dh)},"auth":${JSON.stringify(sub.auth)},"p256dh":"BAAA"}}`,
        "[".repeat(100_000) + "]".repeat(100_000), `{"keys":${"{\"keys\":".repeat(20_000)}1${"}".repeat(20_000)}}`,
      ]) {
        const r = await h.phone("PUT", "/api/phone/push", { cookie, body, headers: { "content-type": "application/json" } });
        expect(r.status, body.slice(0, 80)).toBe(400);
      }
      expect(h.db.listPhones()[0]!.push).toBeUndefined();
      expect((await h.phone("GET", "/api/phone", { cookie })).body).toMatchObject({ subscribed: false, problem: null });
      expect(h.pushService.requests).toEqual([]);
      expect(unhandled).toEqual([]);
      // The check itself, on what the route would hand it.
      expect(validPushKeys(sub.p256dh, sub.auth)).toBe(true);
      expect(validPushKeys(flipped.toString("base64url"), sub.auth)).toBe(false);
    });

    it("refuses switches under names an object keeps for itself, with 400, and nothing changes anywhere", async () => {
      const { cookie } = await h.pairSubscribedPhone();
      const before = h.db.listPhones();
      const protoBefore = Object.getOwnPropertyNames(Object.prototype).sort();
      for (const body of [
        "{\"__proto__\":{\"notify\":{\"enabled\":false}}}", "{\"constructor\":{\"prototype\":{\"enabled\":false}}}",
        "{\"notify\":{\"__proto__\":{\"enabled\":false}}}", "{\"notify\":{\"constructor\":{\"prototype\":{\"polluted\":true}}}}",
        "{\"notify\":{\"kinds\":{\"__proto__\":false}}}", "{\"notify\":{\"kinds\":{\"__proto__\":{\"your-turn\":false}}}}",
        "{\"notify\":{\"kinds\":{\"constructor\":false}}}", "{\"notify\":{\"kinds\":{\"hasOwnProperty\":false,\"toString\":false}}}",
        "{\"notify\":{\"projects\":{\"__proto__\":false}}}", "{\"notify\":{\"projects\":{\"__proto__\":{\"p1\":false}}}}",
        "{\"notify\":{\"projects\":{\"constructor\":false}}}", "{\"notify\":{\"projects\":{\"toString\":true,\"valueOf\":false}}}",
        "{\"notify\":{\"projects\":{\"p1\":false,\"__proto__\":true}}}", "{\"notify\":{\"kinds\":{\"your-turn\":false,\"prototype\":true}}}",
        "{\"notify\":{\"enabled\":{\"valueOf\":false}}}", "{\"notify\":{\"status\":[false]}}", "{\"notify\":{\"enabled\":null}}",
        "{\"notify\":{\"kinds\":null}}", "{\"notify\":{\"projects\":null}}", "{\"notify\":null}", "{\"app\":null}", "{\"permission\":null}",
        "{\"app\":[\"installed\"]}", "{\"app\":\"installed\\u0000\"}", "{\"permission\":{\"toString\":\"granted\"}}", "{\"app\":\"toString\"}",
        "{\"permission\":\"__proto__\"}", "{\"id\":\"x\",\"notify\":{\"enabled\":false}}", "{\"push\":null}", "{\"pushError\":\"x\"}",
        "{\"secretHash\":\"x\"}", "{\"mockupKey\":\"x\"}", "{\"name\":\"Desktop\"}", `{"${"k".repeat(900_000)}":1}`,
        `{"notify":{"kinds":{"${"k".repeat(900_000)}":true}}}`, `{"notify":${"{\"kinds\":".repeat(20_000)}1${"}".repeat(20_000)}}`,
      ]) {
        const r = await h.phone("PATCH", "/api/phone", { cookie, body, headers: { "content-type": "application/json" } });
        expect(r.status, body.slice(0, 80)).toBe(400);
        expect(h.db.listPhones(), body.slice(0, 80)).toEqual(before);
      }
      expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(protoBefore);
      for (const key of ["enabled", "polluted", "p1", "your-turn", "notify"]) expect(({} as Record<string, unknown>)[key]).toBeUndefined();
      expect((await h.phone("GET", "/api/phone", { cookie })).body.notify.enabled).toBe(true);
      expect(unhandled).toEqual([]);
    });

    it("answers a body over the limit, a body that isn't JSON and a wrong content type without reading them into a row", async () => {
      const { cookie } = await h.pairSubscribedPhone();
      const before = h.db.listPhones();
      const huge = JSON.stringify({ notify: { enabled: false }, pad: "x".repeat(2_000_000) });
      // The hive answers before the phone has sent it all and closes: the answer, when it gets through, is a 413.
      const big = await h.phone("PATCH", "/api/phone", { cookie, body: huge, headers: { "content-type": "application/json" } }).catch(() => null);
      if (big) {
        expect(big.status).toBe(413);
        expect(big.body).toEqual({ error: "The request body is too large." });
      }
      // A small body that unpacks into a large one is cut off at the same limit.
      const bomb = await h.phone("PATCH", "/api/phone", {
        cookie, body: gzipSync(Buffer.alloc(20_000_000, 0x20)) as unknown as string,
        headers: { "content-type": "application/json", "content-encoding": "gzip" },
      });
      expect(bomb.status).toBe(413);
      // A charset and an encoding the parser doesn't take. (A body that isn't the gzip it claims to be: the next test.)
      const unread: Record<string, string>[] = [
        { "content-type": "application/json; charset=latin1" }, { "content-type": "application/json", "content-encoding": "compress" },
      ];
      for (const headers of unread) {
        const r = await h.phone("PATCH", "/api/phone", { cookie, body: "{\"notify\":{\"enabled\":false}}", headers });
        expect(r.status, JSON.stringify(headers)).toBe(415);
      }
      // A form post, which another site's page could send without a preflight, isn't read as JSON.
      for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "application/jsonp", "text/json"]) {
        const r = await h.phone("PATCH", "/api/phone", { cookie, body: "{\"notify\":{\"enabled\":false}}", headers: { "content-type": type } });
        expect(r.status, type).toBe(415);
      }
      const noType = await h.raw(h.remotePort, [
        "PATCH /api/phone HTTP/1.1", `Host: ${MESHNET_IP}:${h.remotePort}`, `Cookie: ${h.cookieName}=${cookie}`, "Content-Length: 28", "Connection: close",
        "", "{\"notify\":{\"enabled\":false}}",
      ].join("\r\n"));
      expect(noType).toMatch(/^HTTP\/1\.1 415 /);
      // Without a cookie nothing is parsed at all, however large.
      const unpaired = await h.phone("PUT", "/api/phone/push", { body: huge, headers: { "content-type": "application/json" } }).catch(() => null);
      if (unpaired) expect(unpaired.status).toBe(401);
      expect((await h.phone("PUT", "/api/phone/push", { body: "{}", headers: { "content-type": "application/json" } })).status).toBe(401);
      expect(h.db.listPhones()).toEqual(before);
      expect((await h.phone("GET", "/api/phone", { cookie })).body.notify.enabled).toBe(true);
      expect(unhandled).toEqual([]);
    });

    // HOLE (low): a body sent as gzip, deflate or brotli that isn't one gets a 500, and the hive's log gets the error
    // with its stack, each time. The body parser reports a failed inflate as a 400 that carries no `type`, and
    // `bodyError` in app.ts only knows the errors that carry one, so this one falls through to `console.error` and
    // "Something went wrong in the hive. See its log." The parser runs before any route: a paired phone reaches it on
    // /api/phone, and a peer that never paired reaches it on /api/pair and on the page's own paths, so anyone on your
    // Meshnet can write to the hive's log a request at a time, and a phone's own mistake reads as the hive's fault.
    // It's the hole the Meshnet review found for malformed JSON, left open for a malformed encoding.
    it("answers a body that isn't the gzip it claims to be as the sender's mistake, and keeps it out of the hive's log", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const { cookie } = await h.pairSubscribedPhone();
        const before = h.db.listPhones();
        const answers: Record<string, number> = {};
        for (const encoding of ["gzip", "deflate", "br"]) {
          const headers = { "content-type": "application/json", "content-encoding": encoding };
          for (const [who, method, route, auth] of [
            ["a paired phone", "PATCH", "/api/phone", { cookie }], ["a paired phone", "PUT", "/api/phone/push", { cookie }],
            ["an unpaired peer", "POST", "/api/pair", {}], ["an unpaired peer", "GET", "/", {}],
          ] as const) {
            const r = await h.phone(method, route, { ...auth, body: "{\"notify\":{\"enabled\":false}}", headers });
            answers[`${who}: ${method} ${route} as ${encoding}`] = r.status;
          }
        }
        // Whatever it answers, nothing was read into a row.
        expect(h.db.listPhones()).toEqual(before);
        const wrong = Object.fromEntries(Object.entries(answers).filter(([, status]) => status >= 500));
        expect({ answeredAsTheHivesFault: wrong, linesInTheLog: logged.mock.calls.length }).toEqual({ answeredAsTheHivesFault: {}, linesInTheLog: 0 });
      } finally {
        logged.mockRestore();
      }
    });

    it("stays up through a burst of every route at once with the phones signed out in the middle", async () => {
      const a = await h.pairSubscribedPhone();
      const other = fakeSubscription();
      const calls: Promise<unknown>[] = [];
      const settle = (call: Promise<Reply>) => call.then((r) => r.status, () => "closed");
      for (let round = 0; round < 12; round++) {
        calls.push(settle(h.phone("POST", "/api/phone/test", { cookie: a.cookie })));
        calls.push(settle(h.phone("PATCH", "/api/phone", { cookie: a.cookie, json: { notify: { status: round % 2 === 0, enabled: round % 3 !== 0 } } })));
        calls.push(settle(h.phone("PUT", "/api/phone/push", { cookie: a.cookie, json: round % 2 ? other.json : a.sub.json })));
        calls.push(settle(h.phone("DELETE", "/api/phone/push", { cookie: a.cookie })));
        calls.push(settle(h.phone("GET", "/api/phone", { cookie: a.cookie })));
        if (round === 6) {
          newWait(h);
          calls.push(pause(5).then(() => void h.remote.signOutAll()));
        }
      }
      const statusesSeen = await Promise.all(calls);
      await h.phones.idle();
      await pause(100);
      expect(statusesSeen.filter((s) => typeof s === "number" && s >= 500)).toEqual([]);
      expect(h.db.listPhones()).toEqual([]);
      expect((await h.local("GET", "/api/health")).status).toBe(200);
      expect((await h.phone("GET", "/api/pair")).body).toMatchObject({ remote: true, paired: false });
      expect(unhandled).toEqual([]);
    });
  });

  describe("what the push service gets", () => {
    it("is the sealed body, the token and five or six fixed headers: no address, path, title or cookie in any push", async () => {
      // Texts that carry everything a notification can name.
      await h.local("PATCH", "/api/settings", { json: { notifications: { texts: { title: "{project} {lane} {kind}", subtitle: "{card}", message: "{what} {project}" } } } });
      h.db.updateCard(h.card.id, { title: "Zebra-crossing-secret" });
      const a = await h.pairSubscribedPhone();
      const publicKey = (await h.phone("GET", "/api/phone", { cookie: a.cookie })).body.publicKey as string;
      await waitFor(() => statuses(a.sub).length === 1);
      newWait(h);
      await waitFor(() => waits(a.sub).length === 1);
      expect((await h.phone("POST", "/api/phone/test", { cookie: a.cookie })).body).toEqual({ ok: true });
      h.remote.signOutAll();
      await h.phones.idle();
      const all = h.pushService.opened(a.sub);
      expect(all.map((o) => o.payload.type)).toEqual(["status", "wait", "wait", "status"]);
      // The wait did carry the words, sealed.
      expect(all[1]!.payload).toMatchObject({ title: "repo Mockup Your turn in a chat", path: `/cards/${h.card.id}`, tag: `hive-${h.card.id}` });
      expect(all[1]!.payload.body).toContain("Zebra-crossing-secret");

      const origin = new URL(a.sub.endpoint).origin;
      const now = Math.floor(Date.now() / 1000);
      const needles = [
        "Zebra", "repo", "Mockup", "Your turn", "Font", "needs you", "Signed out", "hive-remote-", h.card.id, "/cards", "/settings", "wait", "status",
        MESHNET_IP, String(h.remotePort), String(h.localPort), "127.0.0.1", "localhost", h.cookieName, a.cookie, a.cookie.split(".")[1]!, a.mockupKey,
        a.sub.p256dh, a.sub.auth,
      ];
      expect(h.pushService.requests).toHaveLength(4);
      for (const request of h.pushService.requests) {
        expect(request.url).toBe(new URL(a.sub.endpoint).href);
        expect(request.redirect).toBe("error");
        const names = Object.keys(request.headers).sort();
        const isStatus = request.headers.Topic !== undefined;
        expect(names).toEqual(["Authorization", "Content-Encoding", "Content-Type", "TTL", ...(isStatus ? ["Topic"] : []), "Urgency"]);
        expect(request.headers).toMatchObject({ "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400" });
        expect(request.headers.Urgency).toBe(isStatus ? "normal" : "high");
        if (isStatus) expect(request.headers.Topic).toBe("hive-status");
        // The token: ES256, the push service's own origin, 12 hours, and an address that isn't anyone's.
        const token = readVapid(request.headers.Authorization!);
        expect(token.header).toEqual({ typ: "JWT", alg: "ES256" });
        expect(Object.keys(token.claims).sort()).toEqual(["aud", "exp", "sub"]);
        expect(token.claims.aud).toBe(origin);
        expect(token.claims.sub).toBe(VAPID_SUBJECT);
        expect(VAPID_SUBJECT).toBe("mailto:hive@invalid");
        expect(token.claims.exp as number).toBeGreaterThan(now);
        expect(token.claims.exp as number).toBeLessThanOrEqual(now + VAPID_TTL_S + 5);
        expect(VAPID_TTL_S).toBeLessThanOrEqual(24 * 60 * 60);
        expect(token.k).toBe(publicKey);
        const pub = Buffer.from(token.k, "base64url");
        const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") }, format: "jwk" });
        expect(verify("sha256", Buffer.from(token.signed), { key, dsaEncoding: "ieee-p1363" }, token.signature)).toBe(true);
        // Nothing readable beside the token, and nothing readable in the body.
        const clear = `${request.url}\n${Object.entries(request.headers).filter(([name]) => name !== "Authorization").join("\n")}\n` +
          `${JSON.stringify(token.claims)}\n${Buffer.from(request.body).toString("latin1")}`;
        for (const needle of needles) {
          if (needle === "status" && isStatus) continue; // The Topic header the spec chose: `hive-status`.
          expect(clear.includes(needle), needle).toBe(false);
        }
        expect(request.body.length).toBeLessThanOrEqual(4096);
      }
      // A fresh key and salt for every message: no two bodies share their first 86 bytes.
      const heads = h.pushService.requests.map((r) => Buffer.from(r.body.subarray(0, 86)).toString("hex"));
      expect(new Set(heads).size).toBe(heads.length);
    });
  });

  describe("loopback, unpaired peers and the guard's record of the phone", () => {
    const ROUTES = [["GET", "/api/phone"], ["PATCH", "/api/phone"], ["PUT", "/api/phone/push"], ["DELETE", "/api/phone/push"], ["POST", "/api/phone/test"]] as const;

    it("gives the 127.0.0.1 listener 404 on every route, with a paired phone's cookie and all", async () => {
      const a = await h.pairSubscribedPhone();
      const before = h.db.listPhones();
      // Headers a proxy would set, and the desktop page's own origin: none of them makes a loopback request a phone's.
      const dressed: Record<string, string>[] = [
        {}, { "x-forwarded-for": MESHNET_IP, forwarded: `for=${MESHNET_IP};proto=https`, "x-forwarded-proto": "https", "x-forwarded-host": `${MESHNET_IP}:${h.remotePort}` },
        { origin: `http://127.0.0.1:${h.localPort}` },
      ];
      for (const [method, route] of ROUTES) {
        for (const headers of dressed) {
          const r = await h.local(method, route, { cookie: a.cookie, headers, json: { ...a.sub.json, notify: { enabled: false } } });
          expect(r.status, `${method} ${route}`).toBe(404);
          expect(r.body, `${method} ${route}`).toEqual({ error: NOT_A_PHONE });
        }
        // Naming the Meshnet address on the loopback listener is no way in either.
        const named = await h.local(method, route, { cookie: a.cookie, headers: { host: `${MESHNET_IP}:${h.remotePort}` }, json: {} });
        expect(named.status, `${method} ${route}`).toBe(403);
      }
      expect(h.db.listPhones()).toEqual(before);
      expect(h.pushService.requests.filter((r) => r.headers.Urgency === "high")).toEqual([]);
    });

    it("gives a peer without a valid cookie 401 before any route runs, however the path or the cookie is dressed", async () => {
      const a = await h.pairSubscribedPhone();
      const before = h.db.listPhones();
      const sent = () => h.pushService.requests.filter((r) => r.headers.Urgency === "high").length;
      const name = h.cookieName;
      const id = idOf(a.cookie);
      const cookies: (string | undefined)[] = [
        undefined, "", `${name}=`, `${name}=${id}`, `${name}=${id}.`, `${name}=${id}.${"A".repeat(43)}`, `${name}=${a.mockupKey}`,
        `${name}=${id}.${a.mockupKey}`, `${name}=${a.mockupKey}.${a.mockupKey}`, `${name}x=${a.cookie}`, `x${name}=${a.cookie}`,
        `hive_phone_${h.localPort}=${a.cookie}`, `hive_phone=${a.cookie}`, `${name.toUpperCase()}=${a.cookie}`, `${name}=${a.cookie.toUpperCase()}`,
        `${name}=${a.cookie}x`, `${name}=${a.cookie.slice(0, -1)}`, `${name}=${encodeURIComponent(a.cookie)}%00`, `${name}=${id}.${id}`,
        `${name}=..`, `${name}=${id}.%`, `${name}=${"a".repeat(100)}.${"b".repeat(100)}`,
      ];
      for (const cookieHeader of cookies) {
        for (const [method, route] of ROUTES) {
          const r = await h.phone(method, route, { ...(cookieHeader === undefined ? {} : { headers: { cookie: cookieHeader } }), json: a.sub.json });
          expect(r.status, `${method} ${route} ${String(cookieHeader).slice(0, 30)}`).toBe(401);
          expect(r.body.paired, `${method} ${route}`).toBe(false);
          expect(r.text).not.toContain("publicKey");
        }
      }
      for (const path of [
        "/API/PHONE", "/api/Phone/", "/api//phone", "//api/phone", "/api/./phone", "/api/pair/../phone", "/api/phone%2Fpush", "/api%2Fphone",
        "/%61pi/phone", "/api/phone;x", "/api/phone/push/", `/api/phone?key=${a.mockupKey}`, `/api/phone?cookie=${a.cookie}`,
        `/api/m/${a.mockupKey}/phone`, `/api/m/${a.mockupKey}/cards/${h.card.id}/phone`,
      ]) {
        for (const method of ["GET", "PATCH", "PUT", "DELETE", "POST"]) {
          const r = await h.phone(method, path, { json: a.sub.json });
          expect([401, 403, 404], `${method} ${path}`).toContain(r.status);
          expect(r.text, `${method} ${path}`).not.toContain("publicKey");
          expect(r.text, `${method} ${path}`).not.toContain("subscribed");
        }
      }
      // The Authorization header, a query and a body are no cookie.
      for (const [method, route] of ROUTES) {
        const r = await h.phone(method, `${route}?${name}=${a.cookie}`, { headers: { authorization: `Bearer ${a.cookie}`, "x-cookie": `${name}=${a.cookie}` }, json: { [name]: a.cookie, cookie: a.cookie } });
        expect(r.status, `${method} ${route}`).toBe(401);
      }
      expect(h.db.listPhones()).toEqual(before);
      expect(sent()).toBe(0);
    });

    it("never takes the mockup key, or /api/pair, for the phone: a keyed read reaches no /api/phone route", async () => {
      const a = await h.pairSubscribedPhone();
      const keyed = `/api/m/${a.mockupKey}/cards/${h.card.id}/mockup`;
      // The key does what it's for.
      expect((await h.phone("GET", `${keyed}/index.html`)).status).toBe(200);
      const before = h.db.listPhones();
      for (const path of [
        `${keyed}/../../../../phone`, `${keyed}/..%2f..%2f..%2f..%2fphone`, `${keyed}/%2e%2e/%2e%2e/%2e%2e/%2e%2e/phone`,
        `${keyed}/..\\..\\..\\..\\phone`, `${keyed}/x/../../../../../phone/push`, `${keyed}/index.html/../../../../../phone`,
        `${keyed}/index.html?/../../api/phone`, `${keyed}/index.html#/api/phone`, `/api/m/${a.mockupKey}/cards/${h.card.id}/mockup/phone`,
        `/api/m/${a.mockupKey}/cards/x/mockup/../../../../../api/phone`, `/api/phone/../m/${a.mockupKey}/cards/${h.card.id}/mockup/x`,
        `/api/pair/../m/${a.mockupKey}/cards/${h.card.id}/mockup/../../../../phone`, "/api/pair/../phone", "/api/pair/phone", "/api/pair;/../phone",
        "/api/pair?/../phone", "/api/pair%2F..%2Fphone", "/api/pair/..%2fphone",
      ]) {
        for (const method of ["GET", "HEAD", "PATCH", "PUT", "DELETE", "POST"]) {
          const withBody = method !== "GET" && method !== "HEAD";
          const r = await h.phone(method, path, { headers: { origin: "null" }, ...(withBody ? { json: { ...a.sub.json, notify: { enabled: false } } } : {}) });
          const again = await h.phone(method, path, withBody ? { json: { ...a.sub.json, notify: { enabled: false } } } : {});
          for (const reply of [r, again]) {
            expect(reply.text, `${method} ${path}`).not.toContain("publicKey");
            expect(reply.text, `${method} ${path}`).not.toContain("subscribed");
            expect(reply.status, `${method} ${path}`).toBeLessThan(500);
          }
        }
      }
      // With the phone's own cookie, a path the guard waves through on the key still isn't the phone's routes.
      const pair = await h.phone("GET", "/api/pair", { cookie: a.cookie });
      expect(Object.keys(pair.body).sort()).toEqual(["mockupKey", "paired", "remote", "signedOut"]);
      expect(h.db.listPhones().map((p) => ({ ...p, lastSeenAt: "" }))).toEqual(before.map((p) => ({ ...p, lastSeenAt: "" })));
      expect(h.pushService.requests.filter((r) => r.headers.Urgency === "high")).toEqual([]);
    });

    it("refuses a paired phone's cookie over plain http, from another site and from a sandboxed page", async () => {
      const a = await h.pairSubscribedPhone();
      const before = h.db.listPhones();
      const self = `${MESHNET_IP}:${h.remotePort}`;
      for (const [method, route] of ROUTES) {
        const plain = await h.plain(method, route, { cookie: a.cookie, json: a.sub.json });
        expect(plain.status, `plain ${method} ${route}`).toBe(403);
        for (const origin of ["null", "https://evil.example", `http://${self}`, `https://${MESHNET_IP}`, `https://${self}.evil.example`, `https://127.0.0.1:${h.remotePort}`, `https://${self}/`]) {
          const r = await h.phone(method, route, { cookie: a.cookie, headers: { origin }, json: { ...a.sub.json, notify: { enabled: false } } });
          expect(r.status, `${origin} ${method} ${route}`).toBe(403);
        }
        const own = await h.phone(method, route, { cookie: a.cookie, headers: { origin: `https://${self}` }, ...(method === "PATCH" ? { json: {} } : method === "PUT" ? { json: a.sub.json } : {}) });
        expect(own.status, `own ${method} ${route}`).toBe(200);
        expect(own.headers["access-control-allow-origin"], `${method} ${route}`).toBeUndefined();
      }
      // DELETE and the test did run for the phone's own origin, and nothing else did.
      expect(h.db.listPhones()[0]!.notify).toEqual(before[0]!.notify);
    });

    it("keeps the cookie HttpOnly, Secure and SameSite=Strict when a phone's own route renews it", async () => {
      const a = await h.pairSubscribedPhone();
      h.clock.advance(61_000);
      const r = await h.phone("GET", "/api/phone", { cookie: a.cookie });
      const setCookie = String(([] as string[]).concat(r.headers["set-cookie"] ?? [])[0] ?? "");
      expect(setCookie.startsWith(`${h.cookieName}=${a.cookie}; `)).toBe(true);
      for (const part of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) expect(setCookie).toContain(part);
      expect(r.text).not.toContain(a.cookie.split(".")[1]!);
    });
  });
});

// ---------- The notifier on its own ----------

describe("attacks on the phones' notifier", () => {
  const SETTLE = 3000;
  const keyState = loadPushKeys(memoryPushKeyStore(createPushKeys()));
  const wait = (id: string, over: Partial<PhoneWait> = {}): PhoneWait => ({
    key: `card:${id}@2026-12-02T10:00:00.000Z`, kind: "your-turn", projectId: "p1",
    values: { project: "flux", card: `Card ${id}`, what: "Reply to the product owner, or say Good.", lane: "Refine", kind: "Your turn in a chat" },
    path: `/cards/${id}`, group: `hive-${id}`, ...over,
  });

  let db: HiveDb;
  let hub: EventHub;
  let events: HiveEvent[];
  let service: FakePushService;
  let phones: PhoneNotifier;
  let logs: string[];
  let current: { keys: Set<string>; quiet: boolean; status: string };

  const make = (fetch: PushFetch = service.fetch) => {
    const made = new PhoneNotifier({ db, hub, keys: keyState, fetch, settleMs: SETTLE, log: (line) => logs.push(line) });
    made.onWake(() => made.check(current));
    return made;
  };
  const addPhone = (id: string, notify?: PhoneNotifyPatch, sub = fakeSubscription()): FakeSubscription => {
    db.insertPhone({
      id, name: "Android · Chrome", secretHash: `h-${id}`, mockupKey: `k-${id}`, pairedAt: "2026-12-02T09:00:00.000Z",
      lastSeenAt: "2026-12-02T09:00:00.000Z",
    });
    db.setPhonePush(id, { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth });
    if (notify) db.setPhoneNotify(id, notify);
    return sub;
  };
  const opened = (sub: FakeSubscription) => service.opened(sub).map((o) => o.payload);
  const flush = async () => {
    await vi.advanceTimersByTimeAsync(0);
    await phones.idle();
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse("2026-12-02T10:00:00.000Z") });
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "flux", path: "/x/flux", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    hub = new EventHub();
    events = [];
    hub.subscribe((e) => events.push(e));
    service = new FakePushService();
    logs = [];
    current = { keys: new Set(), quiet: false, status: "Idle" };
    phones = make();
  });
  afterEach(() => {
    phones.close();
    try {
      db.close();
    } catch {
      // A test closed it already.
    }
    vi.useRealTimers();
  });

  describe("sign-out", () => {
    it.each([
      ["Sign out all phones", (remote: RemoteAccess) => void remote.signOutAll()],
      ["Remote access off", (remote: RemoteAccess) => remote.setOn(false)],
    ])("%s leaves no held wait, status timer or later wait that still reaches a phone, the same one paired again included", async (_what, signOut) => {
      const remote = new RemoteAccess({ db, hub, port: 0, signedOut: (rows) => phones.signedOut(rows), log: () => {} });
      const lineOn = addPhone("a");
      const lineOff = addPhone("b", { status: false });
      const off = addPhone("c", { enabled: false });
      // A status on its way (not yet settled), a wait held by Stay quiet, and a status due again in 30 s.
      current = { keys: new Set([wait("1").key]), quiet: true, status: "1 needs you" };
      phones.check(current);
      await vi.advanceTimersByTimeAsync(SETTLE);
      await phones.idle();
      phones.deliver(wait("1"), { quiet: true });
      current = { ...current, status: "1 working · 1 needs you" };
      phones.check(current);
      expect(opened(lineOn)).toEqual([{ type: "status", status: "1 needs you" }]);

      await signOut(remote);
      await flush();
      expect(db.listPhones()).toEqual([]);
      expect(opened(lineOn)).toEqual([{ type: "status", status: "1 needs you" }, { type: "status", status: SIGNED_OUT_STATUS }]);
      expect(opened(lineOff)).toEqual([]);
      expect(opened(off)).toEqual([]);
      const after = service.requests.length;

      // Everything that could still fire: Stay quiet lifts, the hold runs out, the status changes, a new wait comes.
      current = { keys: new Set([wait("1").key, wait("2").key]), quiet: false, status: "2 working · 2 need you" };
      phones.check(current);
      phones.deliver(wait("2"), { quiet: false });
      phones.deliver(wait("3"), { quiet: true });
      await vi.advanceTimersByTimeAsync(HOLD_MS * 3 + STATUS_GAP_MS * 3);
      await phones.idle();
      expect(service.requests).toHaveLength(after);

      // The same phone, paired again: a new row, with no subscription until it hands one in.
      db.insertPhone({ id: "a2", name: "Android · Chrome", secretHash: "h-a2", mockupKey: "k-a2", pairedAt: "2026-12-02T11:00:00.000Z", lastSeenAt: "2026-12-02T11:00:00.000Z" });
      current = { ...current, status: "3 working" };
      phones.check(current);
      phones.deliver(wait("4"), { quiet: false });
      await vi.advanceTimersByTimeAsync(HOLD_MS + STATUS_GAP_MS);
      await phones.idle();
      expect(service.requests).toHaveLength(after);
      // Its browser hands in the subscription it already had: it gets the status once and waits from now on, never
      // the waits that were held or sent for the row that's gone.
      expect(phones.subscribe("a2", lineOn.json)).toMatchObject({ subscribed: true });
      current = { keys: new Set([...current.keys, wait("5").key]), quiet: false, status: "3 working" };
      phones.check(current);
      phones.deliver(wait("5"), { quiet: false });
      await vi.advanceTimersByTimeAsync(HOLD_MS * 2);
      await phones.idle();
      expect(opened(lineOn).slice(2)).toEqual([
        { type: "status", status: "3 working" },
        expect.objectContaining({ type: "wait", path: "/cards/5", status: "3 working" }),
      ]);
      await remote.stop();
      expect(unhandled).toEqual([]);
    });

    it("lets a push that was in flight at sign-out change nothing when its answer comes, for a row paired again on the same subscription", async () => {
      const pending: { url: string; resolve(status: number): void; fail(error: Error): void }[] = [];
      const slow: PushFetch = (url) => new Promise((resolve, reject) => {
        pending.push({ url, resolve: (status) => resolve({ status, body: null }), fail: reject });
      });
      phones.close();
      phones = make(slow);
      const remote = new RemoteAccess({ db, hub, port: 0, signedOut: (rows) => phones.signedOut(rows), log: () => {} });
      const sub = addPhone("a");
      current = { keys: new Set([wait("1").key]), quiet: false, status: "1 needs you" };
      phones.check(current);
      phones.deliver(wait("1"), { quiet: false });
      phones.deliver(wait("2"), { quiet: false });
      expect(pending).toHaveLength(2);

      remote.signOutAll();
      expect(pending).toHaveLength(3); // The last status.
      addPhone("a2", undefined, sub);
      const before = db.phone("a2")!;
      events.length = 0;
      // The push service answers late: gone, refused, and not at all.
      pending[0]!.resolve(410);
      pending[1]!.resolve(403);
      pending[2]!.fail(new TypeError("fetch failed"));
      await flush();
      expect(db.phone("a2")).toEqual(before);
      expect(db.listPhones()).toHaveLength(1);
      expect(events).toEqual([]);
      await remote.stop();
      expect(unhandled).toEqual([]);
    });
  });

  describe("timers and late answers", () => {
    it("doesn't let a wake that throws, or a closed database, out of its timer", async () => {
      addPhone("a");
      phones.onWake(() => {
        throw new Error("boom");
      });
      current = { keys: new Set([wait("1").key]), quiet: true, status: "1 needs you" };
      phones.check(current);
      phones.deliver(wait("1"), { quiet: true });
      await expect(vi.advanceTimersByTimeAsync(HOLD_MS + 1)).resolves.toBeDefined();
      expect(logs.some((line) => line.includes("a check failed: boom"))).toBe(true);

      // The database goes away under a pending timer and a pending push, as it does when the hive stops.
      const pending: ((status: number) => void)[] = [];
      phones.close();
      phones = make((_url) => new Promise((resolve) => pending.push((status) => resolve({ status, body: null }))));
      phones.check(current);
      phones.deliver(wait("2"), { quiet: false });
      phones.deliver(wait("3"), { quiet: true });
      expect(pending.length).toBeGreaterThan(0);
      db.close();
      for (const answer of pending) answer(410);
      await expect(vi.advanceTimersByTimeAsync(HOLD_MS * 2)).resolves.toBeDefined();
      await phones.idle();
      expect(unhandled).toEqual([]);
    });

    it("never holds one phone's notification back for another phone's push that hangs", async () => {
      phones.close();
      let hung = "";
      phones = make((url, init) => (url === hung ? new Promise(() => {}) : service.fetch(url, init)));
      const stuck = addPhone("a", { status: false });
      const fine = addPhone("b", { status: false });
      hung = new URL(stuck.endpoint).href;
      phones.deliver(wait("1"), { quiet: false });
      await vi.advanceTimersByTimeAsync(0);
      expect(opened(fine)).toEqual([expect.objectContaining({ type: "wait", path: "/cards/1" })]);
    });

    it("seals whatever a card, a project or a session is called into one record a phone can open", async () => {
      const sub = addPhone("a");
      current = { keys: new Set(), quiet: false, status: "12 working · 34 need you" };
      phones.check(current);
      const nasty = [
        "\u0001".repeat(5000), "\ud800".repeat(5000), "\udfff\ud800".repeat(2500), "\"\\".repeat(5000), "\u{1F600}".repeat(5000), "\u6F22".repeat(5000),
        "{project}{card}{what}{lane}{kind}".repeat(200), "</script><script>alert(1)</script>".repeat(100), "\r\nTopic: evil\r\nX: ".repeat(300),
        "\u202E\u2066".repeat(2500), "\u0000", "",
      ];
      let n = 0;
      for (const text of nasty) {
        const id = String(++n);
        phones.deliver(wait(id, { values: { project: text, card: text, what: text, lane: text, kind: text } }), { quiet: false });
      }
      await flush();
      const sent = service.opened(sub).filter((o) => o.payload.type === "wait");
      expect(sent).toHaveLength(nasty.length);
      for (const { request, payload } of sent) {
        // One record under the 4096 the header names, and plaintext within the limit.
        expect(request.body.length).toBeLessThanOrEqual(4096);
        expect(Buffer.byteLength(JSON.stringify(payload))).toBeLessThanOrEqual(MAX_PLAINTEXT);
        expect(payload).toMatchObject({ type: "wait", tag: expect.stringMatching(/^hive-\d+$/), path: expect.stringMatching(/^\/cards\/\d+$/), status: "12 working · 34 need you" });
        expect(typeof payload.title).toBe("string");
        // The words never become a header.
        expect(Object.keys(request.headers).sort()).toEqual(["Authorization", "Content-Encoding", "Content-Type", "TTL", "Urgency"]);
        for (const value of Object.values(request.headers)) expect(value).not.toMatch(/[\r\n]|evil/);
      }
      expect(unhandled).toEqual([]);
    });
  });

  describe("what the push service can tell", () => {
    // HOLE (low): the status line can be read off the size of its push. A status-only push is `{"type":"status",
    // "status":"…"}` sealed with no padding, so its body is 86 + 17 + the JSON's bytes, and it's marked for the push
    // service by `Topic: hive-status` and `Urgency: normal`. "Idle", "N working", "N needs you", "N need you" and
    // "N working · M needs you" all differ in length, so Google's push service learns, at every change, whether your
    // hive is idle, working, or waiting for you (and whether one card or several wait), without opening anything.
    // The spec's goal is "Send nothing a push service can read", and its allowance is "roughly how large": here the
    // size is the content. RFC 8291 section 4 recommends padding for exactly this; a fix pads every status (or every
    // push) to one fixed plaintext length, with the zero bytes aes128gcm allows after the 0x02 delimiter.
    it("can't tell what the status line says from the size of its push", async () => {
      const sub = addPhone("a");
      const sizes: [string, number][] = [];
      for (const text of ["Idle", "1 working", "1 needs you", "2 need you", "1 working · 1 needs you", "3 working · 2 need you"]) {
        current = { keys: new Set(), quiet: false, status: text };
        phones.check(current);
        await vi.advanceTimersByTimeAsync(STATUS_GAP_MS + SETTLE);
        await phones.idle();
        const last = service.opened(sub).at(-1)!;
        expect(last.payload).toEqual({ type: "status", status: text });
        expect(last.request.headers).toMatchObject({ Topic: "hive-status", Urgency: "normal" });
        sizes.push([text, last.request.body.length]);
      }
      // "Signed out on your desktop" is a status too, and tells the push service a phone was just signed out.
      // As RemoteAccess does it: the rows go right after the notifier has heard of them.
      phones.signedOut(db.listPhones());
      db.deletePhones();
      await flush();
      const signedOut = service.opened(sub).at(-1)!;
      expect(signedOut.payload).toEqual({ type: "status", status: SIGNED_OUT_STATUS });
      sizes.push([SIGNED_OUT_STATUS, signedOut.request.body.length]);
      expect(new Set(sizes.map(([, size]) => size)).size, `sizes on the wire: ${JSON.stringify(sizes)}`).toBe(1);
    });
  });
});
