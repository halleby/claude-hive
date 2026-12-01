// The hive's own CA and server certificates (docs/specs/2026-12-01-mobile-view-over-meshnet.md): checked the way a
// client checks them, by parsing, by verifying the chain, and by a real TLS handshake that trusts only the hive's CA.
import { createServer, type Server } from "node:https";
import { X509Certificate } from "node:crypto";
import type { AddressInfo } from "node:net";
import { checkServerIdentity, connect } from "node:tls";
import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  caDer, caFingerprint, caIsUsable, caState, createCa, createServerCert, fileCaStore, memoryCaStore, SERVER_DAYS,
  type ServerCert,
} from "./tls";

const MESHNET_IP = "100.74.12.9";
const ca = createCa();

/** A TLS handshake to a server holding `server`, trusting only `trust`, checked against `address`. */
async function handshake(server: ServerCert, trust: string, address: string): Promise<"ok" | string> {
  const https: Server = createServer({ key: server.key, cert: server.cert }, (_req, res) => res.end("ok"));
  await new Promise<void>((resolve) => https.listen(0, "127.0.0.1", resolve));
  const { port } = https.address() as AddressInfo;
  try {
    return await new Promise((resolve) => {
      const socket = connect({
        host: "127.0.0.1", port, ca: trust,
        checkServerIdentity: (_host, cert) => checkServerIdentity(address, cert),
      }, () => {
        socket.end();
        resolve("ok");
      });
      socket.on("error", (error: NodeJS.ErrnoException) => resolve(error.code ?? error.message));
    });
  } finally {
    https.closeAllConnections();
    await new Promise<void>((resolve) => https.close(() => resolve()));
  }
}

describe("the hive's CA", () => {
  it("is a CA certificate, self-signed, ECDSA, valid for years, with its key", () => {
    const x509 = new X509Certificate(ca.cert);
    expect(x509.ca).toBe(true);
    expect(x509.verify(x509.publicKey)).toBe(true);
    expect(x509.publicKey.asymmetricKeyDetails?.namedCurve).toBe("prime256v1");
    expect(x509.subject).toMatch(/^O=Claude Hive\nCN=Claude Hive CA [0-9a-f]{6}$/);
    expect(Date.parse(x509.validTo) - Date.now()).toBeGreaterThan(9 * 365 * 86_400_000);
    expect(caIsUsable(ca)).toBe(true);
  });

  it("gives its DER for a phone to download, and the SHA-256 fingerprint a phone shows", () => {
    const der = caDer(ca);
    expect(der[0]).toBe(0x30);
    expect(new X509Certificate(der).fingerprint256).toBe(caFingerprint(ca));
    expect(caFingerprint(ca)).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  it("is a different CA each time, and refuses a stored one that's broken, mismatched or about to run out", () => {
    const other = createCa();
    expect(caFingerprint(other)).not.toBe(caFingerprint(ca));
    expect(caIsUsable(null)).toBe(false);
    expect(caIsUsable({ key: ca.key })).toBe(false);
    expect(caIsUsable({ key: ca.key, cert: "nope" })).toBe(false);
    expect(caIsUsable({ key: other.key, cert: ca.cert })).toBe(false);
    expect(caIsUsable(ca, Date.now() + 3650 * 86_400_000)).toBe(false);
  });
});

describe("a server certificate", () => {
  let server: ServerCert;
  afterEach(() => {
    server = undefined as unknown as ServerCert;
  });

  it("names the Meshnet address, is signed by the CA, serves TLS only, and lasts 397 days", () => {
    server = createServerCert(ca, MESHNET_IP);
    const x509 = new X509Certificate(server.cert);
    expect(x509.ca).toBe(false);
    expect(x509.checkIssued(new X509Certificate(ca.cert))).toBe(true);
    expect(x509.verify(new X509Certificate(ca.cert).publicKey)).toBe(true);
    expect(x509.checkIP(MESHNET_IP)).toBe(MESHNET_IP);
    expect(x509.checkIP("100.74.12.10")).toBeUndefined();
    expect(x509.subjectAltName).toBe(`IP Address:${MESHNET_IP}`);
    expect(x509.keyUsage).toEqual(["1.3.6.1.5.5.7.3.1"]);
    const days = (Date.parse(x509.validTo) - Date.parse(x509.validFrom)) / 86_400_000;
    expect(days).toBeLessThanOrEqual(SERVER_DAYS + 1);
    expect(server.notAfter).toBeGreaterThan(Date.now());
  });

  it("passes a TLS handshake that trusts only the hive's CA, for the Meshnet address", async () => {
    server = createServerCert(ca, MESHNET_IP);
    expect(await handshake(server, ca.cert, MESHNET_IP)).toBe("ok");
  });

  it("fails one that trusts another CA, or checks another address", async () => {
    server = createServerCert(ca, MESHNET_IP);
    expect(await handshake(server, createCa().cert, MESHNET_IP)).not.toBe("ok");
    expect(await handshake(server, ca.cert, "100.74.12.10")).toBe("ERR_TLS_CERT_ALTNAME_INVALID");
  });

  it("can't be made by the CA for an address outside Meshnet's range: its name constraints refuse it", async () => {
    // The CA would sign it, but a client that reads the constraints, as OpenSSL does, refuses the chain.
    server = createServerCert(ca, "192.168.1.20");
    expect(await handshake(server, ca.cert, "192.168.1.20")).not.toBe("ok");
  });

  it("refuses an address that isn't IPv4", () => {
    expect(() => createServerCert(ca, "::1")).toThrow(/IPv4/);
    expect(() => createServerCert(ca, "100.74.12")).toThrow(/IPv4/);
  });
});

describe("a stored CA's state", () => {
  it("is usable, expiring within 30 days of its end, or broken", () => {
    const day = 86_400_000;
    expect(caState(ca)).toBe("usable");
    const old = createCa(Date.now() - 3645 * day);
    expect(caState(old)).toBe("expiring");
    expect(caState(undefined)).toBe("broken");
    expect(caState({ key: ca.key, cert: "not a certificate" })).toBe("broken");
    expect(caState({ key: createCa().key, cert: ca.cert })).toBe("broken");
  });
});

describe("the CA's name constraints", () => {
  it("are critical, so a client that can't enforce them refuses the CA instead of trusting it for everything", () => {
    // Extension: SEQUENCE { OID 2.5.29.30, BOOLEAN TRUE, OCTET STRING … }, as DER.
    const nameConstraintsCritical = Buffer.from([0x06, 0x03, 0x55, 0x1d, 0x1e, 0x01, 0x01, 0xff]);
    expect(caDer(ca).includes(nameConstraintsCritical)).toBe(true);
  });
});

describe("where the CA is kept", () => {
  let dir: string;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("is a file beside the database, read back as it was saved, and readable by you alone", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-ca-"));
    const path = join(dir, "data", "remote-ca.json");
    const store = fileCaStore(path);
    expect(store.load()).toBeUndefined();
    store.save(ca);
    expect(fileCaStore(path).load()).toEqual(ca);
    if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it("reads a missing file as no CA yet, and nothing else", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-ca-"));
    expect(fileCaStore(join(dir, "nothing-here.json")).load()).toBeUndefined();
  });

  it("throws on a damaged file, and leaves it as it is", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-ca-"));
    const path = join(dir, "remote-ca.json");
    writeFileSync(path, "{ not json");
    expect(() => fileCaStore(path).load()).toThrow(/Couldn't read the hive's certificate authority from .*It's kept as it is/);
    expect(readFileSync(path, "utf8")).toBe("{ not json");
  });

  it("throws on a file it can't read, rather than take it for a missing one", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-ca-"));
    // A folder where the file should be: reading it fails with EISDIR, as a busy or locked file fails with its own code.
    const path = join(dir, "remote-ca.json");
    mkdirSync(path);
    expect(() => fileCaStore(path).load()).toThrow(/Couldn't read the hive's certificate authority/);
  });

  it("writes beside the file and moves it into place, leaving no temporary file", () => {
    dir = mkdtempSync(join(tmpdir(), "hive-ca-"));
    const path = join(dir, "remote-ca.json");
    const store = fileCaStore(path);
    store.save(ca);
    const other = createCa();
    store.save(other);
    expect(store.load()).toEqual(other);
    expect(readdirSync(dir)).toEqual(["remote-ca.json"]);
  });

  it("keeps a CA only for this run in memory", () => {
    const store = memoryCaStore();
    expect(store.load()).toBeUndefined();
    store.save(ca);
    expect(store.load()).toBe(ca);
  });
});
