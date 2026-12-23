// The live event stream's own guard (docs/changelog/2026-12-23-security-review-fixes.md).
import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import { expect, it } from "vitest";
import type { HiveEvent } from "@hive/shared";
import { EventHub, UNREAD_LIMIT } from "./events";

it("ends the stream of a page that has stopped reading, instead of holding every event for it", () => {
  const hub = new EventHub();
  const req = new EventEmitter();
  const res = {
    writableLength: 0, destroyed: false, wrote: 0,
    writeHead() {}, write() { this.wrote++; }, destroy() { this.destroyed = true; },
  };
  hub.handler(req as unknown as Request, res as unknown as Response);
  const event = { type: "turn.ended", cardId: "c" } as HiveEvent;
  hub.emit(event);
  expect(res.wrote).toBe(2);
  res.writableLength = UNREAD_LIMIT + 1;
  hub.emit(event);
  hub.emit(event);
  expect(res).toMatchObject({ wrote: 2, destroyed: true });
  req.emit("close");
});
