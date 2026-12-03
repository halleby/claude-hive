import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CardDetail, SizeStats } from "@hive/shared";
import { CardSize } from "./CardSize";

const planner = { size: "small", by: "planner", reason: "Touches the database and the page.", at: "2026-12-03T10:00:00Z" } as const;
const owner = { size: "minor", by: "product-owner", reason: "One line.", at: "2026-12-03T09:00:00Z" } as const;
const stats = (cards: number): SizeStats => ({
  sizes: [{ size: "small", cards, stayed: 160 * 60000, worked: 90 * 60000, waited: 50 * 60000, tokens: 12_400_000 }],
});
const detail = (over: Partial<CardDetail> = {}) =>
  ({ size: planner, sizes: [owner, planner], ...over }) as unknown as CardDetail;

describe("CardSize", () => {
  it("shows no chip without a size", () => {
    const { container } = render(<CardSize detail={detail({ size: null, sizes: [] })} stats={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names the size, takes focus and has its hover card there", () => {
    render(<CardSize detail={detail()} stats={null} />);
    const chip = screen.getByText("Small");
    chip.focus();
    expect(chip).toHaveFocus();
    expect(chip).toHaveAccessibleDescription(expect.stringContaining("Small, by the planner"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Touches the database and the page.");
  });

  it("says what the product owner said when it differs", () => {
    render(<CardSize detail={detail()} stats={null} />);
    expect(screen.getByRole("tooltip")).toHaveTextContent("The product owner said minor.");
  });

  it("says nothing of the product owner when the size is the same", () => {
    render(<CardSize detail={detail({ size: { ...owner }, sizes: [owner] })} stats={null} />);
    expect(screen.getByRole("tooltip")).not.toHaveTextContent("The product owner said");
  });

  it("shows what past cards of the size took", () => {
    render(<CardSize detail={detail()} stats={stats(1)} />);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "Past small cards (1 landed): about 2 h 40 min from Refine to Done, Claude working about 1 h 30 min of it and waiting for you about 50 min. About 12.4M tokens.",
    );
  });

  it("says when no card of the size has landed", () => {
    render(<CardSize detail={detail()} stats={{ sizes: [] }} />);
    expect(screen.getByRole("tooltip")).toHaveTextContent("No small card has landed yet, so there's nothing to compare with.");
  });
});
