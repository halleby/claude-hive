// The hive's own certificates for the Meshnet listener (docs/specs/2026-12-01-mobile-view-over-meshnet.md). Over
// plain http, a network the phone joins off Meshnet could answer for the Meshnet address, take the phone's cookie and
// leave a page in the hive's origin that runs with the real cookie once Meshnet is back. Only TLS closes that, so the
// listener speaks https with a certificate from the hive's own CA, which each phone installs and trusts once.
//
// Node can parse certificates but not make them, so they are encoded here as DER: an ECDSA P-256 CA, and a server
// certificate for the Meshnet IPv4 address signed by it. The CA's name constraints permit only 100.64.0.0/10 and the
// reserved name "invalid", so a phone that trusts it trusts it for Meshnet addresses and nothing else, should its key
// ever leak. They are critical, as RFC 5280 asks: a client that can't enforce them refuses the CA rather than trust it
// for everything. The CA is kept in its own file, readable only by you, never in the hive's database.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** The CA as the hive keeps it: PEM, its key as PKCS#8. */
export interface HiveCa {
  key: string;
  cert: string;
}

/** A server certificate and its key, PEM. */
export interface ServerCert {
  key: string;
  cert: string;
  /** When it runs out (ms since the epoch). */
  notAfter: number;
}

/** The CA lasts 10 years. A phone keeps trusting it across restarts, sign-outs and switching off. */
const CA_DAYS = 3650;
/** Apple refuses a server certificate valid for more than 825 days; 397 days stays within every rule. */
export const SERVER_DAYS = 397;
const DAY = 86_400_000;

// ---------- DER ----------

function length(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  for (let v = n; v > 0; v = Math.floor(v / 256)) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

const tlv = (tag: number, content: Buffer) => Buffer.concat([Buffer.from([tag]), length(content.length), content]);
const seq = (...items: Buffer[]) => tlv(0x30, Buffer.concat(items));
const set = (...items: Buffer[]) => tlv(0x31, Buffer.concat(items));
const octets = (content: Buffer) => tlv(0x04, content);
const bits = (content: Buffer, unused = 0) => tlv(0x03, Buffer.concat([Buffer.from([unused]), content]));
const bool = (value: boolean) => tlv(0x01, Buffer.from([value ? 0xff : 0x00]));
const utf8 = (text: string) => tlv(0x0c, Buffer.from(text, "utf8"));
/** A context-specific tag: constructed (explicit, or an implicit SEQUENCE) or primitive (an implicit string). */
const ctx = (n: number, content: Buffer, constructed: boolean) => tlv((constructed ? 0xa0 : 0x80) | n, content);

/** A non-negative INTEGER from its big-endian bytes, with a leading zero when its top bit is set. */
function integer(bytes: Buffer): Buffer {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0) start++;
  const trimmed = bytes.subarray(start);
  return tlv(0x02, trimmed[0]! & 0x80 ? Buffer.concat([Buffer.from([0]), trimmed]) : trimmed);
}

function oid(dotted: string): Buffer {
  const arcs = dotted.split(".").map(Number);
  const out = [40 * arcs[0]! + arcs[1]!];
  for (const arc of arcs.slice(2)) {
    const chunk: number[] = [arc & 0x7f];
    for (let v = Math.floor(arc / 128); v > 0; v = Math.floor(v / 128)) chunk.unshift((v & 0x7f) | 0x80);
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
}

/** UTCTime through 2049, GeneralizedTime from 2050, as RFC 5280 asks. */
function time(ms: number): Buffer {
  const iso = new Date(ms).toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const year = Number(iso.slice(0, 4));
  return year < 2050 ? tlv(0x17, Buffer.from(`${iso.slice(2)}Z`)) : tlv(0x18, Buffer.from(`${iso}Z`));
}

const OID = {
  ecdsaSha256: "1.2.840.10045.4.3.2",
  commonName: "2.5.4.3",
  organization: "2.5.4.10",
  basicConstraints: "2.5.29.19",
  keyUsage: "2.5.29.15",
  extKeyUsage: "2.5.29.37",
  serverAuth: "1.3.6.1.5.5.7.3.1",
  subjectAltName: "2.5.29.17",
  subjectKeyId: "2.5.29.14",
  authorityKeyId: "2.5.29.35",
  nameConstraints: "2.5.29.30",
};

const name = (attrs: [string, string][]) => seq(...attrs.map(([type, value]) => set(seq(oid(type), utf8(value)))));
const extension = (id: string, value: Buffer, critical = false) =>
  seq(oid(id), ...(critical ? [bool(true)] : []), octets(value));

/** The 4 bytes of a dotted IPv4 address. */
function ipv4(address: string): Buffer {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    throw new Error(`Not an IPv4 address: ${address}`);
  }
  return Buffer.from(parts);
}

/** The key identifier of a public key: SHA-1 of its SubjectPublicKeyInfo, as many CAs use. */
const keyId = (spki: Buffer) => createHash("sha1").update(spki).digest();

function certificate(options: {
  serial: Buffer;
  issuer: Buffer;
  subject: Buffer;
  notBefore: number;
  notAfter: number;
  spki: Buffer;
  extensions: Buffer[];
  signingKey: string;
}): string {
  const algorithm = seq(oid(OID.ecdsaSha256));
  const tbs = seq(
    ctx(0, integer(Buffer.from([2])), true),
    integer(options.serial),
    algorithm,
    options.issuer,
    seq(time(options.notBefore), time(options.notAfter)),
    options.subject,
    options.spki,
    ctx(3, seq(...options.extensions), true),
  );
  const signature = sign("sha256", tbs, createPrivateKey(options.signingKey));
  return pem(seq(tbs, algorithm, bits(signature)));
}

function pem(der: Buffer): string {
  const lines = der.toString("base64").match(/.{1,64}/g) ?? [];
  return `-----BEGIN CERTIFICATE-----\n${lines.join("\n")}\n-----END CERTIFICATE-----\n`;
}

/** A positive 16-byte serial number. */
const serial = () => {
  const bytes = randomBytes(16);
  bytes[0]! &= 0x7f;
  bytes[0]! |= 0x01;
  return bytes;
};

const newKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });

// ---------- The CA and the server certificate ----------

/** A new CA for this hive, named with a short random tag so two hives' CAs never look alike on a phone. */
export function createCa(now: number = Date.now()): HiveCa {
  const { privateKey, publicKey } = newKey();
  const spki = publicKey.export({ type: "spki", format: "der" });
  const subject = name([
    [OID.organization, "Claude Hive"],
    [OID.commonName, `Claude Hive CA ${randomBytes(3).toString("hex")}`],
  ]);
  const key = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  // Permitted: the Meshnet range for addresses, and the reserved name "invalid" for DNS names, which matches nothing
  // real (RFC 6761). [0] permittedSubtrees, each a GeneralSubtree of an iPAddress [7] (address and mask) or dNSName [2].
  const constraints = seq(ctx(0, Buffer.concat([
    seq(ctx(7, Buffer.from([100, 64, 0, 0, 255, 192, 0, 0]), false)),
    seq(ctx(2, Buffer.from("invalid", "ascii"), false)),
  ]), true));
  const cert = certificate({
    serial: serial(),
    issuer: subject,
    subject,
    notBefore: now - DAY,
    notAfter: now + CA_DAYS * DAY,
    spki,
    extensions: [
      // A CA that may sign server certificates and nothing below them.
      extension(OID.basicConstraints, seq(bool(true), integer(Buffer.from([0]))), true),
      // keyCertSign (5) and cRLSign (6): 7 bits used, 1 unused.
      extension(OID.keyUsage, bits(Buffer.from([0x06]), 1), true),
      extension(OID.subjectKeyId, octets(keyId(spki))),
      extension(OID.nameConstraints, constraints, true),
    ],
    signingKey: key,
  });
  return { key, cert };
}

/** A server certificate for `address`, an IPv4 address in the CA's range, signed by the CA. */
export function createServerCert(ca: HiveCa, address: string, now: number = Date.now()): ServerCert {
  const { privateKey, publicKey } = newKey();
  const spki = publicKey.export({ type: "spki", format: "der" });
  const caCert = new X509Certificate(ca.cert);
  const caSpki = caCert.publicKey.export({ type: "spki", format: "der" });
  const notAfter = now + SERVER_DAYS * DAY;
  const cert = certificate({
    serial: serial(),
    issuer: Buffer.from(caCert.raw.subarray(...subjectRange(caCert.raw))),
    // No common name: a client that checks one against the CA's DNS constraints has nothing to refuse.
    subject: name([[OID.organization, "Claude Hive"]]),
    notBefore: now - DAY,
    notAfter,
    spki,
    extensions: [
      extension(OID.basicConstraints, seq(), true),
      // digitalSignature (0): 1 bit used, 7 unused.
      extension(OID.keyUsage, bits(Buffer.from([0x80]), 7), true),
      extension(OID.extKeyUsage, seq(oid(OID.serverAuth))),
      extension(OID.subjectAltName, seq(ctx(7, ipv4(address), false))),
      extension(OID.subjectKeyId, octets(keyId(spki))),
      extension(OID.authorityKeyId, seq(ctx(0, keyId(caSpki), false))),
    ],
    signingKey: ca.key,
  });
  return { key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(), cert, notAfter };
}

/** The CA certificate as DER, what a phone downloads to install it. */
export function caDer(ca: HiveCa): Buffer {
  return Buffer.from(new X509Certificate(ca.cert).raw);
}

/** The CA's SHA-256 fingerprint, as a phone shows it in the profile's details: "AB:CD:…". */
export function caFingerprint(ca: HiveCa): string {
  return new X509Certificate(ca.cert).fingerprint256;
}

/** Whether a stored CA is whole: its key pairs with its certificate, and the certificate is a CA. */
export function caIsUsable(ca: unknown, now: number = Date.now()): ca is HiveCa {
  return caState(ca, now) === "usable";
}

/**
 * What a stored CA is: `usable`; `expiring`, a whole CA with fewer than 30 days left, which the hive replaces on
 * purpose; or `broken`: not a CA, or a key that doesn't pair with its certificate, which the hive never overwrites.
 */
export function caState(ca: unknown, now: number = Date.now()): "usable" | "expiring" | "broken" {
  const c = ca as Partial<HiveCa> | null | undefined;
  if (!c || typeof c.key !== "string" || typeof c.cert !== "string") return "broken";
  try {
    const x509 = new X509Certificate(c.cert);
    const pub = createPublicKey(createPrivateKey(c.key)).export({ type: "spki", format: "der" });
    const certPub = x509.publicKey.export({ type: "spki", format: "der" });
    if (!x509.ca || !pub.equals(certPub)) return "broken";
    return Date.parse(x509.validTo) > now + 30 * DAY ? "usable" : "expiring";
  } catch {
    return "broken";
  }
}

/**
 * Where the subject Name sits in a certificate's DER: the sixth element of TBSCertificate (after version, serial,
 * signature algorithm, issuer and validity). The server certificate's issuer is the CA's subject, byte for byte.
 */
function subjectRange(der: Buffer): [number, number] {
  const read = (at: number): { start: number; end: number; body: number } => {
    let len = der[at + 1]!;
    let body = at + 2;
    if (len & 0x80) {
      const n = len & 0x7f;
      len = 0;
      for (let i = 0; i < n; i++) len = len * 256 + der[at + 2 + i]!;
      body = at + 2 + n;
    }
    return { start: at, end: body + len, body };
  };
  const cert = read(0);
  const tbs = read(cert.body);
  let at = tbs.body;
  for (let i = 0; i < 5; i++) at = read(at).end;
  const subject = read(at);
  return [subject.start, subject.end];
}

// ---------- Where the CA is kept ----------

/**
 * Where the hive keeps its CA between runs. Its key is what every phone's trust rests on, so it's never replaced for
 * anything but a missing file or a CA that's about to run out.
 */
export interface CaStore {
  /**
   * What was saved, as it was read (anything: a file can be damaged); undefined only when nothing was ever saved.
   * Throws when it can't be read, so a busy or locked file is never taken for a missing one.
   */
  load(): unknown;
  save(ca: HiveCa): void;
}

/** A CA kept only for this run: tests, and a hive started without a data folder. */
export function memoryCaStore(): CaStore {
  let kept: unknown;
  return { load: () => kept, save: (ca) => { kept = ca; } };
}

/**
 * The CA in its own JSON file beside the hive's database, readable and writable by you alone (mode 0600 where the
 * system has modes; on Windows the file inherits your profile folder's access).
 */
export function fileCaStore(path: string): CaStore {
  const unreadable = (why: string) =>
    new Error(
      `Couldn't read the hive's certificate authority from ${path}: ${why}. It's kept as it is; if the file is ` +
        "damaged, move it away and the hive makes a new one, which each phone then has to trust again.",
    );
  return {
    load() {
      let text: string;
      try {
        text = readFileSync(path, "utf8");
      } catch (error) {
        // Only a file that isn't there means there's no CA yet. Anything else (busy, locked, out of handles) is kept.
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw unreadable(error instanceof Error ? error.message : String(error));
      }
      try {
        return JSON.parse(text);
      } catch {
        throw unreadable("it isn't the JSON the hive wrote");
      }
    },
    save(ca) {
      mkdirSync(dirname(path), { recursive: true });
      // Written whole beside it, then moved over it: a crash mid-write leaves the old file, never half of a new one.
      const next = `${path}.${process.pid}.tmp`;
      try {
        writeFileSync(next, JSON.stringify(ca), { mode: 0o600 });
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
