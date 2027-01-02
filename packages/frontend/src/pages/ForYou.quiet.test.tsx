import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, CardSummary, ForYouItem, NextIdea, ProjectChatSummary, ProjectSummary } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { ForYouProvider, useForYou } from "../components/forYou";
import { resetHomeLayoutForTests } from "../components/homeLayout";
import { ThemeProvider } from "../components/theme";
import { ForYou } from "./ForYou";

// docs/changelog/2026-12-26-quiet-home-shows-the-projects.md
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY - 60_000).toISOString();

const project = (id: string, name: string, path = `/r/${id}`): ProjectSummary => ({
  id, name, path, trustWarning: false, notify: true, color: "blue", icon: "anchor",
});
const card = (id: string, projectId: string, lane: CardSummary["lane"], more: Partial<CardSummary> = {}): CardSummary => ({
  id, projectId, title: `Title ${id}`, lane, state: "working", moveError: null, queuePlace: null, waiting: null,
  turnStatus: null, waitsFor: [], ...more,
});
const chat = (id: string, projectId: string, days: number): ProjectChatSummary => ({
  id, projectId, title: `Chat ${id}`, state: "idle", updatedAt: daysAgo(days),
});
const landed = (id: string, projectId: string, days: number, more: Partial<CardSummary> = {}) =>
  card(id, projectId, "done", { landedAt: daysAgo(days), ...more });

const stuck: ForYouItem = {
  card: card("w", "p", "build", { state: "needs-you" }),
  projectName: "flux", projectColor: "blue", projectIcon: "anchor", since: daysAgo(1), kind: "stuck", text: "It stopped",
  pending: null, actions: [], app: null, once: null, mockup: null, whatYouGet: null, idea: null,
};

const flux = project("p", "flux");
const hive = project("q", "hive");

function Reload() {
  const { reload } = useForYou();
  return <button type="button" onClick={() => void reload()}>Reload</button>;
}

function show(board: Partial<BoardResponse>, { items = [], ideas = [], at = "/" }: { items?: ForYouItem[]; ideas?: NextIdea[]; at?: string } = {}) {
  vi.spyOn(api, "board").mockResolvedValue({ projects: [flux, hive], cards: [], chats: [], ...board });
  vi.spyOn(api, "next").mockResolvedValue({ ideas, suggestions: [], rankedAt: null, ranking: false, line: null, auto: false });
  const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items });
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[at]}>
        <ForYouProvider>
          <Reload />
          <ForYou />
        </ForYouProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  return forYou;
}

const page = () => screen.findByRole("complementary", { name: "Projects" });
const row = async (name: string) => within(await page()).findByRole("region", { name });
/** The columns' names over the rows, as the eye reads them. */
const heads = async () => [...(await page()).querySelectorAll("[class*=heads] > *")].map((head) => head.textContent);
const titles = (list: HTMLElement) => within(list).getAllByRole("link").map((link) => link.querySelector("[title]")?.textContent);

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetHomeLayoutForTests();
});

describe("a quiet Home", () => {
  it("is its projects, each with its newest three landed cards and chats, and says nowhere that there is nothing", async () => {
    show({
      cards: [
        landed("d1", "p", 9), landed("d2", "p", 2), landed("d3", "p", 5), landed("d4", "p", 1),
        landed("gone", "p", 0, { dropped: { from: "check" } as unknown as CardSummary["dropped"] }),
      ],
      chats: [chat("old", "p", 8), chat("new", "p", 3)],
    });
    const mine = await row("flux");
    const cards = await within(mine).findByRole("list", { name: "flux, landed" });
    expect(titles(cards)).toEqual(["Title d4", "Title d2", "Title d3"]);
    expect(within(cards).getAllByRole("link")[0]).toHaveAttribute("href", "/cards/d4");
    expect(cards.textContent).toContain("1 d ago");
    const chats = within(mine).getByRole("list", { name: "flux, chats" });
    expect(titles(chats)).toEqual(["Chat new", "Chat old"]);
    expect(within(chats).getAllByRole("link")[0]).toHaveAttribute("href", "/projects/p/chat/new");
    expect(await heads()).toEqual(["Projects", "Landed", "Chats"]);
    // The other project has only its name, which opens its page, Chat and Ideas.
    expect(within(await row("hive")).getAllByRole("link").map((link) => link.textContent)).toEqual(["hive", "Chat", "Ideas"]);
    expect(document.querySelector("main")).toHaveAttribute("data-quiet");
    expect(screen.queryByText("Nothing in progress.")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Fold / })).toBeNull();
  });

  it("shows what works and what is next in one column, named for what it holds", async () => {
    const ideas = [{ cardId: "i", projectId: "q", title: "Search in Done", reason: "Small and ready." }] as NextIdea[];
    show({ cards: [card("b", "p", "build"), card("i", "q", "ideas")] }, { ideas });
    expect(await within(await row("flux")).findByRole("link", { name: "Title b, Build, working" })).toBeInTheDocument();
    const next = await within(await row("hive")).findByRole("link", { name: "Search in Done" });
    expect(next).toHaveAttribute("href", "/cards/i");
    expect(within(await row("hive")).getByText("Small and ready.")).toBeInTheDocument();
    expect(await heads()).toEqual(["Projects", "In progress and next"]);
  });

  it("names the column In progress or Next when it holds only the one", async () => {
    show({ cards: [card("b", "p", "build")] });
    await within(await row("flux")).findByRole("link", { name: "Title b, Build, working" });
    expect(await heads()).toEqual(["Projects", "In progress"]);
  });

  it("gives the page back to the list when an entry arrives", async () => {
    const forYou = show({ cards: [stuck.card, landed("d", "p", 1)] });
    await row("flux");
    forYou.mockResolvedValue({ items: [stuck] });
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(await screen.findByRole("link", { name: "Title w" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "In progress" })).toBeInTheDocument();
    expect(document.querySelector("main")).not.toHaveAttribute("data-quiet");
    expect(screen.queryByRole("list", { name: "flux, landed" })).toBeNull();
  });

  it("puts a dragged project back when an entry arrives, since the column moves to the side under the drag", async () => {
    const save = vi.spyOn(api, "reorderProjects");
    const forYou = show({ cards: [stuck.card] });
    await row("flux");
    const grip = screen.getByRole("button", { name: "Move flux" });
    const at = (clientY: number) => ({ pointerId: 1, clientX: 10, clientY });
    fireEvent.pointerDown(grip, { ...at(20), button: 0 });
    fireEvent.pointerMove(grip, at(40));
    expect(await page()).toHaveAttribute("data-dragging");
    forYou.mockResolvedValue({ items: [stuck] });
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    const column = await screen.findByRole("complementary", { name: "In progress" });
    expect(column).not.toHaveAttribute("data-dragging");
    expect(column.querySelector("[inert]")).toBeNull();
    fireEvent.pointerUp(grip, at(40));
    expect(save).not.toHaveBeenCalled();
  });

  it("has Next in the page for a screen reader when the column's name says it to the eye", async () => {
    const ideas = [{ cardId: "i", projectId: "q", title: "Search in Done", reason: "Small and ready." }] as NextIdea[];
    show({ cards: [card("i", "q", "ideas")] }, { ideas });
    const next = await within(await row("hive")).findByRole("link", { name: "Search in Done" });
    expect(next.closest("p")).toHaveTextContent("Next: Search in Done");
    expect(await heads()).toEqual(["Projects", "Next"]);
  });

  it("draws no projects until the list has loaded, so they don't change sides", async () => {
    const forYou = show({});
    expect(screen.queryByRole("complementary")).toBeNull();
    await waitFor(() => expect(forYou).toHaveBeenCalled());
    expect(await page()).toBeInTheDocument();
  });

  it("gives a folder's row its projects' newest landed cards, and no cards in progress", async () => {
    show({
      projects: [project("h", "claude-hive", "C:\\code\\claude-hive"), project("a", "claudoes", "C:\\code\\clau-apps\\claudoes"), project("b", "claufocus", "C:\\code\\clau-apps\\claufocus")],
      cards: [landed("a1", "a", 4), landed("b1", "b", 2), card("a2", "a", "build")],
    });
    const list = await screen.findByRole("list", { name: "clau-apps, landed" });
    expect(titles(list)).toEqual(["Title b1", "Title a1"]);
    expect(screen.queryByRole("link", { name: "Title a2, Build, working" })).toBeNull();
  });

  it("leaves One at a time as it is", async () => {
    localStorage.setItem("hive.homeLayout", "one");
    resetHomeLayoutForTests();
    show({ cards: [landed("d", "p", 1)] });
    expect(await screen.findByRole("complementary", { name: "In progress" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "flux, landed" })).toBeNull();
  });
});
