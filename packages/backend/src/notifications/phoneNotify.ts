// A phone's own notification switches (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The phone's
// row and routes): read with every missing key on, patched as Settings' switches are, and what the desktop's panel says
// about them.
import { NOTIFY_KINDS, type NotifyKind, type PhoneNotifications, type PhoneNotify, type PhoneNotifyPatch } from "@hive/shared";
import type { PhoneRow } from "../db";
import { HttpError } from "../hive";

const KIND_IDS = new Set<string>(NOTIFY_KINDS.map((k) => k.id));

/** The switches as a response gives them: every kind there, a missing key read as on. Projects stay as stored. */
export function readPhoneNotify(stored: PhoneNotifyPatch | undefined): PhoneNotify {
  const kinds = {} as Record<NotifyKind, boolean>;
  for (const { id } of NOTIFY_KINDS) kinds[id] = stored?.kinds?.[id] !== false;
  const projects: Record<string, boolean> = {};
  for (const [id, on] of Object.entries(stored?.projects ?? {})) if (typeof on === "boolean") projects[id] = on;
  return { enabled: stored?.enabled !== false, kinds, projects, status: stored?.status !== false };
}

/**
 * Whether the phone's switches let a wait of this kind through. The stored `projects` switches are kept but not read:
 * every project notifies (docs/changelog/2026-12-05-no-projects-filter-on-the-phone-and-every-project-notifies.md).
 */
export function phoneAllows(notify: PhoneNotify, kind: NotifyKind): boolean {
  return notify.enabled && notify.kinds[kind];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * PATCH /api/phone's `notify` on top of the stored switches: any of `enabled`, `kinds`, `projects` and `status`, every
 * value a boolean, `kinds` only the seven, `projects` only existing project ids. Anything else is a 400, as Settings'
 * own patch refuses it.
 */
export function applyPhoneNotifyPatch(
  stored: PhoneNotifyPatch | undefined, patch: unknown, projectIds: ReadonlySet<string>,
): PhoneNotifyPatch {
  if (!isRecord(patch)) throw new HttpError(400, "notify must be an object.");
  const next: PhoneNotifyPatch = {
    ...(stored?.enabled !== undefined ? { enabled: stored.enabled } : {}),
    ...(stored?.status !== undefined ? { status: stored.status } : {}),
    kinds: { ...(stored?.kinds ?? {}) },
    projects: { ...(stored?.projects ?? {}) },
  };
  for (const [key, value] of Object.entries(patch)) {
    if (key === "enabled" || key === "status") {
      if (typeof value !== "boolean") throw new HttpError(400, `notify.${key} must be true or false.`);
      next[key] = value;
    } else if (key === "kinds") {
      if (!isRecord(value)) throw new HttpError(400, "notify.kinds must be an object.");
      for (const [kind, on] of Object.entries(value)) {
        if (!KIND_IDS.has(kind)) throw new HttpError(400, `There's no notification kind called ${kind}.`);
        if (typeof on !== "boolean") throw new HttpError(400, `notify.kinds.${kind} must be true or false.`);
        next.kinds![kind as NotifyKind] = on;
      }
    } else if (key === "projects") {
      if (!isRecord(value)) throw new HttpError(400, "notify.projects must be an object.");
      for (const [id, on] of Object.entries(value)) {
        if (!projectIds.has(id)) throw new HttpError(400, "There's no such project.");
        if (typeof on !== "boolean") throw new HttpError(400, "A project's switch must be true or false.");
        next.projects![id] = on;
      }
    } else {
      throw new HttpError(400, `Unknown notification setting: ${key}.`);
    }
  }
  return next;
}

/**
 * What the desktop's panel says about a phone's notifications: `blocked` when Android said no, `on` or `off` with a
 * subscription by its own switch, else `not-asked`.
 */
export function phoneNotifications(phone: Pick<PhoneRow, "permission" | "push" | "notify">): PhoneNotifications {
  if (phone.permission === "denied") return "blocked";
  if (phone.push) return readPhoneNotify(phone.notify).enabled ? "on" : "off";
  return "not-asked";
}
