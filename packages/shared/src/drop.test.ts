import { describe, expect, it } from "vitest";
import { LANES } from "./index";
import { DROP_KEEP_DAYS, canDrop, dropQuestion } from "./drop";

describe("canDrop", () => {
  it("is true from Refine through Ship, and false for Ideas and Done", () => {
    expect(LANES.map((l) => l.id).filter(canDrop)).toEqual(["refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship"]);
  });

  it("keeps a Dropped card's branches 30 days", () => {
    expect(DROP_KEEP_DAYS).toBe(30);
  });
});

// docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop: The question
describe("dropQuestion", () => {
  it("names the card and its branch", () => {
    expect(dropQuestion("CSV export", "hive/csv-export")).toBe(
      "Drop “CSV export”? It moves to Done as Dropped. Its worktree is removed, and its branch hive/csv-export is kept 30 days, then deleted.",
    );
  });

  it("says its branch when the card has none", () => {
    expect(dropQuestion("CSV export", null)).toBe(
      "Drop “CSV export”? It moves to Done as Dropped. Its worktree is removed, and its branch is kept 30 days, then deleted.",
    );
  });

  it("names the ideas that go with it and the other projects' ideas that stay", () => {
    expect(dropQuestion("CSV export", "hive/csv", [{ title: "A" }, { title: "B" }], [{ title: "C" }])).toBe(
      "Drop “CSV export”? It moves to Done as Dropped. Its worktree is removed, and its branch hive/csv is kept 30 days, then deleted. " +
        "These ideas wait for it and are deleted with it: “A”, “B”. Their kept branches stay 30 days too, then go. " +
        "These ideas of other projects stay, and stop waiting for it: “C”.",
    );
  });

  it("names only the ideas that stay when none go", () => {
    expect(dropQuestion("X", "hive/x", [], [{ title: "C" }])).toBe(
      "Drop “X”? It moves to Done as Dropped. Its worktree is removed, and its branch hive/x is kept 30 days, then deleted. " +
        "These ideas of other projects stay, and stop waiting for it: “C”.",
    );
  });
});
