// The project chats' endpoints (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md, API and events).
import type { Request, Response, Router } from "express";
import type { ProjectChats } from "../chats";
import { HttpError } from "../hive";
import type { RemoteAccess } from "../remote/access";
import { body, param, route } from "./route";
import { sendSandboxed } from "./sandboxed";

export function chatRoutes(r: Router, chats: ProjectChats, remote?: RemoteAccess): void {
  // A chat being deleted is gone to every request about it, as a card being deleted is.
  r.use("/chats/:id", (req, res, next) => {
    if (chats.isDeleting(param(req, "id"))) res.status(404).json({ error: "No such chat." });
    else next();
  });

  r.get("/projects/:id/chats", route((req) => chats.list(param(req, "id"))));
  r.post("/projects/:id/chats", route((req) => chats.create(param(req, "id"), body(req).text)));
  r.get("/chats/:id", route((req) => chats.detail(param(req, "id"))));
  // The chat's scratch folder: its list, each file, and the file under a paired phone's key, as a card's mockup is served
  // (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md).
  r.get("/chats/:id/files", route((req) => chats.files(param(req, "id"))));
  const serveFile = (req: Request, res: Response) =>
    sendSandboxed(req, res, "No such file in the chat's folder.", (path) => chats.file(param(req, "id"), path));
  r.get("/chats/:id/files/*path", serveFile);
  r.get("/m/:key/chats/:id/files/*path", (req, res) => {
    if (remote?.phoneByMockupKey(param(req, "key"))) serveFile(req, res);
    else res.status(404).json({ error: "No such file in the chat's folder." });
  });
  r.post("/chats/:id/messages", route((req) => chats.send(param(req, "id"), body(req).text)));
  r.post("/chats/:id/answer", route((req) => chats.answer(param(req, "id"), body(req))));
  r.post("/chats/:id/stop", route((req) => chats.stop(param(req, "id"))));
  r.post("/chats/:id/read", route((req) => chats.read(param(req, "id"))));
  r.post("/chats/:id/draft", route((req) => {
    const { kind } = body(req);
    if (kind !== undefined && kind !== "idea" && kind !== "phases") throw new HttpError(400, "kind must be idea or phases.");
    return chats.draft(param(req, "id"), kind);
  }));
  r.delete("/chats/:id/draft", route((req) => chats.closeDraft(param(req, "id"))));
  r.delete("/chats/:id", route((req) => chats.delete(param(req, "id"))));
}
