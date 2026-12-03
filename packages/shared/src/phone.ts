// The phone as an installed app, with its own notifications (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md):
// what a paired phone reads and sets through /api/phone, what it pushes to its service worker, and what the desktop's
// Remote access panel shows about it.

import type { NotifyKind } from "./notifications";

/** The status notification's tag: one line in the shade, replaced each time. */
export const PHONE_STATUS_TAG = "hive-status";

/**
 * What the phone last said about how it runs (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md):
 * `installed` is a real app (a WebAPK), which Chrome lists through `getInstalledRelatedApps()`; `shortcut` is a
 * standalone page with no real app, a Chrome home-screen shortcut; `browser` is a Chrome tab.
 */
export type PhoneApp = "installed" | "shortcut" | "browser";

/** `Notification.permission`, as the phone last reported it. */
export type PhonePermission = "default" | "granted" | "denied";

/**
 * A phone's own notification switches, set on the phone. In a response every kind is there, a missing one filled as
 * on; a project id missing from `projects` reads as on, so a project added later notifies.
 */
export interface PhoneNotify {
  /** Send notifications to this phone at all. */
  enabled: boolean;
  kinds: Record<NotifyKind, boolean>;
  /** Project id to whether its waits reach this phone; a missing id reads as on. */
  projects: Record<string, boolean>;
  /** Keep the hive's state in the notification shade. */
  status: boolean;
}

/** PATCH /api/phone's `notify`: any subset, every value a boolean; `projects` takes existing project ids only. */
export interface PhoneNotifyPatch {
  enabled?: boolean;
  kinds?: Partial<Record<NotifyKind, boolean>>;
  projects?: Record<string, boolean>;
  status?: boolean;
}

/** GET /api/phone: what a paired phone needs for its Settings and Home's offer. */
export interface PhoneSettings {
  /** The hive's VAPID public key: the uncompressed P-256 point, base64url, for `pushManager.subscribe`. */
  publicKey: string;
  /** The hive holds a push subscription for this phone. This, never the browser's own subscription, decides the screens. */
  subscribed: boolean;
  notify: PhoneNotify;
  /** Why pushes can't reach this phone: the key file's problem, else the last refused push's, else null. */
  problem: string | null;
}

/** PATCH /api/phone: the phone's switches, and what it reports about itself. */
export interface PhonePatchBody {
  notify?: PhoneNotifyPatch;
  app?: PhoneApp;
  permission?: PhonePermission;
}

/** PUT /api/phone/push: what `PushSubscription.toJSON()` gives. */
export interface PhonePushBody {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * What a push carries to the phone's service worker, as JSON, encrypted for the phone alone. A wait shows with its
 * `tag`, and a tap opens `path`; its `status` also replaces the status line. A status push replaces only the line.
 */
export type PhonePushPayload =
  | { type: "wait"; title: string; body?: string; path: string; tag: string; status?: string }
  | { type: "status"; status: string };

/** What the desktop's Remote access panel says about a phone's notifications. */
export type PhoneNotifications = "not-asked" | "blocked" | "on" | "off";
