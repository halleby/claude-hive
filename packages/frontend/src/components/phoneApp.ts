// The phone as an installed app (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The app on the
// phone). PhoneGate starts it once a phone is paired over https; on loopback nothing here runs. Every browser API is
// feature-detected, as the rest of the phone's way in is, and nothing needs a secure context beyond what the https
// page already has.
import { useSyncExternalStore } from "react";
import type { PhonePatchBody } from "@hive/shared";
import { api } from "../api/client";
import { isStandalone } from "./phone";

/** Chrome's install offer: not in TypeScript's DOM types. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

const MANIFEST_HREF = "/manifest.webmanifest";
const WORKER_URL = "/sw.js";

let started = false;
let navigateTo: ((path: string) => void) | null = null;
let held: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
let stopFns: Array<() => void> = [];

function changed() {
  for (const listener of [...listeners]) listener();
}

function report() {
  const body: PhonePatchBody = { app: installed || isStandalone() ? "installed" : "browser" };
  if (typeof Notification !== "undefined") body.permission = Notification.permission;
  // A failed report is tried again at the next start; nothing on the phone depends on it.
  void api.patchPhone(body).catch(() => {});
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
 * status bar's colour and the worker's open-this-path messages. Running it again only hands it the latest `navigate`,
 * so StrictMode's second effect and a remount change nothing.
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
      if (typeof open === "string" && open.startsWith("/")) navigateTo?.(open);
    };
    container.addEventListener("message", onMessage);
    stopFns.push(() => container.removeEventListener("message", onMessage));
  }

  // Held, never cancelled: Chrome's own offer still shows, and ☰'s Install as an app is a second way to it.
  const onOffer = (event: Event) => {
    held = event as BeforeInstallPromptEvent;
    changed();
  };
  const onInstalled = () => {
    installed = true;
    held = null;
    changed();
    report();
  };
  window.addEventListener("beforeinstallprompt", onOffer);
  window.addEventListener("appinstalled", onInstalled);
  stopFns.push(() => {
    window.removeEventListener("beforeinstallprompt", onOffer);
    window.removeEventListener("appinstalled", onInstalled);
  });

  // The status bar takes the page's ground, and follows the theme.
  setThemeColor();
  if (typeof MutationObserver === "function") {
    const observer = new MutationObserver(setThemeColor);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    stopFns.push(() => observer.disconnect());
  }

  report();
}

/** Ends everything startPhoneApp began. The page never needs it; tests do. */
export function stopPhoneApp(): void {
  for (const stop of stopFns) stop();
  stopFns = [];
  started = false;
  navigateTo = null;
  held = null;
  installed = false;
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
