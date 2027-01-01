// On the card's page the brief doesn't repeat the card's own title under it.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BriefPanel } from "./BriefPanel";

const brief = { title: "Printer font size", problem: "p", whoItsFor: "w", whatDoneLooksLike: [], outOfScope: [], openPoints: [] };

describe("BriefPanel's title", () => {
  it("is left out when it is the card's title", () => {
    render(<BriefPanel brief={brief} cardTitle="Printer font size " />);
    expect(screen.queryByRole("heading", { name: "Printer font size" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Problem" })).toBeInTheDocument();
  });

  it("stays when the product owner gave the brief other words", () => {
    render(<BriefPanel brief={brief} cardTitle="Bigger labels" />);
    expect(screen.getByRole("heading", { name: "Printer font size" })).toBeInTheDocument();
  });
});
