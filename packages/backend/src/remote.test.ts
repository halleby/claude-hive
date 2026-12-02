// Remote access over Meshnet (docs/specs/2026-12-01-mobile-view-over-meshnet.md): the second listener, the guard per
// listener, pairing, the phone's cookie, the keyed mockup read, signing out, and presence. A real Meshnet listener runs
// on 127.0.0.1 while the hive reports a fake Meshnet address (remote/harness.ts).
import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { X509Certificate } from "node:crypto";
import { checkServerIdentity, connect as tlsConnect } from "node:tls";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readPageOrigin } from "./notifications/settings";
import { LINK_MISS, NOT_PAIRED, PASSPHRASE_MISS } from "./remote/access";
import { caFingerprint, createCa, memoryCaStore, type CaStore, type HiveCa } from "./remote/tls";
import { freePort, MESHNET_IP, meshnetInterfaces, startHarness, type Harness } from "./remote/harness";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

/** Whether anything accepts a connection on the port. */
const accepts = (port: number) =>
  new Promise<boolean>((resolve) => {
    const req = httpRequest({ host: "127.0.0.1", port, path: "/", method: "GET" }, (res) => {
      res.resume();
      resolve(true);
    });
    req.on("error", () => resolve(false));
    req.end();
  });

/** The first Set-Cookie line of a reply. */
/** A long-lived https request to the Meshnet listener, trusting only the hive's CA, as a phone's event stream. */
const phoneStream = (h: Harness, path: string, cookie: string) =>
  httpsRequest({
    host: "127.0.0.1", port: h.remotePort, path, method: "GET", setHost: false, agent: false,
    headers: { host: `${MESHNET_IP}:${h.remotePort}`, cookie: `${h.cookieName}=${cookie}` },
    ca: h.remote.ca().cert,
    checkServerIdentity: (_host, cert) => checkServerIdentity(MESHNET_IP, cert),
  });

const setCookie = (headers: Record<string, unknown>) => String(([] as string[]).concat((headers["set-cookie"] as string[]) ?? [])[0] ?? "");

describe("remote access over Meshnet", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness();
  });
  afterEach(async () => {
    await h.close();
  });

  describe("the switch and the listener", () => {
    it("has no listener while the switch is off, and the Setting row missing reads as off", async () => {
      expect(h.remote.on).toBe(false);
      expect(h.remote.current()).toBeNull();
      expect(await accepts(h.remotePort)).toBe(false);
      const r = await h.local("GET", "/api/remote");
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ on: false, address: null, problem: null, pairing: null, certificate: null, phones: [] });
    });

    it("turned on, listens on the reported Meshnet address only, never on every interface", async () => {
      const r = await h.local("PATCH", "/api/remote", { json: { on: true } });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({
        on: true, address: `https://${MESHNET_IP}:${h.remotePort}`, problem: null,
        certificate: { url: `http://${MESHNET_IP}:${h.remotePort}/`, fingerprint: expect.stringMatching(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/) },
      });
      expect(h.db.getSetting("remoteAccess")).toEqual({ on: true });
      expect(h.remote.current()).toEqual({ ip: MESHNET_IP, port: h.remotePort });
      const bound = h.remote.listenerAddress();
      expect(bound?.port).toBe(h.remotePort);
      expect(["0.0.0.0", "::"]).not.toContain(bound?.address);
      expect(await accepts(h.remotePort)).toBe(true);
    });

    it("refuses to bind every interface even if asked to", async () => {
      const { RemoteAccess } = await import("./remote/access");
      const wild = new RemoteAccess({
        db: h.db, hub: h.hub, port: h.remotePort, interfaces: () => meshnetInterfaces(MESHNET_IP),
        bindHost: () => "0.0.0.0", log: () => {},
      });
      const info = await wild.setOn(true);
      expect(info.address).toBeNull();
      expect(info.problem).toMatch(new RegExp(`^Couldn't listen on ${MESHNET_IP.replace(/\./g, "\\.")}:${h.remotePort}: `));
      expect(wild.listenerAddress()).toBeNull();
      await wild.stop();
    });

    it("with no Meshnet address, is on with no address and no problem, and Pair a phone is refused", async () => {
      h.interfaces.current = meshnetInterfaces(null);
      const r = await h.local("PATCH", "/api/remote", { json: { on: true } });
      expect(r.body).toMatchObject({ on: true, address: null, problem: null, pairing: null });
      const pair = await h.local("POST", "/api/remote/pairing");
      expect(pair.status).toBe(409);
      expect(pair.body).toEqual({ error: "Pair a phone: Meshnet isn't up." });
    });

    it("shows a failed listen as the problem line", async () => {
      const squatter = createServer();
      await new Promise<void>((resolve) => squatter.listen(h.remotePort, "127.0.0.1", resolve));
      try {
        const info = await h.remote.setOn(true);
        expect(info.address).toBeNull();
        expect(info.problem).toMatch(new RegExp(`^Couldn't listen on ${MESHNET_IP.replace(/\./g, "\\.")}:${h.remotePort}: .+`));
      } finally {
        await new Promise<void>((resolve) => squatter.close(() => resolve()));
      }
      // Check again, once the port is free, listens.
      const again = await h.local("POST", "/api/remote/check");
      expect(again.body).toMatchObject({ address: `https://${MESHNET_IP}:${h.remotePort}`, problem: null });
    });

    it("rebinds when the address changes, goes away or comes back, and sends remote.updated each time", async () => {
      await h.remote.setOn(true);
      h.events.length = 0;
      h.interfaces.current = meshnetInterfaces("100.88.1.2");
      expect((await h.remote.check()).address).toBe(`https://100.88.1.2:${h.remotePort}`);
      expect(h.events).toEqual([{ type: "remote.updated" }]);
      // The old address is refused at once: the guard checks the address the listener is up on.
      expect((await h.phone("GET", "/", { headers: { host: `${MESHNET_IP}:${h.remotePort}` } })).status).toBe(403);

      h.interfaces.current = meshnetInterfaces(null);
      expect((await h.remote.check()).address).toBeNull();
      expect(await accepts(h.remotePort)).toBe(false);

      h.interfaces.current = meshnetInterfaces(MESHNET_IP);
      expect((await h.remote.check()).address).toBe(`https://${MESHNET_IP}:${h.remotePort}`);
      expect(h.events).toEqual([{ type: "remote.updated" }, { type: "remote.updated" }, { type: "remote.updated" }]);

      // Unchanged: nothing is sent.
      await h.remote.check();
      expect(h.events).toHaveLength(3);
    });

    it("reads the address on its timer while the switch is on", async () => {
      await h.close();
      h = await startHarness({ intervalMs: 20 });
      await h.remote.setOn(true);
      h.interfaces.current = meshnetInterfaces(null);
      await expect.poll(() => h.remote.current(), { timeout: 2000 }).toBeNull();
      h.interfaces.current = meshnetInterfaces(MESHNET_IP);
      await expect.poll(() => h.remote.current()?.ip, { timeout: 2000 }).toBe(MESHNET_IP);
    });

    it("turned off, closes the listener, signs out every phone and drops the offer", async () => {
      await h.pairPhone();
      h.remote.openPairing();
      const r = await h.local("PATCH", "/api/remote", { json: { on: false } });
      expect(r.body).toEqual({ on: false, address: null, problem: null, pairing: null, certificate: null, phones: [] });
      expect(h.db.listPhones()).toEqual([]);
      expect(await accepts(h.remotePort)).toBe(false);
    });

    it("refuses a PATCH without a boolean", async () => {
      const r = await h.local("PATCH", "/api/remote", { json: { on: "yes" } });
      expect(r.status).toBe(400);
    });
  });

  describe("the guard on each listener", () => {
    beforeEach(async () => {
      await h.remote.setOn(true);
    });

    it("gives an unpaired phone the page at any path, 401 { paired: false } on the API, and 403 on /api/remote", async () => {
      const page = await h.phone("GET", "/");
      expect(page.status).toBe(200);
      expect(page.text).toContain("<title>Claude Hive</title>");
      const pairPage = await h.phone("GET", "/pair/abc");
      expect(pairPage.status).toBe(200);
      expect(pairPage.text).toContain("<div id=root>");
      expect((await h.phone("GET", "/app.css")).text).toContain("margin");

      const api = await h.phone("GET", "/api/for-you");
      expect(api.status).toBe(401);
      expect(api.body).toEqual({ error: NOT_PAIRED, paired: false, signedOut: false });
      expect((await h.phone("GET", "/api/board")).status).toBe(401);
      expect((await h.phone("POST", "/api/cards", { json: { projectId: "p1", title: "x", text: "y" } })).status).toBe(401);

      for (const path of ["/api/remote", "/api/remote/pairing", "/api/remote/phones"]) {
        expect((await h.phone("GET", path)).status).toBe(403);
      }
      expect((await h.phone("POST", "/api/remote/pairing")).status).toBe(403);
      expect(h.remote.info().pairing).toBeNull();
    });

    it("refuses on loopback a Host naming the Meshnet address", async () => {
      const r = await h.local("GET", "/api/health", { headers: { host: `${MESHNET_IP}:${h.localPort}` } });
      expect(r.status).toBe(403);
      const r2 = await h.local("GET", "/api/health", { headers: { host: `${MESHNET_IP}:${h.remotePort}` } });
      expect(r2.status).toBe(403);
    });

    it("refuses on the Meshnet listener a foreign Host, a loopback Host or a foreign Origin", async () => {
      for (const host of [`localhost:${h.remotePort}`, `127.0.0.1:${h.remotePort}`, `hive.example:${h.remotePort}`, MESHNET_IP]) {
        expect((await h.phone("GET", "/", { headers: { host } })).status).toBe(403);
      }
      const evil = await h.phone("GET", "/api/pair", { headers: { origin: "http://evil.example" } });
      expect(evil.status).toBe(403);
      const loopbackOrigin = await h.phone("GET", "/api/pair", { headers: { origin: `http://127.0.0.1:${h.localPort}` } });
      expect(loopbackOrigin.status).toBe(403);
      // Over https the page's origin is https: the plain-http origin is another site.
      const plainOrigin = await h.phone("GET", "/api/pair", { headers: { origin: `http://${MESHNET_IP}:${h.remotePort}` } });
      expect(plainOrigin.status).toBe(403);
      const own = await h.phone("GET", "/api/pair", { headers: { origin: `https://${MESHNET_IP}:${h.remotePort}` } });
      expect(own.status).toBe(200);
    });

    it("keeps request bodies JSON on the Meshnet listener", async () => {
      const r = await h.phone("POST", "/api/pair", { body: "code=x", headers: { "content-type": "application/x-www-form-urlencoded" } });
      expect(r.status).toBe(415);
    });
  });

  describe("pairing", () => {
    beforeEach(async () => {
      await h.remote.setOn(true);
    });

    it("answers GET /api/pair on loopback as not remote, and refuses POST /api/pair there", async () => {
      expect((await h.local("GET", "/api/pair")).body).toEqual({ remote: false, paired: false, signedOut: false });
      const offer = h.remote.openPairing();
      const code = offer.pairing!.link.split("/pair/")[1]!;
      const r = await h.local("POST", "/api/pair", { json: { code } });
      expect(r.status).toBe(403);
      expect(h.remote.info().pairing).not.toBeNull();
    });

    it("opens an offer from the desktop: a link with a code, a four-word passphrase, 10 minutes", async () => {
      const r = await h.local("POST", "/api/remote/pairing");
      expect(r.status).toBe(200);
      const pairing = r.body.pairing;
      expect(pairing.link).toMatch(new RegExp(`^https://${MESHNET_IP.replace(/\./g, "\\.")}:${h.remotePort}/pair/[A-Za-z0-9_-]{22}$`));
      expect(pairing.passphrase.split(" ")).toHaveLength(4);
      expect(Date.parse(pairing.expiresAt) - h.clock.now).toBe(10 * 60_000);
      // A new offer replaces it; Cancel drops it.
      const again = await h.local("POST", "/api/remote/pairing");
      expect(again.body.pairing.link).not.toBe(pairing.link);
      expect((await h.local("DELETE", "/api/remote/pairing")).body.pairing).toBeNull();
    });

    it("pairs with the link: a 200, the cookie, the same answers as the desktop, and the offer ends", async () => {
      const offer = h.remote.openPairing();
      const code = offer.pairing!.link.split("/pair/")[1]!;
      h.events.length = 0;
      const r = await h.phone("POST", "/api/pair", { json: { code }, headers: { "user-agent": IPHONE } });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ paired: true, mockupKey: expect.stringMatching(/^[A-Za-z0-9_-]{32}$/) });
      const line = setCookie(r.headers);
      expect(line).toMatch(new RegExp(`^hive_phone_${h.remotePort}=[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+;`));
      expect(line).toContain("HttpOnly");
      expect(line).toContain("SameSite=Strict");
      expect(line).toContain("Path=/");
      expect(line).toContain("Max-Age=34560000");
      // Secure: the phone's page is https, so the cookie never goes out over plain http.
      expect(line).toContain("; Secure;");
      expect(h.events).toEqual([{ type: "remote.updated" }]);
      expect(h.remote.info().pairing).toBeNull();
      expect(h.remote.info().phones).toEqual([
        {
          id: expect.any(String), name: "iPhone · Safari", pairedAt: expect.any(String), lastSeenAt: expect.any(String),
          app: null, notifications: "not-asked",
        },
      ]);

      const cookie = line.split(";")[0]!.split("=").slice(1).join("=");
      const status = await h.phone("GET", "/api/pair", { cookie });
      expect(status.body).toEqual({ remote: true, paired: true, signedOut: false, mockupKey: r.body.mockupKey });
      const fromPhone = await h.phone("GET", "/api/for-you", { cookie });
      const fromDesktop = await h.local("GET", "/api/for-you");
      expect(fromPhone.status).toBe(200);
      expect(fromPhone.body).toEqual(fromDesktop.body);

      // The same link from a second browser.
      const second = await h.phone("POST", "/api/pair", { json: { code } });
      expect(second.status).toBe(400);
      expect(second.body).toEqual({ error: LINK_MISS });
      expect(second.headers["set-cookie"]).toBeUndefined();
    });

    it("pairs with the passphrase as typed, and a miss gets the passphrase's own text", async () => {
      const offer = h.remote.openPairing();
      const miss = await h.phone("POST", "/api/pair", { json: { passphrase: "apple tiger river stone" } });
      expect(miss.status).toBe(400);
      expect(miss.body).toEqual({ error: PASSPHRASE_MISS });
      const typed = offer.pairing!.passphrase.toUpperCase().replace(/ /g, " - ");
      const r = await h.phone("POST", "/api/pair", { json: { passphrase: typed } });
      expect(r.status).toBe(200);
    });

    it("ends the offer after five misses, and tells the desktop", async () => {
      const offer = h.remote.openPairing();
      for (let i = 0; i < 4; i++) await h.phone("POST", "/api/pair", { json: { code: `wrong${i}` } });
      expect(h.remote.info().pairing).not.toBeNull();
      h.events.length = 0;
      await h.phone("POST", "/api/pair", { json: { passphrase: "nope" } });
      expect(h.remote.info().pairing).toBeNull();
      expect(h.events).toEqual([{ type: "remote.updated" }]);
      const code = offer.pairing!.link.split("/pair/")[1]!;
      expect((await h.phone("POST", "/api/pair", { json: { code } })).body).toEqual({ error: LINK_MISS });
    });

    it("answers a link more than 10 minutes old with the link's text", async () => {
      const offer = h.remote.openPairing();
      h.clock.advance(10 * 60_000);
      const code = offer.pairing!.link.split("/pair/")[1]!;
      const r = await h.phone("POST", "/api/pair", { json: { code } });
      expect(r.body).toEqual({ error: LINK_MISS });
    });

    it("never signs out the phones already paired when another pairs", async () => {
      const first = await h.pairPhone();
      await h.pairPhone("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36");
      expect(h.remote.info().phones.map((p) => p.name)).toEqual(["iPhone · Safari", "Android · Chrome"]);
      expect((await h.phone("GET", "/api/board", { cookie: first.cookie })).status).toBe(200);
    });
  });

  describe("a paired phone", () => {
    let cookie: string;
    let mockupKey: string;
    beforeEach(async () => {
      ({ cookie, mockupKey } = await h.pairPhone());
    });

    it("is refused /api/remote, paired or not", async () => {
      expect((await h.phone("GET", "/api/remote", { cookie })).status).toBe(403);
      expect((await h.phone("DELETE", "/api/remote/phones", { cookie })).status).toBe(403);
      expect((await h.phone("PATCH", "/api/remote", { cookie, json: { on: false } })).status).toBe(403);
      expect(h.db.listPhones()).toHaveLength(1);
    });

    it("refuses a cookie with a wrong secret, and one for another port", async () => {
      const [id] = cookie.split(".");
      const wrong = await h.phone("GET", "/api/board", { cookie: `${id}.AAAA` });
      expect(wrong.status).toBe(401);
      expect(wrong.body.signedOut).toBe(false);
      const other = await h.phone("GET", "/api/board", { headers: { cookie: `hive_phone_${h.remotePort + 1}=${cookie}` } });
      expect(other.status).toBe(401);
    });

    it("reads a mockup's files under its key, with Origin: null, and nothing else with the key", async () => {
      const css = await h.phone("GET", `/api/m/${mockupKey}/cards/${h.card.id}/mockup/style.css`, { headers: { origin: "null" } });
      expect(css.status).toBe(200);
      expect(css.text).toContain("teal");
      expect(css.headers["access-control-allow-origin"]).toBe("*");
      const page = await h.phone("GET", `/api/m/${mockupKey}/cards/${h.card.id}/mockup/index.html`);
      expect(page.status).toBe(200);
      expect(page.headers["content-security-policy"]).toBe("sandbox allow-scripts allow-forms allow-popups allow-modals");

      expect((await h.phone("GET", `/api/m/wrongkey/cards/${h.card.id}/mockup/style.css`)).status).toBe(401);
      expect((await h.phone("POST", `/api/m/${mockupKey}/cards/${h.card.id}/mockup/style.css`, { json: {} })).status).toBe(401);
      expect((await h.phone("GET", "/api/board", { headers: { origin: "null" } })).status).toBe(403);
      // The old route still needs the cookie over Meshnet, and refuses Origin: null there.
      expect((await h.phone("GET", `/api/cards/${h.card.id}/mockup/style.css`)).status).toBe(401);
      expect((await h.phone("GET", `/api/cards/${h.card.id}/mockup/style.css`, { cookie, headers: { origin: "null" } })).status).toBe(403);
      // On loopback the keyed route answers only with a paired phone's key.
      expect((await h.local("GET", `/api/m/${mockupKey}/cards/${h.card.id}/mockup/style.css`)).status).toBe(200);
      expect((await h.local("GET", `/api/m/wrongkey/cards/${h.card.id}/mockup/style.css`)).status).toBe(404);
    });

    it("signed out: its open event stream ends at once, the old cookie gets 401 signedOut, and its key stops working", async () => {
      const stream = await new Promise<{ ended: Promise<void> }>((resolve, reject) => {
        const req = phoneStream(h, "/api/events?tab=phone-tab", cookie);
        req.on("response", (res) => {
          expect(res.statusCode).toBe(200);
          const ended = new Promise<void>((done) => {
            res.on("close", () => done());
            res.on("error", () => done());
          });
          res.resume();
          resolve({ ended });
        });
        req.on("error", (error) => {
          if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") reject(error);
        });
        req.end();
      });
      const r = await h.local("DELETE", "/api/remote/phones");
      expect(r.body.phones).toEqual([]);
      await stream.ended;

      const after = await h.phone("GET", "/api/for-you", { cookie });
      expect(after.status).toBe(401);
      expect(after.body).toEqual({ error: NOT_PAIRED, paired: false, signedOut: true });
      expect((await h.phone("GET", "/api/pair", { cookie })).body).toEqual({ remote: true, paired: false, signedOut: true });
      expect((await h.phone("GET", `/api/m/${mockupKey}/cards/${h.card.id}/mockup/style.css`)).status).toBe(401);
    });

    it("signed out, an offer that was open is gone too, so its code can't pair back in", async () => {
      const offer = h.remote.openPairing();
      const code = offer.pairing!.link.split("/pair/")[1]!;
      expect((await h.local("DELETE", "/api/remote/phones")).body.pairing).toBeNull();
      const r = await h.phone("POST", "/api/pair", { json: { code } });
      expect(r.status).toBe(400);
      expect(h.db.listPhones()).toEqual([]);
    });

    it("refuses a request with two Host headers, even when the first is the Meshnet address", async () => {
      const reply = await h.raw(
        h.remotePort,
        `GET /api/board HTTP/1.1\r\nHost: ${MESHNET_IP}:${h.remotePort}\r\nHost: evil.example\r\n` +
          `Cookie: ${h.cookieName}=${cookie}\r\nConnection: close\r\n\r\n`,
      );
      expect(reply).toMatch(/^HTTP\/1\.1 (?:400|403) /);
    });

    it("renews its last seen time and the cookie's Max-Age at most once a minute", async () => {
      const [id] = cookie.split(".");
      const pairedAt = h.db.phone(id!)!.lastSeenAt;
      const first = await h.phone("GET", "/api/board", { cookie });
      expect(first.headers["set-cookie"]).toBeUndefined();
      h.clock.advance(59_000);
      expect((await h.phone("GET", "/api/board", { cookie })).headers["set-cookie"]).toBeUndefined();
      expect(h.db.phone(id!)!.lastSeenAt).toBe(pairedAt);
      h.clock.advance(1_000);
      const renewed = await h.phone("GET", "/api/board", { cookie });
      expect(setCookie(renewed.headers)).toBe(
        `${h.cookieName}=${cookie}; Max-Age=34560000; Path=/; HttpOnly; Secure; SameSite=Strict`,
      );
      expect(h.db.phone(id!)!.lastSeenAt).toBe(new Date(h.clock.now).toISOString());
      expect((await h.phone("GET", "/api/board", { cookie })).headers["set-cookie"]).toBeUndefined();
    });

    it("opens no presence tab with its event stream, and its presence post records nothing", async () => {
      const req = phoneStream(h, "/api/events?tab=phone-tab", cookie);
      req.on("error", () => {});
      await new Promise<void>((resolve) => {
        req.on("response", (res) => {
          res.resume();
          resolve();
        });
        req.end();
      });
      const post = await h.phone("POST", "/api/presence", {
        cookie, json: { tab: "phone-tab", inFront: true }, headers: { origin: `https://${MESHNET_IP}:${h.remotePort}` },
      });
      expect(post.status).toBe(200);
      expect(post.body).toEqual({ ok: true });
      // The desktop's own report under the phone's tab id would count only if the phone's stream had opened the tab.
      await h.local("POST", "/api/presence", { json: { tab: "phone-tab", inFront: true } });
      expect(h.presence.anyInFront()).toBe(false);
      expect(readPageOrigin(h.db)).toBeNull();
      req.destroy();
    });
  });

  describe("https, with the hive's own certificate, and plain http on the same port", () => {
    it("over plain http hands out only the page and the CA certificate, never the API, a cookie or a pairing", async () => {
      const { cookie } = await h.pairPhone();
      const offer = h.remote.openPairing();
      const code = offer.pairing!.link.split("/pair/")[1]!;

      const page = await h.plain("GET", "/pair/whatever");
      expect(page.status).toBe(200);
      expect(page.text).toContain("<div id=root>");
      expect(page.headers["cache-control"]).toBe("no-store");

      const ca = await h.plain("GET", "/hive-ca.crt");
      expect(ca.status).toBe(200);
      expect(ca.headers["content-type"]).toBe("application/x-x509-ca-cert");
      expect(ca.headers["content-disposition"]).toBe('attachment; filename="Claude Hive CA.crt"');

      for (const [method, path] of [["GET", "/api/pair"], ["GET", "/api/board"], ["GET", "/api/for-you"]] as const) {
        const r = await h.plain(method, path, { cookie });
        expect(r.status, path).toBe(403);
        expect(r.body).toEqual({ error: `Open the hive over https: https://${MESHNET_IP}:${h.remotePort}` });
      }
      const pair = await h.plain("POST", "/api/pair", { json: { code } });
      expect(pair.status).toBe(403);
      expect(pair.headers["set-cookie"]).toBeUndefined();
      expect(h.remote.info().pairing).not.toBeNull();
      expect((await h.plain("POST", "/", { json: {} })).status).toBe(403);
    });

    it("hands out the CA certificate whose fingerprint Settings shows, over https too", async () => {
      await h.remote.setOn(true);
      const fingerprint = h.remote.info().certificate!.fingerprint;
      const der = await new Promise<Buffer>((resolve, reject) => {
        const req = httpRequest({
          host: "127.0.0.1", port: h.remotePort, path: "/hive-ca.crt", setHost: false,
          headers: { host: `${MESHNET_IP}:${h.remotePort}` },
        }, (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => resolve(Buffer.concat(chunks)));
        });
        req.on("error", reject);
        req.end();
      });
      const x509 = new X509Certificate(der);
      expect(x509.ca).toBe(true);
      expect(x509.fingerprint256).toBe(fingerprint);
      expect((await h.phone("GET", "/hive-ca.crt")).status).toBe(200);
    });

    it("serves https with a certificate for the Meshnet address, signed by the hive's CA, which a phone must trust", async () => {
      await h.remote.setOn(true);
      const served = await new Promise<{ cert: X509Certificate; authorized: boolean }>((resolve, reject) => {
        const socket = tlsConnect({ host: "127.0.0.1", port: h.remotePort, rejectUnauthorized: false }, () => {
          resolve({ cert: socket.getPeerX509Certificate()!, authorized: socket.authorized });
          socket.end();
        });
        socket.on("error", reject);
      });
      // Without the hive's CA, the certificate isn't trusted: a phone that hasn't installed it gets a warning.
      expect(served.authorized).toBe(false);
      expect(served.cert.checkIP(MESHNET_IP)).toBe(MESHNET_IP);
      expect(served.cert.checkIssued(new X509Certificate(h.remote.ca().cert))).toBe(true);
      // With it, the phone's requests go through (h.phone trusts only the hive's CA).
      expect((await h.phone("GET", "/api/pair")).status).toBe(200);
    });

    it("gets a new certificate for a new address, from the same CA", async () => {
      await h.remote.setOn(true);
      const before = h.remote.info().certificate!.fingerprint;
      h.interfaces.current = meshnetInterfaces("100.88.1.2");
      await h.remote.check();
      expect(h.remote.info().certificate).toEqual({ url: `http://100.88.1.2:${h.remotePort}/`, fingerprint: before });
      // h.phone checks the certificate against the address the listener is up on.
      expect((await h.phone("GET", "/api/pair")).body).toEqual({ remote: true, paired: false, signedOut: false });
    });

    it("keeps its CA in the store it's given, never in the database, so a phone trusts it once", async () => {
      const { RemoteAccess } = await import("./remote/access");
      const store = memoryCaStore();
      const first = new RemoteAccess({ db: h.db, hub: h.hub, port: h.remotePort, caStore: store, log: () => {} });
      const cert = first.ca().cert;
      expect((store.load() as { cert: string }).cert).toBe(cert);
      const again = new RemoteAccess({ db: h.db, hub: h.hub, port: h.remotePort, caStore: store, log: () => {} });
      expect(again.ca().cert).toBe(cert);
      await h.remote.setOn(true);
      for (const key of ["remoteCa", "remoteAccess"]) {
        expect(JSON.stringify(h.db.getSetting(key) ?? null), key).not.toContain("PRIVATE KEY");
      }
    });
  });

  describe("the hive's CA is never lost to a read that fails", () => {
    /** A store the test controls: what load gives or throws, and every save. */
    function store(initial: unknown) {
      let load: () => unknown = () => initial;
      const saves: HiveCa[] = [];
      const counted: CaStore = {
        load: () => {
          reads++;
          return load();
        },
        save: (ca) => {
          saves.push(ca);
          load = () => ca;
        },
      };
      let reads = 0;
      return {
        store: counted, saves,
        reads: () => reads,
        failNext(message = "EBUSY: resource busy or locked") {
          load = () => {
            throw new Error(message);
          };
        },
      };
    }

    async function remoteWith(caStore: CaStore) {
      const { RemoteAccess } = await import("./remote/access");
      const port = await freePort();
      const remote = new RemoteAccess({
        db: h.db, hub: h.hub, port, interfaces: () => meshnetInterfaces(MESHNET_IP), now: () => h.clock.now,
        bindHost: () => "127.0.0.1", peerAllowed: () => true, caStore, log: () => {},
      });
      return remote;
    }

    it("reads the CA once and holds it: a later read error changes neither Settings nor /hive-ca.crt", async () => {
      const kept = createCa(h.clock.now);
      const s = store(kept);
      const remote = await remoteWith(s.store);
      try {
        const info = await remote.setOn(true);
        expect(info.certificate?.fingerprint).toBe(caFingerprint(kept));
        const reads = s.reads();
        s.failNext();
        expect(remote.info().certificate?.fingerprint).toBe(caFingerprint(kept));
        expect(remote.caCertificate().equals(new X509Certificate(kept.cert).raw)).toBe(true);
        expect(remote.ca().cert).toBe(kept.cert);
        expect(s.reads()).toBe(reads);
        expect(s.saves).toEqual([]);
      } finally {
        await remote.stop();
      }
    });

    it("never replaces a CA it can't read: the listener doesn't start, says why, and the store is left alone", async () => {
      const s = store(createCa(h.clock.now));
      s.failNext("EACCES: permission denied, open 'remote-ca.json'");
      const remote = await remoteWith(s.store);
      try {
        const info = await remote.setOn(true);
        expect(info.address).toBeNull();
        expect(info.problem).toMatch(/^Couldn't listen on .*EACCES: permission denied/);
        expect(s.saves).toEqual([]);
      } finally {
        await remote.stop();
      }
    });

    it("never replaces a stored CA that isn't usable, and says so", async () => {
      const s = store({ key: "not a key", cert: "not a certificate" });
      const remote = await remoteWith(s.store);
      try {
        const info = await remote.setOn(true);
        expect(info.address).toBeNull();
        expect(info.problem).toMatch(/certificate authority on disk isn't one it can use/);
        expect(s.saves).toEqual([]);
      } finally {
        await remote.stop();
      }
    });

    it("makes one CA when there's none yet, and a new one only for a CA within 30 days of its end", async () => {
      const none = store(undefined);
      const first = await remoteWith(none.store);
      try {
        await first.setOn(true);
        expect(none.saves).toHaveLength(1);
      } finally {
        await first.stop();
      }
      const old = createCa(h.clock.now - 3645 * 86_400_000);
      const expiring = store(old);
      const second = await remoteWith(expiring.store);
      try {
        const info = await second.setOn(true);
        expect(expiring.saves).toHaveLength(1);
        expect(info.certificate?.fingerprint).toBe(caFingerprint(expiring.saves[0]!));
        expect(info.certificate?.fingerprint).not.toBe(caFingerprint(old));
      } finally {
        await second.stop();
      }
    });
  });

  describe("what the desktop sees", () => {
    it("gets RemoteInfo with the offer and the phones, and remote.updated carries only its type", async () => {
      await h.pairPhone();
      await h.local("POST", "/api/remote/pairing");
      const r = await h.local("GET", "/api/remote");
      expect(r.body).toEqual({
        on: true,
        address: `https://${MESHNET_IP}:${h.remotePort}`,
        problem: null,
        pairing: { link: expect.any(String), passphrase: expect.any(String), expiresAt: expect.any(String) },
        certificate: { url: `http://${MESHNET_IP}:${h.remotePort}/`, fingerprint: expect.any(String) },
        phones: [{
          id: expect.any(String), name: "iPhone · Safari", pairedAt: expect.any(String), lastSeenAt: expect.any(String),
          app: null, notifications: "not-asked",
        }],
      });
      const remoteEvents = h.events.filter((e) => e.type === "remote.updated");
      expect(remoteEvents.length).toBeGreaterThan(0);
      for (const event of remoteEvents) expect(event).toEqual({ type: "remote.updated" });
    });

    it("shows no offer once its 10 minutes have run out", async () => {
      await h.close();
      h = await startHarness({ remoteOn: true });
      const offer = h.remote.openPairing();
      expect(offer.pairing).not.toBeNull();
      h.clock.advance(10 * 60_000);
      expect(h.remote.info().pairing).toBeNull();
    });
  });
});
