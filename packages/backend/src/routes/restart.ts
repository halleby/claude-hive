// Restart and update (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md). /api/restart* is the
// desktop's: the guard answers 403 to every phone over Meshnet, and so do these routes, should a request get past it.
import type { Request, Router } from "express";
import { HttpError } from "../hive";
import { isRemote } from "../remote/access";
import type { RestartController } from "../restart/controller";
import { route } from "./route";

/** What a phone gets from /api/restart*. */
export const RESTART_DESKTOP_ONLY = "Restart and update is on your desktop.";

const desktopOnly = (req: Request) => {
  if (isRemote(req)) throw new HttpError(403, RESTART_DESKTOP_ONLY);
};

export function restartRoutes(r: Router, restart: RestartController | undefined): void {
  if (!restart) return;
  // ?check=1: the panel opened, so origin/main is fetched first.
  r.get("/restart", route(async (req) => {
    desktopOnly(req);
    if (req.query.check === "1") await restart.refresh(true);
    return restart.info();
  }));
  r.post("/restart", route((req) => {
    desktopOnly(req);
    return restart.press();
  }));
  r.post("/restart/now", route((req) => {
    desktopOnly(req);
    return restart.restartNow();
  }));
  r.delete("/restart", route((req) => {
    desktopOnly(req);
    return restart.cancel();
  }));
  r.delete("/restart/last", route((req) => {
    desktopOnly(req);
    return restart.clearLast();
  }));
}
