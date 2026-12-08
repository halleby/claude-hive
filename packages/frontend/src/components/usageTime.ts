import { useEffect, useState } from "react";
import type { UsageInfo, UsageWindow } from "@hive/shared";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad = (n: number) => String(n).padStart(2, "0");

/** Local time on a 24-hour clock: "05:38". Empty for an unreadable time. */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/**
 * The time left until a reset, worked out from the reset rounded to the whole second, so every countdown changes
 * exactly on a whole second. Null for an unreadable time.
 */
function leftUntil(iso: string, nowMs: number): number | null {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? null : Math.round(at / 1000) * 1000 - nowMs;
}

/** The two largest units of the time left, floored, the second padded: "1d 23h", "4h 00m", "12m 05s", "45s". */
function timeLeftText(ms: number): string {
  const s = Math.floor(ms / 1000);
  const days = Math.floor(s / 86_400);
  const hours = Math.floor((s % 86_400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  if (days >= 1) return `${days}d ${pad(hours)}h`;
  if (hours >= 1) return `${hours}h ${pad(minutes)}m`;
  if (minutes >= 1) return `${minutes}m ${pad(seconds)}s`;
  return `${seconds}s`;
}

/** Under a second left counts as passed, so a floored "0s" never shows. */
const passed = (left: number) => Math.floor(left / 1000) <= 0;

/**
 * The countdown for the header: "45s", "12m 05s", "4h 00m", "1d 23h"; "now" once under a second is left, null for no
 * or an unreadable time. The Usage page's reset line ends with the same text.
 */
export function countdownText(iso: string | null, nowMs: number): string | null {
  if (!iso) return null;
  const left = leftUntil(iso, nowMs);
  if (left === null) return null;
  return passed(left) ? "now" : timeLeftText(left);
}

/**
 * "Resets today at 11:00 · in 4h 41m" or "Resets Tue 1 Dec at 13:00 · in 1d 23h", in local time. The text after
 * "in " is the header's `countdownText`.
 */
export function resetText(iso: string | null, nowMs: number): string {
  if (!iso) return "Reset time unknown";
  const at = new Date(iso);
  const left = leftUntil(iso, nowMs);
  if (left === null) return "Reset time unknown";
  if (passed(left)) return "Resetting now";
  const dayDiff = Math.round((startOfDay(at) - startOfDay(new Date(nowMs))) / 86_400_000);
  const when =
    dayDiff === 0
      ? "today"
      : dayDiff === 1
        ? "tomorrow"
        : `${DAYS[at.getDay()]} ${at.getDate()} ${MONTHS[at.getMonth()]}`;
  return `Resets ${when} at ${clockTime(iso)} · in ${timeLeftText(left)}`;
}

/** The day of a time in words: "today", "tomorrow" or "Sat 6 Dec". Empty for an unreadable time. */
export function dayWords(iso: string, nowMs: number): string {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? "" : dayWordsAt(at, nowMs);
}

/** The short form for a tooltip: "today 11:00", "Sat 6 Dec 03:00". */
export function resetShort(iso: string | null, nowMs: number): string {
  if (!iso) return "at an unknown time";
  const day = dayWords(iso, nowMs);
  if (!day) return "at an unknown time";
  return `${day} ${clockTime(iso)}`;
}

/**
 * The phone's red limit note's reset: the clock alone on the reset's own local day ("15:50"), the weekday and clock on
 * any other day, tomorrow included ("Sat 03:00"). A weekly limit resets within the week, so the weekday is enough.
 * Empty for no or an unreadable time.
 */
export function limitResetShort(iso: string | null, nowMs: number): string {
  if (!iso) return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const clock = clockTime(iso);
  return startOfDay(at) === startOfDay(new Date(nowMs)) ? clock : `${DAYS[at.getDay()]} ${clock}`;
}

/** "today at 13:05" or "Fri 5 Dec at 13:05": when a read was made. Empty for an unreadable time. */
export function readWhen(iso: string, nowMs: number): string {
  const day = dayWords(iso, nowMs);
  return day ? `${day} at ${clockTime(iso)}` : "";
}

/** True when a window's reset passed after the read that holds it: both times readable and readAt < resetsAt <= now. */
export function resetSinceRead(resetsAt: string | null, readAt: string | null, nowMs: number): boolean {
  if (!resetsAt || !readAt) return false;
  const reset = Date.parse(resetsAt);
  const read = Date.parse(readAt);
  return Number.isFinite(reset) && Number.isFinite(read) && Number.isFinite(nowMs) && read < reset && reset <= nowMs;
}

/**
 * Every reset the Usage page and the header meter count down to: the held windows' and every other subscription's, so
 * both clocks flip on the same second.
 */
export function clockResets(usage: UsageInfo): (string | null)[] {
  return [...usage.windows, ...(usage.others ?? []).flatMap((o) => o.windows)].map((w) => w.resetsAt);
}

const SESSION_MS = 5 * 3_600_000;
const WEEK_MS = 7 * 86_400_000;

/** How much of a window has gone before its pace line shows: one request swings the pace wildly before that. */
export const PACE_FROM = 0.05;

/** A window's pace: how much of it has gone, and how fast the share used is going compared with that. */
export interface WindowPace {
  /** 0–1: the share of the window gone. */
  gone: number;
  /** Share used ÷ share gone; 0 while nothing has gone. */
  pace: number;
  /** Epoch ms when 100% is reached at this pace, when that comes before the reset; else null. */
  fullAt: number | null;
  /** False until 5% of the window has gone. The mark shows from the start. */
  showLine: boolean;
}

/** The window's length from its kind: 5 hours for `session`, 7 days for a kind that starts `weekly`; else null. */
const windowLength = (kind: string) => (kind === "session" ? SESSION_MS : kind.startsWith("weekly") ? WEEK_MS : null);

/**
 * The pace of a plan window, null for a kind with no known length, no reset time, or a window already at 100%.
 */
export function windowPace(window: Pick<UsageWindow, "kind" | "resetsAt" | "percent">, nowMs: number): WindowPace | null {
  const length = windowLength(window.kind);
  if (length === null || !window.resetsAt || window.percent >= 100) return null;
  const resets = Date.parse(window.resetsAt);
  if (Number.isNaN(resets)) return null;
  const gone = Math.min(1, Math.max(0, 1 - (resets - nowMs) / length));
  const pace = gone > 0 ? window.percent / (gone * 100) : 0;
  const start = resets - length;
  const hitAt = window.percent > 0 && gone > 0 ? start + (nowMs - start) * (100 / window.percent) : null;
  return { gone, pace, fullAt: hitAt !== null && hitAt < resets ? hitAt : null, showLine: gone >= PACE_FROM };
}

/** "today", "tomorrow", "Sat 6 Dec": the day words of a time in epoch ms. */
function dayWordsAt(ms: number, nowMs: number): string {
  const at = new Date(ms);
  const diff = Math.round((startOfDay(at) - startOfDay(new Date(nowMs))) / 86_400_000);
  return diff === 0 ? "today" : diff === 1 ? "tomorrow" : `${DAYS[at.getDay()]} ${at.getDate()} ${MONTHS[at.getMonth()]}`;
}

/** The pace figure alone: "0.56×". */
export const paceFigure = (pace: WindowPace) => `${pace.pace.toFixed(2)}×`;

/** What follows the figure: "pace · 56% by the reset", or "pace · 100% tomorrow at 15:18" when it fills first. */
export function paceRest(pace: WindowPace, nowMs: number): string {
  if (pace.fullAt === null) return `pace · ${Math.round(pace.pace * 100)}% by the reset`;
  return `pace · 100% ${dayWordsAt(pace.fullAt, nowMs)} at ${clockTime(new Date(pace.fullAt).toISOString())}`;
}

/** "0.56× pace · 56% by the reset", "1.30× pace · 100% tomorrow at 15:18". */
export const paceText = (pace: WindowPace, nowMs: number) => `${paceFigure(pace)} ${paceRest(pace, nowMs)}`;

/** The mark's title: "56% of the week gone", "12% of the session gone". */
export function goneText(kind: string, gone: number): string {
  return `${Math.round(gone * 100)}% of the ${kind === "session" ? "session" : "week"} gone`;
}

/** When the next read runs, while the read has failed: the clock's and the retry text's input. */
export const retryAt = (usage: UsageInfo) => (usage.status === "failed" ? usage.nextReadAt : null);

/**
 * "Tries again in 4m 59s." down to "Tries again in 1s.", then "Trying again…" once under a second is left; "" for no or
 * an unreadable time. The time is `countdownText`'s, so it changes on the same second as every reset countdown.
 */
export function retryText(iso: string | null, nowMs: number): string {
  const text = countdownText(iso, nowMs);
  if (text === null) return "";
  return text === "now" ? "Trying again…" : `Tries again in ${text}.`;
}

/** A read's error as a sentence: the backend's messages ("Claude Code didn't answer within 30 s") have no full stop. */
export function errorSentence(error: string | null): string {
  const text = (error ?? "").trim() || "Couldn't read usage.";
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** A countdown this close is already ticking by the second when it drops under an hour. */
const LIVE_MS = 61 * 60_000;

/**
 * The current time in ms for the countdowns to `resetsAt` and to `retryIso`, the next read's time while a read has
 * failed. It re-renders the caller every second while any of them is under 61 minutes away and not passed, and every
 * 30 s otherwise. A live tick lands 5 ms after the whole second that follows the rendered `now`, so every countdown on
 * the page flips together and none skips or repeats a second. A `now` that is already past that moment (a slow commit,
 * or a clock going live with a `now` up to 30 s old) ticks at once and catches up. A new, non-null `retryIso` reads
 * `Date.now()` before that render paints, so a retry countdown never starts from a `now` up to 30 s old.
 */
export function useCountdownNow(resetsAt: (string | null)[], retryIso: string | null = null): number {
  const [now, setNow] = useState(() => Date.now());
  const [seenRetry, setSeenRetry] = useState(retryIso);
  if (retryIso !== seenRetry) {
    // Adjusting state while rendering: React re-runs this component at once, before anything is committed.
    setSeenRetry(retryIso);
    if (retryIso !== null) setNow(Date.now());
  }
  const live = [...resetsAt, retryIso].some((iso) => {
    const left = iso ? Date.parse(iso) - now : NaN;
    return left > 0 && left < LIVE_MS; // NaN is never live
  });
  useEffect(() => {
    // Timed from the rendered `now`, not from when the effect runs: X.300 → X+1.005, X.000 → X.005, X+1.005 → X+2.005.
    const wait = live ? Math.max(0, Math.floor((now - 5) / 1000) * 1000 + 1005 - Date.now()) : 30_000;
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [live, now]);
  return now;
}
