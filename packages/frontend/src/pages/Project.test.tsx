import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, CardSummary, HiveEvent, NextView, ProjectChatSummary, ProjectSummary } from "@hive/shared";

const listeners = new Set<(event: HiveEvent) => void>();
vi.mock("../api/events", async () => {
  const { useEffect, useRef } = await import("react");
  return {
    useHiveEvents: (handler: (event: HiveEvent) => void) => {
      const ref = useRef(handler);
      ref.current = handler;
      useEffect(() => {
        const listener = (event: HiveEvent) => ref.current(event);
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      }, []);
    },
    useStreamOpen: () => {},
    subscribe: () => () => {},
    onStreamOpen: () => () => {},
  };
});

import { api } from "../api/client";
import { NewIdeaProvider } from "../components/newIdeaContext";
import { PROJECT_FILTER_KEY, ProjectFilterProvider } from "../components/projectFilterContext";
import { otherIdeas, Project, stateWords } from "./Project";

const emit = (event: HiveEvent) => act(async () => listeners.forEach((listener) => listener(event)));

const project = (id: string, name: string): ProjectSummary => ({
  id, name, path: `/r/${id}`, trustWarning: false, notify: true, color: "blue", icon: "anchor",
});
const card = (id: string, title: string, lane: CardSummary["lane"], state: CardSummary["state"] = "working", over: Partial<CardSummary> = {}): CardSummary => ({
  id, projectId: "p1", title, lane, state, moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [], ...over,
});
const chat = (id: string, title: string, over: Partial<ProjectChatSummary> = {}): ProjectChatSummary =>
  ({ id, projectId: "p1", title, state: "idle", updatedAt: new Date(Date.now() - 7_200_000).toISOString(), ...over }) as ProjectChatSummary;
const view = (over: Partial<NextView> = {}): NextView =>
  ({ ideas: [], suggestions: [], rankedAt: null, ranking: false, line: null, auto: false, ...over }) as NextView;

const flux = project("p1", "flux");
const hive = project("p2", "hive");
let board: BoardResponse;

beforeEach(() => {
  localStorage.clear();
  listeners.clear();
  board = { projects: [flux, hive], cards: [], chats: [] };
  vi.spyOn(api, "board").mockImplementation(async () => board);
  vi.spyOn(api, "next").mockResolvedValue(view());
  vi.spyOn(api, "projectAbout").mockResolvedValue({ about: null });
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  vi.spyOn(api, "usage").mockRejectedValue(new Error("no usage"));
  vi.spyOn(api, "settings").mockRejectedValue(new Error("no settings"));
  vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [] });
});
afterEach(() => vi.restoreAllMocks());

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderPage(path = "/projects/p1") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProjectFilterProvider>
        <NewIdeaProvider>
          <Routes>
            <Route path="/projects/:projectId" element={<Project />} />
            <Route path="*" element={<Where />} />
          </Routes>
        </NewIdeaProvider>
      </ProjectFilterProvider>
    </MemoryRouter>,
  );
}

/** The page's own part: the header names projects too. */
const main = () => within(screen.getByRole("main"));
const panel = (name: string) => within(main().getByRole("heading", { name, level: 2 }).closest("section")!);
const titles = (name: string) => panel(name).getAllByRole("listitem").map((item) => item.querySelector("a")!.textContent);

describe("a project's page", () => {
  it("says what the project is and how it stands, under its name", async () => {
    vi.mocked(api.projectAbout).mockResolvedValue({ about: "flux prints labels." });
    board.cards = [
      card("a", "Font size", "refine", "needs-you"), card("b", "Preview", "build"), card("c", "Queue", "check"),
      card("d", "Old one", "done", "working", { landedAt: "2026-01-01T10:00:00Z" }),
      card("e", "Undo", "done", "working", { landedAt: new Date(Date.now() - 3 * 3_600_000).toISOString() }),
    ];
    renderPage();
    expect(await screen.findByRole("heading", { name: "flux", level: 1 })).toBeInTheDocument();
    expect(await main().findByText("flux prints labels.")).toBeInTheDocument();
    expect(main().getByText("1 needs you · 2 working")).toBeInTheDocument();
    expect(main().getByRole("link", { name: "Undo" })).toHaveAttribute("href", "/cards/e");
    expect(main().getByText(/3 h ago/)).toBeInTheDocument();
    expect(api.projectAbout).toHaveBeenCalledWith("p1");
  });

  it("counts an idea whose cards are on main among what needs you", async () => {
    board.cards = [card("r", "Phase 2", "ideas", "working", { waitsFor: [{ id: "d", title: "Phase 1", lane: "done", project: null }] })];
    renderPage();
    expect(await main().findByText("1 needs you")).toBeInTheDocument();
  });

  it("keeps an event that arrives while the board is still being read", async () => {
    // The Projects filter reads the board too, so every read is answered.
    const answers: ((read: BoardResponse) => void)[] = [];
    vi.mocked(api.board).mockImplementation(() => new Promise((done) => answers.push(done)));
    renderPage();
    await emit({ type: "card.updated", card: card("a", "Font size", "build") });
    const read = { ...board, cards: [card("a", "Font size", "plan")] };
    await act(async () => answers.forEach((answer) => answer(read)));
    expect(panel("In progress").getByText("Build · Working")).toBeInTheDocument();
  });

  it("shows only what there is: a project with nothing has Chats and Ideas, and no line that says there is nothing", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "flux", level: 1 });
    expect(main().getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Chats", "Ideas"]);
    expect(main().queryByText(/nothing|no chats|no ideas/i)).toBeNull();
    expect(panel("Chats").getByRole("link", { name: "New chat" })).toHaveAttribute("href", "/projects/p1/chat");
  });

  it("lists its cards in progress with what wants you first, then the furthest, and no other project's", async () => {
    board.cards = [
      card("a", "In refine", "refine"), card("b", "In build", "build"), card("c", "Stopped plan", "plan", "stopped"),
      card("x", "Another project's", "build", "working", { projectId: "p2" }), card("i", "An idea", "ideas"),
    ];
    renderPage();
    await screen.findByRole("heading", { name: "In progress" });
    expect(panel("In progress").getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Stopped planPlan · Stopped", "In buildBuild · Working", "In refineRefine · Working",
    ]);
  });

  it("lists its chats newest first, each with its state or its age, and the rest on a press", async () => {
    board.chats = [
      chat("old", "Old talk"),
      chat("asks", "Ink levels", { state: "asking", updatedAt: "2099-01-01T00:00:00Z" }),
      chat("new", "Printers", { unread: true, updatedAt: "2098-01-01T00:00:00Z" }),
      ...Array.from({ length: 10 }, (_, at) => chat(`m${at}`, `More ${at}`, { updatedAt: "2020-01-01T00:00:00Z" })),
      chat("x", "Another project's", { projectId: "p2" }),
    ];
    renderPage();
    await screen.findByText("Ink levels");
    const rows = panel("Chats").getAllByRole("listitem");
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveTextContent("Ink levelsA question waits");
    expect(within(rows[1]!).getByRole("img", { name: "A new reply" })).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent("Old talk2 h ago");
    await userEvent.click(panel("Chats").getByRole("button", { name: "Show 3 more" }));
    expect(panel("Chats").getAllByRole("listitem")).toHaveLength(13);
    expect(panel("Chats").queryByRole("button", { name: /Show/ })).toBeNull();
    expect(panel("Chats").queryByText("Another project's")).toBeNull();
  });

  it("names its next idea once, and lists the others in Next's order, those that wait last", async () => {
    board.cards = [
      card("w", "Phase 2", "ideas", "working", { waitsFor: [{ id: "b", title: "Phase 1", lane: "build", project: null }] }),
      card("i1", "First in the board", "ideas"), card("i2", "Ranked first", "ideas"), card("o", "Another project's", "ideas", "working", { projectId: "p2" }),
    ];
    vi.mocked(api.next).mockResolvedValue(view({
      ideas: [
        { cardId: "o", projectId: "p2", title: "Another project's", reason: "Small." },
        { cardId: "i2", projectId: "p1", title: "Ranked first", reason: "Nothing waits for it." },
        { cardId: "i1", projectId: "p1", title: "First in the board", reason: "Later." },
      ],
    }));
    renderPage();
    await screen.findByRole("heading", { name: "Next" });
    expect(titles("Next")).toEqual(["Ranked first"]);
    expect(panel("Next").getByText("Nothing waits for it.")).toBeInTheDocument();
    expect(titles("Ideas").filter((title) => title !== "Phase 1")).toEqual(["First in the board", "Phase 2"]);
    expect(panel("Ideas").getByText(/Waits for/)).toBeInTheDocument();
    expect(panel("Ideas").getByRole("link", { name: "All 3 ideas" })).toHaveAttribute("href", "/projects/p1/ideas");
  });

  it("starts the next idea, says where it went, and names it no longer once the board has moved it", async () => {
    board.cards = [card("i1", "Ranked first", "ideas")];
    vi.mocked(api.next).mockResolvedValue(view({ ideas: [{ cardId: "i1", projectId: "p1", title: "Ranked first", reason: "Small." }] }));
    const move = vi.spyOn(api, "moveCard").mockResolvedValue({} as never);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Start" }));
    expect(move).toHaveBeenCalledWith("i1", { lane: "refine" });
    expect(main().getByRole("status")).toHaveTextContent("“Ranked first” is in Refine now.");
    await emit({ type: "card.updated", card: card("i1", "Ranked first", "refine") });
    expect(main().queryByRole("heading", { name: "Next" })).toBeNull();
    expect(titles("In progress")).toHaveLength(1);
  });

  it("lists what Next suggests for it alone, with Add and Decline", async () => {
    vi.mocked(api.next).mockResolvedValue(view({
      suggestions: [
        { id: "s1", projectId: "p1", title: "Export to CSV", text: "No way out.", source: "TODO.md" },
        { id: "s2", projectId: "p2", title: "Another project's", text: "Text.", source: "TODO.md" },
      ],
    }));
    const add = vi.spyOn(api, "addSuggestion").mockResolvedValue(view());
    renderPage();
    await screen.findByRole("heading", { name: "Suggested" });
    expect(panel("Suggested").getAllByRole("listitem")).toHaveLength(1);
    await userEvent.click(panel("Suggested").getByRole("button", { name: "Add" }));
    expect(add).toHaveBeenCalledWith("s1");
    expect(main().queryByRole("heading", { name: "Suggested" })).toBeNull();
  });

  it("works for a project the Projects filter hides", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p1"]));
    board.chats = [chat("c", "Printers")];
    renderPage();
    expect(await screen.findByText("Printers")).toBeInTheDocument();
  });

  it("follows the project: a new name, a new card and a chat that goes", async () => {
    board.chats = [chat("c", "Printers")];
    renderPage();
    await screen.findByText("Printers");
    await emit({ type: "project.updated", project: { ...flux, name: "flux 2" } });
    await emit({ type: "card.updated", card: card("n", "New card", "build") });
    await emit({ type: "projectChat.deleted", chatId: "c", projectId: "p1" } as HiveEvent);
    expect(screen.getByRole("heading", { name: "flux 2", level: 1 })).toBeInTheDocument();
    expect(main().getByText("New card")).toBeInTheDocument();
    expect(main().queryByText("Printers")).toBeNull();
  });

  it("says so when there is no such project, and when it is removed while open", async () => {
    renderPage("/projects/nope");
    expect(await screen.findByRole("alert")).toHaveTextContent("No such project.");
    expect(main().getByRole("link", { name: "All projects" })).toHaveAttribute("href", "/projects");
  });

  it("says why when the board can't be read", async () => {
    vi.mocked(api.board).mockRejectedValue(new Error("The hive is away."));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("The hive is away.");
  });
});

describe("its words", () => {
  it("counts the cards by state, and says nothing with none", () => {
    expect(stateWords([])).toBe("");
    expect(stateWords([
      card("a", "A", "refine", "needs-you"), card("b", "B", "spec", "needs-you"), card("c", "C", "build", "stopped"), card("d", "D", "plan"),
      card("e", "E", "plan", "paused", { paused: { since: "2026-12-25T10:00:00Z", stopped: null, leftQueue: false } }),
    ])).toBe("2 need you · 1 stopped · 1 working · 1 paused");
  });

  it("lists every idea, in the board's order, while Next has no answer", () => {
    expect(otherIdeas([card("a", "A", "ideas"), card("b", "B", "build"), card("c", "C", "ideas")], []).map((one) => one.id)).toEqual(["a", "c"]);
  });
});
