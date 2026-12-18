import { describe, expect, it } from "vitest";
import { deleteQuestion } from "./deleteText";

const dropped = { at: "2026-12-16T10:00:00.000Z", from: "build" as const, branchesGone: null };

describe("deleteQuestion for a Dropped card", () => {
  it("names its kept branch and says the work that isn't on main is lost, with no commit that stays", () => {
    const text = deleteQuestion({ lane: "done", dropped, branch: "hive/printer-font" }, "page");
    expect(text).toContain("hive/printer-font");
    expect(text).toContain("Work that isn't on main is lost.");
    expect(text).not.toContain("Its commit on main stays.");
  });

  it("names the branches of earlier parks too", () => {
    const text = deleteQuestion(
      { lane: "done", dropped, branch: "hive/x-2", parks: [{ branch: "hive/x" }, { branch: "hive/x-2" }] },
      "page",
    );
    expect(text).toContain("hive/x-2 and hive/x");
  });

  it("names no branch once the sweep deleted them", () => {
    const text = deleteQuestion({ lane: "done", dropped: { ...dropped, branchesGone: "2027-01-15T03:00:00.000Z" }, branch: "hive/x" }, "tile");
    expect(text).not.toContain("hive/x");
    expect(text).toContain("Work that isn't on main is lost.");
  });

  it("keeps a landed Done card's words", () => {
    expect(deleteQuestion({ lane: "done" }, "page")).toBe("Delete this card's history? Its commit on main stays.");
  });
});
