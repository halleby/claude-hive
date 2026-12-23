// The phone as an installed app (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The app on the
// phone). PhoneGate starts it once a phone is paired over https; on loopback nothing here runs. Every browser API is
// feature-detected, as the rest of the phone's way in is, and nothing needs a secure context beyond what the https
// page already has. The app also keeps its event stream only while it's in front, and opens a fresh one when it comes
// back or a notification is tapped, so it catches up
// (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, When the phone app reopens its stream).
//
// What the hive is on this phone, a real app, a Chrome shortcut or a tab, comes from Chrome's
// `getInstalledRelatedApps()` (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, Telling which one
// the phone has): the manifest names itself in `related_applications`, and Chrome lists that entry only while a real
// app (a WebAPK) for it is installed. `display-mode: standalone` matches a shortcut too.
import { useEffect, useSyncExternalStore } from "react";
import type { PhoneApp, PhonePatchBody } from "@hive/shared";
import { api } from "../api/client";
import { pauseStream, reopenStream } from "../api/events";
import { isStandalone } from "./phone";

/** Chrome's install offer: not in TypeScript's DOM types. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

/** One entry `getInstalledRelatedApps()` lists. */
interface RelatedApp {
  platform: string;
  url?: string;
  id?: string;
}

/** Chrome's related-apps read: not in TypeScript's DOM types. */
type RelatedAppsNavigator = Navigator & { getInstalledRelatedApps?: () => Promise<RelatedApp[]> };

/**
 * What the hive is on this phone: `app` is a real app (Chrome lists it), `shortcut` a standalone page with no real
 * app, `tab` a Chrome tab.
 */
export type AppKind = "app" | "shortcut" | "tab";

/** How long a related-apps read may take before the page counts as what `display-mode` says. */
export const APP_KIND_CAP_MS = 3000;

/** What the phone reports to the hive for each kind. */
const REPORTED: Record<AppKind, PhoneApp> = { app: "installed", shortcut: "shortcut", tab: "browser" };

const MANIFEST_HREF = "/manifest.webmanifest";
const WORKER_URL = "/sw.js";

let started = false;
let navigateTo: ((path: string) => void) | null = null;
let held: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
let stopFns: Array<() => void> = [];

// The kind, as last read; null before the first answer. `lastReported` is what the hive was last told, so a re-read
// reports only a change. A newer read wins over one still out, and keeps a force the older one carried.
let kind: AppKind | null = null;
let lastReported: AppKind | null = null;
let generation = 0;
let forcePending = false;

// The one visibilitychange listener, held while a hook reads the kind or the app side runs.
const visibilityHolders = new Set<object>();
const APP_SIDE = {};
let visibilityAttached = false;

function changed() {
  for (const listener of [...listeners]) listener();
}

function report(reported: AppKind) {
  lastReported = reported;
  const body: PhonePatchBody = { app: REPORTED[reported] };
  if (typeof Notification !== "undefined") body.permission = Notification.permission;
  // A failed report is tried again at the next start; nothing on the phone depends on it.
  void api.patchPhone(body).catch(() => {});
}

/** What the page is when no real app can be listed: standalone is a shortcut, anything else a tab. */
function fallbackKind(): AppKind {
  return isStandalone() ? "shortcut" : "tab";
}

function relatedAppsReader(): (() => Promise<RelatedApp[]>) | null {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as RelatedAppsNavigator;
  return typeof nav.getInstalledRelatedApps === "function" ? () => nav.getInstalledRelatedApps!() : null;
}

function kindFrom(apps: unknown): AppKind {
  const listed =
    Array.isArray(apps) &&
    apps.some((app) => typeof app === "object" && app !== null && (app as RelatedApp).platform === "webapp");
  return listed ? "app" : fallbackKind();
}

/** Asks Chrome, for at most APP_KIND_CAP_MS; a rejection, a throw or the cap gives the fallback. */
function readKind(read: () => Promise<RelatedApp[]>): Promise<AppKind> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (answer: () => AppKind) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(answer());
    };
    const timer = setTimeout(() => finish(fallbackKind), APP_KIND_CAP_MS);
    try {
      Promise.resolve(read()).then(
        (apps) => finish(() => kindFrom(apps)),
        () => finish(fallbackKind),
      );
    } catch {
      finish(fallbackKind);
    }
  });
}

/** What the hive is on this phone right now, read afresh. */
export function appKind(): Promise<AppKind> {
  const read = relatedAppsReader();
  return read ? readKind(read) : Promise.resolve(fallbackKind());
}

function applyKind(next: AppKind) {
  const force = forcePending;
  forcePending = false;
  if (next !== kind) {
    kind = next;
    changed();
  }
  if (started && (force || next !== lastReported)) report(next);
}

/**
 * Reads the kind into the store and tells the hooks. Once the app side has started, it reports when `force` is set or
 * the kind differs from the last report. Where Chrome has no related-apps read, it all happens before it returns.
 */
function refreshKind(force: boolean): void {
  forcePending ||= force;
  const gen = ++generation;
  const read = relatedAppsReader();
  if (!read) {
    applyKind(fallbackKind());
    return;
  }
  void readKind(read).then((next) => {
    if (gen === generation) applyKind(next);
  });
}

function onVisibility() {
  if (document.visibilityState === "visible") refreshKind(false);
}

function syncVisibility() {
  if (typeof document === "undefined") return;
  const want = visibilityHolders.size > 0;
  if (want && !visibilityAttached) document.addEventListener("visibilitychange", onVisibility);
  if (!want && visibilityAttached) document.removeEventListener("visibilitychange", onVisibility);
  visibilityAttached = want;
}

function holdVisibility(holder: object) {
  visibilityHolders.add(holder);
  syncVisibility();
}

function releaseVisibility(holder: object) {
  visibilityHolders.delete(holder);
  syncVisibility();
}

function addManifest() {
  if (document.querySelector('link[rel="manifest"]')) return;
  const link = document.createElement("link");
  link.rel = "manifest";
  link.href = MANIFEST_HREF;
  document.head.appendChild(link);
}

function setThemeColor() {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  const color = getComputedStyle(document.documentElement).getPropertyValue("--color-page").trim();
  if (color) meta.content = color;
}

/**
 * Starts the app side of the phone once: the manifest link, the worker, the status report, Chrome's install offer, the
 * status bar's colour, the worker's open-this-path messages and the stream's pause and reopen. Running it again only
 * hands it the latest `navigate`, so StrictMode's second effect and a remount change nothing.
 */
export function startPhoneApp(navigate: (path: string) => void): void {
  navigateTo = navigate;
  if (started || typeof window === "undefined" || typeof document === "undefined") return;
  started = true;
  addManifest();

  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && navigator.serviceWorker) {
    const container = navigator.serviceWorker;
    void container.register(WORKER_URL).catch(() => {});
    const onMessage = (event: MessageEvent) => {
      const open = (event.data as { open?: unknown } | null)?.open;
      if (typeof open !== "string" || !open.startsWith("/")) return;
      navigateTo?.(open);
      // A tap on the page already showing changes no visibility: the fresh stream's open loads it again.
      reopenStream();
    };
    container.addEventListener("message", onMessage);
    stopFns.push(() => container.removeEventListener("message", onMessage));
  }

  // The stream lives only while the app is in front: Android can leave a background stream that looks open but is
  // dead. Visible always asks for a reopen, since Android doesn't always report hidden before it freezes the page.
  const onVisibility = () => {
    if (document.visibilityState === "hidden") pauseStream();
    else if (document.visibilityState === "visible") reopenStream();
  };
  document.addEventListener("visibilitychange", onVisibility);
  stopFns.push(() => document.removeEventListener("visibilitychange", onVisibility));

  // Held, never cancelled: Chrome's own offer still shows, and ☰'s Install as an app is a second way to it.
  const onOffer = (event: Event) => {
    held = event as BeforeInstallPromptEvent;
    changed();
  };
  // Chrome fires this when you accept its install dialog, before Google has built the app: the page is still a tab
  // with nothing listed, so it reports what the read gives, with no special case.
  const onInstalled = () => {
    held = null;
    changed();
    refreshKind(true);
  };
  window.addEventListener("beforeinstallprompt", onOffer);
  window.addEventListener("appinstalled", onInstalled);
  stopFns.push(() => {
    window.removeEventListener("beforeinstallprompt", onOffer);
    window.removeEventListener("appinstalled", onInstalled);
  });

  // The status bar takes the page's ground, and follows the skin and the theme.
  setThemeColor();
  if (typeof MutationObserver === "function") {
    const observer = new MutationObserver(setThemeColor);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-skin"] });
    stopFns.push(() => observer.disconnect());
  }

  // A reinstall shows when the page comes back to the front, and is reported then.
  holdVisibility(APP_SIDE);
  refreshKind(true);
}

/** Ends everything startPhoneApp began, and forgets the kind. The page never needs it; tests do. */
export function stopPhoneApp(): void {
  for (const stop of stopFns) stop();
  stopFns = [];
  started = false;
  navigateTo = null;
  held = null;
  kind = null;
  lastReported = null;
  forcePending = false;
  generation++;
  visibilityHolders.clear();
  syncVisibility();
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function snapshot(): boolean {
  return held !== null;
}

export interface InstallOffer {
  /** Chrome offered to install the page and the offer is still held. */
  canInstall: boolean;
  /** Shows Chrome's install prompt, then drops the offer: it can be used once. */
  install(): Promise<void>;
}

async function install(): Promise<void> {
  const event = held;
  if (!event) return;
  held = null;
  changed();
  try {
    await event.prompt();
  } catch {
    // The prompt was dismissed or refused; Chrome offers again by itself when it wants to.
  }
}

/** Whether ☰ can offer Install as an app, and the press that does it. False before the app side has started. */
export function useInstallOffer(): InstallOffer {
  const canInstall = useSyncExternalStore(subscribe, snapshot, () => false);
  return { canInstall, install };
}

function kindSnapshot(): AppKind | null {
  return kind;
}

/**
 * What the hive is on this phone: null until the first answer. Reads it on mount and again whenever the page comes
 * back to the front, so a reinstall shows without a reload.
 */
export function useAppKind(): AppKind | null {
  const current = useSyncExternalStore(subscribe, kindSnapshot, () => null);
  useEffect(() => {
    const holder = {};
    holdVisibility(holder);
    refreshKind(false);
    return () => releaseVisibility(holder);
  }, []);
  return current;
}
