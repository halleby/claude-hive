// The phone app's static files (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The app on the
// phone): the manifest, its icons, and the service worker run against a fake worker scope.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sw from "../public/sw.js?raw";

const PUBLIC = resolve(__dirname, "../public");
const ORIGIN = "https://100.74.12.9:4317";

interface Manifest {
  name: string;
  short_name: string;
  id: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  related_applications?: Array<{ platform: string; url: string }>;
  prefer_related_applications?: boolean;
}
const manifest = JSON.parse(readFileSync(resolve(PUBLIC, "manifest.webmanifest"), "utf8")) as Manifest;

function pngSizeOf(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function pngSize(file: string): { width: number; height: number } {
  return pngSizeOf(readFileSync(resolve(PUBLIC, file)));
}

// The worker's notification images, inline (docs/specs/2026-12-15-hive-mark-in-the-phone-s-status-bar.md): each is
// its file's bytes, so a redrawn PNG fails here until sw.js follows it.
const dataUrl = (file: string) => "data:image/png;base64," + readFileSync(resolve(PUBLIC, file)).toString("base64");
const ICON = dataUrl("hive-icon-192.png");
const BADGE = dataUrl("hive-badge-96.png");

describe("manifest.webmanifest", () => {
  it("names the app and opens it standalone at the hive's root", () => {
    expect(manifest.name).toBe("Claude Hive");
    expect(manifest.short_name).toBe("Claude Hive");
    expect(manifest.id).toBe("/");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    // docs/specs/2026-12-24-new-app-icon-splash-and-logo-for-hive.md: the splash is Andon light's page ground.
    expect(manifest.background_color).toBe("#e9eae6");
    expect(manifest.theme_color).toBe("#e9eae6");
  });

  it("lists the icons, and each exists as a PNG of the size it states", () => {
    expect(manifest.icons.map((i) => [i.src, i.sizes, i.type, i.purpose])).toEqual([
      ["/hive-icon-192.png", "192x192", "image/png", undefined],
      ["/hive-icon-512.png", "512x512", "image/png", undefined],
      ["/hive-icon-maskable-512.png", "512x512", "image/png", "maskable"],
      ["/hive-splash-1024.png", "1024x1024", "image/png", "any maskable"],
    ]);
    for (const icon of manifest.icons) {
      const [w, h] = icon.sizes.split("x").map(Number);
      expect(pngSize(icon.src.slice(1))).toEqual({ width: w, height: h });
    }
  });

  it("ships the status bar badge at 96 x 96", () => {
    expect(pngSize("hive-badge-96.png")).toEqual({ width: 96, height: 96 });
  });

  // docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, Telling which one the phone has.
  it("names itself in related_applications, so getInstalledRelatedApps() lists a real app, and doesn't prefer it", () => {
    expect(manifest.related_applications).toEqual([{ platform: "webapp", url: "/manifest.webmanifest" }]);
    expect("prefer_related_applications" in manifest).toBe(false);
  });
});

// ---- the worker, against a fake scope ----

type Handler = (event: any) => void;

interface Shown {
  title: string;
  options: Record<string, any>;
}

function keyOf(key: string | { url: string }): string {
  return typeof key === "string" ? key : new URL(key.url).pathname;
}

function setup() {
  const handlers = new Map<string, Handler>();
  const shown: Shown[] = [];
  const store = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (key: string | { url: string }) => store.get(keyOf(key))?.clone()),
    put: vi.fn(async (key: string | { url: string }, response: Response) => {
      store.set(keyOf(key), response);
    }),
    keys: vi.fn(async () => [...store.keys()].map((k) => ({ url: `${ORIGIN}${k}` }))),
    delete: vi.fn(async (key: string | { url: string }) => store.delete(keyOf(key))),
  };
  const caches = { open: vi.fn(async () => cache) };
  const windows: Array<{ focus: ReturnType<typeof vi.fn>; postMessage: ReturnType<typeof vi.fn> }> = [];
  const clients = {
    claim: vi.fn(async () => {}),
    matchAll: vi.fn(async () => windows),
    openWindow: vi.fn(async () => null),
  };
  const subscription = { toJSON: () => ({ endpoint: "https://push.example/new", keys: { p256dh: "p", auth: "a" } }) };
  const pushManager = { subscribe: vi.fn(async (_options: unknown) => subscription) };
  const scope = {
    addEventListener: (type: string, handler: Handler) => void handlers.set(type, handler),
    registration: {
      showNotification: vi.fn(async (title: string, options: Record<string, any>) => void shown.push({ title, options })),
      pushManager,
    },
    skipWaiting: vi.fn(),
    clients,
    location: new URL(`${ORIGIN}/sw.js`),
  };
  const fetchMock = vi.fn<(input: any, init?: any) => Promise<Response>>();
  new Function("self", "caches", "fetch", sw)(scope, caches, fetchMock);

  async function dispatch(type: string, event: Record<string, any>) {
    const waits: Array<Promise<unknown>> = [];
    const full = { ...event, waitUntil: (p: Promise<unknown>) => void waits.push(p) };
    handlers.get(type)!(full);
    await Promise.all(waits);
    return full;
  }
  const push = (payload: unknown) =>
    dispatch("push", {
      data: {
        json: () => {
          if (payload === undefined) throw new Error("bad");
          return payload;
        },
      },
    });

  function fetchEvent(path: string, mode = "navigate", method = "GET") {
    let responded: Promise<Response> | null = null;
    const waits: Array<Promise<unknown>> = [];
    const event = {
      request: { url: `${ORIGIN}${path}`, mode, method },
      respondWith: (p: Promise<Response>) => void (responded = p),
      waitUntil: (p: Promise<unknown>) => void waits.push(p),
    };
    handlers.get("fetch")!(event);
    return { responded: () => responded, settle: () => Promise.all(waits) };
  }
  return { handlers, shown, store, cache, windows, clients, scope, fetchMock, pushManager, dispatch, push, fetchEvent };
}

const html = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
const SHELL_HTML =
  '<!doctype html><script type="module" src="/assets/index-aaa.js"></script><link rel="stylesheet" href="/assets/index-aaa.css"><link rel="icon" href="/favicon.svg">';

describe("sw.js notification images", () => {
  const inline = (name: string) => {
    const match = new RegExp(`^const ${name} = "(data:image/png;base64,[A-Za-z0-9+/=]+)";\\r?$`, "m").exec(sw);
    expect(match, `${name} in sw.js`).not.toBeNull();
    return match![1]!;
  };

  it("keeps the icon and the badge inline, as data: URLs of their files' bytes", () => {
    expect(inline("ICON")).toBe(ICON);
    expect(inline("BADGE")).toBe(BADGE);
  });

  it("decodes them to a 192 x 192 icon and a 96 x 96 badge", () => {
    const bytes = (url: string) => Buffer.from(url.slice("data:image/png;base64,".length), "base64");
    expect(pngSizeOf(bytes(inline("ICON")))).toEqual({ width: 192, height: 192 });
    expect(pngSizeOf(bytes(inline("BADGE")))).toEqual({ width: 96, height: 96 });
  });

  it("names neither PNG by URL, so a push fetches nothing", () => {
    expect(sw).not.toContain("/hive-badge-96.png");
    expect(sw).not.toContain("/hive-icon-192.png");
  });
});

describe("sw.js push", () => {
  it("shows a wait with its title, body, tag, icon, badge and renotify, and opens its path", async () => {
    const w = setup();
    await w.push({ type: "wait", title: "Flux: Add fonts", body: "Needs your answer", path: "/cards/c1", tag: "wait:c1" });
    expect(w.shown).toEqual([
      {
        title: "Flux: Add fonts",
        options: {
          body: "Needs your answer",
          tag: "wait:c1",
          data: { path: "/cards/c1" },
          icon: ICON,
          badge: BADGE,
          renotify: true,
        },
      },
    ]);
  });

  it("a wait's status also replaces the status notification", async () => {
    const w = setup();
    await w.push({ type: "wait", title: "T", path: "/", tag: "x", status: "2 working · 1 needs you" });
    expect(w.shown.map((s) => s.title)).toEqual(["T", "2 working · 1 needs you"]);
    expect(w.shown[1]!.options).toMatchObject({ tag: "hive-status", silent: true, data: { path: "/" }, icon: ICON, badge: BADGE });
  });

  it("a status push shows silently under tag hive-status, opening Home", async () => {
    const w = setup();
    await w.push({ type: "status", status: "3 working" });
    expect(w.shown).toEqual([
      {
        title: "3 working",
        options: { tag: "hive-status", silent: true, data: { path: "/" }, icon: ICON, badge: BADGE },
      },
    ]);
  });

  it("an unreadable push still shows a notification, since Chrome requires one", async () => {
    const w = setup();
    await w.push(undefined);
    expect(w.shown).toHaveLength(1);
    expect(w.shown[0]!.title).toBe("Claude Hive");
    expect(w.shown[0]!.options.body).toBe("Open the hive to see what changed");
    expect(w.shown[0]!.options.data).toEqual({ path: "/" });
    expect(w.shown[0]!.options).toMatchObject({ icon: ICON, badge: BADGE });
    await w.dispatch("push", { data: null });
    expect(w.shown).toHaveLength(2);
    await w.push({ type: "nonsense" });
    expect(w.shown).toHaveLength(3);
  });

  it("takes control at once: skipWaiting on install, claim on activate", async () => {
    const w = setup();
    await w.dispatch("install", {});
    expect(w.scope.skipWaiting).toHaveBeenCalled();
    await w.dispatch("activate", {});
    expect(w.clients.claim).toHaveBeenCalled();
  });
});

describe("sw.js notificationclick", () => {
  it("closes the notification, focuses an open window and tells it where to go", async () => {
    const w = setup();
    const win = { focus: vi.fn(), postMessage: vi.fn() };
    w.windows.push(win);
    const close = vi.fn();
    await w.dispatch("notificationclick", { notification: { close, data: { path: "/cards/c1" } } });
    expect(close).toHaveBeenCalled();
    expect(win.focus).toHaveBeenCalled();
    expect(win.postMessage).toHaveBeenCalledWith({ open: "/cards/c1" });
    expect(w.clients.openWindow).not.toHaveBeenCalled();
  });

  it("opens a window at the path when none is open", async () => {
    const w = setup();
    await w.dispatch("notificationclick", { notification: { close: vi.fn(), data: { path: "/cards/c2" } } });
    expect(w.clients.matchAll).toHaveBeenCalledWith({ type: "window", includeUncontrolled: true });
    expect(w.clients.openWindow).toHaveBeenCalledWith("/cards/c2");
  });
});

describe("sw.js fetch", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => vi.useRealTimers());

  it("a navigation goes network first, keeps a 200 HTML answer as / with the assets it names, and drops stale ones", async () => {
    const w = setup();
    w.store.set("/assets/index-old.js", new Response("old"));
    w.fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.endsWith("/board")) return html(SHELL_HTML);
      return new Response(`asset ${url}`, { status: 200, headers: { "content-type": "text/plain" } });
    });
    const e = w.fetchEvent("/board");
    const response = await e.responded()!;
    expect(await response.text()).toBe(SHELL_HTML);
    await e.settle();
    expect([...w.store.keys()].sort()).toEqual(["/", "/assets/index-aaa.css", "/assets/index-aaa.js"]);
    expect(await w.store.get("/")!.text()).toBe(SHELL_HTML);
  });

  it("does not keep an answer that isn't a 200 in HTML", async () => {
    const w = setup();
    w.fetchMock.mockResolvedValue(new Response("nope", { status: 500, headers: { "content-type": "text/html" } }));
    const e = w.fetchEvent("/board");
    await e.responded();
    await e.settle();
    expect(w.store.size).toBe(0);
    w.fetchMock.mockResolvedValue(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
    const f = w.fetchEvent("/board");
    await f.responded();
    await f.settle();
    expect(w.store.size).toBe(0);
  });

  it("answers with the kept page when the network fails", async () => {
    const w = setup();
    w.store.set("/", html("kept shell"));
    w.fetchMock.mockRejectedValue(new TypeError("network"));
    const response = await w.fetchEvent("/cards/c1").responded()!;
    expect(await response.text()).toBe("kept shell");
  });

  it("answers with the kept page when the network hasn't answered within 4 s", async () => {
    const w = setup();
    w.store.set("/", html("kept shell"));
    w.fetchMock.mockReturnValue(new Promise(() => {}));
    const pending = w.fetchEvent("/").responded()!;
    let settled = false;
    void pending.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(3900);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await (await pending).text()).toBe("kept shell");
  });

  it("reads /assets/ from the cache first, and from the network when they aren't kept", async () => {
    const w = setup();
    w.store.set("/assets/a.js", new Response("cached a"));
    w.fetchMock.mockResolvedValue(new Response("net b"));
    const a = await w.fetchEvent("/assets/a.js", "no-cors").responded()!;
    expect(await a.text()).toBe("cached a");
    expect(w.fetchMock).not.toHaveBeenCalled();
    const b = await w.fetchEvent("/assets/b.js", "no-cors").responded()!;
    expect(await b.text()).toBe("net b");
  });

  it("never answers or keeps /api, the certificate, other requests or other methods", () => {
    const w = setup();
    for (const path of ["/api/board", "/api", "/api/pair", "/hive-ca.crt"]) {
      expect(w.fetchEvent(path, "navigate").responded()).toBeNull();
      expect(w.fetchEvent(path, "cors").responded()).toBeNull();
    }
    expect(w.fetchEvent("/favicon.svg", "no-cors").responded()).toBeNull();
    expect(w.fetchEvent("/board", "navigate", "POST").responded()).toBeNull();
    expect(w.fetchMock).not.toHaveBeenCalled();
    expect(w.store.size).toBe(0);
  });
});

describe("sw.js pushsubscriptionchange", () => {
  it("subscribes again with the old subscription's key and PUTs the new one", async () => {
    const w = setup();
    const key = new Uint8Array([1, 2, 3]);
    w.fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    await w.dispatch("pushsubscriptionchange", { oldSubscription: { options: { applicationServerKey: key } } });
    expect(w.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: key });
    const [url, init] = w.fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/phone/push");
    expect(init).toMatchObject({ method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" } });
    expect(JSON.parse(init.body)).toEqual({ endpoint: "https://push.example/new", keys: { p256dh: "p", auth: "a" } });
  });

  it("without an old key it reads the hive's public key from GET /api/phone", async () => {
    const w = setup();
    w.fetchMock.mockImplementation(async (url) =>
      url === "/api/phone" ? new Response(JSON.stringify({ publicKey: "AQID" }), { status: 200 }) : new Response("{}", { status: 200 }),
    );
    await w.dispatch("pushsubscriptionchange", {});
    const sent = w.pushManager.subscribe.mock.calls[0]![0] as { applicationServerKey: Uint8Array };
    expect([...sent.applicationServerKey]).toEqual([1, 2, 3]);
    expect(w.fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/phone", "/api/phone/push"]);
  });
});
