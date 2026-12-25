import { cleanup, render, screen, within } from "@testing-library/react";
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
import { folderCounts } from "./FolderRow";
import { FOLDED_PROJECTS_KEY, resetFoldedProjects } from "./foldedProjects";
import { ForYouProvider } from "./forYou";
import type { Receipts } from "./homeReceipt";
import { HOME_BY_KEY, PhoneHome } from "./PhoneHome";
import { ProjectFilterProvider } from "./projectFilterContext";
import { pausedDay } from "./waitWords";

// The phone's By project (docs/changelog/2026-12-25-phone-projects-in-one-panel.md).
const project = (id: string, name: string, path: string): ProjectSummary => ({
  id, name, path, trustWarning: false, notify: true, color: "blue", icon: "anchor",
});
const projects = [
  project("p1", "claude-hive", "C:/code/claude-hive"),
  project("p2", "a", "C:/code/clau-apps/a"),
  project("p3", "b", "C:/code/clau-apps/b"),
];
const card = (id: string, projectId: string, lane: CardSummary["lane"], state: CardSummary["state"], rest: Partial<CardSummary> = {}): CardSummary => ({
  id, projectId, title: `Card ${id}`, lane, state, moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [], ...rest,
});
const entry = (id: string, projectId: string, lane: CardSummary["lane"] = "tryit"): ForYouItem => ({
  card: card(id, projectId, lane, "needs-you"),
  projectName: projects.find((p) => p.id === projectId)!.name,
  projectColor: "blue", projectIcon: "anchor", since: "2026-11-27T10:00:00Z", kind: lane === "ideas" ? "ready" : "try-it",
  text: `Text ${id}`, pending: null, actions: [], app: null, once: null, mockup: null, whatYouGet: null, idea: null,
});
const chat = (id: string, projectId: string, rest: Partial<ProjectChatSummary>) =>
  ({ id, projectId, title: "Sizes", state: "idle", updatedAt: "2026-11-27T10:00:00Z", ...rest }) as ProjectChatSummary;

function show(url: string, { items = [], cards = [], chats = [], next, receipts }: {
  items?: ForYouItem[]; cards?: CardSummary[]; chats?: ProjectChatSummary[]; next?: NextIdea[]; receipts?: Receipts;
} = {}) {
  vi.spyOn(api, "forYou").mockResolvedValue({ items });
  vi.spyOn(api, "board").mockResolvedValue({ projects, cards, chats } as unknown as BoardResponse);
  render(
    <MemoryRouter initialEntries={[url]}>
      <ProjectFilterProvider>
        <ForYouProvider>
          <PhoneHome
            openEntries={{ isOpen: () => false, setOpen: () => {} }}
            nowMs={Date.parse("2026-11-27T11:00:00Z")}
            next={next && new Map(next.map((idea) => [idea.projectId, idea]))}
            receipts={receipts}
          />
        </ForYouProvider>
      </ProjectFilterProvider>
    </MemoryRouter>,
  );
}
const PAUSED = { paused: { since: "2026-11-20T10:00:00Z" } } as Partial<CardSummary>;

beforeEach(() => {
  localStorage.clear();
  resetFoldedProjects();
  localStorage.setItem(HOME_BY_KEY, "project");
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the phone's By project", () => {
  it("has a Folders part, then the loose projects, with no fold, no line and no Nothing in progress", async () => {
    show("/");
    const folder = await screen.findByRole("region", { name: "clau-apps" });
    const loose = screen.getByRole("region", { name: "claude-hive" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Folders", "Projects1"]);
    expect(folder.compareDocumentPosition(loose) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(Fold|Unfold) / })).toBeNull();
    expect(screen.queryByText("Nothing in progress.")).toBeNull();
    expect(document.querySelector("main hr")).toBeNull();
  });

  it("shows a project the desktop's column has folded", async () => {
    localStorage.setItem(FOLDED_PROJECTS_KEY, JSON.stringify(["p1"]));
    resetFoldedProjects();
    show("/", { cards: [card("w", "p1", "build", "working")] });
    expect(await screen.findByRole("link", { name: /^Card w/ })).toBeVisible();
  });

  it("lights a folder's tag with the number of entries that wait in it, and counts paused cards apart", async () => {
    show("/", {
      items: [entry("e", "p2"), entry("f", "p3")],
      cards: [card("e", "p2", "tryit", "needs-you"), card("f", "p3", "tryit", "needs-you"), card("x", "p2", "tryit", "working", PAUSED)],
    });
    const link = await screen.findByRole("link", { name: "Open clau-apps: 2 projects · 2 in progress · 1 paused, 2 need you" });
    expect(link).toHaveAttribute("href", "/?folder=clau-apps");
    expect(link.querySelector("[data-lamp]")!.textContent).toBe("2");
  });

  it("lights the tag with no number while a chat asks and Home's entries don't have it yet", async () => {
    show("/", { chats: [chat("c", "p2", { state: "asking" })] });
    const link = await screen.findByRole("link", { name: "Open clau-apps: 2 projects, needs you" });
    expect(link.querySelector("[data-lamp]")!.textContent).toBe("");
  });

  it("puts a folder's new reply where the tag stands", async () => {
    show("/", { chats: [chat("c", "p2", { unread: true })] });
    const link = await screen.findByRole("link", { name: "Open clau-apps: 2 projects, a chat replied" });
    expect(link.querySelector("[data-lamp]")).toBeNull();
  });

  it("draws Chat and Ideas as icons that keep their names", async () => {
    show("/", {
      cards: [card("i", "p1", "ideas", "needs-you")],
      chats: [chat("c", "p1", { state: "asking" })],
    });
    const row = await screen.findByRole("region", { name: "claude-hive" });
    const ask = within(row).getByRole("link", { name: "Chat, a question waits" });
    expect(ask).toHaveAttribute("data-asking");
    expect([...ask.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon"))).toEqual(["badges.needs-you", "navigation.chat"]);
    const ideas = within(row).getByRole("link", { name: "Ideas, 1" });
    expect(ideas.querySelector("svg")).toHaveAttribute("data-icon", "navigation.ideas");
    expect(ideas.textContent).toBe("1");
    expect(within(row).queryByText("Chat")).toBeNull();
    expect(within(row).queryByText("Ideas")).toBeNull();
  });

  it("names a quiet row's icons Chat and Ideas", async () => {
    show("/");
    const row = await screen.findByRole("region", { name: "claude-hive" });
    expect(within(row).getByRole("link", { name: "Chat" })).toBeTruthy();
    expect(within(row).getByRole("link", { name: "Ideas" })).toBeTruthy();
  });

  it("puts what waits in a folder first, over its projects, and not in their rows again", async () => {
    show("/?folder=clau-apps", {
      items: [entry("e", "p2")],
      cards: [card("e", "p2", "tryit", "needs-you"), card("t", "p2", "build", "working")],
    });
    const text = await screen.findByText("Text e");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["clau-apps", "Needs you1", "Projects2"]);
    const row = screen.getByRole("region", { name: "a" });
    expect(text.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(row).queryByText("Text e")).toBeNull();
    expect(within(row).getByRole("link", { name: /^Card t/ })).toBeTruthy();
  });

  it("keeps the last press's line in a folder with nothing left to wait, with no 0 and no hand", async () => {
    const receipt = { key: "e", title: "Card e", text: "Signed off.", group: "quick", projectId: "p2", after: [] } as Receipts["receipt"];
    show("/?folder=clau-apps", { receipts: { receipt, note: () => {} } });
    expect(await screen.findByText("Signed off.")).toBeTruthy();
    const title = screen.getByRole("heading", { level: 2, name: "Needs you" });
    expect(title.querySelector("svg")).toBeNull();
  });

  it("keeps a loose project's own entries in its row", async () => {
    show("/", { items: [entry("e", "p1")], cards: [card("e", "p1", "tryit", "needs-you")] });
    expect(await within(await screen.findByRole("region", { name: "claude-hive" })).findByText("Text e")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Needs you/ })).toBeNull();
  });

  it("leaves out a Next line whose idea already waits as an entry", async () => {
    const idea = (cardId: string, projectId: string): NextIdea => ({ cardId, projectId, title: `Idea ${cardId}`, reason: null });
    show("/?folder=clau-apps", {
      items: [entry("e", "p2", "ideas")],
      cards: [card("e", "p2", "ideas", "needs-you")],
      next: [idea("e", "p2"), idea("n", "p3")],
    });
    expect((await screen.findByRole("link", { name: "Idea n" })).parentElement!.textContent).toBe("Next: Idea n");
    await screen.findByText("Text e");
    expect(screen.queryByRole("link", { name: "Idea e" })).toBeNull();
  });

  it("says a paused card's lane and since when on one line", async () => {
    show("/", { cards: [card("x", "p1", "tryit", "working", PAUSED)] });
    const link = await screen.findByRole("link", { name: /^Card x/ });
    expect(link.closest("[data-row]")).not.toBeNull();
    expect(link.closest("[data-row]")!.textContent).toContain("Try it · Paused since 20 Nov");
  });
});

describe("the words", () => {
  it("counts a folder's cards, and says nothing in progress only when asked to", () => {
    expect(folderCounts(13, { inProgress: 4, paused: 0 })).toBe("13 projects · 4 in progress");
    expect(folderCounts(13, { inProgress: 1, paused: 10 })).toBe("13 projects · 1 in progress · 10 paused");
    expect(folderCounts(13, { inProgress: 0, paused: 2 })).toBe("13 projects · 2 paused");
    expect(folderCounts(1, { inProgress: 0, paused: 0 })).toBe("1 project · nothing in progress");
    expect(folderCounts(1, { inProgress: 0, paused: 0 }, "")).toBe("1 project");
  });

  it("gives a pause of today its time, and an older one its day", () => {
    const now = new Date(2026, 11, 25, 18, 0);
    expect(pausedDay(new Date(2026, 11, 25, 14, 2).toISOString(), now)).toMatch(/^14[:.]02$/);
    expect(pausedDay(new Date(2026, 11, 15, 14, 2).toISOString(), now)).toBe("15 Dec");
    expect(pausedDay("", now)).toBe("");
  });
});
