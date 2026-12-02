// The phone's notifications, from the page's side (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md,
// The app on the phone, Turning notifications on). The hive's `subscribed` decides every screen; the browser's own
// subscription never does. Every API is feature-detected, and none needs more than a paired phone's page has.
import { useCallback, useEffect, useState } from "react";
import { PHONE_STATUS_TAG, type PhonePermission, type PhoneSettings } from "@hive/shared";
import { api, HttpError } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";

/**
 * GET /api/phone on mount, again when the stream opens and on `remote.updated`. `settings` is null while loading and
 * on a 404 (the desktop); `set` takes the answer of a PATCH or PUT.
 */
export function usePhoneSettings() {
  const [settings, set] = useState<PhoneSettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      set(await api.phone());
      setError(null);
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) {
        set(null);
        setError(null);
      } else setError(err instanceof Error ? err.message : "Could not read this phone's notifications.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useStreamOpen(() => void load());
  useHiveEvents((event) => {
    if (event.type === "remote.updated") void load();
  });

  return { settings, error, set, reload: load };
}

/** `Notification.permission`, or null where the page has no Notification. */
export function readPermission(): PhonePermission | null {
  if (typeof Notification === "undefined") return null;
  const permission = Notification.permission;
  return permission === "default" || permission === "granted" || permission === "denied" ? permission : null;
}

/** base64url to the bytes `applicationServerKey` takes. */
export function keyBytes(base64url: string): Uint8Array {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export type TurnOnResult =
  | { kind: "on"; settings: PhoneSettings }
  | { kind: "denied"; settings: PhoneSettings | null }
  | { kind: "failed"; message: string };

/**
 * Turn notifications on. Called from a press only, never from a page load or an effect: it makes Android ask.
 * Reports the permission, and when granted drops any subscription the browser still holds, subscribes afresh with the
 * hive's key and hands the new subscription to the hive. It's only offered while the hive holds no subscription for
 * this phone, so the browser's one is stale whatever its key: made for another key, or one the push service called
 * gone (404 or 410), which `subscribe()` would otherwise hand back as it is
 * (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Turning notifications on).
 */
export async function turnOn(publicKey: string): Promise<TurnOnResult> {
  if (typeof Notification === "undefined" || !("serviceWorker" in navigator) || typeof PushManager === "undefined") {
    return { kind: "failed", message: "This browser can't show notifications from the hive." };
  }
  try {
    const answer = await Notification.requestPermission();
    const permission: PhonePermission = answer === "granted" || answer === "denied" ? answer : "default";
    const reported = await api.patchPhone({ permission });
    if (permission === "denied") return { kind: "denied", settings: reported };
    if (permission !== "granted") return { kind: "failed", message: "Notifications were not allowed." };
    const registration = await navigator.serviceWorker.ready;
    const key = keyBytes(publicKey);
    const existing = await registration.pushManager.getSubscription();
    if (existing) await existing.unsubscribe();
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource });
    const json = subscription.toJSON();
    const settings = await api.putPhonePush({
      endpoint: json.endpoint ?? subscription.endpoint,
      keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
    });
    return { kind: "on", settings };
  } catch (err) {
    return { kind: "failed", message: err instanceof Error ? err.message : "Could not turn on notifications." };
  }
}

/** Close the status notification in the shade, and nothing else. */
export async function closeStatusNotification(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const shown = await registration.getNotifications({ tag: PHONE_STATUS_TAG });
    for (const notification of shown) notification.close();
  } catch {
    // The line stays until the next push replaces it.
  }
}
