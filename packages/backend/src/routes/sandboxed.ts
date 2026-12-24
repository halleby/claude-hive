import type { Request, Response } from "express";

/**
 * Sends a file a session made, sandboxed and never cached: a card's mockup, its prepared result, or a project chat's
 * file. `find` gives the file, or null, or throws, when there is none; `missing` is what the 404 then says. Not through
 * route(): it would answer with JSON before sendFile has finished.
 */
export function sendSandboxed(
  req: Request, res: Response, missing: string, find: (path: string) => { root: string; file: string } | null,
): void {
  const notFound = () => {
    if (!res.headersSent) res.status(404).json({ error: missing });
  };
  const segments = (req.params as Record<string, unknown>).path;
  let target: { root: string; file: string } | null;
  try {
    target = find(Array.isArray(segments) ? segments.join("/") : String(segments ?? ""));
  } catch {
    target = null;
  }
  if (!target) return notFound();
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
      // A reload shows the latest edit.
      "Cache-Control": "no-store",
    },
  }, (error) => {
    if (error) notFound();
  });
}
