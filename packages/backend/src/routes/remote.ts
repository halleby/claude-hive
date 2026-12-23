// Remote access over Meshnet (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Desktop routes). /api/remote* is the
// desktop's: the guard answers 403 to every phone, and so do these routes, should a request ever get past it.
// /api/pair is the phone's way in.
import type { Request, Router } from "express";
import type { PairStatus } from "@hive/shared";
import { HttpError } from "../hive";
import { isRemote, type RemoteAccess } from "../remote/access";
import { body, route } from "./route";

const desktopOnly = (req: Request) => {
  if (isRemote(req)) throw new HttpError(403, "Remote access is managed on your desktop.");
};

export function remoteRoutes(r: Router, remote: RemoteAccess | undefined): void {
  // Answers on any listener: loopback is never a phone, paired or not.
  r.get("/pair", route((req, res): PairStatus => {
    if (!remote || !isRemote(req)) return { remote: false, paired: false, signedOut: false };
    return remote.pairStatus(req, res);
  }));
  r.post("/pair", route((req, res) => {
    if (!remote || !isRemote(req)) throw new HttpError(403, "Pair from the phone, over Meshnet.");
    return remote.pair(req.body, req, res);
  }));

  if (!remote) return;
  r.get("/remote", route((req) => {
    desktopOnly(req);
    return remote.info();
  }));
  r.patch("/remote", route((req) => {
    desktopOnly(req);
    const on = body(req).on;
    if (typeof on !== "boolean") throw new HttpError(400, "on must be true or false.");
    return remote.setOn(on);
  }));
  r.post("/remote/check", route((req) => {
    desktopOnly(req);
    return remote.check();
  }));
  r.post("/remote/pairing", route((req) => {
    desktopOnly(req);
    return remote.openPairing();
  }));
  r.delete("/remote/pairing", route((req) => {
    desktopOnly(req);
    return remote.cancelPairing();
  }));
  r.delete("/remote/phones", route((req) => {
    desktopOnly(req);
    return remote.signOutAll();
  }));
  r.delete("/remote/phones/:id", route((req) => {
    desktopOnly(req);
    return remote.signOut(String(req.params.id));
  }));
}
