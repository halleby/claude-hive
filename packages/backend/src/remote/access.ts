// Remote access over Meshnet (docs/specs/2026-12-01-mobile-view-over-meshnet.md): the switch, a second listener bound
// to this desktop's Meshnet address only, the pairing offer, and the phones' cookies.
//
// The 127.0.0.1 listener stays as it is. While the switch is on and Meshnet is up, a second http.Server serves the same
// Express app on `<meshnet-ip>:<port>`, never on 0.0.0.0 or ::, so Wi-Fi and LAN addresses are never bound. That
// listener marks each request as remote before the app sees it, in a WeakSet no header can reach: nothing in a
// request, Host included, can make it count as local. `localOnly` (security.ts) then asks this service whether the
// request may pass.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { STATUS_CODES, createServer as createHttpServer, type IncomingMessage, type RequestListener, type Server, type ServerResponse } from "node:http";
import { createServer as createHttpsServer, type Server as HttpsServer } from "node:https";
import { createServer as createNetServer, type AddressInfo, type Server as NetServer, type Socket } from "node:net";
import type { TLSSocket } from "node:tls";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";
import type { PairResult, PairStatus, RemoteInfo, RemotePhone } from "@hive/shared";
import type { HiveDb, PhoneRow } from "../db";
import type { EventHub } from "../events";
import { HttpError } from "../hive";
import { phoneNotifications } from "../notifications/phoneNotify";
import { inMeshnetRange, meshnetAddress } from "./meshnet";
import { PairingOffer, phoneName, type PairingRandom } from "./pairing";
import {
  caDer, caFingerprint, caState, createCa, createServerCert, memoryCaStore, type CaStore, type HiveCa, type ServerCert,
} from "./tls";

/** Requests that came in on the Meshnet listener. Module-private: only that listener's handler adds to it. */
const remoteRequests = new WeakSet<IncomingMessage>();

/** Whether the request came in on the Meshnet listener. Only the socket it arrived on decides, never a header. */
export function isRemote(req: IncomingMessage): boolean {
  return remoteRequests.has(req);
}

/**
 * Whether a request from the Meshnet listener came over TLS. Plain http there only hands out the hive's certificate and
 * the page that says how to trust it; everything else needs https.
 */
export function isRemoteSecure(req: IncomingMessage): boolean {
  return remoteRequests.has(req) && (req.socket as TLSSocket).encrypted === true;
}

/** The Setting row: `{ on }`, off when missing. */
export const REMOTE_SETTING = "remoteAccess";
/** Where a phone downloads the hive's CA certificate, over plain http or https. */
export const CA_PATH = "/hive-ca.crt";
/** A server certificate is renewed once it has fewer than 30 days left. */
const RENEW_CERT_MS = 30 * 86_400_000;
/** The address is read every 30 s while the switch is on. */
export const REMOTE_READ_MS = 30_000;
/** How many connections the listener holds at once: a phone's browser keeps about 6 open. */
const MAX_SOCKETS = 128;
/** 400 days, the most a browser keeps a cookie. */
export const COOKIE_MAX_AGE_S = 400 * 24 * 60 * 60;
/** A used phone's last seen time and cookie are renewed at most once a minute. */
export const RENEW_MS = 60_000;
/** A phone that isn't used for this long has to pair again (docs/changelog/2026-12-23-unused-phones-expire.md). */
export const PHONE_EXPIRY_MS = 90 * 86_400_000;

export const LINK_MISS = "This pairing link has been used, or it's more than 10 minutes old.";
export const PASSPHRASE_MISS =
  "That passphrase doesn't match, or it's more than 10 minutes old. Press Pair a phone on your desktop for a new one.";
export const NOT_PAIRED = "This phone isn't paired with the hive.";
export const PHONE_GONE = "That phone is already signed out.";
export const NO_MESHNET = "Pair a phone: Meshnet isn't up.";

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

export interface RemoteAccessDeps {
  db: HiveDb;
  hub: EventHub;
  /** The hive's port: the Meshnet listener uses the same one. */
  port: number;
  /** The machine's network interfaces; tests pass their own. */
  interfaces?: () => Interfaces;
  now?: () => number;
  intervalMs?: number;
  random?: PairingRandom;
  /**
   * Test seam: the address the listener binds for a Meshnet address it read. Tests bind 127.0.0.1 while the hive
   * still reports, and the guard still checks against, the Meshnet address. Never 0.0.0.0 or ::, which listen refuses.
   */
  bindHost?: (address: string) => string;
  /**
   * Which peers the Meshnet listener serves: Meshnet peers, whose own address is in 100.64.0.0/10. Binding the Meshnet
   * address keeps the LAN out only on an OS that drops a packet arriving on the wrong interface: Windows does, macOS and
   * Linux don't by default, so a LAN device that routes the address to this desktop would reach the socket. Test seam:
   * the harness's phones connect from 127.0.0.1.
   */
  peerAllowed?: (address: string) => boolean;
  /**
   * Where the hive's own CA is kept between runs: server.ts gives a file beside the database, readable by you alone.
   * Without one it lasts only this run, and a phone would have to trust a new CA after each restart.
   */
  caStore?: CaStore;
  /**
   * Told the rows about to go, before Sign out, Sign out all phones or Remote access off deletes them, so each phone with its
   * status line on gets one last status (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md).
   */
  signedOut?: (rows: PhoneRow[]) => void;
  /** Told the phones that have just expired: each gets one last status, and no push after it. */
  expired?: (rows: PhoneRow[]) => void;
  log?: (message: string) => void;
}

/**
 * A phone's cookie, checked: the phone when it's valid, else whether it names a phone that was signed out, or the phone
 * it does open but that wasn't used for 90 days.
 */
export type PhoneCheck = { phone: PhoneRow; value: string } | { phone: null; signedOut: boolean; expired: PhoneRow | null };

/** Worked out from the last use each time, and never stored: a clock that was wrong for a while signs nobody out. */
const isExpired = (phone: PhoneRow, now: number) => now - Date.parse(phone.lastSeenAt) >= PHONE_EXPIRY_MS;

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
/** A Meshnet peer: its own address is IPv4 in 100.64.0.0/10. */
const meshnetPeer = (address: string) => inMeshnetRange(address);
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const TOKEN = /^[A-Za-z0-9_-]{1,100}$/;

export class RemoteAccess {
  private readonly now: () => number;
  private readonly readInterfaces: () => Interfaces;
  private readonly bindHost: (address: string) => string;
  private readonly peerAllowed: (address: string) => boolean;
  private readonly caStore: CaStore;
  /** The CA, once read or made: read from its store once, so a later read error can't change it under the listener. */
  private caHeld: HiveCa | null = null;
  /** The CA that signed the listener's certificate: what Settings' fingerprint and /hive-ca.crt show. */
  private listenerCa: HiveCa | null = null;
  private readonly log: (message: string) => void;
  private app: RequestListener | null = null;
  /** The Meshnet listener: one TCP server that hands each connection to the https server or the plain one. */
  private server: NetServer | null = null;
  private secureServer: HttpsServer | null = null;
  private plainServer: Server | null = null;
  private serverCert: ServerCert | null = null;
  /** Every connection the listener took, so signing out ends them all, mid-handshake ones included. */
  private sockets = new Set<Socket>();
  /** Each phone's requests under way, its event stream included, so one phone's can end without the others'. */
  private requests = new Map<string, Set<IncomingMessage>>();
  /** The phones that had expired at the last look, so each is told of once. */
  private expiredIds = new Set<string>();
  /** The Meshnet address the listener is up on; null while it isn't. */
  private boundIp: string | null = null;
  private problem: string | null = null;
  private offer: PairingOffer | null = null;
  private offerTimer: ReturnType<typeof setTimeout> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** One address read and rebind at a time. */
  private chain: Promise<void> = Promise.resolve();
  private started = false;

  constructor(private readonly deps: RemoteAccessDeps) {
    this.now = deps.now ?? Date.now;
    this.readInterfaces = deps.interfaces ?? (() => networkInterfaces());
    this.bindHost = deps.bindHost ?? ((address) => address);
    this.peerAllowed = deps.peerAllowed ?? meshnetPeer;
    this.caStore = deps.caStore ?? memoryCaStore();
    this.log = deps.log ?? ((message) => console.log(message));
  }

  /** The cookie a paired phone carries. The port is in its name: browsers don't separate cookies by port. */
  get cookieName(): string {
    return `hive_phone_${this.deps.port}`;
  }

  /** The Express app the Meshnet listener serves; given after createApp, which takes this service too. */
  attach(app: RequestListener): void {
    this.app = app;
  }

  /** Start: listens when the switch is on and Meshnet is up, and reads the address every 30 s while it's on. */
  async start(): Promise<void> {
    this.started = true;
    // A phone with no last use the hive can read has its 90 days from now on.
    for (const phone of this.deps.db.listPhones()) {
      if (Number.isNaN(Date.parse(phone.lastSeenAt))) this.deps.db.touchPhone(phone.id, new Date(this.now()).toISOString());
    }
    if (this.on) {
      this.startTimer();
      await this.refresh();
    }
  }

  /** Stop everything: the timer, the offer and the listener. The switch and the phones stay as they are. */
  async stop(): Promise<void> {
    this.started = false;
    this.stopTimer();
    this.dropOffer();
    await this.enqueue(async () => this.closeServer());
  }

  get on(): boolean {
    return this.deps.db.getSetting<{ on?: unknown }>(REMOTE_SETTING)?.on === true;
  }

  /** Where the listener is up: what the guard checks a remote request's Host and Origin against. */
  current(): { ip: string; port: number } | null {
    return this.server && this.boundIp ? { ip: this.boundIp, port: this.deps.port } : null;
  }

  /** The socket address the Meshnet listener is bound to; null while it isn't up. */
  listenerAddress(): AddressInfo | null {
    const address = this.server?.address();
    return address && typeof address === "object" ? address : null;
  }

  info(): RemoteInfo {
    const offer = this.openOffer();
    const at = this.current();
    return {
      on: this.on,
      address: at ? `https://${at.ip}:${at.port}` : null,
      problem: this.on ? this.problem : null,
      pairing: offer && at
        ? {
          link: `https://${at.ip}:${at.port}/pair/${offer.code}`,
          passphrase: offer.passphrase,
          expiresAt: new Date(offer.expiresAt).toISOString(),
        }
        : null,
      certificate: at
        ? { url: `http://${at.ip}:${at.port}/`, fingerprint: caFingerprint(this.listenerCa ?? this.ca()) }
        : null,
      phones: this.deps.db.listPhones().map((p): RemotePhone => ({
        id: p.id, name: p.name, pairedAt: p.pairedAt, lastSeenAt: p.lastSeenAt, app: p.app ?? null,
        notifications: phoneNotifications(p), ...(isExpired(p, this.now()) ? { expired: true as const } : {}),
      })),
    };
  }

  /** The switch. Off closes the listener, signs out every phone and drops the offer. */
  async setOn(on: boolean): Promise<RemoteInfo> {
    this.deps.db.setSetting(REMOTE_SETTING, { on });
    if (on) {
      if (this.started) this.startTimer();
      await this.refresh();
    } else {
      this.stopTimer();
      this.dropOffer();
      this.deletePhones();
      await this.enqueue(async () => {
        this.closeServer();
        this.problem = null;
      });
    }
    this.changed();
    return this.info();
  }

  /** Check again: read the Meshnet address now. */
  async check(): Promise<RemoteInfo> {
    await this.refresh();
    return this.info();
  }

  /** A new offer replaces any open one. Refused while the listener isn't up on a Meshnet address. */
  openPairing(): RemoteInfo {
    if (!this.current()) throw new HttpError(409, NO_MESHNET);
    this.dropOffer();
    const offer = new PairingOffer(this.now, this.deps.random);
    this.offer = offer;
    this.offerTimer = setTimeout(() => {
      if (this.offer === offer) {
        this.dropOffer();
        this.changed();
      }
    }, Math.max(0, offer.expiresAt - this.now()));
    this.offerTimer.unref?.();
    this.changed();
    return this.info();
  }

  cancelPairing(): RemoteInfo {
    const had = this.offer !== null;
    this.dropOffer();
    if (had) this.changed();
    return this.info();
  }

  /**
   * Sign out all phones: delete their rows and end their open connections, event streams included, at once. An open
   * offer goes too, so whoever saw its code or passphrase can't pair back in with it.
   */
  signOutAll(): RemoteInfo {
    this.deletePhones();
    this.dropOffer();
    this.endConnections();
    this.changed();
    return this.info();
  }

  /**
   * Sign out one phone: its row goes with its push subscription, and its requests under way end, its event stream
   * included, at once. The other phones stay as they are, and so does an open offer, which may be for another phone.
   */
  signOut(id: string): RemoteInfo {
    const phone = this.deps.db.phone(id);
    if (!phone) throw new HttpError(404, PHONE_GONE);
    this.tellSignedOut([phone]);
    this.deps.db.deletePhone(id);
    this.endRequests(id);
    this.changed();
    return this.info();
  }

  /** Every phone's row goes, its push subscription with it. */
  private deletePhones(): void {
    this.tellSignedOut(this.deps.db.listPhones());
    this.deps.db.deletePhones();
  }

  /** The phones' notifier hears of the rows before they go. */
  private tellSignedOut(rows: PhoneRow[]): void {
    try {
      if (rows.length) this.deps.signedOut?.(rows);
    } catch (error) {
      this.log(`Remote access: the phones' last status wasn't sent: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * POST /api/pair, from the Meshnet listener: the link's code or the passphrase pairs one phone. On a match the phone
   * gets its row and cookie, the offer ends, and the desktop's Settings page is told. A miss counts toward the offer's
   * five tries and answers 400.
   */
  pair(body: unknown, req: IncomingMessage, res: ServerResponse): PairResult {
    const answer = readPairBody(body);
    const miss = "code" in answer ? LINK_MISS : PASSPHRASE_MISS;
    const offer = this.offer;
    if (!offer || !this.current()) throw new HttpError(400, miss);
    const outcome = offer.attempt(answer);
    if (outcome !== "paired") {
      if (!offer.open && this.offer === offer) {
        this.dropOffer();
        this.changed();
      }
      throw new HttpError(400, miss);
    }
    const id = randomBytes(16).toString("base64url");
    const secret = randomBytes(32).toString("base64url");
    const mockupKey = randomBytes(24).toString("base64url");
    const at = new Date(this.now()).toISOString();
    // The same phone, back after it expired: its new row takes the old one's place.
    const before = this.checkPhone(req);
    if (!before.phone && before.expired) this.deps.db.deletePhone(before.expired.id);
    this.deps.db.insertPhone({
      id, name: phoneName(req.headers["user-agent"]), secretHash: sha256(secret), mockupKey, pairedAt: at, lastSeenAt: at,
    });
    this.setCookie(res, `${id}.${secret}`);
    this.dropOffer();
    this.changed();
    return { paired: true, mockupKey };
  }

  /** GET /api/pair from the Meshnet listener. */
  pairStatus(req: IncomingMessage, res: ServerResponse): PairStatus {
    const check = this.checkPhone(req);
    if (!check.phone) {
      return { remote: true, paired: false, signedOut: check.signedOut, ...(check.expired ? { expired: true as const } : {}) };
    }
    this.renew(check, res);
    return { remote: true, paired: true, signedOut: false, mockupKey: check.phone.mockupKey };
  }

  /**
   * The phone a request's cookie names, when its secret matches. Every `hive_phone_<port>` cookie the request carries
   * is tried. `signedOut` is true when a well-formed cookie names a phone that isn't in the table; `expired` is the phone
   * whose secret matches, but that wasn't used for 90 days.
   */
  checkPhone(req: IncomingMessage): PhoneCheck {
    let signedOut = false;
    let expired: PhoneRow | null = null;
    for (const value of cookieValues(req.headers.cookie, this.cookieName)) {
      const dot = value.indexOf(".");
      const id = value.slice(0, dot);
      const secret = value.slice(dot + 1);
      if (dot < 0 || !TOKEN.test(id) || !TOKEN.test(secret)) continue;
      const phone = this.deps.db.phone(id);
      if (!phone) {
        signedOut = true;
        continue;
      }
      const want = Buffer.from(phone.secretHash, "hex");
      const got = Buffer.from(sha256(secret), "hex");
      if (want.length !== got.length || !timingSafeEqual(want, got)) continue;
      if (!isExpired(phone, this.now())) return { phone, value };
      expired = phone;
    }
    return { phone: null, signedOut, expired };
  }

  /** A mockup key that belongs to a paired phone: it grants reads of mockup files and nothing else. */
  phoneByMockupKey(key: string): PhoneRow | undefined {
    const phone = TOKEN.test(key) ? this.deps.db.phoneByMockupKey(key) : undefined;
    return phone && !isExpired(phone, this.now()) ? phone : undefined;
  }

  /** A request the guard let through for this phone: held until it's answered, so the phone's going ends it. */
  holdRequest(phoneId: string, req: IncomingMessage, res: ServerResponse): void {
    const held = this.requests.get(phoneId) ?? new Set();
    held.add(req);
    this.requests.set(phoneId, held);
    res.once("close", () => {
      held.delete(req);
      if (held.size === 0 && this.requests.get(phoneId) === held) this.requests.delete(phoneId);
    });
  }

  /** End one phone's requests under way. An idle connection stays: its next request is refused by its cookie. */
  private endRequests(phoneId: string): void {
    for (const req of [...(this.requests.get(phoneId) ?? [])]) req.socket.destroy();
  }

  /** The phones that have expired since the last look: their requests end, and the notifier and Settings are told. */
  private endExpired(): void {
    const expired = this.deps.db.listPhones().filter((phone) => isExpired(phone, this.now()));
    const fresh = expired.filter((phone) => !this.expiredIds.has(phone.id));
    this.expiredIds = new Set(expired.map((phone) => phone.id));
    if (fresh.length === 0) return;
    for (const phone of fresh) this.endRequests(phone.id);
    try {
      this.deps.expired?.(fresh);
    } catch (error) {
      this.log(`Remote access: an expired phone's last status wasn't sent: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.changed();
  }

  /** A used phone stays signed in: its last seen time and its cookie's Max-Age renew, at most once a minute. */
  renew(check: { phone: PhoneRow; value: string }, res: ServerResponse): void {
    const at = this.now();
    if (at - Date.parse(check.phone.lastSeenAt) < RENEW_MS) return;
    this.deps.db.touchPhone(check.phone.id, new Date(at).toISOString());
    this.setCookie(res, check.value);
    this.changed();
  }

  private setCookie(res: ServerResponse, value: string): void {
    // `Secure`: the phone's page runs on https, and a browser never sends this cookie over plain http, so a network that
    // answers for the Meshnet address while the phone is off Meshnet never gets it.
    res.setHeader(
      "Set-Cookie",
      `${this.cookieName}=${value}; Max-Age=${COOKIE_MAX_AGE_S}; Path=/; HttpOnly; Secure; SameSite=Strict`,
    );
  }

  private openOffer(): PairingOffer | null {
    return this.offer?.open ? this.offer : null;
  }

  private dropOffer(): void {
    if (this.offerTimer) clearTimeout(this.offerTimer);
    this.offerTimer = null;
    this.offer = null;
  }

  private changed(): void {
    this.deps.hub.emit({ type: "remote.updated" });
  }

  private startTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.refresh(), this.deps.intervalMs ?? REMOTE_READ_MS);
    this.timer.unref?.();
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Runs `step` after every step queued before it, so reads and rebinds never overlap. */
  private enqueue(step: () => Promise<void>): Promise<void> {
    const next = this.chain.then(step, step);
    this.chain = next.catch(() => {});
    return next;
  }

  /**
   * Read the Meshnet address. When it changed, appeared or went away, or the listener isn't up on it, close the
   * listener and bind the new address, and tell the page.
   */
  private refresh(): Promise<void> {
    return this.enqueue(async () => {
      const before = JSON.stringify([this.boundIp, this.problem]);
      if (!this.on) {
        this.closeServer();
        this.problem = null;
      } else {
        let ip: string | null;
        try {
          ip = meshnetAddress(this.readInterfaces());
        } catch {
          ip = null;
        }
        if (ip === null) {
          this.closeServer();
          this.problem = null;
        } else if (ip !== this.boundIp || !this.server) {
          this.closeServer();
          await this.listen(ip);
        } else if (this.serverCert && this.serverCert.notAfter - this.now() < RENEW_CERT_MS) {
          // A CA that can't be read now leaves the running certificate as it is: the next read tries again.
          try {
            const ca = this.ca();
            const cert = createServerCert(ca, ip, this.now());
            this.secureServer?.setSecureContext({ key: cert.key, cert: cert.cert });
            this.serverCert = cert;
            this.listenerCa = ca;
          } catch (error) {
            this.log(`Remote access: couldn't renew the certificate: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
      if (!this.current()) this.dropOffer();
      if (this.on) this.endExpired();
      if (JSON.stringify([this.boundIp, this.problem]) !== before) this.changed();
    });
  }

  /** The hive's CA, made and stored the first time it's needed, or again when the stored one can't be used. */
  ca(): HiveCa {
    if (this.caHeld && caState(this.caHeld, this.now()) === "usable") return this.caHeld;
    // Throws when the store can't be read: a busy or damaged file is never taken for a missing one.
    const stored = this.caStore.load();
    const state = stored === undefined ? "missing" : caState(stored, this.now());
    if (state === "usable") {
      this.caHeld = stored as HiveCa;
      return this.caHeld;
    }
    if (state === "broken") {
      throw new Error(
        "The hive's certificate authority on disk isn't one it can use. It's kept as it is; move it away and the " +
          "hive makes a new one, which each phone then has to trust again.",
      );
    }
    // None yet, or one with fewer than 30 days left of its 10 years: a new one, which phones trust again.
    const made = createCa(this.now());
    this.caStore.save(made);
    if (state === "expiring") this.log("Remote access: the hive's certificate authority was running out; made a new one.");
    this.caHeld = made;
    return made;
  }

  /** The CA certificate as DER: what a phone downloads to install and trust it. */
  caCertificate(): Buffer {
    return caDer(this.listenerCa ?? this.ca());
  }

  /** End every connection the Meshnet listener holds, its phones' event streams included. */
  private endConnections(): void {
    this.secureServer?.closeAllConnections();
    this.plainServer?.closeAllConnections();
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
  }

  private closeServer(): void {
    const server = this.server;
    this.endConnections();
    // They never listened themselves; closing them ends their check for requests that never finish.
    this.secureServer?.close();
    this.plainServer?.close();
    this.server = null;
    this.secureServer = null;
    this.plainServer = null;
    this.serverCert = null;
    this.listenerCa = null;
    this.boundIp = null;
    server?.close();
  }

  private listen(ip: string): Promise<void> {
    const host = this.bindHost(ip);
    const port = this.deps.port;
    // One IPv4 address, never a wildcard in any spelling ("0", "::", "0.0.0.0", "::0" …).
    if (!IPV4.test(host) || host === "0.0.0.0") {
      this.problem = `Couldn't listen on ${ip}:${port}: refused to bind every interface.`;
      return Promise.resolve();
    }
    let cert: ServerCert;
    let ca: HiveCa;
    try {
      ca = this.ca();
      cert = createServerCert(ca, ip, this.now());
    } catch (error) {
      this.problem = `Couldn't listen on ${ip}:${port}: ${error instanceof Error ? error.message : String(error)}`;
      return Promise.resolve();
    }
    const allowed = (socket: Socket) => {
      const address = socket.remoteAddress ?? "";
      return this.peerAllowed(address.startsWith("::ffff:") ? address.slice(7) : address);
    };
    const handler = (req: IncomingMessage, res: ServerResponse) => {
      if (!allowed(req.socket)) {
        req.socket.destroy();
        return;
      }
      remoteRequests.add(req);
      if (!this.app) {
        res.statusCode = 503;
        res.end();
        return;
      }
      this.app(req, res);
    };
    const secure = createHttpsServer({ key: cert.key, cert: cert.cert }, handler);
    const plain = createHttpServer(handler);
    // A failed handshake (a phone that doesn't trust the hive yet, a scanner) ends that connection and nothing else.
    secure.on("tlsClientError", (_error, socket) => socket.destroy());
    // A request Node can't parse (headers too large, malformed) gets its status before the connection closes. Node's
    // own handler destroys the socket at once, which over TLS drops the reply unsent.
    secure.on("clientError", (error: NodeJS.ErrnoException, socket) => {
      // Node may report the same error again once the reply is on its way: the socket is already closing then.
      if (!socket.writable) return;
      const status = error.code === "HPE_HEADER_OVERFLOW" ? 431 : error.code === "ERR_HTTP_REQUEST_TIMEOUT" ? 408 : 400;
      socket.end(`HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    });
    // Neither server listens itself, and Node starts the check for requests that never finish only on `listening`: without
    // it a peer could hold connections open with half a request each. Closing them stops the check.
    secure.emit("listening");
    plain.emit("listening");
    const sockets = this.sockets;
    // One port for both: a TLS ClientHello starts with 0x16, anything else is plain http. A peer outside Meshnet is
    // dropped before it can send a byte, and one that sends nothing for 30 s is dropped too.
    const server = createNetServer((socket) => {
      if (!allowed(socket) || sockets.size >= MAX_SOCKETS) {
        socket.destroy();
        return;
      }
      let routed = false;
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
      socket.on("error", () => socket.destroy());
      socket.setTimeout(30_000, () => {
        if (!routed) socket.destroy();
      });
      socket.once("data", (first: Buffer) => {
        routed = true;
        socket.setTimeout(0);
        socket.pause();
        socket.unshift(first);
        if (first[0] === 0x16) {
          // The TLS socket reads what was unshifted on its own; resuming here would hand it to nobody.
          secure.emit("connection", socket);
        } else {
          plain.emit("connection", socket);
          socket.resume();
        }
      });
    });
    return new Promise<void>((resolve) => {
      const failed = (error: Error) => {
        server.off("listening", listening);
        secure.close();
        plain.close();
        this.problem = `Couldn't listen on ${ip}:${port}: ${error.message}`;
        this.log(`Remote access: ${this.problem}`);
        resolve();
      };
      const listening = () => {
        server.off("error", failed);
        server.on("error", (error) => this.log(`Remote access: the Meshnet listener failed: ${error.message}`));
        this.server = server;
        this.secureServer = secure;
        this.plainServer = plain;
        this.serverCert = cert;
        this.listenerCa = ca;
        this.boundIp = ip;
        this.problem = null;
        this.log(`Remote access on https://${ip}:${port}`);
        resolve();
      };
      server.once("error", failed);
      server.once("listening", listening);
      server.listen(port, host);
    });
  }
}

/** `{ code }` or `{ passphrase }`, as strings; anything else is a 400. */
function readPairBody(body: unknown): { code: string } | { passphrase: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (typeof b.code === "string" && b.passphrase === undefined) return { code: b.code };
  if (typeof b.passphrase === "string" && b.code === undefined) return { passphrase: b.passphrase };
  throw new HttpError(400, "Send the link's code or the passphrase.");
}

/** Every value of the cookie `name` in a Cookie header, parsed by hand. */
export function cookieValues(header: string | undefined, name: string): string[] {
  if (!header) return [];
  const values: string[] = [];
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    let value = part.slice(eq + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    values.push(value);
  }
  return values;
}
