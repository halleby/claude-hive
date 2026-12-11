// A card that landed with a step still owed is on main, in the words too
// (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Ship keeps what is still owed).
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { deleteQuestion } from "./deleteText";
import { WaitsForLine } from "./WaitsForLine";

describe("a landed card that still owes a step", () => {
  it("has a Delete question that keeps its commit on main and names no branch", () => {
    const card = { lane: "ship" as const, onMain: true, branch: null, parks: [] };
    expect(deleteQuestion(card, "page")).toBe(
      "Delete this card? Its worktree is removed, and its history is deleted. Its commit on main stays.",
    );
    expect(deleteQuestion({ ...card, parkCount: 0 }, "tile")).toBe("Delete this card? Its commit on main stays.");
    expect(deleteQuestion({ lane: "ship", branch: "hive/x", parks: [] }, "page")).toContain("Work that isn't on main is lost.");
  });

  it("reads on main after Start, not its lane", () => {
    render(
      <MemoryRouter>
        <WaitsForLine links={[{ id: "c1", title: "Phase 1", lane: "ship", landed: true, project: null }]} ownProjectId="p1" waited />
      </MemoryRouter>,
    );
    expect(screen.getByText(/^Waited for/).closest("div")).toHaveTextContent(/^Waited for Phase 1\s*on main$/);
  });
});
