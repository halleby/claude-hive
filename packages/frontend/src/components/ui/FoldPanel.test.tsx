// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { OPEN_FOLDS_KEY, resetOpenFoldsForTests } from "../openFolds";
import { FoldPanel } from "./FoldPanel";

beforeEach(() => {
  localStorage.clear();
  resetOpenFoldsForTests();
});

function setup() {
  return render(
    <FoldPanel id="tryit:check" title="Check" summary={[["Passed in round ", 2], ["the tester passed ", 5, " of ", 6]]}>
      <p>The round</p>
    </FoldPanel>,
  );
}

describe("FoldPanel", () => {
  it("has one button head with aria-expanded and aria-controls naming the body", () => {
    const { container } = setup();
    const head = screen.getByRole("button", { name: /Check/ });
    expect(head.getAttribute("aria-expanded")).toBe("false");
    const body = container.querySelector(`[id="${head.getAttribute("aria-controls")}"]`);
    expect(body).not.toBeNull();
    expect(container.querySelectorAll("button")).toHaveLength(1);
  });

  it("draws the summary on the head, with counts in their own span", () => {
    const { container } = setup();
    const head = screen.getByRole("button", { name: /Check/ });
    expect(head.textContent).toContain("Passed in round 2 · the tester passed 5 of 6");
    expect(head.querySelectorAll("[class*='num']")).toHaveLength(3);
    expect(container.querySelector("[class*='num']")?.textContent).toBe("2");
  });

  it("draws no summary for an empty list", () => {
    render(<FoldPanel id="x:y" title="Plan" summary={[]}>body</FoldPanel>);
    expect(screen.getByRole("button", { name: "Plan" }).querySelector("[class*='summary']")).toBeNull();
  });

  it("shows the body only while open, turns the chevron, and keeps the key", () => {
    const { container } = setup();
    const chevron = () => container.querySelector("[class*='chevron']");
    expect(screen.queryByText("The round")).toBeNull();
    expect(chevron()?.getAttribute("data-open")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: /Check/ }));
    expect(screen.getByText("The round")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Check/ }).getAttribute("aria-expanded")).toBe("true");
    expect(chevron()?.getAttribute("data-open")).toBe("true");
    expect(container.querySelector("section")?.hasAttribute("data-open")).toBe(true);
    expect(JSON.parse(localStorage.getItem(OPEN_FOLDS_KEY) ?? "[]")).toEqual(["tryit:check"]);
    fireEvent.click(screen.getByRole("button", { name: /Check/ }));
    expect(screen.queryByText("The round")).toBeNull();
  });
});
