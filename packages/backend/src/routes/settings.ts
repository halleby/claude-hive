// Settings and presence (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md, Settings, stored and served;
// Presence). The event stream's `?tab=` lives with /events in api.ts.
import type { Router } from "express";
import type { Notifier } from "../notifications";
import { HttpError } from "../hive";
import { isRemote } from "../remote/access";
import { body, route } from "./route";

/** A tab id the page picked with crypto.randomUUID(); anything else that's short and plain is accepted too. */
export const isTabId = (tab: unknown): tab is string => typeof tab === "string" && tab.length > 0 && tab.length <= 100;

export function settingsRoutes(r: Router, notifier: Notifier): void {
  // A page load; `?check=1` is Check again, which reads whether a notification can reach you afresh on every system
  // (docs/specs/2026-12-02-notifications-on-windows.md, Can a toast reach you).
  r.get("/settings", route((req) => notifier.settings({ check: req.query.check === "1" })));
  r.patch("/settings", route((req) => notifier.patchSettings(body(req).notifications)));
  r.post("/settings/test", route(() => notifier.test()));
  // Plays a system sound on the machine the hive runs on (docs/specs/2026-11-30-notification-sounds-and-texts.md,
  // Playing a sound; docs/specs/2026-12-02-notifications-on-windows.md, Sounds).
  r.post("/settings/sound", route((req) => notifier.playSound(body(req))));
  // The Origin header has passed localOnly: it's the hive's own page, on one of this run's ports. A phone over Meshnet
  // never counts as the page in front, and its origin never becomes the notifications' links, so its post records
  // nothing (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Presence).
  r.post("/presence", route((req) => {
    if (isRemote(req)) return { ok: true };
    const { tab, inFront } = body(req);
    if (!isTabId(tab)) throw new HttpError(400, "Send the tab id the page put on its event stream.");
    if (typeof inFront !== "boolean") throw new HttpError(400, "inFront must be true or false.");
    notifier.reportPresence(tab, inFront, req.headers.origin);
    return { ok: true };
  }));
}
