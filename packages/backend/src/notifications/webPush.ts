// Web Push on node:crypto (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Web Push in the hive):
// the hive's VAPID key file, the ES256 token a push service checks, RFC 8291's aes128gcm encryption for the phone's own
// keys, the push services the hive sends to, and the send. No package: ECDH, HKDF and AES-GCM are Node's, and the
// encryption is checked against RFC 8291's worked example, as remote/tls.ts encodes certificates by hand.
//
// A push service sees only the encrypted body, the VAPID token (its audience is the push service's own origin, its
// subject a fixed address that isn't yours) and the TTL, Urgency and Topic headers. Nothing else leaves the hive.
import {
  createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type KeyObject,
} from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { isIP } from "node:net";
import { dirname } from "node:path";
import type { PhonePushPayload } from "@hive/shared";

// ---------- The key pair ----------

/** The hive's VAPID key pair: P-256, each part base64url. A new pair voids every phone's subscription. */
export interface PushKeys {
  /** The uncompressed public point, 65 bytes starting 0x04: what a phone subscribes with, and the token's `k`. */
  publicKey: string;
  /** The private scalar `d`, 32 bytes. */
  privateKey: string;
}

/** Where the key pair is kept between runs. */
export interface PushKeyStore {
  /** What was saved, as it was read; undefined only when nothing was ever saved. Throws when it can't be read. */
  load(): unknown;
  save(keys: PushKeys): void;
  /** Where it lives, for the problem's words. */
  readonly where: string;
}

/** The keys, or why phones' notifications are off. */
export type PushKeyState = { keys: PushKeys; problem: null } | { keys: null; problem: string };

const b64url = (data: Buffer | string) => Buffer.from(data).toString("base64url");
const fromB64url = (text: string) => Buffer.from(text, "base64url");
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** A key pair kept only for this run: tests. */
export function memoryPushKeyStore(initial?: unknown): PushKeyStore {
  let kept = initial;
  return { load: () => kept, save: (keys) => { kept = keys; }, where: "memory" };
}

/**
 * The key pair in its own JSON file beside the hive's database, readable and writable by you alone (mode 0600 where
 * the system has modes), written as `fileCaStore` writes the CA.
 */
export function filePushKeyStore(path: string): PushKeyStore {
  return {
    where: path,
    load() {
      let text: string;
      try {
        text = readFileSync(path, "utf8");
      } catch (error) {
        // Only a file that isn't there means there's no key yet. Anything else (busy, locked) is kept as it is.
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw new Error(error instanceof Error ? error.message : String(error));
      }
      try {
        return JSON.parse(text);
      } catch {
        throw new Error("it isn't the JSON the hive wrote");
      }
    },
    save(keys) {
      mkdirSync(dirname(path), { recursive: true });
      // Written whole beside it, then moved into place: a crash mid-write never leaves half a key.
      const next = `${path}.${process.pid}.tmp`;
      try {
        writeFileSync(next, JSON.stringify(keys), { mode: 0o600 });
        // A file left over from an earlier run keeps its old mode through writeFileSync.
        chmodSync(next, 0o600);
        renameSync(next, path);
      } catch (error) {
        rmSync(next, { force: true });
        throw error;
      }
    },
  };
}

/** A new P-256 pair. */
export function createPushKeys(): PushKeys {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = privateKey.export({ format: "jwk" });
  return {
    publicKey: b64url(Buffer.concat([Buffer.from([0x04]), fromB64url(jwk.x!), fromB64url(jwk.y!)])),
    privateKey: jwk.d!,
  };
}

/** The pair as a signing key, checking that its two halves belong together. Throws when they don't. */
function signingKey(keys: PushKeys): KeyObject {
  const point = fromB64url(keys.publicKey);
  if (point.length !== 65 || point[0] !== 0x04) throw new Error("its public key isn't a P-256 point");
  return createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: keys.privateKey, x: b64url(point.subarray(1, 33)), y: b64url(point.subarray(33)) },
    format: "jwk",
  });
}

/** Whether a stored value is a key pair the hive can sign with. */
function usableKeys(value: unknown): value is PushKeys {
  const v = value as Partial<PushKeys> | null;
  if (!v || typeof v !== "object" || typeof v.publicKey !== "string" || typeof v.privateKey !== "string") return false;
  if (!BASE64URL.test(v.publicKey) || !BASE64URL.test(v.privateKey)) return false;
  try {
    signingKey(v as PushKeys);
    return true;
  } catch {
    return false;
  }
}

/** Why phones' notifications are off when the key file can't be used. */
const keyProblem = (where: string, why: string) =>
  `Couldn't read the hive's push key from ${where}: ${why}. It's kept as it is; if the file is damaged, move it away ` +
  "and the hive makes a new one, and each phone then turns its notifications on again.";

/**
 * The key pair at startup: read from the store, or made and saved when the store has none. A store that can't be read,
 * or holds something that isn't a usable pair, is never replaced: phones' notifications stay off, with why.
 */
export function loadPushKeys(store: PushKeyStore, log: (message: string) => void = () => {}): PushKeyState {
  let stored: unknown;
  try {
    stored = store.load();
  } catch (error) {
    const problem = keyProblem(store.where, error instanceof Error ? error.message : String(error));
    log(`Phone notifications: ${problem}`);
    return { keys: null, problem };
  }
  if (stored !== undefined) {
    if (usableKeys(stored)) return { keys: { publicKey: stored.publicKey, privateKey: stored.privateKey }, problem: null };
    const problem = keyProblem(store.where, "it isn't a key pair the hive can use");
    log(`Phone notifications: ${problem}`);
    return { keys: null, problem };
  }
  const keys = createPushKeys();
  try {
    store.save(keys);
  } catch (error) {
    const problem =
      `Couldn't save the hive's push key to ${store.where}: ${error instanceof Error ? error.message : String(error)}.`;
    log(`Phone notifications: ${problem}`);
    return { keys: null, problem };
  }
  return { keys, problem: null };
}

// ---------- The VAPID token ----------

/** The token's fixed subject: a push service may write to it, so it's never your address. */
export const VAPID_SUBJECT = "mailto:hive@invalid";
/** How long a token is good for: push services refuse more than 24 hours. */
export const VAPID_TTL_S = 12 * 60 * 60;

/**
 * `Authorization: vapid t=<jwt>, k=<public key>` for a push to `endpoint`: an ES256 JWT whose audience is the push
 * service's origin, signed as r||s.
 */
export function vapidAuthorization(endpoint: string, keys: PushKeys, now: number): string {
  const header = b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64url(JSON.stringify({
    aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + VAPID_TTL_S, sub: VAPID_SUBJECT,
  }));
  const input = `${header}.${claims}`;
  const signature = sign("sha256", Buffer.from(input), { key: signingKey(keys), dsaEncoding: "ieee-p1363" });
  return `vapid t=${input}.${b64url(signature)}, k=${keys.publicKey}`;
}

// ---------- The message ----------

/** The largest plaintext a push carries; the text is cut to fit. */
export const MAX_PLAINTEXT = 3072;
/** The record size the header names: one record holds the whole message. */
const RECORD_SIZE = 4096;

/** The phone's keys from its subscription. */
export interface PushTarget {
  endpoint: string;
  /** The phone's ECDH P-256 public key, the uncompressed point, base64url. */
  p256dh: string;
  /** Its 16-byte auth secret, base64url. */
  auth: string;
}

/** Whether a subscription's keys are a P-256 point and a 16-byte secret, base64url. */
export function validPushKeys(p256dh: unknown, auth: unknown): boolean {
  if (typeof p256dh !== "string" || typeof auth !== "string") return false;
  if (!BASE64URL.test(p256dh) || !BASE64URL.test(auth) || p256dh.length > 100 || auth.length > 40) return false;
  const point = fromB64url(p256dh);
  if (point.length !== 65 || point[0] !== 0x04 || fromB64url(auth).length !== 16) return false;
  try {
    // A point that isn't on the curve fails here, never later in a timer.
    const probe = createECDH("prime256v1");
    probe.generateKeys();
    probe.computeSecret(point);
    return true;
  } catch {
    return false;
  }
}

/**
 * RFC 8291's `aes128gcm` body for one phone: a fresh ECDH key and 16-byte salt per message (both injectable for the
 * worked example), a single record ending in the 0x02 delimiter, under the 86-byte header (salt, record size, key id
 * length, the hive's ECDH public key). `padTo` adds RFC 8188's zero padding after the delimiter, so every message of
 * that plaintext length or less is the same size on the wire.
 */
export function encryptPush(
  plaintext: Buffer, target: Pick<PushTarget, "p256dh" | "auth">,
  fixed: { privateKey?: Buffer; salt?: Buffer; padTo?: number } = {},
): Buffer {
  const uaPublic = fromB64url(target.p256dh);
  const authSecret = fromB64url(target.auth);
  const ecdh = createECDH("prime256v1");
  if (fixed.privateKey) ecdh.setPrivateKey(fixed.privateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const salt = fixed.salt ?? randomBytes(16);
  const secret = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "latin1"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", secret, authSecret, keyInfo, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "latin1"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0", "latin1"), 12));
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const padding = Buffer.alloc(Math.max(0, (fixed.padTo ?? 0) - plaintext.length));
  const sealed = Buffer.concat([
    cipher.update(plaintext), cipher.update(Buffer.from([0x02])), cipher.update(padding), cipher.final(), cipher.getAuthTag(),
  ]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, sealed]);
}

/** Cut to `chars` characters, with an ellipsis. */
function cut(text: string, chars: number): string {
  const all = [...text];
  if (all.length <= chars) return text;
  return chars <= 1 ? "" : `${all.slice(0, chars - 1).join("").trimEnd()}…`;
}

/**
 * The payload as JSON of at most 3 KB. When it's longer, the text fields are shortened, the longest first, never the
 * JSON itself, so the worker can always parse it.
 */
export function payloadJson(payload: PhonePushPayload): string {
  const p: Record<string, unknown> = { ...payload };
  const texts = ["body", "title", "status"].filter((k) => typeof p[k] === "string");
  let json = JSON.stringify(p);
  for (let guard = 0; Buffer.byteLength(json) > MAX_PLAINTEXT && guard < 200; guard++) {
    const over = Buffer.byteLength(json) - MAX_PLAINTEXT;
    const longest = texts.reduce<string | null>(
      (best, k) => ([...(p[k] as string)].length > (best ? [...(p[best] as string)].length : 0) ? k : best), null);
    if (!longest) break;
    const length = [...(p[longest] as string)].length;
    // Every character costs at least one byte in the JSON, and the ellipsis three.
    p[longest] = cut(p[longest] as string, Math.max(0, length - over - 3));
    json = JSON.stringify(p);
  }
  return json;
}

// ---------- The push services ----------

/** The push services the hive sends to, by exact host: Chrome's, Firefox's and Safari's. */
const PUSH_HOSTS: Record<string, string> = {
  "fcm.googleapis.com": "Google's push service",
  "updates.push.services.mozilla.com": "Mozilla's push service",
  "web.push.apple.com": "Apple's push service",
};
/** Windows' push service: any host under it. */
const WINDOWS_SUFFIX = ".notify.windows.com";
/** The longest endpoint the hive keeps. */
export const MAX_ENDPOINT = 2048;

/** An endpoint's host, lowercased and with no trailing dot; null when it isn't a URL. */
function endpointHost(endpoint: string): URL | null {
  try {
    return new URL(endpoint);
  } catch {
    return null;
  }
}

/**
 * Whether the hive sends to this endpoint: https on port 443, no user or password, and a host that is one of the
 * known push services or ends `.notify.windows.com`. An IP literal never is. A phone hands the hive this URL, so a
 * request there must never reach your own network.
 */
export function isAllowedEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > MAX_ENDPOINT) return false;
  const url = endpointHost(endpoint);
  if (!url || url.protocol !== "https:") return false;
  if (url.port !== "" && url.port !== "443") return false;
  if (url.username !== "" || url.password !== "") return false;
  return pushServiceName(url) !== null;
}

/** The push service's name for the phone's problem line, or null when the host isn't one the hive sends to. */
function pushServiceName(url: URL): string | null {
  let host = url.hostname.toLowerCase();
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (host.startsWith("[") || isIP(host) !== 0) return null;
  if (Object.hasOwn(PUSH_HOSTS, host)) return PUSH_HOSTS[host]!;
  if (host.endsWith(WINDOWS_SUFFIX) && host.length > WINDOWS_SUFFIX.length) return "Windows' push service";
  return null;
}

// ---------- The send ----------

/** A push is given up after 10 s. */
export const PUSH_TIMEOUT_MS = 10_000;
/** A push service keeps a message a day for a phone that's offline. */
export const PUSH_TTL_S = 86_400;

/** How a push went: through, the subscription is gone (404 or 410), or refused or unreachable, in words. */
export type PushResult = { ok: true } | { gone: true } | { error: string };

/** What the send needs of `fetch`; tests give their own push service. */
export type PushFetch = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: Uint8Array; redirect: "error"; signal: AbortSignal },
) => Promise<{ status: number; body?: { cancel(): Promise<void> } | null }>;

export interface PushOptions {
  /** `high` for a wait, so Android's doze lets it through; `normal` for the status. */
  urgency: "high" | "normal";
  /** `hive-status` on the status: the push service keeps only the latest one for a phone that's offline. */
  topic?: string;
}

export interface WebPushDeps {
  keys: PushKeys;
  fetch?: PushFetch;
  now?: () => number;
  timeoutMs?: number;
}

export class WebPush {
  constructor(private readonly deps: WebPushDeps) {}

  get publicKey(): string {
    return this.deps.keys.publicKey;
  }

  /**
   * One push: the payload encrypted for the phone, POSTed to its endpoint with redirects refused and a 10 s limit. The
   * endpoint is checked against the allowlist again first, so a row written some other way is never posted to.
   */
  async send(target: PushTarget, payload: PhonePushPayload, options: PushOptions): Promise<PushResult> {
    if (!isAllowedEndpoint(target.endpoint)) return { error: "That push service isn't one the hive sends to." };
    if (!validPushKeys(target.p256dh, target.auth)) return { error: "The phone's push keys aren't ones the hive can use." };
    const url = new URL(target.endpoint);
    // The allowlist just passed, so the host is one of the named services.
    const service = pushServiceName(url) ?? "The push service";
    let body: Buffer;
    let authorization: string;
    try {
      // Every push is padded to the largest plaintext, so its size says nothing about what it carries: a status line
      // would otherwise tell the push service "Idle" from "2 working · 1 needs you" by its length.
      body = encryptPush(Buffer.from(payloadJson(payload), "utf8"), target, { padTo: MAX_PLAINTEXT });
      authorization = vapidAuthorization(url.href, this.deps.keys, (this.deps.now ?? Date.now)());
    } catch (error) {
      return { error: `Couldn't seal the notification: ${error instanceof Error ? error.message : String(error)}.` };
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      TTL: String(PUSH_TTL_S),
      Urgency: options.urgency,
      Authorization: authorization,
      ...(options.topic ? { Topic: options.topic } : {}),
    };
    const send = this.deps.fetch ?? (globalThis.fetch as unknown as PushFetch);
    let status: number;
    try {
      const res = await send(url.href, {
        method: "POST", headers, body, redirect: "error", signal: AbortSignal.timeout(this.deps.timeoutMs ?? PUSH_TIMEOUT_MS),
      });
      status = res.status;
      res.body?.cancel().catch(() => {});
    } catch (error) {
      const name = (error as Error | null)?.name;
      if (name === "TimeoutError" || name === "AbortError") return { error: `${service} didn't answer within 10 s.` };
      return { error: `Couldn't reach ${service}.` };
    }
    if (status >= 200 && status < 300) return { ok: true };
    if (status === 404 || status === 410) return { gone: true };
    return { error: `${service} refused the last notification (${status}).` };
  }
}
