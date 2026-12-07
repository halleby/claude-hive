import { createElement } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { describe, expect, it } from "vitest";
import { FROM_FOR_YOU, cameFromForYou, fromHome, homeOf, useBackToHome } from "./fromForYou";

describe("cameFromForYou", () => {
  it("is true for the state For you's entry link passes", () => {
    expect(cameFromForYou(FROM_FOR_YOU)).toBe(true);
    expect(cameFromForYou({ from: "for-you" })).toBe(true);
  });

  it("is false for no state, a string, or any other object", () => {
    expect(cameFromForYou(null)).toBe(false);
    expect(cameFromForYou(undefined)).toBe(false);
    expect(cameFromForYou("for-you")).toBe(false);
    expect(cameFromForYou({})).toBe(false);
    expect(cameFromForYou({ from: "board" })).toBe(false);
  });
});

describe("fromHome", () => {
  // docs/specs/2026-12-06-project-folders-on-home.md, Back to Home.
  it("reads as from Home, and keeps the Home address it was on", () => {
    expect(cameFromForYou(fromHome("/?folder=clau-apps"))).toBe(true);
    expect(homeOf(fromHome("/?folder=clau-apps"))).toBe("/?folder=clau-apps");
  });

  it("reads / for a state from before folders, no state, or an address that isn't the page's own", () => {
    expect(homeOf(FROM_FOR_YOU)).toBe("/");
    expect(homeOf(null)).toBe("/");
    expect(homeOf({ from: "for-you", home: "https://elsewhere" })).toBe("/");
    expect(homeOf({ from: "for-you", home: "//elsewhere" })).toBe("/");
  });
});

describe("useBackToHome", () => {
  function Where() {
    const location = useLocation();
    return createElement("p", { "data-testid": "where" }, location.pathname + location.search);
  }
  function CardPage({ state }: { state: unknown }) {
    const back = useBackToHome("c1", cameFromForYou(state), homeOf(state));
    return createElement("button", { type: "button", onClick: back }, "Lane action");
  }
  function show(state: unknown) {
    render(
      createElement(
        MemoryRouter,
        { initialEntries: ["/cards/c1"] },
        createElement(Where),
        createElement(
          Routes,
          null,
          createElement(Route, { path: "/cards/:id", element: createElement(CardPage, { state }) }),
          createElement(Route, { path: "*", element: null }),
        ),
      ),
    );
  }

  it("goes back to the folder Home was showing after a lane action", async () => {
    show(fromHome("/?folder=clau-apps"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lane action" })));
    expect(screen.getByTestId("where").textContent).toBe("/?folder=clau-apps");
  });

  it("goes back to / for the old state without a Home address", async () => {
    show(FROM_FOR_YOU);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lane action" })));
    expect(screen.getByTestId("where").textContent).toBe("/");
  });
});
