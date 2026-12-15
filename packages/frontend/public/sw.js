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
