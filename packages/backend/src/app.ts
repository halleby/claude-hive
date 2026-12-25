// The Express app: the API under /api and, when it has been built, the page.
import express, { type NextFunction, type Request, type Response } from "express";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { AdbWatcher } from "./adb/watcher";
import type { MachineLog } from "./machine";
import type { ProjectChats } from "./chats";
import type { EventHub } from "./events";
import type { Hive } from "./hive";
import type { ImageStore } from "./images/store";
import type { Notifier, PhoneNotifier, Presence } from "./notifications";
import type { Rulebooks } from "./rulebook";
import { apiRouter } from "./routes/api";
import { pagePolicy } from "./pagePolicy";
import type { RemoteAccess } from "./remote/access";
import type { RestartController } from "./restart/controller";
import { localOnly } from "./security";
import type { UsageService } from "./usage";
import type { UsageHistory } from "./usage/history";
import type { Next } from "./next";

export interface AppOptions {
  /** Ports the page may be served from: the hive's own, and Vite's in dev. */
  ports: number[];
  /** The built page (packages/frontend/dist), served when it exists. */
  pageDir?: string;
  /** The project chats, beside the hive (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md). */
  chats: ProjectChats;
  /** The plan usage the hive holds (docs/specs/2026-11-29-usage-status.md). */
  usage: UsageService;
  /** macOS notifications and their settings (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md). */
  notifier: Notifier;
  /** Which tabs of the page are open, and in front. */
  presence: Presence;
  /** Each project's rulebook (docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md); without it, no routes. */
  rulebooks?: Pick<Rulebooks, "read" | "save">;
  /**
   * Remote access over Meshnet: the guard asks it about requests from its listener, and the routes manage it
   * (docs/specs/2026-12-01-mobile-view-over-meshnet.md). Without it, the hive answers on loopback only, as before.
   */
  remote?: RemoteAccess;
  /**
   * A paired phone's own notifications, behind the guard's cookie check
   * (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md).
   */
  phones?: PhoneNotifier;
  /** Restart and update (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md); without it, no routes. */
  restart?: RestartController;
  /** The usage history (docs/specs/2026-12-03-usage-history-on-the-usage-page.md); without it, its route answers 404. */
  history?: Pick<UsageHistory, "read">;
  /** Pasted images (docs/changelog/2026-12-23-pasted-images.md); without it, the hive's own store. */
  images?: ImageStore;
  /** Next (docs/changelog/2026-12-12-next-suggests-missing-work.md); without it, no /api/next routes. */
  next?: Next;
  /** The phone on adb (docs/specs/2026-12-14-phone-connection-status-in-the-header.md); without it, GET /api/adb answers no item. */
  adb?: Pick<AdbWatcher, "status">;
  /** The computer's CPU and memory (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md); without it, no /api/machine routes. */
  machine?: MachineLog;
}

export function createApp(hive: Hive, hub: EventHub, options: AppOptions) {
  const app = express();
  app.disable("x-powered-by");
  app.use(localOnly(options.ports, options.remote));
  // The page loads and runs nothing but the hive's own files, and no other page may draw the hive inside itself and have
  // you press its buttons unseen (pagePolicy.ts). A mockup and a prepared output set their own policy (routes/api.ts),
  // since a mockup's pages may frame each other.
  const policy = pagePolicy(options.pageDir);
  app.use((_req, res, next) => {
    res.set({ "Content-Security-Policy": policy(), "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff" });
    next();
  });
  // An image upload is base64 JSON, up to 3.75 MiB of image: its route alone gets a larger limit, after the guard, so an
  // unpaired phone is refused before its body is read (docs/changelog/2026-12-23-pasted-images.md).
  app.post("/api/images", express.json({ limit: "6mb" }));
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", apiRouter(hive, hub, options));

  if (options.pageDir && existsSync(join(options.pageDir, "index.html"))) {
    app.use(express.static(options.pageDir));
    // With `root`, only the file's own path is checked for dot-segments: a worktree's page lives under `.claude/`, and an
    // absolute path through it would answer 404 to every link into the page, a notification's click included.
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile("index.html", { root: options.pageDir! }));
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    // A body the JSON parser refused is the caller's mistake, answered as such and not logged: the error carries the
    // body, and over Meshnet an unpaired peer could otherwise write whatever it likes into the hive's log.
    const parser = bodyError(error);
    if (parser) {
      if (!res.headersSent) res.status(parser.status).json({ error: parser.message });
      return;
    }
    console.error(error);
    if (!res.headersSent) res.status(500).json({ error: "Something went wrong in the hive. See its log." });
  });
  return app;
}

/** A body-parser error (status 4xx, `expose`, a `type` such as `entity.parse.failed`), as the answer it gets. */
function bodyError(error: unknown): { status: number; message: string } | null {
  const e = error as { status?: unknown; expose?: unknown; type?: unknown } | null;
  if (!e || typeof e.status !== "number" || e.status < 400 || e.status >= 500 || e.expose !== true) return null;
  // A body that isn't the gzip, deflate or br it claims to be: the parser wraps the decoder's own error in a 400 with
  // no `type`. It's the sender's mistake too, and over Meshnet an unpaired peer could otherwise write to the log.
  if (typeof e.type !== "string") return { status: e.status, message: "The request body couldn't be read." };
  if (e.type === "entity.parse.failed") return { status: e.status, message: "The request body isn't valid JSON." };
  if (e.type === "entity.too.large") return { status: e.status, message: "The request body is too large." };
  return { status: e.status, message: "The request body couldn't be read." };
}
