// A hive with its 127.0.0.1 listener and a Meshnet listener, for tests (remote.test.ts, remote.attack.test.ts). The
// Meshnet listener binds 127.0.0.1 on its own free port while the hive reports, and the guard checks against, a fake
// Meshnet address: requests to it carry `Host: <meshnet-ip>:<port>` as a phone's would. They go over TLS, trusting
// only the hive's own CA and checking its certificate against the Meshnet address, as a phone that trusts the hive
// does; `plain` sends plain http to the same port.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import { request as httpsRequest } from "node:https";
import { connect, type AddressInfo } from "node:net";
import { checkServerIdentity, connect as tlsConnect } from "node:tls";
import type { NetworkInterfaceInfo } from "node:os";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HiveEvent } from "@hive/shared";
import type { AdbWatcher } from "../adb/watcher";
import type { MachineLog } from "../machine";
import { createApp } from "../app";
import { ProjectChats } from "../chats";
import { HiveDb } from "../db";
import { EventHub } from "../events";
import * as git from "../git";
import { Hive } from "../hive";
import { Notifier, PhoneNotifier, Presence } from "../notifications";
import { createPushKeys, memoryPushKeyStore, loadPushKeys, type PushKeyState } from "../notifications/webPush";
import {
  FakeProbe, FakePushService, FakeRunner, FakeSender, FakeSounds, FakeUsageSource, fakeSubscription, freePorts,
  type FakeSubscription,
} from "../testing";
import { UsageService } from "../usage";
import type { RestartController } from "../restart/controller";
import { RemoteAccess } from "./access";

export const MESHNET_IP = "100.74.12.9";

export interface Reply {
  status: number;
  text: string;
  /** The JSON body, or null when the body isn't JSON. */
  body: any;
  headers: Record<string, string | string[] | undefined>;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  /** A JSON body; sent with Content-Type: application/json unless `headers` says otherwise. */
  json?: unknown;
  /** A raw body, sent as it is. */
  body?: string;
  /** The `hive_phone_<port>` cookie's value, sent as the only cookie. */
  cookie?: string;
}

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

export const meshnetInterfaces = (address: string | null): Interfaces => ({
  Ethernet: [{
    address: "192.168.1.20", family: "IPv4", netmask: "255.255.255.0", mac: "00:00:00:00:00:01", internal: false,
    cidr: "192.168.1.20/24",
  }],
  ...(address
    ? {
      NordLynx: [{
        address, family: "IPv4", netmask: "255.192.0.0", mac: "00:00:00:00:00:02", internal: false,
        cidr: `${address}/10`,
      }] as NetworkInterfaceInfo[],
    }
    : {}),
});

/** A port nothing listens on right now. */
export async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const port = (s.address() as AddressInfo).port;
  await new Promise<void>((resolve) => s.close(() => resolve()));
  return port;
}

export interface Harness {
  db: HiveDb;
  hub: EventHub;
  hive: Hive;
  chats: ProjectChats;
  /** Where the chats' scratch folders are. */
  filesDir: string;
  remote: RemoteAccess;
  presence: Presence;
  /** The phones' notifier, with the harness's fake push service. */
  phones: PhoneNotifier;
  /** The push service every phone's pushes go to: it records each request and answers 201 unless told otherwise. */
  pushService: FakePushService;
  /** The notifier, so a test can close it and start another as a restart would. */
  notifier: Notifier;
  /** Every event the hub sent, in order. */
  events: HiveEvent[];
  /** Every line the remote service logged. */
  logs: string[];
  /** The 127.0.0.1 listener's port. */
  localPort: number;
  /** The Meshnet listener's port, which the hive reports with the Meshnet address. */
  remotePort: number;
  /** The interfaces RemoteAccess reads; change `.current` and call `remote.check()`. */
  interfaces: { current: Interfaces };
  /** The fake clock RemoteAccess reads; move it with `advance`. */
  clock: { now: number; advance(ms: number): void };
  /** A card in Mockup with a folder of pages: index.html and style.css. */
  card: { id: string; folder: string };
  /** The built page's folder the app serves: index.html and app.css, and whatever a test writes there. */
  pageDir: string;
  cookieName: string;
  /** A request to the 127.0.0.1 listener, as the desktop's page makes it. */
  local(method: string, path: string, options?: RequestOptions): Promise<Reply>;
  /** A request to the Meshnet listener over https, with `Host: <meshnet-ip>:<port>`, as a phone that trusts the hive. */
  phone(method: string, path: string, options?: RequestOptions): Promise<Reply>;
  /** The same over plain http, to the same port. */
  plain(method: string, path: string, options?: RequestOptions): Promise<Reply>;
  /**
   * Raw bytes to a listener, for request targets and headers http.request won't send; the raw reply back. Over TLS to
   * the Meshnet listener (trusting anything: the bytes are what's tested), plain to the 127.0.0.1 one.
   */
  raw(port: number, text: string): Promise<string>;
  /** Turn the switch on, open an offer and pair a phone with its link: the cookie's value and the mockup key. */
  pairPhone(userAgent?: string): Promise<{ cookie: string; mockupKey: string }>;
  /**
   * Pair a phone and turn its notifications on, as its Turn on notifications press does: the subscription is one whose
   * keys the test holds, so `pushService.opened(sub)` reads what the hive sent it.
   */
  pairSubscribedPhone(userAgent?: string): Promise<{ cookie: string; mockupKey: string; sub: FakeSubscription }>;
  close(): Promise<void>;
}

/** A phone's open event stream: whether it's still open, and what settles once the hive ends it. */
export function openPhoneStream(h: Harness, cookie: string): Promise<{ ended: Promise<void>; open: () => boolean }> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest({
      host: "127.0.0.1", port: h.remotePort, path: "/api/events", setHost: false, agent: false,
      headers: { host: `${MESHNET_IP}:${h.remotePort}`, cookie: `${h.cookieName}=${cookie}` },
      ca: h.remote.ca().cert, checkServerIdentity: (_host, cert) => checkServerIdentity(MESHNET_IP, cert),
    }, (res) => {
      let open = true;
      const ended = new Promise<void>((done) => {
        const end = () => {
          open = false;
          done();
        };
        res.on("close", end);
        res.on("error", end);
      });
      res.resume();
      resolve({ ended, open: () => open });
    });
    req.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") reject(error);
    });
    req.end();
  });
}

export async function startHarness(
  options: { remoteOn?: boolean; intervalMs?: number; pushKeys?: PushKeyState; settleMs?: number; adb?: Pick<AdbWatcher, "status">; machine?: MachineLog;
    /** Restart and update, made from the harness's own hive. Left out, the hive has none. */
    restart?: (parts: { hive: Hive; chats: ProjectChats; hub: EventHub; db: HiveDb; dir: string }) => RestartController;
  } = {},
): Promise<Harness> {
  const base = mkdtempSync(join(tmpdir(), "hive-remote-"));
  const pageDir = join(base, "page");
  mkdirSync(pageDir, { recursive: true });
  writeFileSync(join(pageDir, "index.html"), "<!doctype html><title>Claude Hive</title><div id=root></div>");
  writeFileSync(join(pageDir, "app.css"), "body { margin: 0 }");

  // Every worktree sits under <repo>/.claude/worktrees/: a dot-folder that sendFile refuses unless it's the root.
  const worktree = join(base, "repo", ".claude", "worktrees", "font-1");
  const folder = join(worktree, "docs", "mockups", "font-1");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "index.html"), "<!doctype html><link rel=stylesheet href=style.css><h1>v1</h1>");
  writeFileSync(join(folder, "style.css"), "h1 { color: teal }");

  const db = new HiveDb(":memory:");
  const cardId = "card-1";
  db.insertProject({ id: "p1", name: "repo", path: join(base, "repo"), trustWarning: false, color: "blue", icon: "anchor", notify: true });
  db.insertCard({
    id: cardId, projectId: "p1", title: "Font", ideaTitle: "Font", ideaText: "x", lane: "mockup", state: "needs-you",
    branch: "hive/font-1", worktreePath: worktree, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
    reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null,
    appStopped: false, landing: null, landed: null, shipAfterCheck: false,
  });
  db.updateCard(cardId, {
    mockup: { folder: "docs/mockups/font-1", current: { kind: "pages", page: "docs/mockups/font-1/index.html" }, kept: null },
  });

  const hub = new EventHub();
  const events: HiveEvent[] = [];
  hub.subscribe((event) => events.push(event));
  const runner = new FakeRunner();
  const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
  const filesDir = join(base, "chats");
  const chats = new ProjectChats({ db, hub, runner, role, filesDir });
  const usage = new UsageService({ source: new FakeUsageSource(), hub });
  const hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats });
  const presence = new Presence();
  // Both at once, so they differ: two freePort() calls in a row can get the same port back on Windows, and the Meshnet
  // listener then can't bind it (EADDRINUSE), so remote access isn't up (docs/changelog/2026-12-16-tests-pass-under-load-on-windows.md).
  const [localPort, remotePort] = await freePorts(2);
  const pushService = new FakePushService();
  const phones = new PhoneNotifier({
    db, hub, keys: options.pushKeys ?? loadPushKeys(memoryPushKeyStore(createPushKeys())), fetch: pushService.fetch,
    settleMs: options.settleMs, log: () => {},
  });
  const notifier = new Notifier({
    hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, phones, ports: [localPort],
    hivePort: localPort, settleMs: options.settleMs, log: () => {},
  });

  const interfaces = { current: meshnetInterfaces(MESHNET_IP) };
  const clock = { now: Date.parse("2026-12-01T10:00:00.000Z"), advance(ms: number) { this.now += ms; } };
  const logs: string[] = [];
  const remote = new RemoteAccess({
    db, hub, port: remotePort, interfaces: () => interfaces.current, now: () => clock.now,
    intervalMs: options.intervalMs ?? 3_600_000, bindHost: () => "127.0.0.1",
    // The harness's phones connect from 127.0.0.1, which no Meshnet peer is.
    peerAllowed: (address) => address === "127.0.0.1",
    signedOut: (rows) => phones.signedOut(rows),
    expired: (rows) => phones.expired(rows),
    log: (line) => logs.push(line),
  });
  const app = createApp(hive, hub, { ports: [localPort], pageDir, chats, usage, notifier, presence, remote, phones, adb: options.adb, machine: options.machine,
    restart: options.restart?.({ hive, chats, hub, db, dir: base }) });
  remote.attach(app);
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(localPort, "127.0.0.1", () => resolve(s));
  });
  await remote.start();
  if (options.remoteOn) await remote.setOn(true);

  const send = (port: number, host: string, method: string, path: string, o: RequestOptions = {}, secure = false) =>
    new Promise<Reply>((resolve, reject) => {
      const headers: Record<string, string> = { host };
      let payload: string | undefined = o.body;
      if (o.json !== undefined) {
        payload = JSON.stringify(o.json);
        headers["content-type"] = "application/json";
      }
      if (o.cookie !== undefined) headers.cookie = `${remote.cookieName}=${o.cookie}`;
      Object.assign(headers, o.headers ?? {});
      if (payload !== undefined) headers["content-length"] = String(Buffer.byteLength(payload));
      const options = { host: "127.0.0.1", port, method, path, headers, setHost: false };
      // The certificate is checked against the address the listener is up on, which a test may have changed.
      const trust = {
        ca: remote.ca().cert,
        checkServerIdentity: (_host: string, cert: Parameters<typeof checkServerIdentity>[1]) =>
          checkServerIdentity(remote.current()?.ip ?? MESHNET_IP, cert),
      };
      const request = secure ? httpsRequest({ ...options, ...trust, agent: false }, reply) : httpRequest(options, reply);
      function reply(res: import("node:http").IncomingMessage) {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (text += c));
        res.on("end", () => {
          let body: any = null;
          try {
            body = text ? JSON.parse(text) : null;
          } catch {
            body = null;
          }
          resolve({ status: res.statusCode!, text, body, headers: res.headers });
        });
      }
      request.on("error", reject);
      if (payload !== undefined) request.write(payload);
      request.end();
    });

  const harness: Harness = {
    db, hub, hive, chats, filesDir, remote, presence, phones, pushService, notifier, events, logs, localPort, remotePort, interfaces, clock,
    card: { id: cardId, folder },
    pageDir,
    cookieName: remote.cookieName,
    local: (method, path, o) => send(localPort, `127.0.0.1:${localPort}`, method, path, o),
    phone: (method, path, o) => send(remotePort, `${remote.current()?.ip ?? MESHNET_IP}:${remotePort}`, method, path, o, true),
    plain: (method, path, o) => send(remotePort, `${remote.current()?.ip ?? MESHNET_IP}:${remotePort}`, method, path, o),
    raw: (port, text) => new Promise((resolve, reject) => {
      const socket = port === remotePort
        ? tlsConnect({ port, host: "127.0.0.1", rejectUnauthorized: false }, () => socket.end(text))
        : connect(port, "127.0.0.1", () => socket.end(text));
      let reply = "";
      socket.setEncoding("utf8");
      socket.on("data", (c) => (reply += c));
      socket.on("end", () => resolve(reply));
      socket.on("close", () => resolve(reply));
      socket.on("error", (error) => ((error as NodeJS.ErrnoException).code === "ECONNRESET" ? resolve(reply) : reject(error)));
    }),
    async pairPhone(userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1") {
      if (!remote.on) await remote.setOn(true);
      const offer = remote.openPairing();
      const code = offer.pairing!.link.split("/pair/")[1]!;
      const r = await harness.phone("POST", "/api/pair", { json: { code }, headers: { "user-agent": userAgent } });
      if (r.status !== 200) throw new Error(`pairing failed: ${r.status} ${r.text}`);
      const setCookie = String(([] as string[]).concat(r.headers["set-cookie"] ?? [])[0] ?? "");
      const cookie = setCookie.split(";")[0]!.split("=").slice(1).join("=");
      return { cookie, mockupKey: r.body.mockupKey };
    },
    async pairSubscribedPhone(userAgent = "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0 Mobile Safari/537.36") {
      const paired = await harness.pairPhone(userAgent);
      const sub = fakeSubscription();
      const r = await harness.phone("PUT", "/api/phone/push", { cookie: paired.cookie, json: sub.json });
      if (r.status !== 200) throw new Error(`subscribing failed: ${r.status} ${r.text}`);
      return { ...paired, sub };
    },
    async close() {
      await remote.stop();
      harness.notifier.close();
      phones.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
      rmSync(base, { recursive: true, force: true });
    },
  };
  return harness;
}
