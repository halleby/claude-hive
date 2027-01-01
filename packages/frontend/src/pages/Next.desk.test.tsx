// The Next page on the desktop and on a phone (docs/changelog/2027-01-01-three-desktop-layouts.md): on the desktop Auto
// mode stands in the head and a row's buttons are compact; a phone keeps the switch under the head with its words, and
// its small buttons.
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextView } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {}, useStreamOpen: () => {}, subscribe: () => () => {}, onStreamOpen: () => () => {},
}));
vi.mock("../components/Header", () => ({ Header: () => null }));

import { api } from "../api/client";
import { PHONE_QUERY } from "../components/phone";
import { ProjectFilterProvider } from "../components/projectFilterContext";
import { Next } from "./Next";

const view: NextView = {
  ideas: [{ cardId: "c1", projectId: "p1", title: "Idea 1", reason: "Reason 1" }],
  suggestions: [{ id: "s1", projectId: "p1", title: "Work 1", text: "Do work 1.", source: "docs/TODO.md: Work 1" }],
  rankedAt: new Date().toISOString(), ranking: false, line: null, auto: false,
};

function show(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({ media, matches: phone && media === PHONE_QUERY, addEventListener: () => {}, removeEventListener: () => {} })),
  );
  vi.spyOn(api, "next").mockResolvedValue(view);
  render(
    <MemoryRouter>
      <ProjectFilterProvider>
        <Next />
      </ProjectFilterProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

/** The title's row, where the page's own actions stand. */
const head = () => screen.getByRole("heading", { level: 1, name: "Next" }).parentElement!;
const WHAT_IT_DOES = /When a project has no card from Refine through Ship/;

describe("the Next page on the desktop", () => {
  it("has Auto mode in its head, with what it does as the switch's tooltip", async () => {
    show(false);
    const toggle = await within(head()).findByRole("switch", { name: "Auto mode" });
    expect(toggle.closest("label")).toHaveAttribute("title", expect.stringMatching(WHAT_IT_DOES));
    expect(screen.queryByText(WHAT_IT_DOES)).toBeNull();
    expect(screen.getAllByRole("switch")).toHaveLength(1);
  });

  it("draws Start, Add and Decline as compact buttons", async () => {
    show(false);
    for (const name of ["Start", "Add", "Decline"]) {
      const button = await screen.findByRole("button", { name });
      expect(button).toHaveAttribute("data-compact");
      expect(button).not.toHaveAttribute("data-size");
    }
  });

  it("keeps the line that says a Decline is for good", async () => {
    show(false);
    expect(await screen.findByText("Add makes it an idea. Decline drops it for good.")).toBeInTheDocument();
  });
});

describe("the Next page on a phone", () => {
  it("keeps Auto mode under the head, with its words, and the small buttons", async () => {
    show(true);
    const toggle = await screen.findByRole("switch", { name: "Auto mode" });
    expect(head().contains(toggle)).toBe(false);
    expect(screen.getByText(WHAT_IT_DOES)).toBeInTheDocument();
    for (const name of ["Start", "Add", "Decline"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("data-size", "sm");
    }
  });
});
