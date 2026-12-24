import { describe, expect, it } from "vitest";
import { binEntry } from "./binFixtures";
import { backFromBin, binnedWords, emptyQuestion, forGoodQuestion, minutesLeft, restoredPaused } from "./binText";

const phase2 = { id: "i2", title: "Phase 2" };

describe("the bin's words", () => {
  it("say the way back under a Delete question", () => {
    expect(backFromBin(0)).toBe("For an hour you can take it back from the bin.");
    expect(backFromBin(2)).toBe("For an hour you can take them back from the bin.");
  });

  it("name the card, and count the ideas that went with it", () => {
    expect(binnedWords(binEntry())).toBe("“Printer font” is");
    expect(binnedWords(binEntry({ ideas: [phase2] }))).toBe("“Printer font” and 1 idea are");
  });

  it("round the minutes up, and never say none are left", () => {
    const now = Date.parse("2026-12-24T14:00:00.000Z");
    expect(minutesLeft("2026-12-24T14:41:30.000Z", now)).toBe(42);
    expect(minutesLeft("2026-12-24T13:59:00.000Z", now)).toBe(1);
  });

  it("say when a card comes back paused, and why", () => {
    expect(restoredPaused({ stopped: null, paused: false })).toBeNull();
    expect(restoredPaused({ stopped: "developer", paused: true })).toBe("Delete stopped the developer. Restored, it's paused until you resume it.");
    expect(restoredPaused({ stopped: null, paused: true })).toBe("Restored, it's paused until you resume it.");
  });
});

describe("forGoodQuestion", () => {
  it("names the worktree, each branch and the ideas", () => {
    expect(forGoodQuestion(binEntry({ branches: ["hive/font"] }))).toBe(
      "Delete “Printer font” for good? Its worktree and the branch hive/font are removed, and its history is deleted. " +
        "Work that isn't on main is lost.",
    );
    expect(forGoodQuestion(binEntry({ card: { lane: "ideas" }, branches: ["hive/font", "hive/font-2"], ideas: [phase2] }))).toBe(
      "Delete “Printer font” for good? The branches hive/font and hive/font-2 are removed, and its history is deleted. " +
        "The idea that waits for it goes too. Work that isn't on main is lost.",
    );
  });

  it("loses nothing with an idea that never started, or a card on main", () => {
    expect(forGoodQuestion(binEntry({ card: { lane: "ideas" } }))).toBe("Delete “Printer font” for good?");
    expect(forGoodQuestion(binEntry({ card: { lane: "done", onMain: true } }))).toBe(
      "Delete “Printer font” for good? Its history is deleted. Its commit on main stays.",
    );
  });
});

describe("emptyQuestion", () => {
  it("counts the cards and the ideas, those that went with a card too", () => {
    const words = (entries: Parameters<typeof emptyQuestion>[0]) => emptyQuestion(entries).split("? ")[1]!.split(" for good")[0];
    expect(words([binEntry()])).toBe("1 card goes");
    expect(words([binEntry({ card: { lane: "ideas" } })])).toBe("1 idea goes");
    expect(words([binEntry({ ideas: [phase2] }), binEntry({ card: { id: "c2" } })])).toBe("2 cards and 1 idea go");
  });
});
