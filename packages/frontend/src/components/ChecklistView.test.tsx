import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChecklistView } from "./ChecklistView";

describe("ChecklistView", () => {
  it("lists the items in order, each with its status for the CSS and for a screen reader", () => {
    render(
      <ChecklistView
        items={[
          { id: "1", text: "Read the plan", status: "completed" },
          { id: null, text: "Write the code", status: "in_progress" },
          { id: null, text: "Run the tests", status: "pending" },
        ]}
      />,
    );
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-status"))).toEqual(["completed", "in_progress", "pending"]);
    expect(rows[0]).toHaveTextContent("Done: Read the plan");
    expect(rows[1]).toHaveTextContent("In progress: Write the code");
    expect(rows[2]).toHaveTextContent("Waiting: Run the tests");
  });
});

describe("ChecklistView's marks", () => {
  it("draws the accept icon when done, the working loader in progress, and keeps the ring and no svg when waiting", () => {
    const { container } = render(
      <ChecklistView
        items={[
          { id: "1", text: "Read the plan", status: "completed" },
          { id: null, text: "Write the code", status: "in_progress" },
          { id: null, text: "Run the tests", status: "pending" },
        ]}
      />,
    );
    const [done, working, waiting] = screen.getAllByRole("listitem") as [HTMLElement, HTMLElement, HTMLElement];
    expect(done.querySelector('svg[data-icon="laneActions.accept"]')).not.toBeNull();
    expect(working.querySelector('svg[data-icon="badges.working"]')).not.toBeNull();
    expect(waiting.querySelector("svg")).toBeNull();
    expect(waiting.querySelector("span[aria-hidden='true']")).not.toBeNull();
    expect(container.querySelector("[data-pulse]")).toBeNull();
    expect(done).toHaveTextContent("Done: Read the plan");
    expect(working).toHaveTextContent("In progress: Write the code");
    expect(waiting).toHaveTextContent("Waiting: Run the tests");
  });

  it("draws the check and the loader in the item's text colour, and no pulse, dot or drawn check", () => {
    const css = import.meta.glob<string>("./ChecklistView.module.css", { query: "?raw", import: "default", eager: true })[
      "./ChecklistView.module.css"
    ]!;
    expect(css).not.toContain("--color-working");
    expect(css).not.toContain("::after");
    expect(css).not.toContain("--status-dot-size");
    expect(css).toMatch(/\.item\[data-status="pending"\] \.mark::before\s*\{[^}]*border: var\(--tick-line\) solid var\(--color-faint\)/);
  });
});
