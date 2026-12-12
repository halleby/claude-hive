// Up next (docs/changelog/2026-12-12-up-next.md): the ideas to start next, Rank again, and Settings' Auto mode.
import type { Router } from "express";
import { HttpError } from "../hive";
import type { UpNext } from "../upNext";
import { body, route } from "./route";

export function upNextRoutes(r: Router, upNext: UpNext | undefined): void {
  if (!upNext) return;
  r.get("/up-next", route(() => upNext.view()));
  r.post("/up-next/rank", route(() => upNext.rankNow()));
  r.patch("/up-next", route((req) => {
    const { auto } = body(req);
    if (typeof auto !== "boolean") throw new HttpError(400, "auto must be true or false.");
    return upNext.setAuto(auto);
  }));
}
