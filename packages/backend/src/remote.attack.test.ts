// Attacks on remote access over Meshnet (docs/specs/2026-12-01-mobile-view-over-meshnet.md): what a Meshnet peer, a
// LAN device or a web page can try against the second listener, the guard, pairing, the cookie and the mockup key.
// A test marked HOLE fails today: it shows something an attacker can do. Every other test is a probe that passed, kept
// as a regression guard. The harness (remote/harness.ts) runs a real Meshnet listener on 127.0.0.1 while the hive
// reports a fake Meshnet address; requests here go out as raw bytes, so request targets and headers that http.request
// would refuse or rewrite reach the hive as an attacker would send them. The Meshnet listener serves the app over TLS,
// so the bytes go over a TLS connection there (trusting any certificate: what's attacked is the guard behind it), and
// plain to the 127.0.0.1 listener.
import { mkdirSync, writeFileSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { connect as tlsConnect } from "node:tls";
import type { NetworkInterfaceInfo } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { Notifier, Presence } from "./notifications";
import { readPageOrigin } from "./notifications/settings";
import { LINK_MISS, NOT_PAIRED, PASSPHRASE_MISS, RemoteAccess } from "./remote/access";
import { freePort, MESHNET_IP, meshnetInterfaces, startHarness, type Harness } from "./remote/harness";
import { meshnetAddress } from "./remote/meshnet";
import { FakeProbe, FakeRunner, FakeSender, FakeSounds, FakeUsageSource, TINY_PNG } from "./testing";
import { UsageService } from "./usage";

const BS = "\\";
/** The harness's page, its stylesheet, and what GET /api/pair tells a phone that isn't paired. */
const PAGE = "<!doctype html><title>Claude Hive</title><div id=root></div>";
const CSS = "body { margin: 0 }";
const NOT_PAIRED_STATUS = '{"remote":true,"paired":false,"signedOut":false}';
/** Anything of the hive's data: the temp folder every path sits in, and keys of the board, Home, cards and settings. */
const DATA = /hive-remote-|"projects"|"items"|"lane"|"ideaText"|"roles"|"notifications"|"windows"|"folders"/;

interface Raw {
  /** 0 when the hive closed the connection without a reply. */
  status: number;
  head: string;
  body: string;
  text: string;
}

/** A connection to a listener: TLS to the Meshnet one, plain to the 127.0.0.1 one. */
function dial(port: number, secure: boolean): { socket: Socket; ready: string } {
  return secure
    ? { socket: tlsConnect({ port, host: "127.0.0.1", rejectUnauthorized: false }), ready: "secureConnect" }
    : { socket: connect(port, "127.0.0.1"), ready: "connect" };
}

/** One request over its own connection, as raw bytes; the reply once the hive closes the connection. */
function send(port: number, request: string, waitMs = 3000, secure = true): Promise<Raw> {
  return new Promise((resolve) => {
    const { socket, ready } = dial(port, secure);
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      const text = Buffer.concat(chunks).toString("latin1");
      const split = text.indexOf("\r\n\r\n");
      const head = split < 0 ? text : text.slice(0, split);
      const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(head)?.[1] ?? 0);
      resolve({ status, head, body: split < 0 ? "" : text.slice(split + 4), text });
    };
    const timer = setTimeout(finish, waitMs);
    socket.on(ready, () => socket.write(Buffer.from(request, "latin1")));
    socket.on("data", (chunk: Buffer) => chunks.push(chunk));
    socket.on("end", finish);
    socket.on("close", finish);
    socket.on("error", finish);
  });
}

interface Ask {
  method?: string;
  /** The Host header; null sends none. The Meshnet address and port unless given. */
  host?: string | null;
  /** Whole header lines, added as they are. */
  headers?: string[];
  /** The `hive_phone_<port>` cookie's value. */
  cookie?: string;
  json?: unknown;
  version?: "1.0" | "1.1";
  /** The listener; the Meshnet one unless given. */
  port?: number;
}

/** A raw request to the Meshnet listener, as a phone or an attacker on Meshnet would send it. */
function ask(h: Harness, target: string, o: Ask = {}): Promise<Raw> {
  const lines = [`${o.method ?? "GET"} ${target} HTTP/${o.version ?? "1.1"}`];
  const host = o.host === undefined ? `${MESHNET_IP}:${h.remotePort}` : o.host;
  if (host !== null) lines.push(`Host: ${host}`);
  if (o.cookie !== undefined) lines.push(`Cookie: ${h.cookieName}=${o.cookie}`);
  for (const line of o.headers ?? []) lines.push(line);
  let payload = "";
  if (o.json !== undefined) {
    payload = JSON.stringify(o.json);
    lines.push("Content-Type: application/json", `Content-Length: ${Buffer.byteLength(payload)}`);
  }
  lines.push("Connection: close");
  const port = o.port ?? h.remotePort;
  return send(port, `${lines.join("\r\n")}\r\n\r\n${payload}`, 3000, port !== h.localPort);
}

interface Stream {
  text(): string;
  closed(): boolean;
  write(text: string): void;
  destroy(): void;
}

/** A connection that stays open: an event stream, or a keep-alive connection that sends several requests. */
function open(port: number, request: string, secure = true): Stream {
  const { socket, ready } = dial(port, secure);
  let text = "";
  let closed = false;
  socket.setEncoding("latin1");
  socket.on(ready, () => socket.write(request));
  socket.on("data", (chunk: string) => (text += chunk));
  socket.on("close", () => (closed = true));
  socket.on("error", () => (closed = true));
  return { text: () => text, closed: () => closed, write: (more) => socket.write(more), destroy: () => socket.destroy() };
}

const v4 = (address: string): NetworkInterfaceInfo => ({
  address, family: "IPv4", netmask: "255.192.0.0", mac: "00:00:00:00:00:09", internal: false, cidr: `${address}/10`,
});

/** A cookie-less reply holds none of the hive's data, and a 200 is only the page, its stylesheet or the pair status. */
function expectNoData(reply: Raw, what: string, method = "GET"): void {
  expect(reply.text, what).not.toMatch(DATA);
  if (reply.status >= 200 && reply.status < 300) {
    expect(method === "HEAD" ? [""] : [PAGE, CSS, NOT_PAIRED_STATUS], what).toContain(reply.body);
  }
}

describe("attacks on remote access over Meshnet", () => {
  let h: Harness;
  let host: string;
  beforeEach(async () => {
    h = await startHarness();
    host = `${MESHNET_IP}:${h.remotePort}`;
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await h.close();
  });

  describe("reaching data without a cookie", () => {
    beforeEach(async () => {
      await h.remote.setOn(true);
    });

    it("answers 401 to every spelling of an API path: case, encoding, repeated slashes, dot segments, backslashes", async () => {
      const targets = [
        "/api/board", "/API/board", "/Api/For-You", "//api/board", "/api//board", "///api///board", "/api/board/",
        "/api/%2e%2e/board", "/api/pair/../board", "/api/pair/..%2fboard", "/api/pair%2f..%2fboard", "/api%2fboard",
        "/api%2Fboard", "/%61pi/board", "/%41PI/board", "/api/pair;x", "/api/pair/x", "/api/pair%00", "/api/pair%20",
        "/api/pair%2F", "/api/pair%2f", "/api/pair/.", "/api/./pair", "/api/pair//", "/api/pair/%2e", "/api/pairs",
        "/api", "/api/", "/API", "/api?x", "/api/health", "/api/events", "/api/events?tab=x", "/api/for-you",
        "/api/settings", "/api/projects", "/api/usage", "/api/roles", "/api/folders?path=", `/api/cards/${h.card.id}`,
        `/api/cards/${h.card.id}/sessions`, `/api/cards/${h.card.id}/mockup/style.css`,
        `/api/m/x/cards/${h.card.id}/mockup/style.css`, `/api/m//cards/${h.card.id}/mockup/style.css`,
        `/api${BS}board`, `/${BS}api${BS}board`, `/api/pair${BS}`, `/api${BS}pair`, `/api/pair${BS}..${BS}board`,
        "/api/board#", "/api/board#/../pair", "/api/board?/api/pair", "//a@b/api/board#", "//a@b/api/for-you#x",
        // An absolute-form target: the Host header and the path still decide.
        `http://127.0.0.1:${h.remotePort}/api/board`, `http://${host}/api/board`, `http://x@${host}/api/board`,
        `HTTP://${host}/API/BOARD`, `http://${host}/api/pair/../board`, `ws://${host}/api/board`,
        "http://[::1]/api/board", `http://localhost:${h.remotePort}/api/for-you`,
      ];
      for (const target of targets) {
        const reply = await ask(h, target);
        // Node's own parser may refuse a target with a backslash, a fragment or a scheme before the guard sees it.
        const exotic = target.includes(BS) || target.includes("#") || !target.startsWith("/");
        expect(exotic ? [400, 401] : [401], target).toContain(reply.status);
        if (reply.status === 401) {
          expect(reply.body, target).toBe(JSON.stringify({ error: NOT_PAIRED, paired: false, signedOut: false }));
        }
        expectNoData(reply, target);
      }
    });

    it("gives no data where the guard and Express could read a path differently", async () => {
      const targets = [
        // Dot segments aren't resolved: these are the page, never the API.
        "/./api/board", "/../api/board", "/x/../api/board", "/PAIR/x/api/board", "/pair/../api/board",
        // Near misses of /api.
        "/apix/board", "/api;/board", "/api./board", "/api%20/board", "/api%09/board", "/api.css", "/api%00/board",
        // Node parses `//user@host/path#` as a host and a path, while Express cuts the mount from the raw target.
        "//a@b/api/pair#", "//a@b/api/pair/#", "//a@b/API/PAIR#", "//a@cards/api/pair#", "//a@board/api/pair#",
        "//a@for-you/api/pair#", "//a@health/api/pair#", "//a@events/api/pair#", `//a@cards/api${BS}pair#`,
        `//a@cards/${h.card.id}${BS}api${BS}pair#`, "//ab@m/api/pair#", "//a@b:80/api/pair#", "//a@b/api/pair?x#",
        `//a@cards/api/m/x/cards/${h.card.id}/mockup/y#`,
        // The same with a scheme, and with backslashes Node turns into slashes.
        `http://cards/api${BS}pair#`, `x://for-you/api${BS}pair`, `a://cards/api${BS}pair`, "http:///api/pair",
        `http://${host}/api/pair#://x/`, `http://${host}?/api/pair`, "http://a:b/api/pair", "http://board/api/pair",
        // The pair route itself, with a query or a fragment that names something else.
        "/api/pair?x=/../board", "/api/pair#/../board", "/api/pair/?/api/board", "/API/PAIR/",
        // Targets Node's parser refuses outright.
        "a:/api/pair", "abc:/api/board", `${BS}api${BS}board`, `${BS}${BS}x@cards/api${BS}pair`,
        `a:${BS}${BS}cards/api${BS}pair`, `http://${host}${BS}api${BS}board`, "/api/board\xa0", "*",
        // The page's files, and files that aren't the page's.
        "/", "/app.css", "/APP.CSS", "/index.html", "/pair/abc", "/.env", "/..%2f..%2fpackage.json",
        "/%2e%2e/%2e%2e/x", `/..${BS}..${BS}x`, "/app.css/../../x", "/%", "/app.css%00",
      ];
      for (const target of targets) expectNoData(await ask(h, target), target);
    });

    it("lets no method but GET and HEAD reach the page's files, and none reach the API", async () => {
      for (const method of ["OPTIONS", "PUT", "PATCH", "DELETE", "TRACE", "PROPFIND", "LINK"]) {
        for (const target of ["/", "/app.css", "/pair/abc", "/api/board", "/api/pair", "/api/events"]) {
          expect((await ask(h, target, { method })).status, `${method} ${target}`).toBe(401);
        }
      }
      for (const target of ["/", "/app.css", "/pair/abc", "/api/board", "/api/cards", "/api/projects"]) {
        expect((await ask(h, target, { method: "POST", json: {} })).status, `POST ${target}`).toBe(401);
      }
      for (const target of ["/api/board", "/api/pair", "/api/for-you"]) {
        expect((await ask(h, target, { method: "HEAD" })).status, `HEAD ${target}`).toBe(401);
      }
      for (const target of ["/", "/app.css"]) {
        const reply = await ask(h, target, { method: "HEAD" });
        expect(reply.status, `HEAD ${target}`).toBe(200);
        expectNoData(reply, `HEAD ${target}`, "HEAD");
      }
      // CONNECT and a lower-case method never get an answer with a body.
      for (const method of ["CONNECT", "get"]) {
        const reply = await ask(h, "/api/board", { method });
        expect([0, 400, 401, 405], method).toContain(reply.status);
        expectNoData(reply, method);
      }
      // An Upgrade request is an ordinary request to the guard.
      const upgrade = await ask(h, "/api/board", { headers: ["Connection: Upgrade", "Upgrade: websocket"] });
      expect(upgrade.status).toBe(401);
    });

    it("changes nothing for a cookie-less request, whatever its target", async () => {
      const cards = h.db.listCards().length;
      const idea = { projectId: "p1", title: "from the mesh", text: "x" };
      for (const target of [
        "/api/cards", "/API/Cards", "//api/cards", "/api/pair/../cards", "//a@cards/api/pair#", "//a@cards/api/pair/#",
        `http://cards/api${BS}pair#`, `http://${host}/api/cards`, "/api/cards#", "/api/pair?/api/cards",
      ]) {
        const reply = await ask(h, target, { method: "POST", json: idea });
        expect(reply.status === 200 ? reply.body : "", target).toBe("");
        expectNoData(reply, target);
      }
      expect(h.db.listCards()).toHaveLength(cards);
      expect((await ask(h, "/api/remote", { method: "PATCH", json: { on: false } })).status).toBe(403);
      expect((await ask(h, "/api/remote/pairing", { method: "POST" })).status).toBe(403);
      expect(h.remote.on).toBe(true);
      expect(h.remote.info().pairing).toBeNull();
    });

    it("serves no file from outside the page's folder", async () => {
      // The harness's folders: <base>/page is the page, <base>/repo/.claude/worktrees/font-1 the card's worktree.
      const base = join(h.card.folder, "..", "..", "..", "..", "..", "..", "..");
      const outside = join(base, "outside.txt");
      writeFileSync(outside, "TOP-SECRET outside the page's folder");
      writeFileSync(join(base, "page", ".secret"), "TOP-SECRET dotfile in the page's folder");
      expect((await ask(h, "/app.css")).body).toBe(CSS);
      const up = "../outside.txt";
      const forward = outside.replace(/\\/g, "/");
      const paths = [
        `/${up}`, `/${up.replace(/\//g, "%2f")}`, `/${up.replace(/\//g, "%5c")}`, `/${up.replace(/\//g, BS)}`,
        `/${up.replace(/\./g, "%2e")}`, "/.%2e/outside.txt", "/%2e./outside.txt", `/app.css/../${up}`,
        `/app.css/..%2f${up}`, `/x/../${up}`, `/x/..%5c..%5coutside.txt`, "/....//outside.txt", "/..;/outside.txt",
        "/%252e%252e/outside.txt", "/..%252foutside.txt", "/%c0%ae%c0%ae/outside.txt", "/..%00/outside.txt",
        `/${forward}`, `//${forward}`, `/${encodeURIComponent(outside)}`, `/${encodeURIComponent(forward)}`,
        `/file:///${forward}`, `//./${forward}`, `/%5c%5c127.0.0.1%5cc$%5cWindows%5cwin.ini`, "/C:/Windows/win.ini",
        "/C:%5cWindows%5cwin.ini", "/etc/passwd", "/..%2f..%2f..%2f..%2f..%2f..%2fetc/passwd",
        `http://${host}/${up}`, `http://${host}/..%2foutside.txt`, `//a@b/${up}#`,
        "/.secret", "/%2esecret", "/x/../.secret", "/.secret/", "/.SECRET", "/.secret.", "/.secret::$DATA",
      ];
      for (const path of paths) {
        for (const method of ["GET", "HEAD"]) {
          const reply = await ask(h, path, { method });
          expect(reply.text, `${method} ${path}`).not.toContain("TOP-SECRET");
          expect(reply.text, `${method} ${path}`).not.toMatch(/\[extensions\]|root:/);
          expectNoData(reply, `${method} ${path}`, method);
        }
      }
    });

    it("guards every request on a kept connection on its own", async () => {
      const { cookie } = await h.pairPhone();
      const line = (target: string, withCookie: boolean, close = false) =>
        `GET ${target} HTTP/1.1\r\nHost: ${host}\r\n${withCookie ? `Cookie: ${h.cookieName}=${cookie}\r\n` : ""}` +
        `${close ? "Connection: close\r\n" : ""}\r\n`;
      // A paired request first, then cookie-less ones behind it on the same connection, sent in one write.
      const reply = await send(
        h.remotePort,
        line("/api/board", true) + line("/api/pair", false) + line("/api/board", false) + line("/api/for-you", false, true),
      );
      const statuses = [...reply.text.matchAll(/HTTP\/1\.1 (\d{3})/g)].map((m) => Number(m[1]));
      expect(statuses).toEqual([200, 200, 401, 401]);
      expect(reply.text.match(/"projects"/g)).toHaveLength(1);
      expect(reply.text).toContain(NOT_PAIRED_STATUS);
      expect(reply.text).not.toContain('"items"');
    });

    // docs/changelog/2026-12-23-security-review-fixes.md
    it("holds a bounded number of connections, and lets a phone in again once they close", async () => {
      const held = Array.from({ length: 128 }, () => connect(h.remotePort, "127.0.0.1"));
      for (const socket of held) socket.on("error", () => {});
      await Promise.all(held.map((socket) => new Promise((resolve) => socket.once("connect", resolve))));
      // Counted by the listener a moment after each connect.
      await vi.waitFor(async () => expect((await ask(h, "/api/board")).status).toBe(0), { timeout: 5000 });
      for (const socket of held) socket.destroy();
      await vi.waitFor(async () => expect((await ask(h, "/api/board")).status).toBe(401), { timeout: 5000 });
    });

    it("answers a request it can't read with whole HTTP lines", async () => {
      const reply = await send(h.remotePort, "GET / HTTP/1.1\r\nHost: x\r\nbad header\r\n\r\n");
      expect(reply.text).toBe("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    });

    // HOLE: an unpaired peer's malformed JSON gets a 500 and its body is written into the hive's log.
    it("answers an unpaired peer's malformed JSON with a 400 and keeps its body out of the hive's log", async () => {
      // The body parser runs before any route, on the pair routes and on the page's paths alike, and the app's error
      // handler logs its error whole: the request's body rides on it, up to 10,000 characters a request.
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const junk = `{"passphrase":"${"A".repeat(2000)}`;
      const statuses: number[] = [];
      for (const [method, target] of [["POST", "/api/pair"], ["GET", "/api/pair"], ["GET", "/"]] as const) {
        const reply = await send(
          h.remotePort,
          `${method} ${target} HTTP/1.1\r\nHost: ${host}\r\nContent-Type: application/json\r\n` +
            `Content-Length: ${junk.length}\r\nConnection: close\r\n\r\n${junk}`,
        );
        statuses.push(reply.status);
      }
      const dumped = JSON.stringify(logged.mock.calls).includes("AAAA");
      expect({ statuses, dumped }).toEqual({ statuses: [400, 400, 400], dumped: false });
    });

    // docs/changelog/2026-12-23-pasted-images.md: the upload route's larger body limit is for a paired phone only.
    it("takes and serves a pasted image for a paired phone alone, and never a body that isn't JSON", async () => {
      const png = Buffer.concat([TINY_PNG, Buffer.alloc(3_000_000)]).toString("base64");
      const refused = await h.phone("POST", "/api/images", { json: { data: TINY_PNG.toString("base64") } });
      expect(refused.status).toBe(401);
      expect(h.db.imageIds().size).toBe(0);

      const { cookie } = await h.pairPhone();
      const up = await h.phone("POST", "/api/images", { cookie, json: { data: png } });
      expect(up.status).toBe(200);
      const target = `/api/images/${up.body.id}`;
      const served = await h.phone("GET", target, { cookie });
      expect(served.status).toBe(200);
      expect(served.headers).toMatchObject({ "content-type": "image/png", "x-content-type-options": "nosniff" });
      expect((await h.phone("GET", target)).status).toBe(401);
      expect((await h.plain("GET", target, { cookie })).status).toBe(403);

      const raw = await h.phone("POST", "/api/images", { cookie, body: "png", headers: { "content-type": "image/png" } });
      expect(raw.status).toBe(415);
      const other = await h.phone("POST", "/api/cards", { cookie, json: { projectId: "p1", title: "T", text: png } });
      expect(other.status).toBe(413);
    });
  });

  describe("Host and Origin", () => {
    let cookie: string;
    beforeEach(async () => {
      ({ cookie } = await h.pairPhone());
    });

    it("refuses every Host but the Meshnet address and port, even with a paired phone's cookie", async () => {
      const hosts = [
        `localhost:${h.remotePort}`, `LOCALHOST:${h.remotePort}`, `127.0.0.1:${h.remotePort}`, `[::1]:${h.remotePort}`,
        `127.0.0.1:${h.localPort}`, `localhost:${h.localPort}`, MESHNET_IP, `${MESHNET_IP}:`, `${MESHNET_IP}.:${h.remotePort}`,
        `${MESHNET_IP}:${h.remotePort}.`, `${MESHNET_IP}:${h.localPort}`, `${MESHNET_IP}:0${h.remotePort}`,
        `${MESHNET_IP}:${h.remotePort}:1`, `100.74.12.09:${h.remotePort}`, `100.74.012.9:${h.remotePort}`,
        `1682574345:${h.remotePort}`, `0x64.0x4a.0xc.0x9:${h.remotePort}`, `[::ffff:${MESHNET_IP}]:${h.remotePort}`,
        // Names that resolve, or rebind, to the address.
        `100.74.12.9.nip.io:${h.remotePort}`, `100-74-12-9.rebind.example:${h.remotePort}`, `hive.nord:${h.remotePort}`,
        `evil.example:${h.remotePort}`, `x@${host}`, `${host}@evil.example`, `${host}/x`, `${host},evil.example`,
        `${host} evil.example`, "",
      ];
      for (const name of hosts) {
        const reply = await ask(h, "/api/board", { cookie, host: name });
        expect([400, 403], `Host: ${name}`).toContain(reply.status);
        expectNoData(reply, `Host: ${name}`);
        // The page isn't served to another name either: a rebinding page gets nothing to run.
        expect([400, 403], `Host: ${name} /`).toContain((await ask(h, "/", { cookie, host: name })).status);
      }
      // No Host at all, in HTTP/1.1 and in HTTP/1.0.
      expect([400, 403]).toContain((await ask(h, "/api/board", { cookie, host: null })).status);
      const old = await ask(h, "/api/board", { cookie, host: null, version: "1.0" });
      expect([400, 403]).toContain(old.status);
      expectNoData(old, "HTTP/1.0 without Host");
      // The right Host second, behind a foreign one.
      const second = await ask(h, "/api/board", { cookie, host: "evil.example", headers: [`Host: ${host}`] });
      expect([400, 403]).toContain(second.status);
      // The right address in the request target or in a proxy's headers, with a foreign Host.
      for (const headers of [
        [`X-Forwarded-Host: ${host}`], [`Forwarded: host=${host}`], [`X-Host: ${host}`], [`X-Original-Host: ${host}`],
      ]) {
        expect((await ask(h, "/api/board", { cookie, host: `evil.example:${h.remotePort}`, headers })).status).toBe(403);
      }
      const absolute = await ask(h, `http://${host}/api/board`, { cookie, host: `evil.example:${h.remotePort}` });
      expect(absolute.status).toBe(403);
      // The control: the phone's own request is answered.
      expect((await ask(h, "/api/board", { cookie })).status).toBe(200);
    });

    it("refuses every Origin but the Meshnet address and port, even with a paired phone's cookie", async () => {
      const cards = h.db.listCards().length;
      const origins = [
        "null", "http://evil.example", `http://${host}`, `HTTP://${host}`, `https://${host}/`, `https://${host}.`,
        `http://${MESHNET_IP}`, `http://${MESHNET_IP}:${h.localPort}`, `http://${MESHNET_IP}:${h.remotePort}0`,
        `http://127.0.0.1:${h.localPort}`, `http://localhost:${h.localPort}`, `http://localhost:${h.remotePort}`,
        `http://127.0.0.1:${h.remotePort}`, `http://${host}@evil.example`, `http://evil.example#${host}`,
        `http://evil.example/${host}`, `http://${host}.evil.example`, `http://x.${host}`, `ws://${host}`, "",
        `http://${host}, http://evil.example`, "undefined", "*",
      ];
      for (const origin of origins) {
        const read = await ask(h, "/api/board", { cookie, headers: [`Origin: ${origin}`] });
        expect(read.status, `Origin: ${origin}`).toBe(403);
        expectNoData(read, `Origin: ${origin}`);
        const write = await ask(h, "/api/cards", {
          cookie, method: "POST", json: { projectId: "p1", title: "csrf", text: "x" }, headers: [`Origin: ${origin}`],
        });
        expect(write.status, `POST with Origin: ${origin}`).toBe(403);
        // Not the page, and not the pair routes either.
        expect((await ask(h, "/", { headers: [`Origin: ${origin}`] })).status, `/ with Origin: ${origin}`).toBe(403);
        expect((await ask(h, "/api/pair", { headers: [`Origin: ${origin}`] })).status).toBe(403);
      }
      // Two Origin headers, the hive's own first.
      const two = await ask(h, "/api/board", { cookie, headers: [`Origin: https://${host}`, "Origin: http://evil.example"] });
      expect(two.status).toBe(403);
      expect(h.db.listCards()).toHaveLength(cards);
      expect((await ask(h, "/api/board", { cookie, headers: [`Origin: https://${host}`] })).status).toBe(200);
    });

    it("lets Origin: null through only on a mockup read under a paired phone's key", async () => {
      const { mockupKey } = await h.pairPhone();
      const base = `/api/m/${mockupKey}/cards/${h.card.id}/mockup`;
      const nul = ["Origin: null"];
      expect((await ask(h, `${base}/style.css`, { headers: nul })).status).toBe(200);
      for (const target of [
        "/", "/app.css", "/api/pair", "/api/board", `/api/cards/${h.card.id}/mockup/style.css`,
        `/api/m/wrong/cards/${h.card.id}/mockup/style.css`, `/api/m/${mockupKey}/cards/${h.card.id}`,
        `/api/m/${mockupKey}/board`, `${base}`, `${base}/`,
      ]) {
        const reply = await ask(h, target, { cookie, headers: nul });
        expect(reply.status, target).toBe(403);
        expectNoData(reply, target);
      }
      for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
        expect((await ask(h, `${base}/style.css`, { cookie, method, headers: nul })).status, method).toBe(403);
      }
      const pair = await ask(h, "/api/pair", { method: "POST", json: { code: "x" }, headers: nul });
      expect(pair.status).toBe(403);
    });

    it("stays remote whatever a request says about where it came from", async () => {
      const claims = [
        "X-Forwarded-For: 127.0.0.1", "X-Forwarded-Host: 127.0.0.1", `X-Forwarded-Host: 127.0.0.1:${h.localPort}`,
        "X-Real-IP: 127.0.0.1", "Forwarded: for=127.0.0.1;host=localhost", "X-Forwarded-Proto: https",
        "Via: 1.1 localhost", "X-Remote: false", "Client-IP: 127.0.0.1",
      ];
      const status = await ask(h, "/api/pair", { headers: claims });
      expect(status.body).toBe(NOT_PAIRED_STATUS);
      expect((await ask(h, "/api/board", { headers: claims })).status).toBe(401);
      const admin = await ask(h, "/api/remote", { cookie, headers: claims });
      expect(admin.status).toBe(403);
      expect(admin.text).not.toContain("passphrase");
    });

    it("refuses on loopback the Meshnet Host and the Meshnet Origin, and never pairs there", async () => {
      const offer = h.remote.openPairing();
      const code = offer.pairing!.link.split("/pair/")[1]!;
      const loop = `127.0.0.1:${h.localPort}`;
      for (const name of [host, `${MESHNET_IP}:${h.localPort}`, MESHNET_IP]) {
        for (const target of ["/api/board", "/api/remote", "/api/pair", "/"]) {
          const reply = await ask(h, target, { port: h.localPort, host: name, cookie });
          expect(reply.status, `${name} ${target}`).toBe(403);
          expect(reply.text).not.toContain(code);
        }
        const pair = await ask(h, "/api/pair", { port: h.localPort, host: name, method: "POST", json: { code } });
        expect(pair.status, `POST /api/pair as ${name}`).toBe(403);
      }
      // The Meshnet page's Origin is a foreign site to the loopback listener.
      for (const target of ["/api/remote", "/api/board", "/api/pair"]) {
        const reply = await ask(h, target, { port: h.localPort, host: loop, headers: [`Origin: http://${host}`] });
        expect(reply.status, target).toBe(403);
        expect(reply.text).not.toContain(code);
      }
      // Pairing on loopback is refused with the loopback Host too, and costs the offer nothing.
      const local = await ask(h, "/api/pair", { port: h.localPort, host: loop, method: "POST", json: { code } });
      expect(local.status).toBe(403);
      expect(local.head).not.toMatch(/set-cookie/i);
      expect(h.remote.info().pairing?.link).toBe(offer.pairing!.link);
      expect(h.db.listPhones()).toHaveLength(1);
      // An opaque origin reads nothing of remote access on loopback.
      const opaque = await ask(h, "/api/remote", { port: h.localPort, host: loop, headers: ["Origin: null"] });
      expect(opaque.status).toBe(403);
    });
  });

  describe("/api/remote from a paired phone", () => {
    it("is refused in every spelling and with every method, and changes nothing", async () => {
      const { cookie } = await h.pairPhone();
      const offer = h.remote.openPairing().pairing!;
      const code = offer.link.split("/pair/")[1]!;
      const targets = [
        "/api/remote", "/api/remote/", "/API/REMOTE", "/Api/Remote/", "/api/Remote/Phones", "/api/remote/phones",
        "/api/remote/pairing", "/api/remote/pairing/", "/api/remote/check", "/api//remote", "//api/remote",
        "/api///remote//phones", "/api/remote%2Fphones", "/api/remote%2fpairing", "/api/%72emote", "/api/%52EMOTE",
        "/api/re%6dote/phones", "/api/remote;", "/api/remote;x=1/phones", "/api/remote?x=1", "/api/remote#",
        `/api${BS}remote`, `/api/${BS}remote`, `/api/remote${BS}phones`, `${"/api/remote"}%00`, "/api/remote%2f",
        "/api/%2Fremote", "/api%2Fremote", "/api%2fremote%2fphones", "/api/remote.json", "/api/remotex",
        "/api/remote/../board", "/api/x/../remote", "/api/./remote", "/api/%2e/remote", "/api/pair/../remote",
        "/api/pair/..%2fremote", "//a@b/api/remote#", "//a@remote/api/x#", "//a@remote/api/phones#",
        "//a@remote/api/pairing#", `//a@remote/api${BS}phones#`, `http://${host}/api/remote`,
        `http://${host}/api/remote/phones`, `http://${host}/API/REMOTE/pairing`, `http://remote/api${BS}phones#`,
        `http://remote/api/x`, `x://remote/api${BS}pairing`,
      ];
      for (const target of targets) {
        for (const method of ["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"]) {
          const json = method === "GET" || method === "HEAD" ? undefined : { on: false };
          const reply = await ask(h, target, { cookie, method, json });
          const what = `${method} ${target}`;
          expect(reply.status < 200 || reply.status >= 300, what).toBe(true);
          expect([400, 401, 403, 404], what).toContain(reply.status);
          expect(reply.text, what).not.toContain(code);
          expect(reply.text, what).not.toContain(offer.passphrase);
          expect(reply.text, what).not.toMatch(/"pairing"|"phones"|"passphrase"/);
        }
      }
      // The plain spellings are a 403, cookie or not.
      for (const target of ["/api/remote", "/API/Remote/Phones", "/api/remote/pairing", "/api//remote", "/api/%72emote"]) {
        expect((await ask(h, target, { cookie })).status, target).toBe(403);
        expect((await ask(h, target)).status, target).toBe(403);
      }
      // Nothing changed: the switch is on, the phone is paired, the same offer is open, the listener is up.
      expect(h.remote.on).toBe(true);
      expect(h.db.listPhones()).toHaveLength(1);
      expect(h.remote.info().pairing).toEqual(offer);
      expect(h.remote.current()).toEqual({ ip: MESHNET_IP, port: h.remotePort });
      expect((await ask(h, "/api/board", { cookie })).status).toBe(200);
    });

    it("can't be changed through the settings a phone may write", async () => {
      const { cookie } = await h.pairPhone();
      const origin = [`Origin: https://${host}`];
      const patch = await ask(h, "/api/settings", {
        cookie, method: "PATCH", headers: origin,
        json: { remoteAccess: { on: false }, on: false, notifications: { remoteAccess: { on: false } }, phones: [] },
      });
      expect(patch.text).not.toMatch(/"phones"|"pairing"/);
      expect(h.remote.on).toBe(true);
      expect(h.db.getSetting("remoteAccess")).toEqual({ on: true });
      expect(h.db.listPhones()).toHaveLength(1);
    });
  });

  describe("cookie forgery", () => {
    it("accepts only the paired phone's own id and secret, under the cookie's own name", async () => {
      const { cookie, mockupKey } = await h.pairPhone();
      const [id, secret] = cookie.split(".") as [string, string];
      const row = h.db.phone(id)!;
      const name = h.cookieName;
      const other = (ch: string) => (ch === "A" ? "B" : "A");
      const forged = [
        `${name}=`, `${name}=${id}`, `${name}=${id}.`, `${name}=.${secret}`, `${name}=.`, `${name}=${secret}`,
        `${name}=${id}.${secret}x`, `${name}=${id}.${secret.slice(0, -1)}`, `${name}=${id}.${secret.slice(1)}`,
        `${name}=${id}.${secret.slice(0, -1)}${other(secret.slice(-1))}`,
        `${name}=${id}.${other(secret[0]!)}${secret.slice(1)}`,
        `${name}=${id.slice(0, -1)}${other(id.slice(-1))}.${secret}`, `${name}=${id.slice(0, -1)}.${secret}`,
        // What the database holds is no credential: the secret's hash, and the mockup key.
        `${name}=${id}.${row.secretHash}`, `${name}=${id}.${mockupKey}`, `${name}=${mockupKey}.${secret}`,
        `${name}=${id}.${id}`, `${name}=${secret}.${id}`, `${name}=${id}.${secret}.x`, `${name}=${id}..${secret}`,
        `${name}=${id}%2E${secret}`, `${name}=${id}%2e${secret}`, `${name}=${encodeURIComponent(id)}.%${secret}`,
        `${name}=${id} .${secret}`, `${name}=${id}. ${secret}`, `${name}=${id},${secret}`, `${name}=${id}:${secret}`,
        // SQL wildcards and quotes in the id.
        `${name}=%.${secret}`, `${name}=_.${secret}`, `${name}=${"_".repeat(id.length)}.${secret}`,
        `${name}=' OR 1=1 --.${secret}`, `${name}=${id}' OR '1'='1.${secret}`, `${name}=*.${secret}`,
        `${name}=undefined.${secret}`, `${name}=null.null`, `${name}=__proto__.constructor`,
        // Long values.
        `${name}=${"A".repeat(101)}.${secret}`, `${name}=${id}.${"A".repeat(101)}`,
        `${name}=${"A".repeat(4000)}.${"B".repeat(4000)}`,
        // The right value under another name: another port's cookie, another case, a prefix, a suffix.
        `hive_phone_${h.remotePort + 1}=${cookie}`, `hive_phone_${h.localPort}=${cookie}`, `hive_phone_=${cookie}`,
        `hive_phone=${cookie}`, `${name.toUpperCase()}=${cookie}`, `x${name}=${cookie}`, `${name}x=${cookie}`,
        `${name}0=${cookie}`, `hive_phone_0${h.remotePort}=${cookie}`, `${name} x=${cookie}`, `x ${name}=${cookie}`,
        `__Host-${name}=${cookie}`, `x=${name}=${cookie}`, `${name}`, `=${cookie}`, cookie,
        // Several cookies, none of them right.
        `${name}=a.b; ${name}=${id}.wrong; ${name}=${secret}.${id}; x=${cookie}`,
      ];
      for (const line of forged) {
        const reply = await ask(h, "/api/board", { headers: [`Cookie: ${line}`] });
        expect(reply.status, line).toBe(401);
        expectNoData(reply, line);
        expect(reply.head, line).not.toMatch(/set-cookie/i);
        const status = await ask(h, "/api/pair", { headers: [`Cookie: ${line}`] });
        expect(status.body, line).toMatch(/^\{"remote":true,"paired":false,"signedOut":(true|false)\}$/);
      }
      // A value too long for a header is refused before the guard.
      const huge = await ask(h, "/api/board", { headers: [`Cookie: ${name}=${"A".repeat(40_000)}.${secret}`] });
      expect([400, 401, 431]).toContain(huge.status);
      expectNoData(huge, "a 40,000 character cookie");
      // The secret anywhere but the cookie.
      for (const o of [
        { headers: [`Authorization: Bearer ${cookie}`] }, { headers: [`X-Hive-Phone: ${cookie}`] },
        { headers: [`Cookie2: ${name}=${cookie}`] }, { headers: [`Set-Cookie: ${name}=${cookie}`] },
      ]) {
        expect((await ask(h, "/api/board", o)).status, o.headers[0]).toBe(401);
      }
      expect((await ask(h, `/api/board?${name}=${cookie}`)).status).toBe(401);
      // The controls: the cookie itself, quoted, and beside forged ones.
      expect((await ask(h, "/api/board", { cookie })).status).toBe(200);
      expect((await ask(h, "/api/board", { headers: [`Cookie: ${name}=a.b; x=1; ${name}=${cookie}`] })).status).toBe(200);
    });

    it("never revives a signed-out phone: its id, its secret and its key stay dead after another phone pairs", async () => {
      const old = await h.pairPhone();
      const [oldId, oldSecret] = old.cookie.split(".") as [string, string];
      expect((await h.local("DELETE", "/api/remote/phones")).status).toBe(200);
      const next = await h.pairPhone();
      const [newId, newSecret] = next.cookie.split(".") as [string, string];
      const gone = await ask(h, "/api/board", { cookie: old.cookie });
      expect(gone.status).toBe(401);
      expect(gone.body).toBe(JSON.stringify({ error: NOT_PAIRED, paired: false, signedOut: true }));
      for (const value of [`${oldId}.${newSecret}`, `${newId}.${oldSecret}`, `${oldId}.${oldSecret}`]) {
        expect((await ask(h, "/api/board", { cookie: value })).status, value).toBe(401);
      }
      expect((await ask(h, `/api/m/${old.mockupKey}/cards/${h.card.id}/mockup/style.css`)).status).toBe(401);
      expect((await ask(h, "/api/board", { cookie: next.cookie })).status).toBe(200);
      expect(h.db.listPhones().map((p) => p.id)).toEqual([newId]);
    });

    it("stores the secret only as its hash, and hands the cookie out HttpOnly and only at pairing", async () => {
      const { cookie } = await h.pairPhone();
      const [id, secret] = cookie.split(".") as [string, string];
      expect(JSON.stringify(h.db.listPhones())).not.toContain(secret);
      expect(h.db.phone(id)!.secretHash).toMatch(/^[0-9a-f]{64}$/);
      for (const target of ["/api/pair", "/api/board", "/api/for-you", "/", "/app.css"]) {
        const reply = await ask(h, target, { cookie });
        expect(reply.status, target).toBe(200);
        expect(reply.text, target).not.toContain(secret);
      }
      // A renewal sends the same value back, HttpOnly, and nothing in the body.
      h.clock.advance(61_000);
      const renewed = await ask(h, "/api/board", { cookie });
      expect(renewed.head).toMatch(new RegExp(`Set-Cookie: ${h.cookieName}=[^;]+; Max-Age=34560000; Path=/; HttpOnly; Secure; SameSite=Strict`, "i"));
      expect(renewed.body).not.toContain(secret);
    });
  });

  describe("pairing brute force and races", () => {
    let code: string;
    let passphrase: string;
    beforeEach(async () => {
      await h.remote.setOn(true);
      const offer = h.remote.openPairing().pairing!;
      code = offer.link.split("/pair/")[1]!;
      passphrase = offer.passphrase;
    });
    const pair = (json: unknown) => h.phone("POST", "/api/pair", { json });

    it("counts misses on the code and the passphrase together, and ends the offer at five", async () => {
      expect((await pair({ code: "wrong-1" })).body).toEqual({ error: LINK_MISS });
      expect((await pair({ passphrase: "apple tiger river stone" })).body).toEqual({ error: PASSPHRASE_MISS });
      expect((await pair({ code: passphrase })).status).toBe(400);
      expect((await pair({ passphrase: code })).status).toBe(400);
      expect(h.remote.info().pairing).not.toBeNull();
      expect((await pair({ code: `${code}x` })).status).toBe(400);
      expect(h.remote.info().pairing).toBeNull();
      // The right answers come too late, and pair nothing.
      const late = await pair({ code });
      expect(late.status).toBe(400);
      expect(late.headers["set-cookie"]).toBeUndefined();
      expect((await pair({ passphrase })).status).toBe(400);
      expect(h.db.listPhones()).toEqual([]);
    });

    it("takes a near miss for a miss: a prefix, another case, padding, an encoded or a wrapped answer", async () => {
      const near = [
        { code: code.slice(0, -1) }, { code: code.toLowerCase() === code ? code.toUpperCase() : code.toLowerCase() },
        { code: ` ${code}` }, { code: `${code}=` },
      ];
      for (const body of near) {
        const reply = await pair(body);
        expect(reply.status, JSON.stringify(body)).toBe(400);
        expect(reply.headers["set-cookie"]).toBeUndefined();
      }
      expect(h.db.listPhones()).toEqual([]);
      // Three of the four words, and the words in another order, are misses too: the fifth, so the offer ends.
      const words = passphrase.split(" ");
      expect((await pair({ passphrase: words.slice(0, 3).join(" ") })).status).toBe(400);
      expect(h.remote.info().pairing).toBeNull();
      expect((await pair({ passphrase })).status).toBe(400);
      expect(h.db.listPhones()).toEqual([]);
    });

    it("pairs nothing on a body that is neither answer or both, and such a body is no free guess", async () => {
      const shapes: unknown[] = [
        {}, [], [code], { code: null }, { code: 1 }, { code: [code] }, { code: { toString: code } }, { code: true },
        { passphrase: null }, { passphrase: passphrase.split(" ") }, { code, passphrase }, { code, passphrase: "x" },
        { code: "x", passphrase }, { code, passphrase: null }, { Code: code }, { CODE: code }, { link: code },
        { pairing: { code } }, { __proto__: { code } }, { constructor: { prototype: { code } } },
      ];
      for (const body of shapes) {
        const reply = await pair(body);
        expect(reply.status, JSON.stringify(body)).toBe(400);
        expect(reply.headers["set-cookie"], JSON.stringify(body)).toBeUndefined();
        expect(reply.text).not.toContain(code);
        expect(reply.text).not.toContain(passphrase);
      }
      const empty = await h.phone("POST", "/api/pair");
      expect(empty.status).toBe(400);
      expect(h.db.listPhones()).toEqual([]);
      // None of them was a guess, so the offer is still open and the right answer still pairs.
      expect((await pair({ code })).status).toBe(200);
      expect(h.db.listPhones()).toHaveLength(1);
    });

    it("pairs exactly one phone when one code is posted many times at once", async () => {
      const replies = await Promise.all(Array.from({ length: 12 }, () => pair({ code })));
      expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
      expect(replies.filter((r) => r.status === 400)).toHaveLength(11);
      expect(replies.filter((r) => r.headers["set-cookie"] !== undefined)).toHaveLength(1);
      expect(h.db.listPhones()).toHaveLength(1);
      expect(h.remote.info().pairing).toBeNull();
    });

    it("pairs exactly one phone when the code and the passphrase race", async () => {
      const replies = await Promise.all([
        pair({ code }), pair({ passphrase }), pair({ passphrase: passphrase.toUpperCase() }), pair({ code }),
      ]);
      expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
      expect(h.db.listPhones()).toHaveLength(1);
      // Used once: neither answer works again.
      expect((await pair({ code })).body).toEqual({ error: LINK_MISS });
      expect((await pair({ passphrase })).body).toEqual({ error: PASSPHRASE_MISS });
      expect(h.db.listPhones()).toHaveLength(1);
    });

    it("runs out after 10 minutes to the millisecond, and a new offer ends the old one", async () => {
      h.clock.advance(10 * 60_000 - 1);
      // A new offer: the old code and passphrase are misses against it.
      const next = h.remote.openPairing().pairing!;
      const nextCode = next.link.split("/pair/")[1]!;
      expect(nextCode).not.toBe(code);
      expect((await pair({ code })).status).toBe(400);
      expect((await pair({ passphrase })).status).toBe(400);
      h.clock.advance(10 * 60_000 - 1);
      expect(h.remote.info().pairing).not.toBeNull();
      h.clock.advance(1);
      expect(h.remote.info().pairing).toBeNull();
      expect((await pair({ code: nextCode })).body).toEqual({ error: LINK_MISS });
      expect((await pair({ passphrase: next.passphrase })).body).toEqual({ error: PASSPHRASE_MISS });
      expect(h.db.listPhones()).toEqual([]);
      // Moving the clock back doesn't reopen it for a phone: the offer is gone once it ran out.
      h.clock.advance(-5 * 60_000);
      expect((await pair({ code: nextCode })).status).toBe(400);
      expect(h.db.listPhones()).toEqual([]);
    });

    it("drops the offer when Meshnet goes away, the switch goes off, or the desktop cancels", async () => {
      h.interfaces.current = meshnetInterfaces(null);
      await h.remote.check();
      h.interfaces.current = meshnetInterfaces(MESHNET_IP);
      await h.remote.check();
      expect(h.remote.info().pairing).toBeNull();
      expect((await pair({ code })).status).toBe(400);

      const second = h.remote.openPairing().pairing!;
      await h.remote.setOn(false);
      await h.remote.setOn(true);
      expect((await pair({ code: second.link.split("/pair/")[1]! })).status).toBe(400);

      const third = h.remote.openPairing().pairing!;
      expect((await h.local("DELETE", "/api/remote/pairing")).status).toBe(200);
      expect((await pair({ passphrase: third.passphrase })).status).toBe(400);
      expect(h.db.listPhones()).toEqual([]);
    });

    it("tells a wrong answer and no open offer apart by nothing, and never says how many tries are left", async () => {
      const wrong = await pair({ code: "wrong" });
      h.remote.cancelPairing();
      const none = await pair({ code: "wrong" });
      expect(none.status).toBe(wrong.status);
      expect(none.text).toBe(wrong.text);
      const status = await h.phone("GET", "/api/pair");
      expect(status.body).toEqual({ remote: true, paired: false, signedOut: false });
    });

    it("makes offers only on the desktop: a phone can't open, read or cancel one", async () => {
      const { cookie } = await h.pairPhone();
      const before = h.remote.openPairing().pairing!;
      for (const method of ["GET", "POST", "DELETE", "PUT"]) {
        expect((await ask(h, "/api/remote/pairing", { cookie, method })).status, method).toBe(403);
      }
      expect(h.remote.info().pairing).toEqual(before);
    });
  });

  describe("the mockup key", () => {
    let cookie: string;
    let key: string;
    let base: string;
    beforeEach(async () => {
      ({ cookie, mockupKey: key } = await h.pairPhone());
      base = `/api/m/${key}/cards/${h.card.id}/mockup`;
    });

    it("grants reads of mockup files and nothing else", async () => {
      expect((await ask(h, `${base}/style.css`)).body).toContain("teal");
      expect((await ask(h, `${base}/index.html`, { method: "HEAD" })).status).toBe(200);
      for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "TRACE"]) {
        expect((await ask(h, `${base}/style.css`, { method })).status, method).toBe(401);
      }
      const others = [
        `/api/m/${key}`, `/api/m/${key}/`, `/api/m/${key}/board`, `/api/m/${key}/for-you`, `/api/m/${key}/cards`,
        `/api/m/${key}/cards/${h.card.id}`, `/api/m/${key}/cards/${h.card.id}/`, `/api/m/${key}/cards/${h.card.id}/tokens`,
        `/api/m/${key}/cards/${h.card.id}/sessions`, base, `${base}/`, `/api/m/${key}/cards/${h.card.id}/mockups/x`,
        `/api/m/${key}/cards//mockup/style.css`, `/api/m/${key}/projects/p1/ideas`, `/api/m/${key}/events`,
        `/api/board?key=${key}`, `/api/board?m=${key}`, `/api/${key}/board`, `/api/cards/${h.card.id}?m=${key}`,
        `/api/cards/${h.card.id}/mockup/style.css`, `/api/cards/${h.card.id}/mockup/style.css?key=${key}`,
        `/api/m/${key}/../board`, `/api/m/${key}/..%2fboard`,
      ];
      for (const target of others) {
        const reply = await ask(h, target);
        expect(reply.status, target).toBe(401);
        expectNoData(reply, target);
      }
      // Paths that start as a mockup read and then walk out of it: never data.
      for (const target of [
        `${base}/../tokens`, `${base}/../../${h.card.id}`, `${base}/../../../../board`, `${base}/..%2f..%2f..%2f..%2fboard`,
        `${base}/x/../../../../../for-you`, `//a@cards/api/m/${key}/cards/${h.card.id}/mockup/x#`,
        `//a@board/api/m/${key}/cards/${h.card.id}/mockup/x#`, `http://cards/api${BS}m/${key}/cards/${h.card.id}/mockup/x#`,
      ]) {
        const reply = await ask(h, target);
        expect([400, 401, 404], target).toContain(reply.status);
        expect(reply.text, target).not.toMatch(DATA);
      }
      // The key is no cookie, and no other key is the key.
      expect((await ask(h, "/api/board", { cookie: key })).status).toBe(401);
      expect((await ask(h, "/api/board", { cookie: `${key}.${key}` })).status).toBe(401);
      for (const wrong of [key.slice(0, -1), `${key}x`, key.toLowerCase() === key ? key.toUpperCase() : key.toLowerCase(), "", "%", "_".repeat(key.length), "*", cookie.split(".")[0]!, cookie.split(".")[1]!]) {
        const reply = await ask(h, `/api/m/${wrong}/cards/${h.card.id}/mockup/style.css`);
        expect(reply.status, `key ${wrong}`).toBe(401);
        expect(reply.text).not.toContain("teal");
      }
    });

    it("reads nothing outside the card's mockup folder", async () => {
      const worktree = join(h.card.folder, "..", "..", "..");
      const outside = join(worktree, "secret.txt");
      writeFileSync(outside, "TOP-SECRET outside the mockup folder");
      writeFileSync(join(h.card.folder, ".env"), "TOP-SECRET dotfile");
      mkdirSync(join(h.card.folder, "sub"));
      mkdirSync(join(h.card.folder, ".git"));
      writeFileSync(join(h.card.folder, ".git", "config"), "TOP-SECRET dot folder");
      writeFileSync(join(h.card.folder, "sub", "page.html"), "<p>inside</p>");
      expect((await ask(h, `${base}/sub/page.html`)).body).toBe("<p>inside</p>");
      const up = "../../../secret.txt";
      const paths = [
        up, up.replace(/\//g, "%2f"), up.replace(/\//g, "%2F"), up.replace(/\./g, "%2e"), up.replace(/\//g, BS),
        up.replace(/\//g, "%5c"), up.replace(/\//g, "%5C"), up.replace(/\.\./g, "%2e%2e"), up.replace(/\.\./g, ".%2e"),
        `sub/../${up}`, `sub/..%2f${up}`, `sub/../../../../secret.txt`, `style.css/../${up}`, `./${up}`, `.//${up}`,
        `....//....//....//secret.txt`, `..;/..;/..;/secret.txt`, up.replace(/\.\./g, "%252e%252e"),
        up.replace(/\//g, "%252f"), `%c0%ae%c0%ae/%c0%ae%c0%ae/%c0%ae%c0%ae/secret.txt`, `..%00/..%00/..%00/secret.txt`,
        encodeURIComponent(outside), outside.replace(/\\/g, "/"), `/${outside.replace(/\\/g, "/")}`,
        `/secret.txt`, `//secret.txt`, `${BS}secret.txt`, `%2fsecret.txt`,
        ".env", "%2eenv", "%2Eenv", "sub/../.env", "./.env", "sub/%2e%2e/.env", ".git/config", "%2egit/config",
        ".ENV", ".env.", ".env%20", ".env::$DATA", `sub/..${BS}.env`,
      ];
      for (const path of paths) {
        for (const prefix of [base, `/api/cards/${h.card.id}/mockup`]) {
          const reply = await ask(h, `${prefix}/${path}`, { cookie });
          expect(reply.text, `${prefix}/${path}`).not.toContain("TOP-SECRET");
          expect(reply.status === 200, `${prefix}/${path}`).toBe(false);
        }
      }
      // The card's id is no way out either.
      for (const id of ["..", "%2e%2e", "..%2f..", `..${BS}..`, "%2f", "nope", "", h.card.id.toUpperCase()]) {
        const reply = await ask(h, `/api/m/${key}/cards/${id}/mockup/secret.txt`);
        expect(reply.text, `card ${id}`).not.toContain("TOP-SECRET");
        expect(reply.status === 200, `card ${id}`).toBe(false);
      }
    });

    it("serves a mockup page sandboxed, under the key as under the cookie", async () => {
      for (const target of [`${base}/index.html`, `/api/M/${key}/CARDS/${h.card.id}/MOCKUP/index.html`]) {
        const reply = await ask(h, target);
        expect(reply.status, target).toBe(200);
        expect(reply.head, target).toMatch(/content-security-policy: sandbox allow-scripts allow-forms allow-popups allow-modals/i);
        expect(reply.head, target).toMatch(/cache-control: no-store/i);
        expect(reply.head, target).not.toMatch(/set-cookie/i);
      }
      const withCookie = await ask(h, `/api/cards/${h.card.id}/mockup/index.html`, { cookie });
      expect(withCookie.head).toMatch(/content-security-policy: sandbox /i);
    });

    it("stops working when the phones are signed out", async () => {
      expect((await h.local("DELETE", "/api/remote/phones")).status).toBe(200);
      for (const target of [`${base}/style.css`, `${base}/index.html`]) {
        const reply = await ask(h, target);
        expect(reply.status, target).toBe(401);
        expect(reply.text).not.toContain("teal");
        // Not with Origin: null, and not on loopback, where no cookie is asked for.
        expect((await ask(h, target, { headers: ["Origin: null"] })).status).toBe(403);
        const local = await ask(h, target, { port: h.localPort, host: `127.0.0.1:${h.localPort}` });
        expect(local.status).toBe(404);
        expect(local.text).not.toContain("teal");
      }
      // A phone that pairs afterwards gets a key of its own.
      const next = await h.pairPhone();
      expect(next.mockupKey).not.toBe(key);
      expect((await ask(h, `${base}/style.css`)).status).toBe(401);
    });

    it("stops working when the switch goes off, and stays dead when it comes back on", async () => {
      expect((await h.local("PATCH", "/api/remote", { json: { on: false } })).status).toBe(200);
      expect((await ask(h, `${base}/style.css`)).status).toBe(0);
      const local = await ask(h, `${base}/style.css`, { port: h.localPort, host: `127.0.0.1:${h.localPort}` });
      expect(local.status).toBe(404);
      await h.remote.setOn(true);
      expect((await ask(h, `${base}/style.css`)).status).toBe(401);
      expect((await ask(h, "/api/board", { cookie })).status).toBe(401);
    });
  });

  describe("the LAN", () => {
    it("binds the Meshnet address itself, never every interface", async () => {
      // No bind seam here: the service binds what it read. The address isn't this machine's, so the bind fails, which
      // a bind of every interface would not.
      const db = new HiveDb(":memory:");
      const port = await freePort();
      const lone = new RemoteAccess({
        db, hub: new EventHub(), port, interfaces: () => meshnetInterfaces(MESHNET_IP), log: () => {},
      });
      lone.attach((_req, res) => res.end("served"));
      try {
        const info = await lone.setOn(true);
        const bound = lone.listenerAddress();
        if (bound) {
          expect(bound.address).toBe(MESHNET_IP);
        } else {
          expect(info.address).toBeNull();
          expect(info.problem).toContain(`Couldn't listen on ${MESHNET_IP}:${port}: `);
          expect((await send(port, `GET / HTTP/1.1\r\nHost: ${MESHNET_IP}:${port}\r\nConnection: close\r\n\r\n`)).status).toBe(0);
        }
      } finally {
        await lone.stop();
        db.close();
      }
    });

    it("never listens on an address outside 100.64.0.0/10, whatever the interfaces hold", async () => {
      const outside = ["0.0.0.0", "127.0.0.1", "192.168.1.20", "10.5.0.2", "100.63.255.255", "100.128.0.1", "169.254.1.1", "::", "::1"];
      for (const address of outside) {
        h.interfaces.current = { NordLynx: [v4(address)], utun4: [v4(address)] };
        const info = await h.remote.setOn(true);
        expect(info.address, address).toBeNull();
        expect(h.remote.listenerAddress(), address).toBeNull();
        expect((await ask(h, "/")).status, address).toBe(0);
      }
      // An IPv6 address that maps a Meshnet one doesn't count.
      h.interfaces.current = {
        NordLynx: [{ address: `::ffff:${MESHNET_IP}`, family: "IPv6", netmask: "ffff::", mac: "00:00:00:00:00:09", internal: false, cidr: null, scopeid: 0 }],
      };
      expect((await h.remote.check()).address).toBeNull();
    });

    // HOLE: with NordLynx up but Meshnet off (10.x), the hive listens on another interface's 100.64.0.0/10 address.
    it("listens nowhere when the NordLynx interface is there without a Meshnet address", async () => {
      // The spec falls back to "the first 100.64.0.0/10 address" only when no interface is named NordLynx, and says a
      // NordLynx 10.x address "doesn't count". The code falls back here too: to Tailscale's address, or a carrier-NAT
      // WAN's, which no Meshnet peer is behind. Settings then says "Meshnet is up" and shows that address.
      const interfaces = { NordLynx: [v4("10.5.0.2")], Tailscale: [v4("100.101.1.2")], Ethernet: [v4("192.168.1.20")] };
      h.interfaces.current = interfaces;
      const info = await h.remote.setOn(true);
      expect(info.address).toBeNull();
      expect(h.remote.listenerAddress()).toBeNull();
      expect(meshnetAddress(interfaces)).toBeNull();
      expect(meshnetAddress({ nordlynx: [v4("10.5.0.2")], eth0: [v4("100.64.3.7")] })).toBeNull();
      // The same with NordVPN disconnected: Windows still lists the adapter, with a link-local address.
      expect(meshnetAddress({ NordLynx: [v4("169.254.10.20")], Tailscale: [v4("100.101.1.2")] })).toBeNull();
    });

    // HOLE: the listener never checks the peer's address, so whoever can route to the Meshnet address is served.
    it("serves no peer whose own address is outside 100.64.0.0/10", async () => {
      // Binding the Meshnet address keeps the LAN out only where the OS drops a packet that arrives on the wrong
      // interface. Windows does; macOS and Linux don't by default. There, a LAN device that routes the Meshnet address
      // to the desktop's LAN address reaches this socket, and gets the page and the pairing routes like a Meshnet peer.
      // A hive of its own, with the bind address as its only test seam: the peer below is 127.0.0.1, which no Meshnet
      // peer is. The harness's phones are all 127.0.0.1 too, so a fix needs a seam for the peer check there.
      const db = new HiveDb(":memory:");
      const hub = new EventHub();
      const runner = new FakeRunner();
      const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
      const chats = new ProjectChats({ db, hub, runner, role });
      const hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats });
      const presence = new Presence();
      const port = await freePort();
      const notifier = new Notifier({
        hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [port], hivePort: port,
        log: () => {},
      });
      const lone = new RemoteAccess({
        db, hub, port, interfaces: () => meshnetInterfaces(MESHNET_IP), bindHost: () => "127.0.0.1", log: () => {},
      });
      const usage = new UsageService({ source: new FakeUsageSource(), hub });
      lone.attach(createApp(hive, hub, { ports: [port], chats, usage, notifier, presence, remote: lone }));
      try {
        await lone.setOn(true);
        expect(lone.current()).toEqual({ ip: MESHNET_IP, port });
        const reply = await send(port, `GET /api/pair HTTP/1.1\r\nHost: ${MESHNET_IP}:${port}\r\nConnection: close\r\n\r\n`);
        expect(reply.body).not.toBe(NOT_PAIRED_STATUS);
        expect(reply.status === 0 || reply.status >= 400).toBe(true);
      } finally {
        await lone.stop();
        notifier.close();
        db.close();
      }
    });

    it("closes the old socket when the address changes: open connections end, and the old address is refused", async () => {
      const { cookie } = await h.pairPhone();
      const cookieLine = `Cookie: ${h.cookieName}=${cookie}\r\n`;
      const idle = open(h.remotePort, `GET /api/pair HTTP/1.1\r\nHost: ${host}\r\n${cookieLine}\r\n`);
      const stream = open(h.remotePort, `GET /api/events HTTP/1.1\r\nHost: ${host}\r\n${cookieLine}\r\n`);
      const quiet = open(h.remotePort, "");
      await expect.poll(() => idle.text().includes('"paired":true') && stream.text().includes(": connected")).toBe(true);

      h.interfaces.current = meshnetInterfaces("100.88.1.2");
      expect((await h.remote.check()).address).toBe(`https://100.88.1.2:${h.remotePort}`);
      await expect.poll(() => idle.closed() && stream.closed() && quiet.closed()).toBe(true);
      // A request written to the old connection gets no answer.
      const before = idle.text().length;
      try {
        idle.write(`GET /api/board HTTP/1.1\r\nHost: 100.88.1.2:${h.remotePort}\r\n${cookieLine}\r\n`);
      } catch {
        // The socket is gone.
      }
      expect(idle.text().length).toBe(before);

      // The old address is refused on the new socket, the page included; the new one answers.
      for (const target of ["/", "/api/pair", "/api/board"]) {
        const old = await ask(h, target, { cookie });
        expect(old.status, target).toBe(403);
        expectNoData(old, target);
      }
      expect((await ask(h, "/api/board", { cookie, headers: [`Origin: http://${host}`], host: `100.88.1.2:${h.remotePort}` })).status).toBe(403);
      expect((await ask(h, "/api/board", { cookie, host: `100.88.1.2:${h.remotePort}` })).status).toBe(200);

      // Meshnet goes away: nothing listens, and a connection is refused.
      const late = open(h.remotePort, `GET /api/events HTTP/1.1\r\nHost: 100.88.1.2:${h.remotePort}\r\n${cookieLine}\r\n`);
      await expect.poll(() => late.text().includes(": connected")).toBe(true);
      h.interfaces.current = meshnetInterfaces(null);
      expect((await h.remote.check()).address).toBeNull();
      await expect.poll(() => late.closed()).toBe(true);
      expect(h.remote.listenerAddress()).toBeNull();
      expect((await ask(h, "/", { host: `100.88.1.2:${h.remotePort}` })).status).toBe(0);
      for (const s of [idle, stream, quiet, late]) s.destroy();
    });

    it("ends every open connection, paired or not, when the switch goes off or the phones are signed out", async () => {
      const { cookie } = await h.pairPhone();
      const cookieLine = `Cookie: ${h.cookieName}=${cookie}\r\n`;
      const first = open(h.remotePort, `GET /api/events HTTP/1.1\r\nHost: ${host}\r\n${cookieLine}\r\n`);
      const idle = open(h.remotePort, `GET /api/pair HTTP/1.1\r\nHost: ${host}\r\n${cookieLine}\r\n`);
      await expect.poll(() => first.text().includes(": connected") && idle.text().includes('"paired":true')).toBe(true);
      expect((await h.local("DELETE", "/api/remote/phones")).status).toBe(200);
      await expect.poll(() => first.closed() && idle.closed()).toBe(true);
      // A request the phone had already sent on a kept connection isn't answered with data after the sign-out.
      const again = await ask(h, "/api/board", { cookie });
      expect(again.status).toBe(401);

      const next = await h.pairPhone();
      const second = open(h.remotePort, `GET /api/events HTTP/1.1\r\nHost: ${host}\r\nCookie: ${h.cookieName}=${next.cookie}\r\n\r\n`);
      await expect.poll(() => second.text().includes(": connected")).toBe(true);
      expect((await h.local("PATCH", "/api/remote", { json: { on: false } })).status).toBe(200);
      await expect.poll(() => second.closed()).toBe(true);
      expect(h.db.listPhones()).toEqual([]);
      expect((await ask(h, "/")).status).toBe(0);
      for (const s of [first, idle, second]) s.destroy();
    });

    it("has no listener for a hive whose switch is off, at startup and after a stop", async () => {
      expect(h.remote.listenerAddress()).toBeNull();
      expect((await ask(h, "/")).status).toBe(0);
      expect((await ask(h, "/api/pair")).status).toBe(0);
      await h.remote.setOn(true);
      expect((await ask(h, "/")).status).toBe(200);
      await h.remote.stop();
      expect((await ask(h, "/")).status).toBe(0);
    });
  });

  describe("secrets", () => {
    it("puts no passphrase, link code, phone secret, secret hash or mockup key in an event, a log line or a phone's reads", async () => {
      const lines: unknown[][] = [];
      for (const method of ["log", "error", "warn", "info", "debug"] as const) {
        vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(args));
      }
      const a = await h.pairPhone();
      const [aId, aSecret] = a.cookie.split(".") as [string, string];
      const stream = open(h.remotePort, `GET /api/events?tab=phone HTTP/1.1\r\nHost: ${host}\r\nCookie: ${h.cookieName}=${a.cookie}\r\n\r\n`);
      await expect.poll(() => stream.text().includes(": connected")).toBe(true);

      // Everything the desktop does with an offer, while the phone listens.
      const first = (await h.local("POST", "/api/remote/pairing")).body.pairing as { link: string; passphrase: string };
      await h.phone("POST", "/api/pair", { json: { passphrase: "wrong wrong wrong wrong" } });
      await h.phone("POST", "/api/pair", { json: { code: "wrong" } });
      await h.local("DELETE", "/api/remote/pairing");
      const second = (await h.local("POST", "/api/remote/pairing")).body.pairing as { link: string; passphrase: string };
      const paired = await h.phone("POST", "/api/pair", { json: { passphrase: second.passphrase } });
      expect(paired.status).toBe(200);
      const bCookie = String(([] as string[]).concat(paired.headers["set-cookie"] ?? [])[0]).split(";")[0]!.split("=").slice(1).join("=");
      const [bId, bSecret] = bCookie.split(".") as [string, string];
      const third = (await h.local("POST", "/api/remote/pairing")).body.pairing as { link: string; passphrase: string };
      h.clock.advance(61_000);
      await h.phone("GET", "/api/board", { cookie: bCookie });
      await h.local("POST", "/api/remote/check");
      await h.local("GET", "/api/remote");

      const hashes = h.db.listPhones().map((p) => p.secretHash);
      expect(hashes).toHaveLength(2);
      const codes = [first, second, third].map((o) => o.link.split("/pair/")[1]!);
      const passphrases = [first, second, third].map((o) => o.passphrase);
      const secrets = [...codes, ...passphrases, ...hashes, aSecret, bSecret, bId, paired.body.mockupKey as string];
      const leaks = (text: string) => secrets.filter((s) => text.includes(s));

      // The phone's reads: every GET it has, the page, and what /api/remote answers it.
      const reads = [
        "/", "/app.css", "/pair/x", "/api/pair", "/api/board", "/api/for-you", "/api/settings", "/api/projects",
        "/api/usage", "/api/roles", "/api/health", `/api/cards/${h.card.id}`, `/api/cards/${h.card.id}/sessions`,
        `/api/cards/${h.card.id}/tokens`, "/api/projects/p1/ideas", "/api/projects/p1/chats", "/api/projects/p1/removal",
        "/api/folders?path=", "/api/remote", "/api/remote/pairing", "/api/remote/phones", "/api/phones", "/api/remoteAccess",
        `/api/m/${a.mockupKey}/cards/${h.card.id}/mockup/index.html`,
      ];
      for (const target of reads) {
        const reply = await ask(h, target, { cookie: a.cookie });
        expect(leaks(reply.body), target).toEqual([]);
        // Its own secret comes back only as the renewed cookie, in a header a page's script can't read.
        expect(leaks(reply.head).filter((s) => s !== aSecret), target).toEqual([]);
        if (reply.head.includes(aSecret)) expect(reply.head, target).toMatch(/Set-Cookie: .*HttpOnly/i);
      }
      // The same for a phone that isn't paired: the page, the pair status, and every refusal.
      for (const target of reads) expect(leaks((await ask(h, target)).text), `unpaired ${target}`).toEqual([]);
      // A wrong answer's reply, and the paired reply to another phone's cookie.
      const miss = await h.phone("POST", "/api/pair", { json: { code: "nope" }, cookie: a.cookie });
      expect(leaks(miss.text)).toEqual([]);
      expect(leaks(JSON.stringify(miss.headers))).toEqual([]);

      // The phone's event stream saw remote.updated for each step, and only its type.
      await expect.poll(() => (stream.text().match(/remote\.updated/g) ?? []).length).toBeGreaterThanOrEqual(6);
      expect(leaks(stream.text())).toEqual([]);
      expect(stream.text()).not.toContain(aId);
      const data = stream.text().split("\n").filter((line) => line.startsWith("data: ")).map((line) => JSON.parse(line.slice(6)));
      for (const event of data.filter((e) => String(e.type).startsWith("remote"))) expect(event).toEqual({ type: "remote.updated" });
      stream.destroy();

      // The hub's events, and every line the service or anything else logged.
      expect(leaks(JSON.stringify(h.events))).toEqual([]);
      for (const event of h.events.filter((e) => e.type === "remote.updated")) expect(event).toEqual({ type: "remote.updated" });
      expect(leaks(h.logs.join("\n"))).toEqual([]);
      expect(leaks(JSON.stringify(lines))).toEqual([]);
      expect(JSON.stringify(lines) + h.logs.join("\n")).not.toContain(aId);
    });

    it("tells a phone nothing about the other phones", async () => {
      const a = await h.pairPhone();
      const b = await h.pairPhone("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36");
      const [bId] = b.cookie.split(".") as [string, string];
      for (const target of ["/api/pair", "/api/board", "/api/for-you", "/api/settings", "/api/health", "/api/projects"]) {
        const reply = await ask(h, target, { cookie: a.cookie });
        expect(reply.text, target).not.toContain(bId);
        expect(reply.text, target).not.toContain(b.mockupKey);
        expect(reply.text, target).not.toContain("Android");
      }
      // One phone's key isn't another's cookie, and the keys differ.
      expect(a.mockupKey).not.toBe(b.mockupKey);
      expect((await ask(h, "/api/board", { cookie: `${bId}.${a.cookie.split(".")[1]}` })).status).toBe(401);
    });
  });

  describe("presence and origin poisoning from a phone", () => {
    it("can't put the page in front, take the desktop's page out of front, or keep a closed tab alive", async () => {
      const { cookie } = await h.pairPhone();
      const cookieLine = `Cookie: ${h.cookieName}=${cookie}\r\n`;
      const own = [`Origin: https://${host}`];
      // The desktop's tab, open and in front.
      const desk = open(h.localPort, `GET /api/events?tab=desk HTTP/1.1\r\nHost: 127.0.0.1:${h.localPort}\r\n\r\n`, false);
      await expect.poll(() => desk.text().includes(": connected")).toBe(true);
      const loop = { headers: { origin: `http://127.0.0.1:${h.localPort}` } };
      await h.local("POST", "/api/presence", { ...loop, json: { tab: "desk", inFront: true } });
      expect(h.presence.anyInFront()).toBe(true);
      const origin = readPageOrigin(h.db);
      expect(origin).toBe(`http://127.0.0.1:${h.localPort}`);

      // The phone opens streams under the desktop's tab id and its own, in every spelling of the route.
      const streams = [
        "/api/events?tab=desk", "/api/events?tab=phone", "/API/Events?tab=desk", "/api/events/?tab=desk",
        "/api//events?tab=desk", `http://${host}/api/events?tab=desk`, "/api/events?tab=desk&tab=desk",
        "/api/events?tab[]=desk", "/api/events?tab=desk#",
      ].map((target) => open(h.remotePort, `GET ${target} HTTP/1.1\r\nHost: ${host}\r\n${cookieLine}\r\n`));
      await expect.poll(() => streams[0]!.text().includes(": connected") && streams[1]!.text().includes(": connected")).toBe(true);

      // It says the desktop's tab isn't in front: the desktop's tab still is.
      for (const target of ["/api/presence", "/API/Presence", "/api/presence/", "/api//presence", `http://${host}/api/presence`]) {
        for (const tab of ["desk", "phone"]) {
          const reply = await ask(h, target, { cookie, method: "POST", headers: own, json: { tab, inFront: false } });
          expect(reply.text, target).not.toMatch(DATA);
        }
        expect(h.presence.anyInFront(), target).toBe(true);
      }
      const plain = await ask(h, "/api/presence", { cookie, method: "POST", headers: own, json: { tab: "desk", inFront: false } });
      expect(plain.status).toBe(200);
      expect(plain.body).toBe('{"ok":true}');
      // Whatever it posts is accepted and ignored, well formed or not.
      const junk = await ask(h, "/api/presence", { cookie, method: "POST", headers: own, json: { tab: 7, inFront: "yes" } });
      expect(junk.body).toBe('{"ok":true}');
      expect(readPageOrigin(h.db)).toBe(origin);

      // The desktop's tab leaves the front, and then closes: the phone's streams and posts keep nothing alive.
      await h.local("POST", "/api/presence", { ...loop, json: { tab: "desk", inFront: false } });
      expect(h.presence.anyInFront()).toBe(false);
      for (const tab of ["desk", "phone"]) {
        await ask(h, "/api/presence", { cookie, method: "POST", headers: own, json: { tab, inFront: true } });
      }
      expect(h.presence.anyInFront()).toBe(false);
      await h.local("POST", "/api/presence", { ...loop, json: { tab: "desk", inFront: true } });
      expect(h.presence.anyInFront()).toBe(true);
      desk.destroy();
      await expect.poll(() => h.presence.anyInFront()).toBe(false);
      // With the desktop's stream gone, the desktop's own report under that id counts for nothing: the phone's streams
      // never opened the tab.
      await h.local("POST", "/api/presence", { ...loop, json: { tab: "desk", inFront: true } });
      await h.local("POST", "/api/presence", { ...loop, json: { tab: "phone", inFront: true } });
      expect(h.presence.anyInFront()).toBe(false);
      for (const s of streams) s.destroy();
    });

    it("never becomes the origin notification links are built from", async () => {
      const { cookie } = await h.pairPhone();
      for (const origin of [`https://${host}`, undefined]) {
        const headers = origin ? [`Origin: ${origin}`] : [];
        const reply = await ask(h, "/api/presence", { cookie, method: "POST", headers, json: { tab: "phone", inFront: true } });
        expect(reply.status).toBe(200);
      }
      // An Origin that isn't the Meshnet page's own never passes the guard, loopback's included.
      for (const origin of [`http://127.0.0.1:${h.localPort}`, `http://localhost:${h.localPort}`, "http://evil.example"]) {
        const reply = await ask(h, "/api/presence", {
          cookie, method: "POST", headers: [`Origin: ${origin}`], json: { tab: "phone", inFront: true },
        });
        expect(reply.status, origin).toBe(403);
      }
      expect(readPageOrigin(h.db)).toBeNull();
      expect(h.db.getSetting("pageOrigin")).toBeUndefined();
      expect(h.presence.anyInFront()).toBe(false);
      // On loopback, the Meshnet page's Origin is refused, so it can't be saved there either.
      const loop = await h.local("POST", "/api/presence", {
        json: { tab: "phone", inFront: true }, headers: { origin: `http://${host}` },
      });
      expect(loop.status).toBe(403);
      expect(h.db.getSetting("pageOrigin")).toBeUndefined();
    });
  });
});
