// The Pause before the planner switch (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { PauseSwitch, pauseTitle } from "./PauseSwitch";

afterEach(() => vi.restoreAllMocks());

describe("PauseSwitch", () => {
  it("has its label and title, and is never greyed at rest", () => {
    render(<PauseSwitch cardId="c1" on={false} />);
    const sw = screen.getByRole("switch", { name: "Pause before the planner" });
    expect(sw).toBeEnabled();
    expect(sw).not.toBeChecked();
    expect(sw.closest("label")).toHaveAttribute(
      "title",
      "When it's on, the next sign-off leaves the card in Plan, paused, until you press Resume. It turns off once it has paused the card.",
    );
  });

  it("names the developer and Build on a route that leaves out Plan", () => {
    render(<PauseSwitch cardId="c1" on developer />);
    const sw = screen.getByRole("switch", { name: "Pause before the developer" });
    expect(sw).toBeChecked();
    expect(sw.closest("label")).toHaveAttribute("title", pauseTitle("developer"));
    expect(pauseTitle("developer")).toContain("leaves the card in Build, paused");
  });

  it("flips at once, calls the api, and greys only during its own call", async () => {
    let done!: () => void;
    const spy = vi.spyOn(api, "setPauseBeforePlanner").mockImplementation(
      () => new Promise((resolve) => { done = () => resolve({} as never); }),
    );
    render(<PauseSwitch cardId="c1" on={false} />);
    await userEvent.click(screen.getByRole("switch"));
    expect(spy).toHaveBeenCalledWith("c1", true);
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByRole("switch")).toBeDisabled();
    done();
    await waitFor(() => expect(screen.getByRole("switch")).toBeEnabled());
    expect(screen.getByRole("switch")).toBeChecked();
  });

  it("switches back and shows the server's words under it when refused", async () => {
    vi.spyOn(api, "setPauseBeforePlanner").mockRejectedValue(new Error("Pause before the planner is set in Spec."));
    render(<PauseSwitch cardId="c1" on={false} />);
    await userEvent.click(screen.getByRole("switch"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Pause before the planner is set in Spec.");
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(screen.getByRole("switch")).toBeEnabled();
  });

  it("follows a new value from the card", () => {
    const { rerender } = render(<PauseSwitch cardId="c1" on={false} />);
    rerender(<PauseSwitch cardId="c1" on />);
    expect(screen.getByRole("switch")).toBeChecked();
  });

  it("passes compact to the switch's row", () => {
    const { container } = render(<PauseSwitch cardId="c1" on={false} compact />);
    expect(container.querySelector("label")).toHaveAttribute("data-compact");
  });
});
