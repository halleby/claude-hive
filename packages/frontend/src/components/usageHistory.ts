// The Usage page's History: the fetch, and the pure helpers that turn the server's figures into what the chart, the
// totals, the projects and the heatmap show (docs/specs/2026-12-03-usage-history-on-the-usage-page.md).
import { useEffect, useState } from "react";
import { tokenCount, type UsageHistory, type UsageProjects } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { approxDollars } from "./tokenWords";
import { useOneAtATime } from "./useOneAtATime";

export type Period = "today" | "7d" | "30d";
export const PERIODS: { id: Period; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_PLURAL = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** The heatmap's rows, Monday first, as `Date.getDay()` numbers. */
export const HEAT_DAYS = [1, 2, 3, 4, 5, 6, 0];

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;

/** The cost words and the axis words. */
export const money = approxDollars;

/**
 * The chart's dollar axis: about four gridlines up to `max`, at least $1. A step is 1, 2 or 5 times a power of ten, or
 * 2.5 times one from $25 up, so every step is whole cents and every step from $1 up is whole dollars. Labels show
 * cents only when the step does ("$0.50"), and then on every line, so each label says the figure its line marks.
 */
export function dollarAxis(max: number): { top: number; ticks: { value: number; label: string }[] } {
  const floor = Math.max(1, max);
  const raw = floor / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 && mag >= 10 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const count = Math.ceil(floor / step - 1e-9);
  const cents = !Number.isInteger(Math.round(step * 100) / 100);
  const digits = cents ? 2 : 0;
  const ticks = Array.from({ length: count + 1 }, (_, i) => {
    const value = Math.round(i * step * 100) / 100;
    return {
      value,
      label: `$${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`,
    };
  });
  return { top: ticks[ticks.length - 1]!.value, ticks };
}

/** The history, fetched on mount and on every stream open, and again on each `usage.history` event, one fetch at a time. */
export function useUsageHistory(): { history: UsageHistory | null; failed: boolean; reload: () => void } {
  const { data, error, load } = useOneAtATime("usage-history", () => api.usageHistory(), "Could not read the history.");
  useStreamOpen(() => load());
  useHiveEvents((event) => {
    if (event.type === "usage.history") load();
  });
  return { history: data, failed: error !== null, reload: load };
}

// ---------- Days and words ----------

/** A local day as "YYYY-MM-DD", for an ISO time. */
export function localDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d);
}

/** "21 Nov" for a YYYY-MM-DD day. */
export function shortDay(day: string): string {
  const d = parseDay(day);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

const dayLong = (iso: string) => {
  const d = new Date(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

/** "No history before 21 Nov", or "No history" in a band too narrow for the date. */
export function noHistoryText(firstDay: string | null, wide: boolean): string {
  return wide && firstDay ? `No history before ${shortDay(firstDay)}` : "No history";
}

// ---------- The chart's series ----------

/** One bar: an hour (Today) or a day. */
export interface Row {
  key: string;
  dollars: number;
  tokens: number;
  /** An hour still to come: no bar. */
  future: boolean;
  /** A day before the history starts: no bar, and the grey band. */
  before: boolean;
  /** The hour under way, or today. */
  now: boolean;
  /** The tip's heading: "Today 21:00–22:00", "Thu 3 Dec". */
  when: string;
  /** The axis label under the bar, "" for none. */
  label: string;
}

/** The rows of a period: Today's 24 hours, or the last 7 or 30 days. `nowMs` is the clock. */
export function periodRows(history: UsageHistory, period: Period, nowMs: number): Row[] {
  if (period === "today") {
    const nowHour = new Date(nowMs).getHours();
    return history.hours.map((b) => {
      const start = new Date(b.start);
      const h = start.getHours();
      const now = start.getTime() <= nowMs && nowMs < start.getTime() + 3_600_000;
      return {
        key: b.start,
        dollars: b.dollars,
        tokens: b.tokens,
        future: start.getTime() > nowMs,
        before: false,
        now,
        when: `Today ${pad(h)}:00–${now ? `${clock(nowMs)}, so far` : `${pad((h + 1) % 24)}:00`}`,
        label: now ? "now" : h % 6 === 0 && Math.abs(h - nowHour) > 1 ? pad(h) : "",
      };
    });
  }
  const n = period === "7d" ? 7 : 30;
  const days = history.days.slice(-n);
  const today = localDayKey(new Date(nowMs).toISOString());
  return days.map((b, i) => {
    const key = localDayKey(b.start);
    const d = new Date(b.start);
    const fromEnd = days.length - 1 - i;
    const isToday = key === today;
    let label = "";
    if (n === 7) label = isToday ? "Today" : `${DAYS[d.getDay()]} ${d.getDate()}`;
    else if (fromEnd % 7 === 0) label = isToday ? "Today" : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
    return {
      key,
      dollars: b.dollars,
      tokens: b.tokens,
      future: false,
      before: history.firstDay !== null && key < history.firstDay,
      now: isToday,
      when: isToday ? `Today, until ${clock(nowMs)}` : dayLong(b.start),
      label,
    };
  });
}

/** The rows that have figures: no future hour, no day before the history starts. */
const counted = (rows: Row[]) => rows.filter((r) => !r.before && !r.future);

// ---------- Totals ----------

export interface Totals {
  /** "Estimated cost today, until 21:12", "Estimated cost, last 7 days". */
  label: string;
  dollars: number;
  tokens: number;
  /** "Busiest hour" or "Busiest day", with its time words and cost; null when no row has cost. */
  busiest: { label: string; when: string; dollars: number } | null;
  /** The daily average over the days with history, 7 and 30 days only. */
  average: { dollars: number; sub: string } | null;
}

export function periodTotals(rows: Row[], period: Period, nowMs: number): Totals {
  const have = counted(rows);
  const dollars = have.reduce((s, r) => s + r.dollars, 0);
  const tokens = have.reduce((s, r) => s + r.tokens, 0);
  const top = have.reduce<Row | null>((a, r) => (r.dollars > (a?.dollars ?? 0) ? r : a), null);
  if (period === "today") {
    return {
      label: `Estimated cost today, until ${clock(nowMs)}`,
      dollars,
      tokens,
      busiest: top
        ? { label: "Busiest hour", when: top.when.replace("Today ", "").replace(", so far", ""), dollars: top.dollars }
        : null,
      average: null,
    };
  }
  const n = period === "7d" ? 7 : 30;
  return {
    label: `Estimated cost, last ${n} days`,
    dollars,
    tokens,
    busiest: top ? { label: "Busiest day", when: top.when, dollars: top.dollars } : null,
    average:
      have.length > 0
        ? { dollars: dollars / have.length, sub: have.length < n ? `over the ${have.length} days with history` : `over ${n} days` }
        : null,
  };
}

// ---------- Top projects ----------

export const PERIOD_WORDS: Record<Period, string> = { today: "today", "7d": "last 7 days", "30d": "last 30 days" };

/** The share of the period's cost the top five hold, as a whole percent; null when the period cost nothing. */
export function topShare(p: UsageProjects): number | null {
  if (p.dollars <= 0) return null;
  const top = p.top.reduce((s, x) => s + x.dollars, 0);
  return Math.round((top / p.dollars) * 100);
}

/** "3 more projects". */
export const moreProjects = (count: number) => `${count} more ${count === 1 ? "project" : "projects"}`;

// ---------- Figures that changed ----------

/** The text of each figure on show, by key. */
export type Figures = Record<string, string>;

export function figuresOf(totals: Totals, projects: UsageProjects): Figures {
  const figures: Figures = { "total.cost": money(totals.dollars), "total.tokens": tokenCount(totals.tokens) };
  projects.top.forEach((p, i) => {
    figures[`project.${i}.${p.name}.cost`] = money(p.dollars);
    figures[`project.${i}.${p.name}.tokens`] = tokenCount(p.tokens);
  });
  return figures;
}

/** The keys whose text differs from the view before. A figure the earlier view lacked isn't changed, just new. */
export function changedFigures(before: Figures | null, after: Figures): Set<string> {
  const changed = new Set<string>();
  if (!before) return changed;
  for (const [key, text] of Object.entries(after)) {
    if (key in before && before[key] !== text) changed.add(key);
  }
  return changed;
}

/** Figures that changed between two views of the same period, kept until the next change. */
export function useChangedFigures(period: Period, figures: Figures | null): Set<string> {
  const [seen, setSeen] = useState<{ period: Period; figures: Figures | null; changed: Set<string> }>({
    period,
    figures,
    changed: new Set(),
  });
  useEffect(() => {
    setSeen((prev) => {
      const text = JSON.stringify(figures);
      if (prev.period === period && JSON.stringify(prev.figures) === text) return prev;
      const changed = prev.period === period && figures ? changedFigures(prev.figures, figures) : new Set<string>();
      return { period, figures, changed };
    });
  }, [period, figures]);
  return seen.period === period ? seen.changed : NONE;
}
const NONE = new Set<string>();

// ---------- The heatmap ----------

/** 0 for nothing, else 1–5 by the square root of the cell's share of the busiest cell. */
export function heatStep(dollars: number, max: number): number {
  if (!(dollars > 0) || !(max > 0)) return 0;
  return Math.min(5, Math.max(1, Math.ceil(5 * Math.sqrt(dollars / max))));
}

/** The busiest cell's dollars. */
export const heatMax = (heat: number[][]) => Math.max(0, ...heat.flat());

/** "Thursdays 21:00–22:00 · ≈ $12.40 in the last 30 days", or "… · Nothing in the last 30 days". */
export function heatTip(weekday: number, hour: number, dollars: number): string {
  const when = `${DAY_PLURAL[weekday]} ${pad(hour)}:00–${pad((hour + 1) % 24)}:00`;
  return `${when} · ${dollars > 0 ? money(dollars) : "Nothing"} in the last 30 days`;
}

/** "History starts 21 Nov, so 13 of the 30 days have figures." Null with no figures at all. */
export function heatFoot(firstDay: string | null, nowMs: number): string | null {
  if (!firstDay) return null;
  const today = parseDay(localDayKey(new Date(nowMs).toISOString()));
  const days = Math.round((today.getTime() - parseDay(firstDay).getTime()) / 86_400_000) + 1;
  const have = Math.min(30, Math.max(0, days));
  if (have >= 30) return "All 30 days have figures.";
  return `History starts ${shortDay(firstDay)}, so ${have} of the 30 days have figures.`;
}

/** A token's size from the host's computed style, in CSS pixels; `fallback` where nothing is laid out (jsdom). */
export function tokenSize(host: Element | null, name: string, fallback: number): number {
  if (!host || typeof getComputedStyle !== "function") return fallback;
  const value = Number.parseFloat(getComputedStyle(host).getPropertyValue(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}
