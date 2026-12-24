// docs/changelog/2026-12-23-small-cards-take-the-recommended-answers.md
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Decision } from "@hive/shared";
import { DecidedForYou } from "./Card";

describe("DecidedForYou", () => {
  it("lists each answer the hive took with what it chose it over, and nothing without one", () => {
    const decision = { id: "d1", lane: "spec", what: "Keep the limit at 32.", alternative: "No limit." } as unknown as Decision;
    const { container, rerender } = render(<DecidedForYou decisions={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DecidedForYou decisions={[decision]} />);
    const list = screen.getByRole("region", { name: "Decided for you" });
    expect(within(list).getByRole("listitem")).toHaveTextContent("Keep the limit at 32. Instead of: No limit.");
  });
});
