// The phone on adb (docs/specs/2026-12-14-phone-connection-status-in-the-header.md). /api/adb is the desktop's: the guard
// answers 403 to every phone over Meshnet, and so does this route, should a request get past it, so no serial or model
// reaches a phone.
import { NO_ADB } from "@hive/shared";
import type { Router } from "express";
import type { AdbWatcher } from "../adb/watcher";
import { HttpError } from "../hive";
import { isRemote } from "../remote/access";
import { route } from "./route";

/** What a phone gets from /api/adb. */
export const ADB_DESKTOP_ONLY = "The phone's adb status is on your desktop.";

export function adbRoutes(r: Router, adb: Pick<AdbWatcher, "status"> | undefined): void {
  // The held status; it starts nothing. Without a watcher, no item.
  r.get("/adb", route((req) => {
    if (isRemote(req)) throw new HttpError(403, ADB_DESKTOP_ONLY);
    return adb?.status() ?? NO_ADB;
  }));
}
