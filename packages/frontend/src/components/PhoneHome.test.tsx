import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, CardSummary, ForYouItem, ProjectChatSummary, ProjectSummary } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { ForYouProvider } from "./forYou";
import { PhoneHome, HOME_BY_KEY } from "./PhoneHome";
import { ProjectFilterProvider } from "./projectFilterContext";

const project = (id: string, name: string, color: ProjectSummary["color"]): ProjectSummary => ({
  id,
  name,
  path: `/r/${id}`,
  trustWarning: false,
  notify: true,
  color,
});
const card = (id: string, projectId: string, lane: CardSummary["lane"], state: CardSummary["state"] = "working"): CardSummary => ({
  id,
  projectId,
  title: `Card ${id}`,
  lane,
  state,
  moveError: null,
  queuePlace: null,
  waiting: null,
  turnStatus: null,
  waitsFor: null,
});
const entry = (id: string, projectId: string): ForYouItem => ({
  card: card(id, projectId, "tryit", "needs-you"),
  projectName: projectId === "p1" ? "flux" : "hive",
  projectColor: projectId === "p1" ? "blue" : "green",
  since: "2026-11-27T10:00:00Z",
  kind: "try-it",
  text: `Text ${id}`,
  pending: null,
  actions: [],
  app: null,
  once: null,
  mockup: null,
  whatYouGet: null,
  idea: null,
});

const flux = project("p1", "flux", "blue");
const hive = project("p2", "hive", "green");

function mockData(items: ForYouItem[], board: Partial<BoardResponse>) {
  vi.spyOn(api, "forYou").mockResolvedValue({ items });
  vi.spyOn(api, "board").mockResolvedValue({ projects: [flux, hive], cards: [], chats: [], ...board } as BoardResponse);
}

function show() {
  return render(
    <MemoryRouter>
      <ProjectFilterProvider>
        <ForYouProvider>
          <PhoneHome nowMs={Date.parse("2026-11-27T11:00:00Z")} />
        </ForYouProvider>
      </ProjectFilterProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  // A phone: the project mark shows.
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PhoneHome by status", () => {
  it("shows Needs you and Working with their counts, leaving out a card that has a Home entry", async () => {
    mockData([entry("a", "p1")], {
      cards: [card("a", "p1", "tryit", "needs-you"), card("b", "p1", "build"), card("c", "p2", "plan")],
    });
    show();
    const needs = await screen.findByRole("region", { name: /Needs you/ });
    expect(within(needs).getByRole("heading", { name: "Needs you 1" })).toBeTruthy();
    expect(within(needs).getByText("Text a")).toBeTruthy();
    const working = await screen.findByRole("region", { name: /Working/ });
    await waitFor(() => expect(within(working).getByRole("heading", { name: "Working 2" })).toBeTruthy());
    expect(within(working).getByRole("link", { name: /^Card b/ })).toBeTruthy();
    expect(within(working).getByRole("link", { name: /^Card c/ })).toBeTruthy();
    expect(within(working).queryByRole("link", { name: /^Card a/ })).toBeNull();
    // The tile carries its project.
    expect(within(working).getAllByText("flux")).toHaveLength(1);
  });

  it("says so when nothing is waiting and nothing works", async () => {
    mockData([], {});
    show();
    expect(await screen.findByText("Nothing is waiting for you. Everything is running on its own.")).toBeTruthy();
    expect(await screen.findByText("Nothing is working right now.")).toBeTruthy();
  });

  it("lists each shown project's heading with Chat, its asking form and Ideas", async () => {
    const chats: ProjectChatSummary[] = [
      { id: "ch1", projectId: "p1", title: "Chat", state: "asking", updatedAt: "2026-11-30T10:00:00.000Z" },
    ];
    mockData([], { cards: [card("i1", "p1", "ideas", "needs-you"), card("i2", "p1", "ideas", "needs-you")], chats });
    show();
    const projects = await screen.findByRole("region", { name: "Projects" });
    await waitFor(() => expect(within(projects).getByText("flux")).toBeTruthy());
    expect(within(projects).getByText("hive")).toBeTruthy();
    const chatLinks = within(projects).getAllByRole("link", { name: /Chat/ });
    expect(chatLinks).toHaveLength(2);
    expect(within(projects).getByRole("link", { name: "Ideas, 2" })).toBeTruthy();
    // The asking project's Chat is in its asking form (the heading draws the dot, no ● in the text).
    expect(chatLinks.filter((link) => link.hasAttribute("data-asking"))).toHaveLength(1);
  });
});

describe("PhoneHome by project", () => {
  it("goes in board order: entries, then tiles, or Nothing in progress, and hides the project mark", async () => {
    mockData([entry("a", "p1")], { cards: [card("a", "p1", "tryit", "needs-you"), card("b", "p1", "build")] });
    show();
    await screen.findByText("Text a");
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    await waitFor(() => expect(screen.getAllByRole("region")).toHaveLength(2));
    const sections = screen.getAllByRole("region");
    expect(sections.map((s) => s.getAttribute("aria-label"))).toEqual(["flux", "hive"]);
    const first = sections[0]!;
    const text = first.textContent ?? "";
    expect(text.indexOf("Text a")).toBeGreaterThan(-1);
    expect(text.indexOf("Text a")).toBeLessThan(text.indexOf("Card b"));
    expect(within(sections[1]!).getByText("Nothing in progress.")).toBeTruthy();
    // The heading names the project once; the entry and the tile don't repeat it.
    expect(within(first).getAllByText("flux")).toHaveLength(1);
  });

  it("remembers the choice in hive.homeBy across a remount", async () => {
    mockData([], {});
    const { unmount } = show();
    await userEvent.click(await screen.findByRole("button", { name: "By project" }));
    expect(localStorage.getItem(HOME_BY_KEY)).toBe("project");
    unmount();
    show();
    await waitFor(() => expect(screen.getByRole("button", { name: "By project" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("button", { name: "By status" })).toHaveAttribute("aria-pressed", "false");
  });
});
