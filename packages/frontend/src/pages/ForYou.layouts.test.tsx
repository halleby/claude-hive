// Home in the desktop's three layouts (docs/changelog/2027-01-01-three-desktop-layouts.md): Tightened keeps the projects
// beside the list, Rail leaves them to the rail, and Workbench is the list with the picked card open beside it.
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardSummary, ForYouItem, ProjectSummary } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));
// The rail has tests of its own (components/deskLayout.test.tsx): here the page is what is looked at.
vi.mock("../components/Header", () => ({ Header: () => null }));

import { api } from "../api/client";
import { DESK_LAYOUT_KEY, RAIL_QUERY, resetDeskLayoutForTests, type DeskLayout } from "../components/deskLayout";
import { ForYouProvider } from "../components/forYou";
import { HOME_LAYOUT_KEY, resetHomeLayoutForTests } from "../components/homeLayout";
import { ThemeProvider } from "../components/theme";
import { ForYou } from "./ForYou";

const flux: ProjectSummary = { id: "p", name: "flux", path: "/r/p", trustWarning: false, notify: true, color: "blue", icon: "anchor" };
const card = (id: string, title: string, more: Partial<CardSummary> = {}): CardSummary => ({
  id, projectId: "p", title, lane: "build", state: "working", moveError: null, queuePlace: null, waiting: null,
  turnStatus: null, waitsFor: [], ...more,
});
const waits = (id: string, title: string): ForYouItem => ({
  card: card(id, title, { state: "needs-you" }),
  projectName: "flux", projectColor: "blue", projectIcon: "anchor", since: new Date(Date.now() - 60_000).toISOString(),
  kind: "stuck", text: "It stopped", pending: null, actions: [], app: null, once: null, mockup: null, whatYouGet: null, idea: null,
});

/** A desktop window: wide enough for the rail when `wide`. */
function desktop(wide = true) {
  const matching = wide ? [RAIL_QUERY] : [];
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({ media, matches: matching.includes(media), addEventListener: () => {}, removeEventListener: () => {} })),
  );
}

function show(layout: DeskLayout, items: ForYouItem[]) {
  localStorage.setItem(DESK_LAYOUT_KEY, layout);
  vi.spyOn(api, "board").mockResolvedValue({ projects: [flux], cards: [card("b", "Builds on its own")], chats: [] });
  vi.spyOn(api, "next").mockResolvedValue({ ideas: [], suggestions: [], rankedAt: null, ranking: false, line: null, auto: false });
  vi.spyOn(api, "forYou").mockResolvedValue({ items });
  render(
    <ThemeProvider>
      <MemoryRouter>
        <ForYouProvider>
          <ForYou />
        </ForYouProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  resetDeskLayoutForTests();
  resetHomeLayoutForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  resetDeskLayoutForTests();
  resetHomeLayoutForTests();
});

describe("Home in the desktop's layouts", () => {
  const two = [waits("w1", "First that waits"), waits("w2", "Second that waits")];

  it("Tightened: the list, with the projects and their running cards beside it", async () => {
    desktop();
    show("tightened", two);
    expect(await screen.findByRole("heading", { name: "Quick answers 2" })).toBeInTheDocument();
    const column = await screen.findByRole("complementary", { name: "In progress" });
    expect(await within(column).findByText("Builds on its own")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Needs you" })).toBeNull();
  });

  it("Rail: the list alone, since the rail holds the projects", async () => {
    desktop();
    show("rail", two);
    expect(await screen.findByRole("heading", { name: "Quick answers 2" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("data-rail");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByText("Builds on its own")).toBeNull();
  });

  it("Workbench: the cards that wait as a list, with the first one open beside it, whatever Settings' Home says", async () => {
    desktop();
    localStorage.setItem(HOME_LAYOUT_KEY, "list");
    show("workbench", two);
    const queue = await screen.findByRole("navigation", { name: "Needs you" });
    expect(within(queue).getAllByRole("button").map((button) => button.textContent)).toEqual([
      expect.stringContaining("First that waits"),
      expect.stringContaining("Second that waits"),
    ]);
    expect(within(queue).getAllByRole("button")[0]).toHaveAttribute("aria-current", "true");
    expect(queue.closest("[data-bench]")).not.toBeNull();
    // The open card: its title takes the focus' place, and its journey is the card page's ruler, with the lanes' names.
    const open = screen.getByRole("article", { name: "First that waits" });
    expect(within(open).getByRole("list", { name: "Lanes" })).toBeInTheDocument();
    // No group headings, and no projects column: the rail has them.
    expect(screen.queryByRole("heading", { name: /Quick answers/ })).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("Workbench in a window too narrow for the rail: Home follows Settings' Home, with the projects beside the list", async () => {
    desktop(false);
    show("workbench", two);
    expect(await screen.findByRole("heading", { name: "Quick answers 2" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Needs you" })).toBeNull();
    expect(await screen.findByRole("complementary", { name: "In progress" })).toBeInTheDocument();
  });

  it("Workbench with nothing waiting: the projects are the page, as in the list", async () => {
    desktop();
    show("workbench", []);
    const page = await screen.findByRole("complementary", { name: "Projects" });
    expect(await within(page).findByRole("region", { name: "flux" })).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs you")).toBeNull();
  });
});
