import { describe, expect, it } from "vitest";
import {
  CARD_SIZES, CARD_SIZE_NAME, SIZE_GUIDE, SKIP_LANES, leavesOutLine, minutesText, pastFiguresText, pastSizesLines, routeSkip, tokenCount,
  type SizeStat,
} from "./index";

const MIN = 60_000;

const small: SizeStat = { size: "small", cards: 4, stayed: 160 * MIN, worked: 90 * MIN, waited: 50 * MIN, tokens: 12_400_000 };

describe("card sizes", () => {
  it("lists the five sizes smallest first, with their names", () => {
    expect(CARD_SIZES).toEqual(["minor", "small", "medium", "large", "complex"]);
    expect(CARD_SIZES.map((s) => CARD_SIZE_NAME[s])).toEqual(["Minor", "Small", "Medium", "Large", "Complex"]);
  });

  it("defines every size in the guide, in order", () => {
    const at = CARD_SIZES.map((s) => SIZE_GUIDE.indexOf(`**${CARD_SIZE_NAME[s]}:**`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(SIZE_GUIDE).toContain("wording, style or a one-line change in one place");
    expect(SIZE_GUIDE).toContain("or the approach itself is uncertain and needs trying out.");
  });
});

describe("past figures in words", () => {
  it("words a size's figures in one phrase", () => {
    expect(pastFiguresText(small)).toBe("about 2 h 40 min and 12.4M tokens, from 4 cards");
    expect(pastFiguresText({ ...small, cards: 1, stayed: 45 * MIN, tokens: 850_000 })).toBe("about 45 min and 850k tokens, from 1 card");
  });

  it("gives one line per size for a session's message", () => {
    const lines = pastSizesLines({ sizes: [small, { ...small, size: "large", cards: 1, stayed: 26 * 60 * MIN, tokens: 3_000_000 }] });
    expect(lines.split("\n")).toEqual([
      "- Small: about 2 h 40 min from Refine to Done, Claude working about 1 h 30 min of it and waiting for you about 50 min; 12.4M tokens (from 4 cards).",
      "- Large: about 1 d 2 h from Refine to Done, Claude working about 1 h 30 min of it and waiting for you about 50 min; 3.00M tokens (from 1 card).",
    ]);
  });

  it("says so in one line when no sized card has landed", () => {
    expect(pastSizesLines({ sizes: [] })).toBe("No sized card has landed yet, so there's nothing to compare with.");
  });

  it("keeps the page's words for times and tokens", () => {
    expect(minutesText(160 * MIN)).toBe("2 h 40 min");
    expect(tokenCount(12_400_000)).toBe("12.4M");
  });

  it("moves to the next step where the one below would round up into it", () => {
    expect(tokenCount(9_949)).toBe("9.9k");
    expect(tokenCount(9_999)).toBe("10k");
    expect(tokenCount(999_499)).toBe("999k");
    expect(tokenCount(999_999)).toBe("1.00M");
    expect(tokenCount(9_999_999)).toBe("10.0M");
  });
});

// docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route leaves out
describe("the lanes a route leaves out", () => {
  it("reads no route, and a route stored before Amendment 1, as leaving nothing out", () => {
    expect(routeSkip(null)).toEqual([]);
    expect(routeSkip(undefined)).toEqual([]);
    expect(routeSkip({ route: "spec", reason: "Nothing to see." })).toEqual([]);
    expect(routeSkip({ route: "spec", reason: "Nothing to see.", skip: ["plan", "tryit"] })).toEqual(["plan", "tryit"]);
  });

  it("names the left-out lanes in board order, and nothing for none", () => {
    expect(SKIP_LANES).toEqual(["plan", "check", "tryit"]);
    expect(leavesOutLine(["tryit", "plan"])).toBe("Leaves out Plan and Try it.");
    expect(leavesOutLine(["check"])).toBe("Leaves out Check.");
    expect(leavesOutLine(["tryit", "check", "plan"])).toBe("Leaves out Plan, Check and Try it.");
    expect(leavesOutLine([])).toBeNull();
  });
});
