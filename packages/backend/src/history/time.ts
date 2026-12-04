// Where a card's time went (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Claude worked and waited
// for you): each visit's time split into Claude working and the card waiting for you, the card's totals from Refine to
// Done, and the expected figures for each size. Pure, like visits.ts: it reads no clock, database or disk.
import {
  CARD_SIZES, LANES,
  type CardSize, type CardTime, type Lane, type LaneTime, type SizeStat,
} from "@hive/shared";
import type { NeedsYouSpan, TurnRow, VisitRow } from "../db";

/** A half-open stretch of time, in ms since the epoch. */
type Interval = [number, number];

/**
 * A visit's split: worked and waited are null for a visit that came in before the hive recorded waits. `stayed` is the
 * visit's window less the hours the card was paused in it, and `paused` those hours
 * (docs/specs/2026-12-04-pause-a-card.md, Time); both are known for every visit.
 */
export interface VisitTime {
  worked: number | null;
  waited: number | null;
  stayed: number;
  paused: number;
}

export interface TimeInput {
  /** The card's visits, oldest first. */
  visits: VisitRow[];
  /** Every turn of the card, whatever visit it names: they're matched by time. */
  turns: Pick<TurnRow, "startedAt" | "endedAt">[];
  spans: Pick<NeedsYouSpan, "fromAt" | "toAt">[];
  /** When the card was paused, from `paused_spans`. Missing reads as never. */
  paused?: Pick<NeedsYouSpan, "fromAt" | "toAt">[];
  /** When the hive started recording waits (ISO time). */
  needsYouSince: string;
  /** Now, in ms: an open visit, a running turn and an open span end here. */
  now: number;
}

const ms = (iso: string) => new Date(iso).getTime();

/** The intervals merged, sorted, with empty and broken ones dropped. */
function union(intervals: Interval[]): Interval[] {
  const sorted = intervals.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a).sort((x, y) => x[0] - y[0]);
  const out: Interval[] = [];
  for (const [a, b] of sorted) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** A merged list cut to a window. */
function clip(merged: Interval[], [from, to]: Interval): Interval[] {
  return merged.flatMap(([a, b]): Interval[] => {
    const start = Math.max(a, from);
    const end = Math.min(b, to);
    return end > start ? [[start, end]] : [];
  });
}

/** A merged list less another merged list. */
function subtract(merged: Interval[], cut: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const [a, b] of merged) {
    let start = a;
    for (const [c, d] of cut) {
      if (d <= start || c >= b) continue;
      if (c > start) out.push([start, c]);
      start = Math.max(start, d);
      if (start >= b) break;
    }
    if (start < b) out.push([start, b]);
  }
  return out;
}

const length = (merged: Interval[]) => merged.reduce((n, [a, b]) => n + (b - a), 0);

/** A visit's window: from when it came in until it left, or now while it's open. */
const windowOf = (v: VisitRow, now: number): Interval => [ms(v.enteredAt), v.leftAt ? ms(v.leftAt) : now];

/**
 * Each visit's split, by visit id. Waited is the union of the needs-you spans clipped to the visit; worked is the union
 * of every turn of the card clipped to the visit, less those spans, so a question open mid-turn counts as waiting. A
 * visit that came in before `needsYouSince` gets null for both; one that came in at that moment counts. Every visit's
 * stay is its window less the union of the paused spans clipped to it, an open span ending at now.
 */
export function visitTimes(input: TimeInput): Map<string, VisitTime> {
  const since = ms(input.needsYouSince);
  const turns = union(input.turns.map((t): Interval => [ms(t.startedAt), t.endedAt ? ms(t.endedAt) : input.now]));
  const spans = union(input.spans.map((s): Interval => [ms(s.fromAt), s.toAt ? ms(s.toAt) : input.now]));
  const pauses = union((input.paused ?? []).map((s): Interval => [ms(s.fromAt), s.toAt ? ms(s.toAt) : input.now]));
  const out = new Map<string, VisitTime>();
  for (const visit of input.visits) {
    const window = windowOf(visit, input.now);
    const paused = length(clip(pauses, window));
    const stayed = Math.max(0, window[1] - window[0] - paused);
    if (ms(visit.enteredAt) < since) {
      out.set(visit.id, { worked: null, waited: null, stayed, paused });
      continue;
    }
    const waited = clip(spans, window);
    out.set(visit.id, { worked: length(subtract(clip(turns, window), waited)), waited: length(waited), stayed, paused });
  }
  return out;
}

/** Adds a figure that may be unrecorded: any unrecorded part makes the whole unrecorded. */
const addOrNull = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

/**
 * The card's time from Refine to Done: every visit outside Ideas and Done added up, overall and one row per lane in
 * board order. Parked time sits in Ideas, so it isn't counted, and paused hours are left out of each stay. Worked and
 * waited are null, per lane and overall, when any visit counted there is unrecorded.
 */
export function cardTime(input: TimeInput): CardTime {
  const times = visitTimes(input);
  const byLane = new Map<Lane, LaneTime>();
  for (const visit of input.visits) {
    if (visit.lane === "ideas" || visit.lane === "done") continue;
    const t = times.get(visit.id)!;
    const stayed = t.stayed;
    const lane = byLane.get(visit.lane);
    if (!lane) byLane.set(visit.lane, { lane: visit.lane, stayed, worked: t.worked, waited: t.waited });
    else byLane.set(visit.lane, {
      lane: visit.lane, stayed: lane.stayed + stayed, worked: addOrNull(lane.worked, t.worked), waited: addOrNull(lane.waited, t.waited),
    });
  }
  const lanes = LANES.flatMap((l) => byLane.get(l.id) ?? []);
  return lanes.reduce<CardTime>(
    (total, l) => ({
      stayed: total.stayed + l.stayed,
      worked: addOrNull(total.worked, l.worked),
      waited: addOrNull(total.waited, l.waited),
      lanes: total.lanes,
    }),
    { stayed: 0, worked: 0, waited: 0, lanes },
  );
}

/** One landed card's own figures, as `expectedFigures` takes them. */
export interface CardFigures {
  size: CardSize;
  stayed: number;
  worked: number;
  waited: number;
  tokens: number;
}

/** The lower middle of a sorted list: the middle one, or the lower of the two middle ones. */
const lowerMiddle = (n: number) => Math.floor((n - 1) / 2);

/**
 * What landed cards of each size took, smallest size first, for the sizes with at least one card. The times are one
 * card's own, the one with the median stay (the lower middle for an even count), so they always add up; the tokens are
 * their own median, picked the same way.
 */
export function expectedFigures(figures: CardFigures[]): SizeStat[] {
  return CARD_SIZES.flatMap((size): SizeStat[] => {
    const cards = figures.filter((f) => f.size === size);
    if (cards.length === 0) return [];
    const middle = lowerMiddle(cards.length);
    const byStay = [...cards].sort((a, b) => a.stayed - b.stayed)[middle]!;
    const tokens = cards.map((c) => c.tokens).sort((a, b) => a - b)[middle]!;
    return [{ size, cards: cards.length, stayed: byStay.stayed, worked: byStay.worked, waited: byStay.waited, tokens }];
  });
}
