import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UsageHistoryPanel } from "./UsageHistoryPanel";

describe("UsageHistoryPanel, a first read that failed", () => {
  it("says so in a plain line, with no period to pick and no alert", () => {
    render(<UsageHistoryPanel history={null} failed nowMs={Date.now()} />);
    expect(screen.getByText(/Couldn’t read the history/)).toHaveTextContent("It tries again on the next change.");
    expect(screen.queryByRole("group", { name: "Period" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
  });

  it("offers Read again as its one next step when the page can read it again", () => {
    const retry = vi.fn();
    render(<UsageHistoryPanel history={null} failed nowMs={Date.now()} onRetry={retry} />);
    expect(screen.getByText(/Couldn’t read the history/)).not.toHaveTextContent("It tries again");
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("keeps the period toggle while the first read is still under way", () => {
    render(<UsageHistoryPanel history={null} failed={false} nowMs={Date.now()} />);
    expect(screen.getByRole("group", { name: "Period" })).toBeInTheDocument();
  });
});
