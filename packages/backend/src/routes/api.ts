// The endpoints this slice builds (spec: API), a subset of docs/architecture/api.md.
import { homedir } from "node:os";
import { Router, type NextFunction, type Request, type Response } from "express";
import { APP_VERSION, type HealthResponse, type UpdateIdeaBody, type UpdateProjectBody } from "@hive/shared";
import type { AdbWatcher } from "../adb/watcher";
import type { ProjectChats } from "../chats";
import type { EventHub } from "../events";
import { HttpError, waitIds, type Hive } from "../hive";
import type { Notifier, PhoneNotifier, Presence } from "../notifications";
import { completeFolders } from "../projects/folders";
import type { ImageStore } from "../images/store";
import type { Rulebooks } from "../rulebook";
import { isRemote, type RemoteAccess } from "../remote/access";
import type { UsageService } from "../usage";
import type { UsageHistory } from "../usage/history";
import { adbRoutes } from "./adb";
import { chatRoutes } from "./chats";
import { imageRoutes } from "./images";
import { phoneRoutes } from "./phone";
import { remoteRoutes } from "./remote";
import { restartRoutes } from "./restart";
import { RESTARTING_NOW, type RestartController } from "../restart/controller";
import { body, param, route } from "./route";
import { rulebookRoutes } from "./rulebook";
import { isTabId, settingsRoutes } from "./settings";
import { nextRoutes } from "./next";
import type { Next } from "../next";

export interface ApiParts {
  chats: ProjectChats;
  usage: UsageService;
  notifier: Notifier;
  /** Pasted images: server.ts passes the one the hive shares; without it, the hive's own. */
  images?: ImageStore;
  presence: Presence;
  /** Each project's rulebook; without it, the rulebook routes aren't there. */
  rulebooks?: Pick<Rulebooks, "read" | "save">;
  /** Remote access over Meshnet; tests may leave it out (docs/specs/2026-12-01-mobile-view-over-meshnet.md). */
  remote?: RemoteAccess;
  /**
   * A paired phone's own notifications, /api/phone (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md);
   * without it, every /api/phone route answers 404 as on loopback.
   */
  phones?: PhoneNotifier;
  /** Restart and update; without it, no /api/restart routes (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md). */
  restart?: RestartController;
  /** The usage history from Claude Code's transcripts; without it, /api/usage/history answers 404 (docs/specs/2026-12-03-usage-history-on-the-usage-page.md). */
  history?: Pick<UsageHistory, "read">;
  /** Next, the ideas to start next and the work it suggests; without it, no /api/next routes (docs/changelog/2026-12-12-next-suggests-missing-work.md). */
  next?: Next;
  /** The phone on adb; without it, GET /api/adb answers no item (docs/specs/2026-12-14-phone-connection-status-in-the-header.md). */
  adb?: Pick<AdbWatcher, "status">;
}

/**
 * What the API still answers while the restart hands over (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
 * Waiting for what's running): the event stream, the health read and presence, the restart's own routes, and reads
 * that run no git that could leave a lock behind (Land on main's plan and a project's removal read `git status`).
 */
export function allowedWhileRestarting(method: string, path: string): boolean {
  const p = path.toLowerCase().replace(/\/+$/, "") || "/";
  if (p === "/events" || p === "/health" || p === "/presence" || p === "/restart" || p.startsWith("/restart/")) return true;
  if (method !== "GET" && method !== "HEAD") return false;
  return !/^\/cards\/[^/]+\/ship$/.test(p) && !/^\/projects\/[^/]+\/removal$/.test(p);
}

/** The @ list's `q`: absent is empty, anything but one string (`?q=a&q=b`) is refused. */
function filesQuery(q: unknown): string {
  if (q !== undefined && typeof q !== "string") throw new HttpError(400, "q must be text.");
  return q ?? "";
}

export function apiRouter(hive: Hive, hub: EventHub, parts: ApiParts): Router {
  const { chats, usage, notifier, presence, remote } = parts;
  const r = Router();

  // Once the restart hands over, nothing new starts: the exit would cut it off mid-git.
  r.use((req, res, next) => {
    if (!parts.restart?.closing || allowedWhileRestarting(req.method, req.path)) return next();
    res.status(409).json({ error: RESTARTING_NOW });
  });

  /** A file of the card's mockup folder, sandboxed and never cached. */
  const serveMockup = (req: Request, res: Response, _next?: NextFunction) => {
    const notFound = () => {
      if (!res.headersSent) res.status(404).json({ error: "No such file in the mockup." });
    };
    const segments = (req.params as Record<string, unknown>).path;
    let target: { root: string; file: string };
    try {
      target = hive.mockupFile(param(req, "id"), Array.isArray(segments) ? segments.join("/") : String(segments ?? ""));
    } catch {
      return notFound();
    }
    res.removeHeader("X-Frame-Options"); // its own policy below stands for the page's
    res.sendFile(target.file, {
      root: target.root,
      dotfiles: "deny",
      cacheControl: false,
      headers: {
        // The page's scripts run in an opaque origin and can't read the hive's API.
        "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups allow-modals",
        // That origin makes the folder cross-origin to its own page: module scripts, fonts and fetch() need this.
        "Access-Control-Allow-Origin": "*",
        // A reload shows the designer's latest edit.
        "Cache-Control": "no-store",
      },
    }, (error) => {
      if (error) notFound();
    });
  };

  /**
   * A prepared output of the card's result, sandboxed and never cached, as a mockup page is: only the card's stored
   * prepared paths and a Goes to file in its worktree, and 404 for any other path
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Try it shows the result).
   */
  const serveResult = (req: Request, res: Response, _next?: NextFunction) => {
    const notFound = () => {
      if (!res.headersSent) res.status(404).json({ error: "No such file in the card's result." });
    };
    const segments = (req.params as Record<string, unknown>).path;
    const target = hive.resultFile(param(req, "id"), Array.isArray(segments) ? segments.join("/") : String(segments ?? ""));
    if (!target) return notFound();
    res.removeHeader("X-Frame-Options"); // its own policy below stands for the page's
    res.sendFile(target.file, {
      root: target.root,
      dotfiles: "deny",
      cacheControl: false,
      headers: {
        "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups allow-modals",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      },
    }, (error) => {
      if (error) notFound();
    });
  };

  r.get("/health", route((): HealthResponse => ({ status: "ok", version: APP_VERSION })));
  // A page's stream carries its tab id: the tab counts as present only while a stream of it is open
  // (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md, Presence). Without one, the stream is as it was.
  // A phone's stream over Meshnet never counts as the page in front (docs/specs/2026-12-01-mobile-view-over-meshnet.md,
  // Presence): it opens no tab.
  r.get("/events", (req, res) => {
    const tab = req.query.tab;
    if (isTabId(tab) && !isRemote(req)) {
      presence.open(tab);
      req.on("close", () => presence.close(tab));
    }
    hub.handler(req, res);
  });
  r.get("/board", route(() => hive.board()));
  r.get("/roles", route(() => hive.roles()));
  // The Stats page's cells, worked out on every GET (docs/changelog/2026-12-23-stats-page.md).
  r.get("/stats", route(() => hive.stats()));
  // What landed cards of each size took (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Expected figures).
  r.get("/sizes", route(() => hive.sizeStats()));
  // The held plan usage, at once: opening the Usage page starts no read (docs/specs/2026-11-29-usage-status.md).
  r.get("/usage", route(() => usage.info()));
  // Retry all: the limit hold lifts whatever a read says, and every waiting card carries on
  // (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md). Answers the usage as it now stands.
  r.post("/usage/retry-all", route(() => {
    hive.retryAll();
    return usage.info();
  }));
  // Refresh on the Usage page (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription): a
  // read that starts after the press, waiting first for one in flight. Answers once it's applied, after usage.updated
  // went out; a failed read is a 200 too.
  r.post("/usage/refresh", route(() => usage.refresh()));
  // Forget a subscription's last known usage, by its id; every open page hears through usage.updated.
  r.delete("/usage/subscriptions/:id", route((req) => {
    if (usage.isFixed()) throw new HttpError(409, "The usage is fixed from a file, so there's nothing to forget.");
    const info = usage.forget(param(req, "id"));
    if (!info) throw new HttpError(404, "No such subscription.");
    return info;
  }));
  // Every Claude Code session's usage on this PC over the last 30 days, summed and priced now; starts no scan
  // (docs/specs/2026-12-03-usage-history-on-the-usage-page.md, What the page gets).
  r.get("/usage/history", route(() => {
    if (!parts.history) throw new HttpError(404, "The usage history isn't running.");
    return parts.history.read(Date.now());
  }));

  // A card being deleted is gone to every request about it (docs/specs/2026-11-27-delete-a-card.md).
  r.use("/cards/:id", (req, res, next) => {
    if (hive.isDeleting(param(req, "id"))) res.status(404).json({ error: "No such card." });
    else if (hive.inBin(param(req, "id"))) res.status(404).json({ error: "This card is in the bin." });
    else next();
  });
  r.use("/m/:key/cards/:id", (req, res, next) => {
    if (hive.isDeleting(param(req, "id"))) res.status(404).json({ error: "No such card." });
    else next();
  });
  // The @ list's files (docs/changelog/2026-12-23-file-list-with-at.md).
  r.get("/cards/:id/files", route((req) => hive.filesFor({ cardId: param(req, "id") }, filesQuery(req.query.q))));
  // The `/` list's commands (docs/changelog/2026-12-23-command-list-with-slash.md): for the card's worktree, and for the
  // project's checkout.
  r.get("/cards/:id/commands", route((req) => hive.commandsFor({ cardId: param(req, "id") })));
  r.get("/projects/:id/commands", route((req) => hive.commandsFor({ projectId: param(req, "id") })));
  // Delete card, to the bin for an hour. `also`: the ideas that wait for the card, as the question named them, comma-separated; absent names none.
  r.delete("/cards/:id", route((req) => {
    const also = req.query.also;
    if (also !== undefined && typeof also !== "string") throw new HttpError(400, "also must be card ids, comma-separated.");
    return hive.binCard(param(req, "id"), also ? also.split(",").filter(Boolean) : []);
  }));
  // The bin (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md).
  r.get("/bin", route(() => hive.bin()));
  r.post("/bin/:id/restore", route((req) => hive.restore(param(req, "id"))));
  r.delete("/bin/:id", route((req) => hive.deleteForGood(param(req, "id"))));
  r.delete("/bin", route(() => hive.emptyBin()));

  // A missing folder answers { missing } so the page asks before creating it
  // (docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md).
  r.post("/projects", route(async (req) => {
    const answer = await hive.addProject(body(req).path, body(req).create === true);
    return answer ?? hive.board();
  }));
  r.get("/folders", route((req) => completeFolders(String(req.query.path ?? ""), homedir())));
  r.get("/projects", route(() => hive.projects()));
  // Before the guard below, which would read `order` as a project id.
  r.put("/projects/order", route((req) => hive.reorderProjects(body(req).projectIds)));
  // A project being removed is gone to every request about it, as a card being deleted is.
  r.use("/projects/:id", (req, res, next) => {
    if (hive.isRemoving(param(req, "id"))) res.status(404).json({ error: "No such project." });
    else next();
  });
  r.patch("/projects/:id", route((req) => hive.updateProject(param(req, "id"), body(req) as UpdateProjectBody)));
  r.get("/projects/:id/files", route((req) => {
    const from = req.query.from;
    if (from !== "checkout" && from !== "base") throw new HttpError(400, "from must be checkout or base.");
    return hive.filesFor({ projectId: param(req, "id"), from }, filesQuery(req.query.q));
  }));
  r.get("/projects/:id/removal", route((req) => hive.projectRemoval(param(req, "id"))));
  // The project's Ideas page (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md).
  r.get("/projects/:id/ideas", route((req) => hive.projectIdeas(param(req, "id"))));
  // The cards an idea may wait for, loops flagged (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md).
  r.get("/projects/:id/wait-options", route((req) => {
    const forId = req.query.for;
    if (forId !== undefined && typeof forId !== "string") throw new HttpError(400, "for must be a card's id.");
    return hive.waitOptions(param(req, "id"), forId || undefined);
  }));
  if (parts.rulebooks) rulebookRoutes(r, parts.rulebooks);
  r.delete("/projects/:id", route((req) => hive.removeProject(param(req, "id"))));
  r.post("/projects/:id/check", route(async (req) => {
    await hive.checkTrust(param(req, "id"));
    return hive.board();
  }));

  // `start`: Add & start, the add and then Start's move (docs/specs/2026-11-30-add-start-in-new-idea.md).
  r.post("/cards", route((req) => {
    const { projectId, title, text, chatId, start, id, waitsFor } = body(req);
    if (start !== undefined && typeof start !== "boolean") throw new HttpError(400, "start must be true or false.");
    const waits = waitIds(waitsFor);
    return start
      ? hive.createAndStart(projectId, title, text, chatId, id, waits)
      : hive.createCard(projectId, title, text, chatId, id, waits);
  }));
  // Make it phases: every phase of a chat's list as one chain of ideas (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md).
  r.post("/chats/:id/phases", route((req) => {
    const { phases, waitsFor, start } = body(req);
    if (!Array.isArray(phases) || phases.length === 0) throw new HttpError(400, "Add at least one phase first.");
    if (phases.some((p) => typeof p !== "object" || p === null || Array.isArray(p))) {
      throw new HttpError(400, "Each phase needs a title and an idea.");
    }
    if (start !== undefined && typeof start !== "boolean") throw new HttpError(400, "start must be true or false.");
    return hive.createPhases(param(req, "id"), { phases, waitsFor: waitIds(waitsFor), start });
  }));
  r.patch("/cards/:id", route((req) => hive.updateIdea(param(req, "id"), body(req) as UpdateIdeaBody)));
  r.get("/cards/:id", route((req) => hive.cardForPage(param(req, "id"))));
  // The card's sessions and one session's feed, read from Claude Code's transcripts
  // (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md).
  r.get("/cards/:id/sessions", route((req) => hive.sessionList(param(req, "id"))));
  r.get("/cards/:id/sessions/:sessionId", route((req) => hive.sessionFeed(param(req, "id"), param(req, "sessionId"))));
  r.get("/cards/:id/tokens", route((req) => hive.cardTokens(param(req, "id"))));
  // Every lane visit, with times and what each produced (docs/specs/2026-12-01-a-card-s-lane-history-with-times.md).
  r.get("/cards/:id/visits", route((req) => hive.cardVisits(param(req, "id"))));
  r.post("/cards/:id/move", route((req) => hive.moveCard(param(req, "id"), body(req).lane)));
  r.post("/cards/:id/messages", route((req) => hive.sendMessage(param(req, "id"), body(req).text)));
  r.post("/cards/:id/stop", route((req) => hive.stop(param(req, "id"))));
  r.post("/cards/:id/retry", route((req) => hive.retry(param(req, "id"))));
  r.post("/cards/:id/good", route((req) => hive.good(param(req, "id"), body(req))));
  r.post("/cards/:id/keep-mockup", route((req) => hive.keepMockup(param(req, "id"))));
  // Pick a version: `:v` is the version's subfolder (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md, Pick).
  r.post("/cards/:id/versions/:v/pick", route((req) => hive.pickVersion(param(req, "id"), param(req, "v"))));
  // The lanes the card's route leaves out: your switches in Refine, Put back in Spec until sign-off
  // (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route leaves out).
  r.patch("/cards/:id/route", route((req) => hive.setRoute(param(req, "id"), body(req))));
  // The card's mockup folder, served sandboxed (docs/specs/2026-11-28-mockup-lane-and-designer-role.md, Serving the
  // pages). Not through route(): it would answer with JSON before sendFile has finished.
  r.get("/cards/:id/mockup/*path", serveMockup);
  // Over Meshnet, the same files under a paired phone's key: the sandboxed page's own CSS, scripts and fonts are
  // cross-site requests that never carry the phone's cookie (docs/specs/2026-12-01-mobile-view-over-meshnet.md).
  // The guard lets a phone through only with a paired phone's key; the key is checked here too, on every listener.
  r.get("/m/:key/cards/:id/mockup/*path", (req, res, next) => {
    if (!remote?.phoneByMockupKey(param(req, "key"))) {
      res.status(404).json({ error: "No such file in the mockup." });
      return;
    }
    serveMockup(req, res, next);
  });
  // The picture taken of the mockup at Good, for History (docs/changelog/2026-12-23-the-picked-mockup-keeps-its-picture.md).
  r.get("/cards/:id/mockup-shot/:shot", (req, res) => {
    const notFound = () => {
      if (!res.headersSent) res.status(404).json({ error: "No such picture." });
    };
    try {
      const { root, file } = hive.mockupShot(param(req, "id"), param(req, "shot"));
      res.sendFile(file, { root, dotfiles: "allow", maxAge: "1y", immutable: true }, (error) => { if (error) notFound(); });
    } catch {
      notFound();
    }
  });
  r.post("/cards/:id/review", route((req) => hive.reviewFromPage(param(req, "id"), req.body ?? {})));
  // Sign off takes no options; a stale page's `{ pause }` is refused (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
  r.post("/cards/:id/signoff", route((req) => hive.signoffFromPage(param(req, "id"), req.body ?? {})));
  r.put("/cards/:id/pause-before-planner", route((req) => hive.setPauseBeforePlanner(param(req, "id"), body(req).on)));
  r.post("/cards/:id/back-to-spec", route((req) => hive.backToSpec(param(req, "id"))));
  // The ways out of a severe verdict (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
  r.post("/cards/:id/back-to-refine", route((req) => hive.backToRefine(param(req, "id"))));
  r.post("/cards/:id/narrow", route((req) => hive.narrow(param(req, "id"), req.body)));
  // Drop: to Done as Dropped. `also` works as on DELETE: the ideas that go with it, as the question named them.
  r.post("/cards/:id/drop", route((req) => {
    const also = req.query.also;
    if (also !== undefined && typeof also !== "string") throw new HttpError(400, "also must be card ids, comma-separated.");
    return hive.drop(param(req, "id"), also ? also.split(",").filter(Boolean) : []);
  }));
  r.post("/cards/:id/back-to-build", route((req) => hive.backToBuild(param(req, "id"))));
  r.post("/cards/:id/move-on", route((req) => hive.moveOn(param(req, "id"))));
  r.post("/cards/:id/feedback", route((req) => hive.feedback(param(req, "id"), req.body ?? {})));
  r.delete("/cards/:id/send-back", route((req) => hive.editSendBack(param(req, "id"))));
  r.post("/cards/:id/accept", route((req) => hive.accept(param(req, "id"), req.body ?? {})));
  // Steps outside the repo: your yes, and Mark it done (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
  r.post("/cards/:id/run-step", route((req) => hive.runStep(param(req, "id"))));
  r.post("/cards/:id/mark-done", route((req) => hive.markDone(param(req, "id"))));
  // The result's prepared outputs, and their twin under a paired phone's key, as the mockup's are served.
  r.get("/cards/:id/result/*path", serveResult);
  r.get("/m/:key/cards/:id/result/*path", (req, res, next) => {
    if (!remote?.phoneByMockupKey(param(req, "key"))) {
      res.status(404).json({ error: "No such file in the card's result." });
      return;
    }
    serveResult(req, res, next);
  });
  r.post("/cards/:id/back-to-tryit", route((req) => hive.backToTryIt(param(req, "id"))));
  r.post("/cards/:id/leave-queue", route((req) => hive.leaveQueue(param(req, "id"))));
  // Pause and Resume (docs/specs/2026-12-04-pause-a-card.md): each answers the card's summary.
  r.post("/cards/:id/pause", route((req) => hive.pause(param(req, "id"))));
  r.post("/cards/:id/resume", route((req) => hive.resume(param(req, "id"))));
  // Park: back to Ideas, the work kept on the card's branch (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
  r.post("/cards/:id/park", route((req) => hive.park(param(req, "id"))));
  // Prepare test data again: the seeder runs once more (docs/specs/2026-12-03-test-data-for-try-it.md).
  r.post("/cards/:id/seed", route(async (req) => {
    await hive.prepareTestData(param(req, "id"));
    return { ok: true };
  }));
  r.get("/cards/:id/ship", route((req) => hive.shipPlan(param(req, "id"))));
  r.post("/cards/:id/land", route(async (req) => {
    await hive.land(param(req, "id"), req.body ?? {});
    return { ok: true };
  }));
  r.post("/cards/:id/app/start", route(async (req) => {
    await hive.appStart(param(req, "id"));
    return { ok: true };
  }));
  r.post("/cards/:id/app/stop", route(async (req) => {
    await hive.appStop(param(req, "id"));
    return { ok: true };
  }));
  r.post("/cards/:id/app/restart", route(async (req) => {
    await hive.appRestart(param(req, "id"));
    return { ok: true };
  }));
  // The setup's run-once: Run / Run again, and Stop (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
  r.post("/cards/:id/app/once/run", route(async (req) => {
    await hive.onceRun(param(req, "id"));
    return { ok: true };
  }));
  r.post("/cards/:id/app/once/stop", route(async (req) => {
    await hive.onceStop(param(req, "id"));
    return { ok: true };
  }));
  // One How to verify tick, set or cleared.
  r.put("/cards/:id/ticks", route(async (req) => {
    hive.setTick(param(req, "id"), req.body);
    return { ok: true };
  }));
  r.post("/cards/:id/setup", route(async (req) => {
    hive.setupAgain(param(req, "id"));
    return { ok: true };
  }));
  r.get("/for-you", route(() => hive.forYou()));
  r.post("/for-you/:itemId", route((req) => hive.answer(param(req, "itemId"), body(req) as any)));

  chatRoutes(r, chats);
  imageRoutes(r, () => parts.images ?? hive.images);
  settingsRoutes(r, notifier);
  remoteRoutes(r, remote);
  phoneRoutes(r, parts.phones);
  restartRoutes(r, parts.restart);
  nextRoutes(r, parts.next);
  adbRoutes(r, parts.adb);

  r.use((_req, res) => res.status(404).json({ error: "No such endpoint." }));
  return r;
}
