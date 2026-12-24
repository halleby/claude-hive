// The live event stream (GET /api/events): one SSE connection per open page.
import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import type { HiveEvent } from "@hive/shared";

/**
 * How much a page may leave unread before its stream is ended. A phone that went out of reach keeps its connection open
 * for minutes, and every event would pile up in the hive meanwhile. The page connects again and reads everything afresh.
 */
export const UNREAD_LIMIT = 8 * 1024 * 1024;

export class EventHub {
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(0);
  }

  emit(event: HiveEvent): void {
    this.emitter.emit("event", event);
  }

  subscribe(listener: (event: HiveEvent) => void): () => void {
    this.emitter.on("event", listener);
    return () => this.emitter.off("event", listener);
  }

  /**
   * Express handler that streams every event to the page until it disconnects. `view` rewrites an event for this page: a
   * phone's stream leaves the computer's paths out (restart/phoneView.ts).
   */
  handler = (req: Request, res: Response, view: (event: HiveEvent) => HiveEvent = (event) => event): void => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write(": connected\n\n");
    const write = (text: string) => {
      if (res.destroyed) return;
      if (res.writableLength > UNREAD_LIMIT) res.destroy();
      else res.write(text);
    };
    const unsubscribe = this.subscribe((event) => write(`data: ${JSON.stringify(view(event))}\n\n`));
    const heartbeat = setInterval(() => write(": ping\n\n"), 15000);
    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  };
}
