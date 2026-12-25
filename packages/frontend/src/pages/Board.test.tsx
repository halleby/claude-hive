// The Board as an overview (docs/changelog/2026-12-25-board-as-an-overview.md): a panel for each project, a line for each
// card, and nothing that acts on one. What a line shows is BoardProject.test.tsx.
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANES, type BoardResponse, type CardSummary, type HiveEvent, type ProjectSummary } from "@hive/shared";

// Subscribes in an effect, as the real hook does, so the Board and the Projects filter both hear every event.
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
import { PROJECT_FILTER_KEY, ProjectFilterProvider } from "../components/projectFilterContext";
import { Board } from "./Board";

const card = (id: string, lane: CardSummary["lane"], state: CardSummary["state"] = "needs-you"): CardSummary => ({
  id,
  projectId: "p1",
  title: `Card ${id}`,
  lane,
  state,
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
});

const board: BoardResponse = {
  projects: [{ id: "p1", name: "flux", path: "~/work/flux", trustWarning: false, notify: true, color: "blue", icon: "anchor" }],
  cards: [card("i1", "ideas"), card("r1", "refine"), card("b1", "build", "working")],
  chats: [],
};

/** A CSS module's text, read as the styling rules test reads it. */
const css = (name: string) =>
  Object.entries(import.meta.glob<string>("../**/*.module.css", { query: "?raw", import: "default", eager: true })).find(
    ([path]) => path.endsWith(name),
  )![1];

/** One rule's body, from its selector to its closing brace. */
const rule = (source: string, selector: string) =>
  source.slice(source.indexOf(`${selector} {`), source.indexOf("}", source.indexOf(`${selector} {`)));

function emit(event: HiveEvent) {
  act(() => {
    for (const listener of listeners) listener(event);
  });
}

async function renderBoard() {
  const view = render(
    <MemoryRouter>
      <Board />
    </MemoryRouter>,
  );
  await screen.findByText(/1 project/);
  return view;
}

/** Each project's lines, by the names screen readers hear. */
const lines = (name: string) =>
  within(screen.getByRole("region", { name })).queryAllByRole("link", { name: /^Card / }).map((link) => link.getAttribute("aria-label"));

describe("Board", () => {
  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
    vi.spyOn(api, "board").mockResolvedValue(board);
    vi.spyOn(api, "folders").mockResolvedValue({ folders: [], more: 0 });
  });
  afterEach(() => vi.restoreAllMocks());

  it("names the ten lanes once, over the tracks, in order", async () => {
    await renderBoard();
    const names = document.querySelector("main ol")!;
    expect([...names.children].map((li) => li.textContent)).toEqual(LANES.map((lane) => lane.name));
    // For the eye: each line's own name says its lane.
    expect(names.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByText("You ⇄ product owner")).toBeNull();
  });

  it("gives each project a panel with a line per card, and nothing that acts on a card", async () => {
    await renderBoard();
    expect(lines("flux")).toEqual(["Card b1, Build, Working", "Card r1, Refine, Needs you"]);
    const main = within(screen.getByRole("main"));
    expect(main.queryAllByRole("button")).toEqual([]);
    expect(main.queryAllByRole("textbox")).toEqual([]);
    expect(main.queryAllByRole("switch")).toEqual([]);
    expect(document.querySelector('main [draggable="true"]')).toBeNull();
  });

  it("shows the same when storage refuses", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await renderBoard();
    expect(lines("flux")).toHaveLength(2);
  });

  it("keeps the summary line in step with the badges", async () => {
    await renderBoard();
    // The idea doesn't count; Refine does; Build is working.
    expect(screen.getByText("1 project · 2 cards in progress · 1 waiting for you")).toBeInTheDocument();
    emit({ type: "card.updated", card: card("b1", "build", "needs-you") });
    expect(screen.getByText("1 project · 2 cards in progress · 2 waiting for you")).toBeInTheDocument();
    expect(screen.getAllByText("Needs you")).toHaveLength(2);
  });

  it("leaves a project chat that asks to Home: no Chat here, and the same summary", async () => {
    await renderBoard();
    const waiting = "1 project · 2 cards in progress · 1 waiting for you";
    emit({ type: "projectChat.updated", chat: { id: "ch1", projectId: "p1", title: "How", state: "asking", updatedAt: "t" } });
    expect(screen.queryByRole("button", { name: /^Chat/ })).toBeNull();
    expect(screen.getByText(waiting)).toBeInTheDocument();
  });

  it("follows a card into its next lane, and drops a deleted one, without a refetch", async () => {
    await renderBoard();
    emit({ type: "card.updated", card: card("b1", "check", "working") });
    expect(lines("flux")).toEqual(["Card b1, Check, Working", "Card r1, Refine, Needs you"]);
    emit({ type: "card.deleted", cardId: "b1" });
    expect(lines("flux")).toEqual(["Card r1, Refine, Needs you"]);
    expect(api.board).toHaveBeenCalledTimes(1);
  });

  it("keeps the lane names at the top of the window", () => {
    expect(rule(css("Board.module.css"), ".lanes")).toMatch(/position: sticky;/);
  });

  it("says the lane in words on a phone, where the track has no names over it", async () => {
    vi.stubGlobal("matchMedia", (media: string) => ({ matches: media === "(max-width: 40rem)", addEventListener() {}, removeEventListener() {} }));
    try {
      await renderBoard();
      const line = screen.getByRole("link", { name: "Card r1, Refine, Needs you" });
      expect(within(line).getByText("Refine · Needs you")).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does the same in a window under 60rem, where ten lane names don't fit", async () => {
    vi.stubGlobal("matchMedia", (media: string) => ({ matches: media === "(max-width: 60rem)", addEventListener() {}, removeEventListener() {} }));
    try {
      await renderBoard();
      const line = screen.getByRole("link", { name: "Card r1, Refine, Needs you" });
      expect(within(line).getByText("Refine · Needs you")).toBeInTheDocument();
      const narrow = css("Board.module.css").split("@media (max-width: 60rem)")[1]!;
      expect(rule(narrow, ".lanes")).toMatch(/display: none;/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Board under the Projects filter", () => {
  const project = (id: string): ProjectSummary => ({ id, name: id, path: `/r/${id}`, trustWarning: false, notify: true, color: "blue", icon: "anchor" });
  const inProject = (projectId: string, c: CardSummary): CardSummary => ({ ...c, projectId });
  const three: BoardResponse = {
    projects: [project("A"), project("B"), project("C")],
    cards: [
      inProject("A", card("r1", "refine")),
      inProject("A", card("b1", "build", "working")),
      inProject("B", card("t1", "tryit")),
      inProject("C", card("i1", "ideas")),
    ],
    chats: [],
  };
  const four: BoardResponse = { ...three, projects: [...three.projects, project("D")] };

  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
    vi.spyOn(api, "board").mockResolvedValue(three);
  });
  afterEach(() => vi.restoreAllMocks());

  async function renderFiltered(summary: string | RegExp) {
    const view = render(
      <MemoryRouter>
        <ProjectFilterProvider>
          <Board />
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
    await screen.findByText(summary);
    return view;
  }

  it("shows only the shown projects, and counts the hidden ones' waiting cards", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["B", "C"]));
    await renderFiltered("1 of 3 projects shown · 2 cards in progress · 1 waiting for you · 1 waiting in hidden projects");
    expect(screen.getByRole("button", { name: "Projects: A" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "A" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "B" })).toBeNull();
    expect(screen.queryByRole("region", { name: "C" })).toBeNull();
  });

  it("brings every row and the plain summary back on All projects", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["B", "C"]));
    await renderFiltered(/^1 of 3 projects shown/);
    await userEvent.click(screen.getByRole("button", { name: "Projects: A" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "All projects" }));
    expect(screen.getByText("3 projects · 3 cards in progress · 2 waiting for you")).toBeInTheDocument();
    for (const name of ["A", "B", "C"]) expect(screen.getByRole("region", { name })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Projects: All projects" })).not.toHaveAttribute("data-filtered");
  });

  it("shows a project added while the filter is on", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["B", "C"]));
    await renderFiltered(/^1 of 3 projects shown/);
    emit({ type: "project.updated", project: project("D") });
    expect(await screen.findByRole("region", { name: "D" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "A" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "B" })).toBeNull();
    expect(screen.getByRole("button", { name: "Projects: 2 projects" })).toBeInTheDocument();
    expect(screen.getByText(/^2 of 4 projects shown/)).toBeInTheDocument();
  });

  it("stays on All projects after the only shown project is removed, when another is added", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["B", "C"]));
    await renderFiltered(/^1 of 3 projects shown/);
    emit({ type: "project.deleted", projectId: "A" });
    expect(screen.getByText("2 projects · 1 card in progress · 1 waiting for you")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Projects: All projects" })).toBeInTheDocument();
    emit({ type: "project.updated", project: project("D") });
    expect(screen.getByText("3 projects · 1 card in progress · 1 waiting for you")).toBeInTheDocument();
    for (const name of ["B", "C", "D"]) expect(screen.getByRole("region", { name })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Projects: All projects" })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(PROJECT_FILTER_KEY)!)).toEqual([]);
  });
});

describe("Board, project events", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(api, "board").mockResolvedValue(board);
  });
  afterEach(() => vi.restoreAllMocks());

  const colors = (container: HTMLElement) =>
    [...container.querySelectorAll("[data-project-color]")].map((el) => el.getAttribute("data-project-color"));

  it("follows a project.updated recolor without a refetch, on the panel's mark", async () => {
    const { container } = await renderBoard();
    expect(new Set(colors(container))).toEqual(new Set(["blue"]));
    emit({ type: "project.updated", project: { ...board.projects[0]!, color: "pink" } });
    expect(new Set(colors(container))).toEqual(new Set(["pink"]));
    expect(api.board).toHaveBeenCalledTimes(1);
  });

  it("follows a project.updated with a new icon without a refetch, on the heading's mark", async () => {
    const { container } = await renderBoard();
    const icons = () =>
      [...container.querySelectorAll('[data-project-color] svg[data-icon^="projects."]')].map((el) => el.getAttribute("data-icon"));
    expect(new Set(icons())).toEqual(new Set([`projects.${board.projects[0]!.icon}`]));
    emit({ type: "project.updated", project: { ...board.projects[0]!, icon: "bee" } });
    expect(new Set(icons())).toEqual(new Set(["projects.bee"]));
    expect(api.board).toHaveBeenCalledTimes(1);
  });

  it("follows projects.reordered without a refetch", async () => {
    const two: BoardResponse = {
      ...board,
      projects: [...board.projects, { ...board.projects[0]!, id: "p2", name: "hive" }],
    };
    vi.spyOn(api, "board").mockResolvedValue(two);
    await renderBoard().catch(() => null);
    const panels = () => screen.getAllByRole("region").map((r) => within(r).getByRole("heading", { level: 2 }).textContent);
    expect(panels()).toEqual(["flux", "hive"]);
    emit({ type: "projects.reordered", projectIds: ["p2", "p1"] });
    expect(panels()).toEqual(["hive", "flux"]);
    emit({ type: "projects.reordered", projectIds: ["p1", "p2"] });
    expect(panels()).toEqual(["flux", "hive"]);
    expect(api.board).toHaveBeenCalledTimes(1);
  });

  it("drops a project and its cards on project.deleted", async () => {
    await renderBoard();
    expect(screen.getByText("Card r1")).toBeInTheDocument();
    emit({ type: "project.deleted", projectId: "p1" });
    expect(screen.queryByText("Card r1")).toBeNull();
    expect(screen.queryByRole("region", { name: "flux" })).toBeNull();
  });
});
