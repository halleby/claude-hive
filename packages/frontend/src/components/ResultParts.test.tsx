import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResultWhat } from "./ResultParts";

describe("ResultWhat", () => {
  it("draws the destination's icon before its words", () => {
    render(<ResultWhat what="The app." goesTo="The app." />);
    const goesTo = screen.getByText("Goes to").nextElementSibling!;
    expect(goesTo.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(goesTo.lastElementChild).toHaveTextContent("The app.");
  });
});
