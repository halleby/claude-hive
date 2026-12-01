import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { LaneSteps } from "./LaneSteps";

const strip = (props: Partial<Parameters<typeof LaneSteps>[0]>) =>
  render(
    <MemoryRouter>
      <LaneSteps current="spec" navigable {...props} />
    </MemoryRouter>,
  );

describe("LaneSteps", () => {
  it("draws a skipped lane as skipped, plain text and never a link", () => {
    strip({ skipped: ["mockup"] });
    const list = screen.getByRole("list", { name: "Lanes" });
    const mockup = within(list).getByText("Mockup");
    expect(mockup).not.toHaveAttribute("href");
    expect(mockup.closest("li")).toHaveAttribute("data-status", "skipped");
    expect(within(list).queryByRole("link", { name: /Mockup/ })).toBeNull();
    expect(within(list).getByRole("link", { name: "Refine" })).toBeInTheDocument();
  });

  it("links Mockup like any past lane when it wasn't skipped", () => {
    strip({});
    expect(screen.getByRole("link", { name: "Mockup" })).toHaveAttribute("href", "/?lane=mockup");
  });

  it("draws its marks in CSS, never as text: past, current, skipped and future by data-status", () => {
    strip({ skipped: ["mockup"] });
    const list = screen.getByRole("list", { name: "Lanes" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-status"))).toEqual([
      "past",
      "past",
      "skipped",
      "current",
      "future",
      "future",
      "future",
      "future",
      "future",
      "future",
    ]);
    expect(items.map((li) => li.textContent)).toEqual([
      "Ideas",
      "Refine",
      "Mockup",
      "Spec",
      "Plan",
      "Build",
      "Check",
      "Try it",
      "Ship",
      "Done",
    ]);
    expect(list.textContent).not.toMatch(/[✓●–]/);
    expect(items[3]).toHaveAttribute("aria-current", "step");
  });

  it("draws a skipped lane as past in the compact strip", () => {
    const { container } = strip({ compact: true, skipped: ["mockup"] });
    const segments = container.querySelectorAll("li");
    expect(Array.from(segments).map((s) => s.getAttribute("data-status")).slice(0, 4)).toEqual([
      "past",
      "past",
      "past",
      "current",
    ]);
  });
});
