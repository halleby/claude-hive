import { describe, expect, it } from "vitest";
import type { CardSummary } from "@hive/shared";
import { estimatePanelHeight, IDEAS_SHOWN, isQuiet, placePanels, splitIdeas } from "./boardPlacement";

const card = (id: string, lane: CardSummary["lane"], extra: Partial<CardSummary> = {}): CardSummary =>
  ({ id, title: id, lane, projectId: "p", state: "needs-you", ...extra }) as CardSummary;

// An idea whose card is on main: it needs you, so it is lit.
const lit = (id: string) => card(id, "ideas", { waitsFor: [{ id: "x", title: "X", lane: "done", landed: true, project: null }] as CardSummary["waitsFor"] });

describe("splitIdeas", () => {
  it("shows the oldest two and counts the rest", () => {
    const ideas = ["a", "b", "c", "d", "e"].map((id) => card(id, "ideas"));
    const { shown, hidden } = splitIdeas(ideas);
    expect(shown.map((c) => c.id)).toEqual(["a", "b"]);
    expect(hidden).toBe(3);
    expect(IDEAS_SHOWN).toBe(2);
  });

  it("shows every idea that needs you, even past two, and keeps the order", () => {
    const ideas = [card("a", "ideas"), lit("b"), card("c", "ideas"), lit("d"), lit("e")];
    const { shown, hidden } = splitIdeas(ideas);
    expect(shown.map((c) => c.id)).toEqual(["b", "d", "e"]);
    expect(hidden).toBe(2);
  });

  it("fills what room is left after the lit ones with the oldest", () => {
    const ideas = [card("a", "ideas"), card("b", "ideas"), lit("c"), card("d", "ideas")];
    const { shown, hidden } = splitIdeas(ideas);
    expect(shown.map((c) => c.id)).toEqual(["a", "c"]);
    expect(hidden).toBe(2);
  });

  it("hides nothing when there are two or fewer", () => {
    expect(splitIdeas([card("a", "ideas")])).toEqual({ shown: [card("a", "ideas")], hidden: 0 });
    expect(splitIdeas([]).hidden).toBe(0);
  });
});

describe("isQuiet", () => {
  it("is quiet with only ideas and landed cards", () => {
    expect(isQuiet([card("a", "ideas"), card("b", "done")])).toBe(true);
    expect(isQuiet([])).toBe(true);
  });

  it("is not quiet with a card from Refine through Ship", () => {
    for (const lane of ["refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship"] as const) {
      expect(isQuiet([card("a", lane)])).toBe(false);
    }
  });

  it("is not quiet with an idea that needs you", () => {
    expect(isQuiet([lit("a")])).toBe(false);
  });
});

describe("estimatePanelHeight", () => {
  it("grows with the cards, the ideas and the landed cards", () => {
    const base = estimatePanelHeight({ going: 0, ideas: 0, landed: 0 });
    expect(estimatePanelHeight({ going: 2, ideas: 0, landed: 0 })).toBeGreaterThan(base);
    expect(estimatePanelHeight({ going: 0, ideas: 2, landed: 0 })).toBeGreaterThan(base);
    expect(estimatePanelHeight({ going: 0, ideas: 0, landed: 3 })).toBeGreaterThan(base);
  });

  it("puts two tiles in a row", () => {
    expect(estimatePanelHeight({ going: 1, ideas: 0, landed: 0 })).toBe(estimatePanelHeight({ going: 2, ideas: 0, landed: 0 }));
    expect(estimatePanelHeight({ going: 3, ideas: 0, landed: 0 })).toBeGreaterThan(estimatePanelHeight({ going: 2, ideas: 0, landed: 0 }));
  });
});

describe("placePanels", () => {
  it("puts the first panels in the first row, one to a column", () => {
    expect(placePanels([5, 9, 7, 1], 3).map((column) => column[0])).toEqual([0, 1, 2]);
  });

  it("sends each next panel to the shortest column so far, the leftmost on a tie", () => {
    // heights 10, 3, 3 fill the columns to 10, 3, 3; panel 3 goes to column 1 (a tie with 2), then 4 to column 2.
    expect(placePanels([10, 3, 3, 4, 2], 3)).toEqual([[0], [1, 3], [2, 4]]);
  });

  it("keeps project order inside a column and uses every panel once", () => {
    const placed = placePanels([4, 4, 4, 4, 4, 4, 4], 3);
    expect(placed.flat().sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const column of placed) expect(column).toEqual([...column].sort((a, b) => a - b));
  });

  it("makes one column when asked for fewer than one, and handles no panels", () => {
    expect(placePanels([1, 2], 0)).toEqual([[0, 1]]);
    expect(placePanels([], 3)).toEqual([[], [], []]);
  });
});
