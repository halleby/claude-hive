// Where a card's time went (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Claude worked and waited
// for you; Expected figures).
import { describe, expect, it } from "vitest";
import type { Lane } from "@hive/shared";
import type { VisitRow } from "../db";
import { cardTime, expectedFigures, visitTimes, type CardFigures, type TimeInput } from "./time";

const MIN = 60_000;
const T0 = Date.parse("2026-12-03T10:00:00.000Z");
/** The ISO time `m` minutes after T0. */
const at = (m: number) => new Date(T0 + m * MIN).toISOString();

let nextId = 0;
function visit(lane: Lane, from: number, to: number | null): VisitRow {
  nextId += 1;
  return { id: `v${nextId}`, cardId: "c1", lane, n: 1, enteredAt: at(from), leftAt: to === null ? null : at(to), amendmentId: null, outcome: null };
}
const turn = (from: number, to: number | null) => ({ startedAt: at(from), endedAt: to === null ? null : at(to) });
const span = (from: number, to: number | null) => ({ fromAt: at(from), toAt: to === null ? null : at(to) });

function input(over: Partial<TimeInput>): TimeInput {
  return { visits: [], turns: [], spans: [], needsYouSince: at(0), now: T0 + 1000 * MIN, ...over };
}

/** A visit's split in minutes. */
function minutes(i: TimeInput, v: VisitRow) {
  const t = visitTimes(i).get(v.id)!;
  return { worked: t.worked === null ? null : t.worked / MIN, waited: t.waited === null ? null : t.waited / MIN };
}

describe("visitTimes", () => {
  it("counts overlapping turns once", () => {
    const refine = visit("refine", 0, 60);
    const i = input({ visits: [refine], turns: [turn(0, 20), turn(10, 30), turn(40, 45)] });
    expect(minutes(i, refine)).toEqual({ worked: 35, waited: 0 });
  });

  it("splits a turn that runs across two visits by their windows, whatever visit it names", () => {
    const plan = visit("plan", 0, 30);
    const build = visit("build", 30, 90);
    const i = input({ visits: [plan, build], turns: [turn(20, 50)] });
    expect(minutes(i, plan)).toEqual({ worked: 10, waited: 0 });
    expect(minutes(i, build)).toEqual({ worked: 20, waited: 0 });
  });

  it("counts a question open inside a turn as waited, not worked", () => {
    const refine = visit("refine", 0, 60);
    const i = input({ visits: [refine], turns: [turn(0, 40)], spans: [span(10, 15), span(40, 60)] });
    expect(minutes(i, refine)).toEqual({ worked: 35, waited: 25 });
  });

  it("clips the spans to the visit's window", () => {
    const ideas = visit("ideas", 0, 10);
    const refine = visit("refine", 10, 60);
    const i = input({ visits: [ideas, refine], spans: [span(0, 30)] });
    expect(minutes(i, ideas)).toEqual({ worked: 0, waited: 10 });
    expect(minutes(i, refine)).toEqual({ worked: 0, waited: 20 });
  });

  it("ends a running turn, an open span and an open visit at now", () => {
    const refine = visit("refine", 0, null);
    const i = input({ visits: [refine], turns: [turn(0, null)], spans: [span(30, null)], now: T0 + 50 * MIN });
    expect(minutes(i, refine)).toEqual({ worked: 30, waited: 20 });
  });

  it("gives null for both to a visit that came in before the hive recorded waits, and counts one that came in at that moment", () => {
    const old = visit("spec", 0, 30);
    const fresh = visit("plan", 30, 40);
    const i = input({ visits: [old, fresh], turns: [turn(0, 40)], needsYouSince: at(30) });
    expect(minutes(i, old)).toEqual({ worked: null, waited: null });
    expect(minutes(i, fresh)).toEqual({ worked: 10, waited: 0 });
  });
});

describe("cardTime", () => {
  it("adds up the visits outside Ideas and Done, per lane in board order", () => {
    const visits = [
      visit("ideas", 0, 10), visit("refine", 10, 40), visit("spec", 40, 70), visit("plan", 70, 80),
      visit("build", 80, 120), visit("check", 120, 130), visit("build", 130, 150), visit("done", 150, null),
    ];
    const i = input({
      visits,
      turns: [turn(10, 20), turn(40, 60), turn(70, 80), turn(80, 120), turn(120, 130), turn(130, 150)],
      spans: [span(0, 10), span(20, 40), span(60, 70)],
    });
    const time = cardTime(i);
    expect(time.lanes.map((l) => [l.lane, l.stayed / MIN, l.worked! / MIN, l.waited! / MIN])).toEqual([
      ["refine", 30, 10, 20],
      ["spec", 30, 20, 10],
      ["plan", 10, 10, 0],
      ["build", 60, 60, 0],
      ["check", 10, 10, 0],
    ]);
    expect([time.stayed / MIN, time.worked! / MIN, time.waited! / MIN]).toEqual([140, 110, 30]);
  });

  it("makes a lane's and the card's worked and waited null when any visit counted is unrecorded", () => {
    const visits = [visit("ideas", 0, 5), visit("refine", 5, 20), visit("spec", 20, 40), visit("spec", 50, 60), visit("plan", 40, 50)];
    const time = cardTime(input({ visits, turns: [turn(5, 60)], needsYouSince: at(30) }));
    const byLane = Object.fromEntries(time.lanes.map((l) => [l.lane, [l.stayed / MIN, l.worked, l.waited]]));
    expect(byLane.refine).toEqual([15, null, null]);
    expect(byLane.spec).toEqual([30, null, null]);
    expect(byLane.plan).toEqual([10, 10 * MIN, 0]);
    expect(time.lanes.map((l) => l.lane)).toEqual(["refine", "spec", "plan"]);
    expect(time.stayed).toBe(55 * MIN);
    expect(time.worked).toBeNull();
    expect(time.waited).toBeNull();
  });

  it("doesn't let an unrecorded Ideas visit make the totals null", () => {
    const time = cardTime(input({ visits: [visit("ideas", 0, 40), visit("refine", 40, 50)], turns: [turn(40, 50)], needsYouSince: at(30) }));
    expect([time.stayed / MIN, time.worked! / MIN, time.waited]).toEqual([10, 10, 0]);
  });
});

describe("expectedFigures", () => {
  const card = (size: CardFigures["size"], stayed: number, tokens: number): CardFigures =>
    ({ size, stayed: stayed * MIN, worked: stayed * MIN * 0.6, waited: stayed * MIN * 0.3, tokens });

  it("takes the card with the median stay for an odd count, its own times together", () => {
    const [small] = expectedFigures([card("small", 30, 100), card("small", 90, 900), card("small", 60, 500)]);
    expect(small).toEqual({ size: "small", cards: 3, stayed: 60 * MIN, worked: 36 * MIN, waited: 18 * MIN, tokens: 500 });
  });

  it("takes the lower of the two middle cards for an even count, never a mean", () => {
    const [small] = expectedFigures([card("small", 90, 900), card("small", 30, 100), card("small", 60, 300), card("small", 120, 50)]);
    expect(small!.stayed).toBe(60 * MIN);
    expect(small!.worked).toBe(36 * MIN);
    expect(small!.waited).toBe(18 * MIN);
    // Tokens sorted: 50, 100, 300, 900; the lower middle is 100, from another card than the times.
    expect(small!.tokens).toBe(100);
  });

  it("gives one entry per size with cards, smallest first, and none for a size with none", () => {
    const stats = expectedFigures([card("large", 300, 5), card("minor", 10, 1), card("minor", 20, 2)]);
    expect(stats.map((s) => [s.size, s.cards])).toEqual([["minor", 2], ["large", 1]]);
    expect(stats[1]).toEqual({ size: "large", cards: 1, stayed: 300 * MIN, worked: 180 * MIN, waited: 90 * MIN, tokens: 5 });
    expect(expectedFigures([])).toEqual([]);
  });
});
