// Restart and update (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md), for the desktop and a paired phone
// (docs/changelog/2026-12-24-restart-and-update-from-a-paired-phone.md). The guard lets a Meshnet request this far only
// over https with a paired phone's cookie; its answers go through the phone's view, which leaves the computer's paths out.
import type { Request, Router } from "express";
import type { RestartInfo } from "@hive/shared";
import { HttpError } from "../hive";
import { isRemote } from "../remote/access";
import type { RestartController } from "../restart/controller";
import { refusalForPhone, restartForPhone } from "../restart/phoneView";
import { route } from "./route";

const answer = (req: Request, info: RestartInfo) => (isRemote(req) ? restartForPhone(info) : info);

export function restartRoutes(r: Router, restart: RestartController | undefined): void {
  if (!restart) return;
  // ?check=1: the panel opened, so origin/main is fetched first.
  r.get("/restart", route(async (req) => {
    if (req.query.check === "1") await restart.refresh(true);
    return answer(req, restart.info());
  }));
  r.post("/restart", route(async (req) => {
    try {
      return answer(req, await restart.press());
    } catch (error) {
      if (isRemote(req) && error instanceof HttpError) throw new HttpError(error.status, refusalForPhone(error.message));
      throw error;
    }
  }));
  r.post("/restart/now", route((req) => answer(req, restart.restartNow())));
  r.delete("/restart", route(async (req) => {
    // A phone's Cancel can arrive just after a check failed. While idle, DELETE closes the failure, whose output is kept
    // nowhere else and which the phone never got: only the computer closes that.
    if (isRemote(req) && restart.info().phase === "idle") return answer(req, restart.info());
    return answer(req, await restart.cancel());
  }));
  r.delete("/restart/last", route((req) => answer(req, restart.clearLast())));
}
