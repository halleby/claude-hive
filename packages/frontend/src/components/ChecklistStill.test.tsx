// The item in progress has the working loader only while the developer's turn runs: on a stopped or paused card it is
// where the work stands, with a still mark.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChecklistView } from "./ChecklistView";

const items = [
  { id: "1", text: "Read the plan", status: "completed" as const },
  { id: null, text: "Write the code", status: "in_progress" as const },
];

describe("ChecklistView with no turn running", () => {
  it("draws no loader on the item in progress, and marks it still", () => {
    render(<ChecklistView items={items} running={false} />);
    const row = screen.getAllByRole("listitem")[1]!;
    expect(row).toHaveAttribute("data-status", "in_progress");
    expect(row).toHaveAttribute("data-still");
    expect(row.querySelector("svg")).toBeNull();
    expect(row).toHaveTextContent("In progress: Write the code");
  });

  it("keeps the loader while the turn runs", () => {
    render(<ChecklistView items={items} running />);
    const row = screen.getAllByRole("listitem")[1]!;
    expect(row).not.toHaveAttribute("data-still");
    expect(row.querySelector("svg")).not.toBeNull();
  });
});
