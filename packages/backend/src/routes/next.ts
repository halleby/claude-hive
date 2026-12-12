// Next (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md): the ideas to
// start next and the work it suggests adding, Rank again, Add and Decline, and Settings' Auto mode.
import type { Router } from "express";
import { HttpError } from "../hive";
import type { Next } from "../next";
import { body, param, route } from "./route";

export function nextRoutes(r: Router, next: Next | undefined): void {
  if (!next) return;
  r.get("/next", route(() => next.view()));
  r.post("/next/rank", route(() => next.rankNow()));
  r.patch("/next", route((req) => {
    const { auto } = body(req);
    if (typeof auto !== "boolean") throw new HttpError(400, "auto must be true or false.");
    return next.setAuto(auto);
  }));
  r.post("/next/suggestions/:id/add", route((req) => next.addSuggestion(param(req, "id"))));
  r.post("/next/suggestions/:id/decline", route((req) => next.declineSuggestion(param(req, "id"))));
}
