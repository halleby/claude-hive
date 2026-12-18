import { describe, expect, it } from "vitest";
import { resetWords, type CardSummary } from "@hive/shared";
import { boardSummary, byLane, cardBadge, droppedCount, inProgress, landedCount, queueLabel, STATE_ICON, stubStateOf } from "./cardBadge";
import { pausedLine } from "./waitWords";

const card = (lane: CardSummary["lane"], state: CardSummary["state"] = "needs-you", id: string = lane): CardSummary => ({
  id,
  projectId: "p1",
  title: "A card",
  lane,
  state,
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
});

describe("cardBadge", () => {
  it("gives ideas and landed cards no badge", () => {
    expect(cardBadge(card("ideas"))).toBeNull();
    expect(cardBadge(card("done"))).toBeNull();
  });

  it("gives a Mockup card its state badge", () => {
    expect(cardBadge(card("mockup"))).toEqual({ tone: "needs-you", label: "Needs you" });
    expect(cardBadge(card("mockup", "working"))).toEqual({ tone: "working", label: "Working" });
  });

  it("follows the card's state everywhere else", () => {
    expect(cardBadge(card("refine", "working"))).toEqual({ tone: "working", label: "Working" });
    expect(cardBadge(card("tryit"))).toEqual({
      tone: "needs-you",
      label: "Needs you",
    });
  });
});

describe("cardBadge words", () => {
  it("are sentence case, with no glyph: the pill draws its mark from the tone", () => {
    expect(cardBadge(card("tryit"))).toMatchObject({ tone: "needs-you", label: "Needs you" });
    expect(cardBadge(card("build", "working"))).toMatchObject({ tone: "working", label: "Working" });
    expect(cardBadge(card("mockup"))?.label).not.toMatch(/[●▶■◆○]/);
    expect(cardBadge(card("build", "working"))?.label).not.toMatch(/[●▶■◆○]/);
    expect(cardBadge(card("ideas"))).toBeNull();
    expect(cardBadge(card("done"))).toBeNull();
  });
});

describe("queueLabel", () => {
  it("gives the place a queued card lands in, and null otherwise", () => {
    expect(queueLabel({ ...card("ship", "working"), queuePlace: 2 })).toBe("Queued · 2nd");
    expect(queueLabel({ ...card("ship", "working"), queuePlace: 1 })).toBe("Queued · 1st");
    expect(queueLabel(card("ship", "working"))).toBeNull();
  });
});

describe("inProgress", () => {
  it("is Refine through Ship", () => {
    expect(inProgress(card("ideas"))).toBe(false);
    expect(inProgress(card("refine"))).toBe(true);
    expect(inProgress(card("ship"))).toBe(true);
    expect(inProgress(card("done"))).toBe(false);
  });
});

describe("byLane", () => {
  it("sorts Refine through Ship in the lanes' order", () => {
    const cards = [card("ship"), card("refine"), card("tryit"), card("build"), card("mockup"), card("check"), card("spec"), card("plan")];
    expect(byLane(cards).map((c) => c.lane)).toEqual(["refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship"]);
  });

  it("keeps the order cards came in within one lane", () => {
    const cards = [card("build", "working", "b1"), card("refine", "needs-you", "r1"), card("build", "needs-you", "b2"), card("build", "working", "b3")];
    expect(byLane(cards).map((c) => c.id)).toEqual(["r1", "b1", "b2", "b3"]);
  });

  it("returns a new array and leaves its input as it was", () => {
    const cards = [card("ship"), card("refine")];
    const sorted = byLane(cards);
    expect(sorted).not.toBe(cards);
    expect(cards.map((c) => c.lane)).toEqual(["ship", "refine"]);
  });
});

describe("boardSummary", () => {
  it("counts projects, cards in progress and the ● needs you badges", () => {
    const cards = [
      card("ideas", "needs-you", "a"),
      card("refine", "needs-you", "b"),
      card("build", "working", "c"),
      card("tryit", "needs-you", "d"),
      card("mockup", "needs-you", "e"),
      card("done", "needs-you", "f"),
    ];
    // In progress: refine, build, tryit, mockup. Waiting: refine, tryit and mockup; not the idea or the landed card.
    expect(boardSummary(4, 4, cards, [])).toBe("4 projects · 4 cards in progress · 3 waiting for you");
  });

  it("reads one in the singular, and none as nothing waiting", () => {
    expect(boardSummary(1, 1, [card("build", "working")], [])).toBe("1 project · 1 card in progress · nothing waiting for you");
    expect(boardSummary(2, 2, [], [])).toBe("2 projects · 0 cards in progress · nothing waiting for you");
  });

  it("says how many projects are shown with the filter on, and counts only their cards", () => {
    const shown = [card("refine", "needs-you", "a"), card("build", "working", "b"), card("ideas", "needs-you", "c")];
    expect(boardSummary(3, 1, shown, [])).toBe("1 of 3 projects shown · 2 cards in progress · 1 waiting for you");
  });

  it("ends with the hidden projects' ● needs you cards, when there are any", () => {
    const shown = [card("refine", "needs-you", "a"), card("build", "working", "b")];
    expect(boardSummary(3, 1, shown, [card("tryit", "needs-you", "h")])).toBe(
      "1 of 3 projects shown · 2 cards in progress · 1 waiting for you · 1 waiting in hidden projects",
    );
    expect(boardSummary(3, 2, [], [card("tryit", "needs-you", "h"), card("spec", "needs-you", "i")])).toBe(
      "2 of 3 projects shown · 0 cards in progress · nothing waiting for you · 2 waiting in hidden projects",
    );
  });

  it("doesn't count hidden ideas, working or landed cards as waiting in hidden projects", () => {
    const hidden = [card("ideas", "needs-you", "h1"), card("build", "working", "h2"), card("done", "needs-you", "h3")];
    expect(boardSummary(3, 1, [], hidden)).toBe("1 of 3 projects shown · 0 cards in progress · nothing waiting for you");
  });
});

describe("cardBadge for an idea whose card is on main", () => {
  const idea = (lane: CardSummary["lane"] | null, title: string | null = "Phase 1"): CardSummary => ({
    ...card("ideas"),
    waitsFor: [{ id: "w", title, lane, project: null }],
  });

  it("gives Needs you once the card it waits for is on main, or gone, and counts it", () => {
    const needs = { tone: "needs-you", label: "Needs you" };
    expect(cardBadge(idea("done"))).toEqual(needs);
    expect(cardBadge(idea(null, null))).toEqual(needs);
    expect(boardSummary(1, 1, [idea("done")], [])).toContain("1 waiting for you");
  });

  it("gives an idea that still waits no badge", () => {
    expect(cardBadge(idea("build"))).toBeNull();
    expect(boardSummary(1, 1, [idea("build")], [])).toContain("nothing waiting for you");
  });
});

describe("a paused card", () => {
  const paused = (lane: CardSummary["lane"] = "build"): CardSummary => ({
    ...card(lane, "paused"),
    paused: { since: "2026-12-04T14:02:00", stopped: "developer", leftQueue: false },
  });

  it("gets the Paused pill, and never counts as waiting for you", () => {
    expect(cardBadge(paused())).toEqual({ tone: "paused", label: "Paused" });
    expect(stubStateOf(paused())).toBe("paused");
    expect(boardSummary(1, 1, [paused(), card("spec")], [])).toBe(
      "1 project · 2 cards in progress · 1 waiting for you · 1 paused",
    );
    expect(boardSummary(1, 1, [paused()], [])).toBe("1 project · 1 card in progress · nothing waiting for you · 1 paused");
  });

  it("leaves '· N paused' off while no shown card is paused", () => {
    expect(boardSummary(1, 1, [card("spec")], [])).not.toMatch(/paused/);
  });

  it("words the line from the time", () => {
    expect(pausedLine("2026-12-04T14:02:00")).toMatch(/^Paused since /);
    expect(pausedLine("2026-12-04T14:02:00")).toBe(`Paused since ${resetWords("2026-12-04T14:02:00")}`);
  });
});

describe("cardBadge, stopped and dropped", () => {
  it("reads a stopped card as Stopped, with the octagon on its tile", () => {
    expect(cardBadge(card("build", "stopped"))).toEqual({ tone: "stopped", label: "Stopped" });
    expect(STATE_ICON.stopped).toBe("badges.stopped");
    expect(stubStateOf(card("build", "stopped"))).toBe("stopped");
  });

  it("counts a stopped card among the cards waiting for you", () => {
    const cards = [card("build", "stopped", "a"), card("check", "needs-you", "b"), card("spec", "working", "c")];
    expect(boardSummary(1, 1, cards, [])).toBe("1 project · 3 cards in progress · 2 waiting for you");
    expect(boardSummary(2, 1, cards, [card("build", "stopped", "d")])).toContain("1 waiting in hidden projects");
  });

  it("lets paused and working win over stopped", () => {
    expect(cardBadge(card("build", "paused"))?.tone).toBe("paused");
    expect(cardBadge(card("build", "working"))?.tone).toBe("working");
  });

  it("gives a Dropped card in Done a grey Dropped pill and no lamp", () => {
    const dropped = { ...card("done", "needs-you"), dropped: { at: "2026-12-16T10:00:00.000Z", from: "check" as const, branchesGone: null } };
    expect(cardBadge(dropped)).toEqual({ tone: "dropped", label: "Dropped" });
    expect(stubStateOf(dropped)).toBe("dropped");
    expect(STATE_ICON.dropped).toBe("badges.dropped");
    expect(cardBadge(card("done"))).toBeNull();
  });

  it("counts Dropped cards apart from landed ones", () => {
    const dropped = { ...card("done", "needs-you", "x"), dropped: { at: "2026-12-16T10:00:00.000Z", from: "build" as const, branchesGone: null } };
    const cards = [card("done", "needs-you", "y"), dropped, card("build")];
    expect(landedCount(cards)).toBe(1);
    expect(droppedCount(cards)).toBe(1);
  });
});
