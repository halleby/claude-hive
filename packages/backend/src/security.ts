// Only the hive's own page may call the API (spec: Workspace). Binding to 127.0.0.1 doesn't stop a web page
// you visit from reaching the hive through DNS rebinding, and this API starts full-access sessions on paths and
// prompts the caller picks. So: the Host must be the hive itself, a foreign Origin is refused, and a request body must
// be JSON. The one exception is the files sessions make (SESSION_FILE): their sandboxed pages run in an opaque origin, so their module
// scripts, fonts and fetch() send `Origin: null`, and only GET or HEAD of those files is let through with it. That
// route alone also sends a CORS header (docs/specs/2026-11-28-mockup-lane-and-designer-role.md).
//
// A foreign Origin isn't the only sign of another site: a page you visit can load an image from the API, or send you to
// it, and the browser then sends no Origin at all. So an API request whose Sec-Fetch-Site says it came from another site
// is refused too, but for the files sessions make. A typed address ("none") and a request without the header, which
// isn't a browser's, go on to the other checks.
//
// The guard checks per listener (docs/specs/2026-12-01-mobile-view-over-meshnet.md, The listener and the guard). A
// request from the 127.0.0.1 listener gets the checks above, unchanged; a Host naming the Meshnet address is refused
// there, since only loopback names are allowed. A request from the Meshnet listener must name the Meshnet address and
// port in its Host and any Origin, and then, in order: /api/remote* is 403 for every phone; the hive's CA certificate
// is handed out; over plain http, only the page passes (it says how to trust the hive), and everything else is 403;
// over https, the page's files pass for GET and HEAD, GET and POST /api/pair pass, a session's file under a paired
// phone's key passes, and everything else needs a paired phone's cookie, else 401 { paired: false }.
//
// Express routes case-insensitively, and doesn't resolve dot segments or decode the path before matching. So what's
// refused is classified broadly (decoded, any case, repeated slashes as one), and what's let through without a cookie
// is matched narrowly, on the raw path, the way Express itself will route it.
import type { IncomingMessage } from "node:http";
import type { NextFunction, Request, Response } from "express";
import type { PhoneRow } from "./db";
import { CA_PATH, isRemote, isRemoteSecure, NOT_PAIRED, type RemoteAccess } from "./remote/access";

/**
 * The paired phone whose cookie the guard checked, per request (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md,
 * The phone's row and routes). Module-private, as `isRemote`'s WeakSet is: only the guard's cookie check adds to it,
 * never the keyed mockup read or /api/pair, so nothing in a request can name another phone.
 */
const phones = new WeakMap<IncomingMessage, PhoneRow>();

/** The paired phone the request's cookie named, or null: loopback, and every request the guard let through without one. */
export function phoneOf(req: IncomingMessage): PhoneRow | null {
  return phones.get(req) ?? null;
}

/**
 * A read of a file a session made: a card's mockup, its result's prepared output
 * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, The result route's scope), or a project chat's file
 * (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md). The only requests an opaque origin
 * (`Origin: null`) may make.
 */
const SESSION_FILE = /^\/api\/(?:cards\/[^/]+\/(?:mockup|result)|chats\/[^/]+\/files)\/./;
const isSessionFileRead = (req: Request) => (req.method === "GET" || req.method === "HEAD") && SESSION_FILE.test(req.path);

/** The same read under a phone's key, as Express routes it (any case, raw path): the key is the first group. */
const KEYED_SESSION_FILE = /^\/api\/m\/([^/]+)\/(?:cards\/[^/]+\/(?:mockup|result)|chats\/[^/]+\/files)\/./i;
/** GET and POST /api/pair, as Express routes them: any case, with or without a trailing slash. */
const PAIR_ROUTE = /^\/api\/pair\/?$/i;

/** The path in every form Express or a static file lookup might read it: raw, and decoded; lowercase, slashes collapsed. */
function pathForms(raw: string): string[] {
  const forms = [raw];
  try {
    forms.push(decodeURIComponent(raw));
  } catch {
    // A malformed escape: the raw form still classifies it, and anything under /api then needs a cookie.
  }
  return forms.map((p) => p.toLowerCase().replace(/[/\\]+/g, "/"));
}

const isApiPath = (forms: string[]) => forms.some((p) => p === "/api" || p.startsWith("/api/"));
const isRemoteAdminPath = (forms: string[]) => forms.some((p) => p.startsWith("/api/remote"));
/** Restart and update is the desktop's too (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md). */
const isRestartPath = (forms: string[]) => forms.some((p) => p.startsWith("/api/restart"));
/** So is the phone on adb: no serial or model reaches a phone (docs/specs/2026-12-14-phone-connection-status-in-the-header.md). */
const isAdbPath = (forms: string[]) => forms.some((p) => p.startsWith("/api/adb"));

export function localOnly(ports: number[], remote?: RemoteAccess) {
  const hosts = new Set(ports.flatMap((p) => [`127.0.0.1:${p}`, `localhost:${p}`]));
  const origins = new Set(ports.flatMap((p) => [`http://127.0.0.1:${p}`, `http://localhost:${p}`]));

  const jsonOnly = (req: Request, res: Response, next: NextFunction): void => {
    const hasBody =
      req.headers["transfer-encoding"] !== undefined || Number(req.headers["content-length"] ?? 0) > 0;
    if (hasBody && !req.is("application/json")) {
      res.status(415).json({ error: "Request bodies must be JSON." });
      return;
    }
    next();
  };

  const fromMeshnet = (req: Request, res: Response, next: NextFunction): void => {
    const at = remote?.current();
    if (!remote || !at) {
      res.status(403).json({ error: "This hive only answers its own page." });
      return;
    }
    const self = `${at.ip}:${at.port}`;
    // Node keeps the first of several Host headers; a request that sends more than one is refused outright.
    const hostHeaders = req.rawHeaders.filter((_, i) => i % 2 === 0 && req.rawHeaders[i]!.toLowerCase() === "host");
    if (req.headers.host !== self || hostHeaders.length !== 1) {
      res.status(403).json({ error: "This hive only answers its own page." });
      return;
    }
    const secure = isRemoteSecure(req);
    const reading = req.method === "GET" || req.method === "HEAD";
    const keyed = reading && secure ? KEYED_SESSION_FILE.exec(req.path) : null;
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== `${secure ? "https" : "http"}://${self}` && !(origin === "null" && keyed)) {
      res.status(403).json({ error: "Requests from other sites are refused." });
      return;
    }
    const forms = pathForms(req.path);
    // Remote access is managed only on the desktop, paired phone or not, before any cookie is read.
    if (isRemoteAdminPath(forms)) {
      res.status(403).json({ error: "Remote access is managed on your desktop." });
      return;
    }
    if (isRestartPath(forms)) {
      res.status(403).json({ error: "Restart and update is on your desktop." });
      return;
    }
    if (isAdbPath(forms)) {
      res.status(403).json({ error: "The phone's adb status is on your desktop." });
      return;
    }
    // The hive's CA certificate, for a phone to install and trust: it's public, and the phone checks its fingerprint.
    if (reading && req.path === CA_PATH) {
      res.set({
        "Content-Type": "application/x-x509-ca-cert",
        "Content-Disposition": 'attachment; filename="Claude Hive CA.crt"',
        "Cache-Control": "no-store",
      });
      res.send(remote.caCertificate());
      return;
    }
    // Plain http: the page, which says how to trust the hive and then opens it over https, and nothing else. A
    // network that answers for this address off Meshnet gets no cookie from it, since the cookie is Secure.
    if (!secure) {
      if (reading && !isApiPath(forms)) {
        res.set("Cache-Control", "no-store");
        return jsonOnly(req, res, next);
      }
      res.status(403).json({ error: `Open the hive over https: https://${self}` });
      return;
    }
    // The page's own files, and index.html for any path outside /api.
    if (!isApiPath(forms)) {
      if (reading) return jsonOnly(req, res, next);
    } else if ((req.method === "GET" || req.method === "POST") && PAIR_ROUTE.test(req.path)) {
      return jsonOnly(req, res, next);
    } else if (keyed) {
      let key: string | null;
      try {
        key = decodeURIComponent(keyed[1]!);
      } catch {
        key = null;
      }
      const phone = key === null ? undefined : remote.phoneByMockupKey(key);
      if (phone) {
        remote.holdRequest(phone.id, req, res);
        return next();
      }
    }
    // `Origin: null` is let through only on a read of a session's file under a paired phone's key.
    if (origin === "null") {
      res.status(403).json({ error: "Requests from other sites are refused." });
      return;
    }
    const check = remote.checkPhone(req);
    if (!check.phone) {
      res.status(401).json({
        error: NOT_PAIRED, paired: false, signedOut: check.signedOut, ...(check.expired ? { expired: true } : {}),
      });
      return;
    }
    phones.set(req, check.phone);
    remote.renew(check, res);
    remote.holdRequest(check.phone.id, req, res);
    jsonOnly(req, res, next);
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    if (isRemote(req)) return fromMeshnet(req, res, next);
    const host = req.headers.host;
    if (!host || !hosts.has(host)) {
      res.status(403).json({ error: "This hive only answers its own page." });
      return;
    }
    const origin = req.headers.origin;
    if (origin !== undefined && !origins.has(origin) && !(origin === "null" && isSessionFileRead(req))) {
      res.status(403).json({ error: "Requests from other sites are refused." });
      return;
    }
    const site = req.headers["sec-fetch-site"];
    if ((site === "cross-site" || site === "same-site") && isApiPath(pathForms(req.path)) && !isSessionFileRead(req)) {
      res.status(403).json({ error: "Requests from other sites are refused." });
      return;
    }
    jsonOnly(req, res, next);
  };
}
