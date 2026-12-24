// The phone app's service worker (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The app on the
// phone). Plain JavaScript, not bundled, so its URL stays /sw.js. It shows pushes, routes a tap on one, keeps the page's
// shell for when the hive can't be reached, and re-subscribes when the browser drops the push subscription.
const SHELL = "hive-shell-v1";
// hive-icon-192.png and hive-badge-96.png, inline, so a push needs no network: when Chrome can't fetch the badge,
// it shows the installed app's own bell, and while a fetch hangs, the notification waits
// (docs/specs/2026-12-15-hive-mark-in-the-phone-s-status-bar.md).
const ICON = "data:image/png;base64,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";
const BADGE = "data:image/png;base64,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";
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
