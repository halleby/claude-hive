import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BriefPanel } from "./BriefPanel";

describe("BriefPanel", () => {
  it("shows the empty state without a brief", () => {
    render(<BriefPanel brief={null} />);
    expect(screen.getByText("The brief appears here once the product owner writes it.")).toBeInTheDocument();
  });

  it("renders every section, lists as lists", () => {
    render(
      <BriefPanel
        brief={{
          title: "Seed price history",
          problem: "Players can't tell if a price is high.",
          whoItsFor: "Players",
          whatDoneLooksLike: ["Shows a point per day", "Marks today"],
          outOfScope: [],
          openPoints: ["How far back?"],
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Seed price history" })).toBeInTheDocument();
    for (const heading of ["Problem", "Who it's for", "What done looks like", "Out of scope", "Open points"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("Nothing yet.")).toBeInTheDocument();
  });

  it("draws the recommended route as the first line, even before the brief", () => {
    render(<BriefPanel brief={null} route={{ route: "spec", reason: "A one-line change." }} />);
    expect(screen.getByText(/Recommended: Skip to Spec\./).parentElement).toHaveTextContent("Recommended: Skip to Spec. A one-line change.");
  });

  it("puts the route line and the switches after the last section, in the hairline end", () => {
    render(
      <BriefPanel
        brief={{ title: "T", problem: "p", whoItsFor: "w", whatDoneLooksLike: [], outOfScope: [], openPoints: ["q"] }}
        route={{ route: "spec", reason: "Small." }}
      >
        <p>Switches</p>
      </BriefPanel>,
    );
    const open = screen.getByRole("heading", { name: "Open points" }).parentElement!;
    const end = screen.getByText("Switches").parentElement!;
    expect(end).toHaveAttribute("data-route-end");
    expect(end).toContainElement(screen.getByText(/Recommended:/));
    expect(open.compareDocumentPosition(end) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(end.compareDocumentPosition(screen.getByRole("heading", { name: "Problem" })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("draws no route line without a route", () => {
    render(<BriefPanel brief={null} />);
    expect(screen.queryByText(/Recommended:/)).toBeNull();
  });
});
