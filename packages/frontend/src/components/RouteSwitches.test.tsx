import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardRoute, CardSummary } from "@hive/shared";
import { api } from "../api/client";
import { PutBackLine, RouteSwitches } from "./RouteSwitches";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const route: CardRoute = {
  route: "spec",
  reason: "Small.",
  recommended: [{ lane: "plan", reason: "One file changes." }],
  skip: ["plan"],
};

describe("RouteSwitches", () => {
  it("shows a switch each for Plan, Check and Try it, in that order, on while the card takes the lane", () => {
    render(<RouteSwitches cardId="c1" route={route} />);
    const order = screen.getAllByRole("switch").map((s) => s.closest("label")!.textContent);
    expect(order).toHaveLength(3);
    expect(order[0]).toMatch(/^Plan/);
    expect(order[1]).toMatch(/^Check/);
    expect(order[2]).toMatch(/^Try it/);
    expect(screen.getByRole("switch", { name: "Plan" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Check" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Try it" })).toBeChecked();
  });

  it("shows a recommended skip as Leave out (Recommended) with its reason", () => {
    render(<RouteSwitches cardId="c1" route={route} />);
    expect(screen.getAllByText(/Leave out \(Recommended\)/)).toHaveLength(1);
    expect(screen.getByRole("switch", { name: "Plan" })).toHaveAccessibleDescription(/One file changes\./);
  });

  it("calls setRoute with the new skip in board order, waits while it runs, then reloads", async () => {
    let finish!: (card: CardSummary) => void;
    const spy = vi.spyOn(api, "setRoute").mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const onChanged = vi.fn();
    render(<RouteSwitches cardId="c1" route={{ ...route, skip: ["tryit"] }} onChanged={onChanged} />);
    await userEvent.click(screen.getByRole("switch", { name: "Plan" }));
    expect(spy).toHaveBeenCalledWith("c1", ["plan", "tryit"]);
    for (const s of screen.getAllByRole("switch")) expect(s).toBeDisabled();
    finish({} as CardSummary);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    for (const s of screen.getAllByRole("switch")) expect(s).toBeEnabled();
  });

  it("turns a lane back on by dropping it from the skip", async () => {
    const spy = vi.spyOn(api, "setRoute").mockResolvedValue({} as CardSummary);
    render(<RouteSwitches cardId="c1" route={{ ...route, skip: ["plan", "check"] }} />);
    await userEvent.click(screen.getByRole("switch", { name: "Plan" }));
    expect(spy).toHaveBeenCalledWith("c1", ["check"]);
  });

  it("shows a refusal inline", async () => {
    vi.spyOn(api, "setRoute").mockRejectedValue(new Error("Spec is signed off."));
    render(<RouteSwitches cardId="c1" route={route} />);
    await userEvent.click(screen.getByRole("switch", { name: "Check" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Spec is signed off.");
  });

  it("shows nothing without a route", () => {
    const { container } = render(<RouteSwitches cardId="c1" route={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("PutBackLine", () => {
  it("names what is left out and puts one lane back", async () => {
    const spy = vi.spyOn(api, "setRoute").mockResolvedValue({} as CardSummary);
    render(<PutBackLine cardId="c1" route={{ ...route, skip: ["plan", "tryit"] }} signedOffBefore={false} />);
    expect(screen.getByText("Leaves out Plan and Try it.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Put back Plan" }));
    expect(spy).toHaveBeenCalledWith("c1", ["tryit"]);
  });

  it("is hidden once signed off, or with nothing left out", () => {
    const { container } = render(<PutBackLine cardId="c1" route={route} signedOffBefore />);
    expect(container).toBeEmptyDOMElement();
    cleanup();
    const again = render(<PutBackLine cardId="c1" route={{ ...route, skip: [] }} signedOffBefore={false} />);
    expect(again.container).toBeEmptyDOMElement();
  });
});
