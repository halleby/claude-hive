import { describe, expect, it } from "vitest";
import type { UsageHistory, UsageProjects } from "@hive/shared";
import {
  changedFigures,
  dollarAxis,
  figuresOf,
  heatFoot,
  heatMax,
  heatStep,
  heatTip,
  localDayKey,
  moreProjects,
  noHistoryText,
  periodRows,
  periodTotals,
  topShare,
} from "./usageHistory";

// Local Date values, so the tests pass in any timezone. "Now" is Thursday 3 Dec 2026, 21:12 local.
const local = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi);
const NOW = local(2026, 12, 3, 21, 12).getTime();

const projects = (dollars: number): UsageProjects => ({
  top: [],
  rest: { count: 0, dollars: 0, tokens: 0 },
  dollars,
  tokens: 0,
  unpriced: 0,
});

/** Today's hours: $1 from 09:00 to 20:00 (so 12 hours), nothing else. 30 days: $2 + index from the 18th day on. */
function fixture(firstDay: string | null = "2026-11-21"): UsageHistory {
  const hours = Array.from({ length: 24 }, (_, h) => ({
    start: local(2026, 12, 3, h).toISOString(),
    dollars: h >= 9 && h < 21 ? 1 : 0,
    tokens: h >= 9 && h < 21 ? 1000 : 0,
  }));
  const days = Array.from({ length: 30 }, (_, i) => ({
    start: local(2026, 12, 3 - (29 - i)).toISOString(),
    dollars: i >= 17 ? 2 + (i - 17) : 0,
    tokens: i >= 17 ? 1_000_000 : 0,
  }));
  return {
    status: "ready",
    progress: null,
    folder: "",
    firstDay,
    hours,
    days,
    projects: { today: projects(12), "7d": projects(77), "30d": projects(0) },
    heat: Array.from({ length: 7 }, () => new Array<number>(24).fill(0)),
  };
}

describe("periodRows", () => {
  it("gives Today 24 hours, with the hours still to come marked and now under the current hour", () => {
    const rows = periodRows(fixture(), "today", NOW);
    expect(rows).toHaveLength(24);
    expect(rows.filter((r) => r.future)).toHaveLength(2); // 22:00 and 23:00
    expect(rows[21]!.now).toBe(true);
    expect(rows[21]!.label).toBe("now");
    expect(rows[21]!.when).toBe("Today 21:00–21:12, so far");
    expect(rows[9]!.when).toBe("Today 09:00–10:00");
    expect(rows[6]!.label).toBe("06");
  });

  it("leaves out an hour's label next to now, so the two never overlap", () => {
    const seven = local(2026, 12, 3, 7, 30).getTime();
    const rows = periodRows(fixture(), "today", seven);
    expect(rows[7]!.label).toBe("now");
    expect(rows[6]!.label).toBe("");
    expect(rows[12]!.label).toBe("12");
  });

  it("gives 7 days the last seven, today last, and 30 days all thirty", () => {
    const seven = periodRows(fixture(), "7d", NOW);
    expect(seven.map((r) => r.key)).toEqual([
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(seven[6]!.label).toBe("Today");
    expect(seven[6]!.when).toBe("Today, until 21:12");
    expect(seven[5]!.when).toBe("Wed 2 Dec");
    expect(periodRows(fixture(), "30d", NOW)).toHaveLength(30);
  });

  it("marks the days before the first day with figures, and none with no first day", () => {
    const rows = periodRows(fixture("2026-11-21"), "30d", NOW);
    expect(rows.filter((r) => r.before).map((r) => r.key)).toEqual(
      Array.from({ length: 17 }, (_, i) => localDayKey(local(2026, 11, 4 + i).toISOString())),
    );
    expect(rows[17]!.key).toBe("2026-11-21");
    expect(periodRows(fixture(null), "30d", NOW).some((r) => r.before)).toBe(false);
  });
});

describe("the no-history band", () => {
  it("names the first day, or says it short in a narrow band", () => {
    expect(noHistoryText("2026-11-21", true)).toBe("No history before 21 Nov");
    expect(noHistoryText("2026-11-21", false)).toBe("No history");
    expect(noHistoryText(null, true)).toBe("No history");
  });
});

describe("periodTotals", () => {
  it("totals Today's counted hours and names the busiest hour", () => {
    const h = fixture();
    h.hours[14] = { ...h.hours[14]!, dollars: 5, tokens: 9000 };
    const t = periodTotals(periodRows(h, "today", NOW), "today", NOW);
    expect(t.label).toBe("Estimated cost today, until 21:12");
    expect(t.dollars).toBe(16); // 11 × 1 + 5
    expect(t.tokens).toBe(11 * 1000 + 9000);
    expect(t.busiest).toEqual({ label: "Busiest hour", when: "14:00–15:00", dollars: 5 });
    expect(t.average).toBeNull();
  });

  it("averages 7 days over seven days, and 30 days over only the days with history", () => {
    const seven = periodTotals(periodRows(fixture(), "7d", NOW), "7d", NOW);
    expect(seven.dollars).toBe(77); // 8 … 14
    expect(seven.busiest).toEqual({ label: "Busiest day", when: "Today, until 21:12", dollars: 14 });
    expect(seven.average).toEqual({ dollars: 11, sub: "over 7 days" });

    const thirty = periodTotals(periodRows(fixture(), "30d", NOW), "30d", NOW);
    expect(thirty.label).toBe("Estimated cost, last 30 days");
    // 13 days with history: 2 … 14 add up to 104
    expect(thirty.dollars).toBe(104);
    expect(thirty.average!.dollars).toBeCloseTo(104 / 13);
    expect(thirty.average!.sub).toBe("over the 13 days with history");
  });

  it("has no busiest figure when nothing cost anything", () => {
    const h = fixture(null);
    h.hours = h.hours.map((b) => ({ ...b, dollars: 0, tokens: 0 }));
    expect(periodTotals(periodRows(h, "today", NOW), "today", NOW).busiest).toBeNull();
  });
});

describe("top projects", () => {
  it("words the five's share of the cost, and the rest", () => {
    const p: UsageProjects = {
      top: [
        { name: "a", path: null, dollars: 60, tokens: 1 },
        { name: "b", path: null, dollars: 20, tokens: 1 },
      ],
      rest: { count: 3, dollars: 20, tokens: 1 },
      dollars: 100,
      tokens: 3,
      unpriced: 0,
    };
    expect(topShare(p)).toBe(80);
    expect(topShare(projects(0))).toBeNull();
    expect(moreProjects(3)).toBe("3 more projects");
    expect(moreProjects(1)).toBe("1 more project");
  });
});

describe("changedFigures", () => {
  const totals = (dollars: number) => ({
    label: "",
    dollars,
    tokens: 1000,
    busiest: null,
    average: null,
  });
  const p = (dollars: number): UsageProjects => ({
    ...projects(dollars),
    top: [{ name: "claude-hive", path: "C:/x", dollars, tokens: 5000 }],
  });

  it("names the figures whose text differs, and no first view changes anything", () => {
    const before = figuresOf(totals(10), p(10));
    const after = figuresOf(totals(14.12), p(14.12));
    expect(changedFigures(null, after).size).toBe(0);
    expect([...changedFigures(before, after)].sort()).toEqual(["project.0.claude-hive.cost", "total.cost"]);
    expect(changedFigures(before, before).size).toBe(0);
  });
});

describe("the heatmap's words and steps", () => {
  it("steps by the square root of the share of the busiest cell", () => {
    expect(heatStep(0, 100)).toBe(0);
    expect(heatStep(100, 100)).toBe(5);
    // 4 % of the busiest: sqrt = 0.2, × 5 = 1
    expect(heatStep(4, 100)).toBe(1);
    // 25 %: sqrt = 0.5, × 5 = 2.5, rounded up to 3
    expect(heatStep(25, 100)).toBe(3);
    // Under 1 % still lights step 1
    expect(heatStep(0.001, 100)).toBe(1);
    expect(heatStep(5, 0)).toBe(0);
    expect(heatMax([[1, 7], [3.5]])).toBe(7);
  });

  it("words a cell's tip, with the weekday in the plural", () => {
    expect(heatTip(4, 21, 12.4)).toBe("Thursdays 21:00–22:00 · ≈ $12.40 in the last 30 days");
    expect(heatTip(0, 23, 0)).toBe("Sundays 23:00–00:00 · Nothing in the last 30 days");
  });

  it("words the foot with the days that have figures, counting from the first day to today", () => {
    expect(heatFoot("2026-11-21", NOW)).toBe("History starts 21 Nov, so 13 of the 30 days have figures.");
    expect(heatFoot("2026-12-03", NOW)).toBe("History starts 3 Dec, so 1 of the 30 days have figures.");
    expect(heatFoot("2026-10-01", NOW)).toBe("All 30 days have figures.");
    expect(heatFoot(null, NOW)).toBeNull();
  });
});

describe("dollarAxis", () => {
  const labels = (max: number) => dollarAxis(max).ticks.map((t) => t.label);

  it("labels each gridline with the figure it marks, in cents when the step is under $1", () => {
    // An empty or quiet period: the $1 floor.
    expect(labels(0)).toEqual(["$0.00", "$0.50", "$1.00"]);
    expect(labels(0.4)).toEqual(["$0.00", "$0.50", "$1.00"]);
    expect(labels(2)).toEqual(["$0.00", "$0.50", "$1.00", "$1.50", "$2.00"]);
    expect(labels(3.2)).toEqual(["$0", "$1", "$2", "$3", "$4"]);
  });

  it("keeps steps from $1 up to whole dollars", () => {
    expect(labels(9)).toEqual(["$0", "$5", "$10"]);
    expect(labels(8)).toEqual(["$0", "$2", "$4", "$6", "$8"]);
    expect(labels(42)).toEqual(["$0", "$20", "$40", "$60"]);
    expect(labels(90)).toEqual(["$0", "$25", "$50", "$75", "$100"]);
    expect(labels(555)).toEqual(["$0", "$200", "$400", "$600"]);
    expect(labels(1250)).toEqual(["$0", "$500", "$1,000", "$1,500"]);
  });

  it("reaches at least the tallest bar, and every tick is a whole number of cents", () => {
    for (const max of [0, 0.3, 1, 1.01, 2.6, 7.49, 9.99, 24.5, 99, 333.33, 4321]) {
      const { top, ticks } = dollarAxis(max);
      expect(top).toBeGreaterThanOrEqual(Math.max(1, max));
      expect(ticks[0]!.value).toBe(0);
      for (const t of ticks) expect(Math.round(t.value * 100)).toBeCloseTo(t.value * 100, 9);
    }
  });
});
