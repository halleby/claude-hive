// The phone app's service worker (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The app on the
// phone). Plain JavaScript, not bundled, so its URL stays /sw.js. It shows pushes, routes a tap on one, keeps the page's
// shell for when the hive can't be reached, and re-subscribes when the browser drops the push subscription.
const SHELL = "hive-shell-v1";
const ICON = "/hive-icon-192.png";
const BADGE = "/hive-badge-96.png";
const STATUS_TAG = "hive-status";
const NETWORK_WAIT_MS = 4000;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function showStatus(status) {
  return self.registration.showNotification(status, {
    tag: STATUS_TAG,
    silent: true,
    data: { path: "/" },
    icon: ICON,
    badge: BADGE,
  });
}

function handlePush(payload) {
  if (!payload || typeof payload !== "object") return null;
  if (payload.type === "status" && typeof payload.status === "string") return showStatus(payload.status);
  if (payload.type === "wait" && typeof payload.title === "string") {
    const shown = self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      data: { path: typeof payload.path === "string" ? payload.path : "/" },
      icon: ICON,
      badge: BADGE,
      renotify: true,
    });
    return typeof payload.status === "string" ? Promise.all([shown, showStatus(payload.status)]) : shown;
  }
  return null;
}

self.addEventListener("push", (event) => {
  let shown = null;
  try {
    shown = handlePush(event.data ? event.data.json() : null);
  } catch {
    shown = null;
  }
  // Chrome requires a notification for every push, so one it can't read still shows one.
  event.waitUntil(
    shown ||
      self.registration.showNotification("Claude Hive", {
        body: "Open the hive to see what changed",
        data: { path: "/" },
        icon: ICON,
        badge: BADGE,
      }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.path) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows[0];
      if (open) {
        if (typeof open.focus === "function") open.focus();
        open.postMessage({ open: path });
        return undefined;
      }
      return self.clients.openWindow(path);
    }),
  );
});

function isShellRoute(url) {
  return !(
    url.pathname === "/api" ||
    url.pathname.startsWith("/api/") ||
    url.pathname === "/hive-ca.crt"
  );
}

/** The /assets/ URLs an HTML page names: scripts and stylesheets. */
function assetsIn(html) {
  const found = new Set();
  const pattern = /(?:src|href)\s*=\s*["']([^"']+)["']/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    let path = match[1];
    try {
      path = new URL(path, self.location.origin).pathname;
    } catch {
      continue;
    }
    if (path.startsWith("/assets/")) found.add(path);
  }
  return [...found];
}

async function keepShell(response) {
  const html = await response.clone().text();
  const names = assetsIn(html);
  const cache = await caches.open(SHELL);
  await cache.put("/", response.clone());
  await Promise.all(
    names.map(async (name) => {
      if (await cache.match(name)) return;
      try {
        const asset = await fetch(name, { credentials: "same-origin" });
        if (asset && asset.ok) await cache.put(name, asset);
      } catch {
        // The next online load tries again.
      }
    }),
  );
  for (const key of await cache.keys()) {
    const path = new URL(key.url, self.location.origin).pathname;
    if (path.startsWith("/assets/") && !names.includes(path)) await cache.delete(key);
  }
}

async function navigation(event) {
  const cache = await caches.open(SHELL);
  const kept = () => cache.match("/");
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), NETWORK_WAIT_MS);
  });
  const network = fetch(event.request).then(
    (response) => response,
    () => null,
  );
  const response = await Promise.race([network, timeout]);
  clearTimeout(timer);
  if (response) {
    const type = response.headers.get("content-type") || "";
    if (response.status === 200 && type.includes("text/html")) {
      event.waitUntil(keepShell(response.clone()).catch(() => {}));
    }
    return response;
  }
  const shell = await kept();
  if (shell) return shell;
  // Nothing kept: wait for the network after all.
  const late = await network;
  return late || Response.error();
}

async function asset(request) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(request);
  if (hit) return hit;
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(asset(request));
    return;
  }
  if (request.mode === "navigate" && isShellRoute(url)) event.respondWith(navigation(event));
});

function keyBytes(base64url) {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function resubscribe(event) {
  let key = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
  if (!key) {
    const response = await fetch("/api/phone", { credentials: "same-origin" });
    if (!response.ok) return;
    const settings = await response.json();
    if (!settings.publicKey) return;
    key = keyBytes(settings.publicKey);
  }
  const subscription = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await fetch("/api/phone/push", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
}

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(resubscribe(event).catch(() => {}));
});
