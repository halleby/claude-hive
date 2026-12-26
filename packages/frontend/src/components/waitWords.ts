import { isTalking, resetWords, type CardDetail, type CardWaiting } from "@hive/shared";

/**
 * "Waiting for the limit · resets 15:50", or without the reset when it isn't known. Null unless the wait is a limit.
 * "resets 15:50" is held together with no-break spaces, so a narrow tile wraps before it, never inside it.
 */
export function limitWaitLine(waiting: CardWaiting | undefined): string | null {
  if (waiting?.kind !== "limit") return null;
  const resets = waiting.resetsAt ? resetWords(waiting.resetsAt) : "";
  return resets ? `Waiting for the limit · ${`resets ${resets}`.replace(/ /g, "\u00a0")}` : "Waiting for the limit";
}

/** "Paused since 14:02", or "Paused since Sat 6 Dec 14:02" on another day. */
export function pausedLine(since: string): string {
  return `Paused since ${resetWords(since)}`;
}

/** The day in "Paused since 15 Dec", or the time on the same day: for a row with no room for both. */
export function pausedDay(since: string, now: Date = new Date()): string {
  const at = new Date(since);
  if (Number.isNaN(at.getTime())) return "";
  if (at.toDateString() === now.toDateString()) return resetWords(since, now);
  return at.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** The time in "Paused since 14:02", for a place that draws it in mono. */
export const pausedTime = (since: string): string => resetWords(since);

/** "Trying again in 24 s", or "in 2 min" from a minute up, counted from `at` (ISO). "now" once it has passed. */
export function apiWaitLine(at: string, nowMs: number): string {
  const left = Math.ceil((Date.parse(at) - nowMs) / 1000);
  if (Number.isNaN(left) || left <= 0) return "Trying again now";
  if (left >= 60) return `Trying again in ${Math.ceil(left / 60)} min`;
  return `Trying again in ${left} s`;
}

/** "Waits for the restart": a turn the hive holds until it restarts. Null unless the wait is a restart. */
export function restartWaitLine(waiting: CardWaiting | undefined | null): string | null {
  return waiting?.kind === "restart" ? "Waits for the restart" : null;
}

/**
 * The Hive lines a paused card's chat draws from `paused` (docs/specs/2026-12-04-pause-a-card.md): never stored chat
 * rows. The first says when you paused it, except after a sign-off that paused with Pause before the planner on: you
 * didn't press Pause, and the hive's own sign-off note already says why the card waits
 * (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). The others only where they apply.
 */
export function pausedChatLines(detail: Pick<CardDetail, "paused" | "lane" | "appStopped"> & { pending?: unknown }): string[] {
  const paused = detail.paused;
  if (!paused) return [];
  const lines = paused.signoff ? [] : [`You paused the card at ${resetWords(paused.since)}.`];
  // A turn that waited on a question isn't run again by Resume: your answer starts it, so the line would mislead.
  if (paused.stopped && !detail.pending) {
    lines.push(`The ${paused.stopped}'s turn stopped. Resume runs it again in the same session.`);
  }
  if (detail.lane === "tryit" && !detail.appStopped) lines.push("Its app stopped.");
  if (paused.leftQueue) lines.push("It left the Land on main queue, and the cards behind it moved up.");
  return lines;
}

/**
 * The lane bar's note after "Paused since 14:02 ·": the first that holds (docs/specs/2026-12-04-pause-a-card.md). Null
 * for a card that isn't paused.
 */
export function pausedBarNote(detail: Pick<CardDetail, "paused" | "lane" | "appStopped" | "pending">): string | null {
  const paused = detail.paused;
  if (!paused) return null;
  if (isTalking(detail.pending)) return "Its session waits for your words once you resume.";
  if (detail.pending) return "Its question asks you again when you resume.";
  if (detail.lane === "tryit" && !detail.appStopped) return "Its app is stopped. Resume starts it again.";
  if (paused.leftQueue) return "It left the Land on main queue.";
  return "Nothing runs until you resume.";
}
