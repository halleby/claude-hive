import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANES, type BoardResponse, type CardSummary, type HiveEvent, type ProjectSummary, type WaitLink } from "@hive/shared";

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
import { binned } from "../components/binFixtures";
import { MAX_PANEL_COLUMNS } from "../components/panelColumns";
import { waitProject } from "../components/waitFixtures";
import { PROJECT_FILTER_KEY, ProjectFilterProvider } from "../components/projectFilterContext";
import { Board, COMPACT_KEY, LAYOUT_KEY, PHASE_BANDS } from "./Board";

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

describe("Board", () => {
  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
    vi.spyOn(api, "board").mockResolvedValue(board);
    vi.spyOn(api, "folders").mockResolvedValue({ folders: [], more: 0 });
  });
  afterEach(() => vi.restoreAllMocks());

  it("opens By lane when nothing is stored, with the phase bands over the lanes", async () => {
    await renderBoard();
    expect(screen.getByRole("button", { name: "By lane" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("group", { name: "flux, Refine" })).toBeInTheDocument();
    expect(screen.getByText("With you")).toBeInTheDocument();
    // A band over one lane (Ideas, Try it, Ship) is its rule alone, so only Plan to Check says it.
    expect(screen.getAllByText("Hands off")).toHaveLength(1);
  });

  it("switches to By project, and opens there next time", async () => {
    const { unmount } = await renderBoard();
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    expect(screen.getByRole("region", { name: "flux" })).toBeInTheDocument();
    expect(screen.queryByText("With you")).toBeNull();
    expect(localStorage.getItem(LAYOUT_KEY)).toBe("project");
    unmount();

    await renderBoard();
    expect(screen.getByRole("button", { name: "By project" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "flux" })).toBeInTheDocument();
  });

  it("opens By lane, and still switches, when storage refuses", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await renderBoard();
    expect(screen.getByRole("button", { name: "By lane" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    expect(screen.getByRole("region", { name: "flux" })).toBeInTheDocument();
  });

  it("keeps the summary line in step with the badges", async () => {
    await renderBoard();
    // The idea doesn't count; Refine does; Build is working.
    expect(screen.getByText("1 project · 2 cards in progress · 1 waiting for you")).toBeInTheDocument();
    emit({ type: "card.updated", card: card("b1", "build", "needs-you") });
    expect(screen.getByText("1 project · 2 cards in progress · 2 waiting for you")).toBeInTheDocument();
    expect(screen.getAllByText("Needs you")).toHaveLength(2);
  });

  it("starts an idea from its panel with the same move as the drag, and shows a refusal above the board", async () => {
    localStorage.setItem(LAYOUT_KEY, "project");
    const move = vi.spyOn(api, "moveCard").mockRejectedValue(new Error("This card is already moving."));
    await renderBoard();
    const panel = screen.getByRole("region", { name: "flux" });
    await userEvent.click(within(panel).getByRole("button", { name: "Start" }));
    expect(move).toHaveBeenCalledWith("i1", { lane: "refine" });
    expect(await screen.findByRole("alert")).toHaveTextContent("This card is already moving.");
  });

  it("draws the Chat button of the project whose chat asks, in both layouts, and leaves the For you count alone", async () => {
    await renderBoard();
    const waiting = "1 project · 2 cards in progress · 1 waiting for you";
    expect(screen.queryByRole("button", { name: "Chat, a question waits" })).toBeNull();
    const chat = { id: "ch1", projectId: "p1", title: "How", state: "asking", updatedAt: "t" } as const;
    emit({ type: "projectChat.updated", chat });
    expect(screen.getByRole("button", { name: "Chat, a question waits" })).toHaveAttribute("data-asking", "true");
    expect(screen.getByRole("button", { name: "Chat, a question waits" })).not.toHaveTextContent("●");
    expect(screen.getByText(waiting)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Home, \d+ waiting/ })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    expect(screen.getByRole("button", { name: "Chat, a question waits" })).toBeInTheDocument();
    expect(screen.getByText(waiting)).toBeInTheDocument();

    emit({ type: "projectChat.updated", chat: { ...chat, state: "idle" } });
    expect(screen.queryByRole("button", { name: "Chat, a question waits" })).toBeNull();
    emit({ type: "projectChat.updated", chat });
    emit({ type: "projectChat.deleted", chatId: "ch1" });
    expect(screen.queryByRole("button", { name: "Chat, a question waits" })).toBeNull();
  });

  it("starts with the chats the board came with", async () => {
    vi.spyOn(api, "board").mockResolvedValue({
      ...board,
      chats: [{ id: "ch2", projectId: "p1", title: "Q", state: "asking", updatedAt: "t" }],
    });
    await renderBoard();
    expect(screen.getByRole("button", { name: "Chat, a question waits" })).toBeInTheDocument();
  });

  describe("Compact", () => {
    it("is a switch in By lane, off by default, and absent in By project", async () => {
      await renderBoard();
      expect(screen.getByRole("switch", { name: "Compact" })).not.toBeChecked();
      await userEvent.click(screen.getByRole("button", { name: "By project" }));
      expect(screen.queryByRole("switch", { name: "Compact" })).toBeNull();
    });

    it("is remembered, across a remount and a trip to By project", async () => {
      const { unmount } = await renderBoard();
      await userEvent.click(screen.getByRole("switch", { name: "Compact" }));
      expect(screen.getByRole("switch", { name: "Compact" })).toBeChecked();
      expect(localStorage.getItem(COMPACT_KEY)).toBe("on");
      await userEvent.click(screen.getByRole("button", { name: "By project" }));
      await userEvent.click(screen.getByRole("button", { name: "By lane" }));
      expect(screen.getByRole("switch", { name: "Compact" })).toBeChecked();
      unmount();
      await renderBoard();
      expect(screen.getByRole("switch", { name: "Compact" })).toBeChecked();
      await userEvent.click(screen.getByRole("switch", { name: "Compact" }));
      expect(localStorage.getItem(COMPACT_KEY)).toBe("off");
    });

    it("starts off, and still toggles, when storage refuses", async () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      await renderBoard();
      expect(screen.getByRole("switch", { name: "Compact" })).not.toBeChecked();
      await userEvent.click(screen.getByRole("switch", { name: "Compact" }));
      expect(screen.getByRole("switch", { name: "Compact" })).toBeChecked();
    });

    it("shows each lane header as the lane's name alone, with who works in it as its title", async () => {
      localStorage.setItem(COMPACT_KEY, "on");
      await renderBoard();
      expect(screen.getByTitle("You ⇄ product owner")).toBeInTheDocument();
      expect(screen.queryByText("You ⇄ product owner")).toBeNull();
      const headRow = screen.getByText("Projects").parentElement!;
      const laneCells = Array.from(headRow.children).slice(1);
      expect(
        laneCells.map((cell) => ({ text: cell.textContent, spans: cell.children.length, title: cell.getAttribute("title") })),
      ).toEqual(LANES.map((lane) => ({ text: lane.name, spans: 1, title: lane.who || null })));
    });

    it("shows the who as text when off", async () => {
      await renderBoard();
      expect(screen.getByText("You ⇄ product owner")).toBeInTheDocument();
      expect(screen.queryByTitle("You ⇄ product owner")).toBeNull();
    });

    it("still moves an idea to Refine by drag and by Start", async () => {
      localStorage.setItem(COMPACT_KEY, "on");
      const move = vi.spyOn(api, "moveCard").mockResolvedValue({} as never);
      await renderBoard();
      const tile = screen.getByRole("button", { name: "Card i1" }).closest("article")!;
      const data: Record<string, string> = {};
      const dataTransfer = {
        setData: (k: string, v: string) => (data[k] = v),
        getData: (k: string) => data[k],
        effectAllowed: "",
      };
      fireEvent.dragStart(tile, { dataTransfer });
      const refine = screen.getByRole("group", { name: "flux, Refine" });
      fireEvent.dragOver(refine, { dataTransfer });
      fireEvent.drop(refine, { dataTransfer });
      expect(move).toHaveBeenCalledWith("i1", { lane: "refine" });
      move.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(move).toHaveBeenCalledWith("i1", { lane: "refine" });
    });
  });

  it("shares the window's width between the lanes, with one set of columns across the rows", () => {
    const board = css("Board.module.css");
    const grid = rule(board, ".grid");
    for (const lane of LANES) {
      expect(grid).toContain(`--lane-${lane.id}: minmax(var(--lane-min-width), 1fr);`);
      expect(grid.slice(grid.indexOf("grid-template-columns"))).toContain(`var(--lane-${lane.id})`);
    }
    for (const selector of [".bandRow", ".headRow"]) {
      expect(rule(board, selector)).toContain("grid-template-columns: subgrid;");
    }
    expect(rule(css("ProjectRow.module.css"), ".row")).toContain("grid-template-columns: subgrid;");
  });

  it("narrows a lane with no card in a shown project to its name, but never Ideas, where ideas are added", async () => {
    vi.spyOn(api, "board").mockResolvedValue({ ...board, cards: board.cards.filter((c) => c.lane !== "ideas") });
    await renderBoard();
    const laneCells = Array.from(screen.getByText("Projects").parentElement!.children).slice(1) as HTMLElement[];
    const empty = laneCells.filter((cell) => cell.dataset.empty).map((cell) => cell.dataset.lane);
    expect(empty).toEqual(["mockup", "spec", "plan", "check", "tryit", "ship", "done"]);
    const source = css("Board.module.css");
    for (const lane of LANES.filter((l) => l.id !== "ideas")) {
      expect(rule(source, `.grid:has(.headCell[data-lane="${lane.id}"][data-empty])`)).toContain(`--lane-${lane.id}: max-content;`);
    }
  });

  it("keeps the lane names at the top of the box and the project names at its left edge", () => {
    expect(rule(css("Board.module.css"), ".headRow")).toMatch(/position: sticky;\s*top: 0;/);
    expect(rule(css("ProjectRow.module.css"), ".project")).toMatch(/position: sticky;\s*left: 0;/);
    expect(rule(css("Board.module.css"), ".scroll")).toContain("overflow: auto;");
  });

  it("stacks the lanes on a phone, each card under its lane's name with its project's, and Ideas folded", async () => {
    vi.stubGlobal("matchMedia", (media: string) => ({ matches: media === "(max-width: 40rem)", addEventListener() {}, removeEventListener() {} }));
    try {
      await renderBoard();
      expect(screen.queryByText("Projects")).toBeNull();
      const refine = screen.getByRole("heading", { level: 2, name: "Refine 1" }).parentElement!;
      expect(within(refine).getByRole("button", { name: "Card r1" })).toBeInTheDocument();
      expect(within(refine).getByText("flux")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 2, name: /^Mockup/ })).toBeNull();
      expect(screen.queryByText("Card i1")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: /^Ideas/, expanded: false }));
      expect(screen.getByRole("button", { name: "Card i1" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows each By lane header as the lane's name and who works in it, and nothing else", async () => {
    await renderBoard();
    const headRow = screen.getByText("Projects").parentElement!;
    const laneCells = Array.from(headRow.children).slice(1);
    expect(laneCells.map((cell) => ({ text: cell.textContent, spans: cell.children.length }))).toEqual(
      LANES.map((lane) => ({ text: lane.name + lane.who, spans: lane.who ? 2 : 1 })),
    );
  });

  it("has bands that cover every lane once, in order", () => {
    expect(PHASE_BANDS.flatMap((band) => band.lanes)).toEqual(LANES.map((lane) => lane.id));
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

  it("shows only the shown projects, By lane and By project, and counts the hidden ones' waiting cards", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["B", "C"]));
    await renderFiltered("1 of 3 projects shown · 2 cards in progress · 1 waiting for you · 1 waiting in hidden projects");
    expect(screen.getByRole("group", { name: "A, Refine" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "B, Refine" })).toBeNull();
    expect(screen.queryByRole("group", { name: "C, Refine" })).toBeNull();
    expect(screen.getByRole("button", { name: "Projects: A" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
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
    for (const name of ["A", "B", "C"]) expect(screen.getByRole("group", { name: `${name}, Refine` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Projects: All projects" })).not.toHaveAttribute("data-filtered");
  });

  it("shows a project added while the filter is on", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["B", "C"]));
    await renderFiltered(/^1 of 3 projects shown/);
    emit({ type: "project.updated", project: project("D") });
    expect(await screen.findByRole("group", { name: "D, Refine" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "A, Refine" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "B, Refine" })).toBeNull();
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
    for (const name of ["B", "C", "D"]) expect(screen.getByRole("group", { name: `${name}, Refine` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Projects: All projects" })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(PROJECT_FILTER_KEY)!)).toEqual([]);
  });
});

describe("Board, Delete's question across projects", () => {
  const project = (id: string): ProjectSummary => ({ id, name: id, path: `/r/${id}`, trustWarning: false, notify: true, color: "blue", icon: "anchor" });
  const wait = (id: string, title: string, lane: CardSummary["lane"], projectId: string): WaitLink => ({
    id, title, lane, project: waitProject(projectId),
  });
  const idea = (id: string, projectId: string, waitsFor: WaitLink[]): CardSummary => ({ ...card(id, "ideas"), projectId, waitsFor });
  const across: BoardResponse = {
    projects: [project("A"), project("B")],
    cards: [
      { ...card("b1", "build", "working"), projectId: "A", title: "Screens paint their own ground" },
      idea("own", "A", [wait("b1", "Screens paint their own ground", "build", "A")]),
      idea("other", "B", [wait("b1", "Screens paint their own ground", "build", "A")]),
    ],
    chats: [],
  };

  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
    localStorage.setItem(LAYOUT_KEY, "project");
    vi.spyOn(api, "board").mockResolvedValue(across);
  });
  afterEach(() => vi.restoreAllMocks());

  async function ask() {
    render(
      <MemoryRouter>
        <ProjectFilterProvider>
          <Board />
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
    const panel = await screen.findByRole("region", { name: "A" });
    const tile = within(panel).getByRole("button", { name: "Screens paint their own ground" }).closest("article")!;
    await userEvent.click(within(tile).getByRole("button", { name: "Delete" }));
    return tile;
  }

  it("names the idea of its own project as deleted too, and the idea of another project as staying", async () => {
    const tile = await ask();
    expect(within(tile).getByText(/This idea waits for it, and is deleted too:/)).toBeInTheDocument();
    expect(within(within(tile).getByRole("list", { name: "Ideas deleted too" })).getByText("Card own")).toBeInTheDocument();
    expect(within(tile).getByText("This idea in another project stays, and no longer waits for it:")).toBeInTheDocument();
    expect(within(within(tile).getByRole("list", { name: "Ideas that stay" })).getByText(/Card other/)).toBeInTheDocument();
  });

  it("names an idea of a project the filter hides, and sends only the ones that go", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["B"]));
    const del = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
    const tile = await ask();
    expect(within(tile).getByRole("list", { name: "Ideas that stay" })).toHaveTextContent("B · Card other");
    await userEvent.click(within(tile).getAllByRole("button", { name: "Delete" })[0]!);
    expect(del).toHaveBeenCalledWith("b1", ["own"]);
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

  it("follows a project.updated recolor without a refetch, on the heading and the tiles", async () => {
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

  it("follows projects.reordered By lane and By project without a refetch", async () => {
    const two: BoardResponse = {
      ...board,
      projects: [...board.projects, { ...board.projects[0]!, id: "p2", name: "hive" }],
    };
    vi.spyOn(api, "board").mockResolvedValue(two);
    await renderBoard().catch(() => null);
    const lane = () => screen.getAllByRole("group", { name: /, Refine$/ }).map((g) => g.getAttribute("aria-label"));
    expect(lane()).toEqual(["flux, Refine", "hive, Refine"]);
    emit({ type: "projects.reordered", projectIds: ["p2", "p1"] });
    expect(lane()).toEqual(["hive, Refine", "flux, Refine"]);
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    const panels = () => screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));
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
    expect(screen.queryByRole("group", { name: "flux, Refine" })).toBeNull();
  });
});

// docs/specs/2026-11-29-by-project-columns-follow-the-number-of.md: the panels' columns follow the projects shown and
// how many 400px panels fit. jsdom measures nothing, so the panels' element alone is given a width and its two CSS
// values; every other element falls through to jsdom, since role queries read computed styles too.
describe("By project columns", () => {
  const project = (n: number): ProjectSummary => ({
    id: `p${n}`,
    name: `proj${n}`,
    path: `/r/proj${n}`,
    trustWarning: false,
    notify: true,
    color: "blue",
    icon: "anchor",
  });
  const boardOf = (count: number): BoardResponse => ({
    projects: Array.from({ length: count }, (_, i) => project(i + 1)),
    cards: Array.from({ length: count * 2 }, (_, i) => ({
      ...card(`c${i}`, i % 2 ? "ideas" : "build", "working"),
      projectId: `p${(i % count) + 1}`,
    })),
    chats: [],
  });

  let panelsWidth = 1422;
  let resize: (() => void) | null = null;
  const observe = vi.fn();
  const disconnect = vi.fn();
  const realRect = Element.prototype.getBoundingClientRect;
  const realStyle = window.getComputedStyle;
  const isPanels = (el: Element) => el.matches("[data-cols]");

  function stubMeasurements() {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return isPanels(this) ? ({ width: panelsWidth } as DOMRect) : realRect.call(this);
    });
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
      isPanels(el)
        ? ({
            columnGap: "16px",
            getPropertyValue: (name: string) => (name === "--board-panel-min-width" ? "400px" : ""),
          } as CSSStyleDeclaration)
        : realStyle.call(window, el, pseudo),
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe = observe;
        unobserve() {}
        disconnect = disconnect;
      },
    );
  }

  const summaryOf = (count: number) => (count === 1 ? /^1 project ·/ : new RegExp(`^${count} projects ·`));

  async function renderProjects(count: number) {
    vi.spyOn(api, "board").mockResolvedValue(boardOf(count));
    const view = render(
      <MemoryRouter>
        <Board />
      </MemoryRouter>,
    );
    await screen.findByText(summaryOf(count));
    return view;
  }

  const colsOf = (container: HTMLElement) => container.querySelector("[data-cols]")?.getAttribute("data-cols") ?? null;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(LAYOUT_KEY, "project");
    listeners.clear();
    panelsWidth = 1422;
    resize = null;
    observe.mockClear();
    disconnect.mockClear();
    vi.spyOn(api, "folders").mockResolvedValue({ folders: [], more: 0 });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("gives one project one column where nothing can be measured (jsdom)", async () => {
    const { container } = await renderProjects(1);
    expect(colsOf(container)).toBe("1");
    expect(screen.getByRole("region", { name: "proj1" })).toBeInTheDocument();
  });

  it("fills the width, then balances the rows, where 3 panels fit", async () => {
    stubMeasurements();
    const expected: [number, string][] = [
      [1, "1"],
      [2, "2"],
      [3, "3"],
      [4, "2"],
      [5, "3"],
      [7, "3"],
    ];
    for (const [count, cols] of expected) {
      const { container, unmount } = await renderProjects(count);
      expect({ count, cols: colsOf(container) }).toEqual({ count, cols });
      // The panels stand in as many columns as data-cols says, in project order.
      expect(container.querySelector("[data-cols]")!.children).toHaveLength(Number(cols));
      expect(container.querySelectorAll("[data-cols] section")).toHaveLength(count);
      unmount();
    }
  });

  it("re-flows when a project is removed or added, without loading the board again", async () => {
    stubMeasurements();
    const { container } = await renderProjects(5);
    expect(colsOf(container)).toBe("3");
    emit({ type: "project.deleted", projectId: "p5" });
    expect(screen.getByText(summaryOf(4))).toBeInTheDocument();
    expect(colsOf(container)).toBe("2");
    emit({ type: "project.updated", project: project(5) });
    expect(screen.getByText(summaryOf(5))).toBeInTheDocument();
    expect(colsOf(container)).toBe("3");
    expect(api.board).toHaveBeenCalledTimes(1);
  });

  it("keeps every panel in its column as cards come and go, so nothing you type in one is lost", async () => {
    stubMeasurements();
    const { container } = await renderProjects(4);
    const names = () =>
      [...container.querySelector("[data-cols]")!.children].map((column) =>
        [...column.querySelectorAll("section")].map((panel) => panel.getAttribute("aria-label") ?? panel.textContent),
      );
    const panelOf = (name: string) => screen.getByRole("region", { name });
    const before = panelOf("proj3");
    const columns = names().map((column) => column.length);
    const field = within(before).getByRole("textbox");
    await userEvent.type(field, "Half an idea");
    for (let n = 0; n < 8; n += 1) emit({ type: "card.updated", card: { ...card(`n${n}`, "build", "working"), projectId: "p1" } });
    expect(panelOf("proj3")).toBe(before);
    expect(field).toHaveValue("Half an idea");
    expect(names().map((column) => column.length)).toEqual(columns);
  });

  it("re-flows as the width changes", async () => {
    stubMeasurements();
    const { container } = await renderProjects(3);
    expect(colsOf(container)).toBe("3");
    panelsWidth = 552;
    act(() => resize!());
    expect(colsOf(container)).toBe("1");
    panelsWidth = 1422;
    act(() => resize!());
    expect(colsOf(container)).toBe("3");
  });

  it("stops observing in By lane, and starts again in By project", async () => {
    stubMeasurements();
    const { container } = await renderProjects(2);
    expect(observe).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "By lane" }));
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[data-cols]")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    expect(observe).toHaveBeenCalledTimes(2);
    expect(observe).toHaveBeenLastCalledWith(container.querySelector("[data-cols]"));
    expect(colsOf(container)).toBe("2");
  });

  it("counts only the panels the Projects filter shows", async () => {
    stubMeasurements();
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p2", "p3"]));
    vi.spyOn(api, "board").mockResolvedValue(boardOf(3));
    const { container } = render(
      <MemoryRouter>
        <ProjectFilterProvider>
          <Board />
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
    await screen.findByText(/^1 of 3 projects shown/);
    expect(colsOf(container)).toBe("1");
  });

  it("maps every count to its column template, up to MAX_PANEL_COLUMNS", () => {
    const board = css("Board.module.css");
    const panels = rule(board, ".panels");
    expect(panels).toContain("--panel-cols: 1;");
    expect(panels).toContain("display: grid;");
    expect(panels).toContain("grid-template-columns: repeat(var(--panel-cols), minmax(0, 1fr));");
    expect(panels).toContain("gap: var(--space-6);");
    expect(panels).toContain("align-items: start;");
    for (let n = 2; n <= MAX_PANEL_COLUMNS; n += 1) {
      expect(rule(board, `.panels[data-cols="${n}"]`)).toContain(`--panel-cols: ${n};`);
    }
    expect(board).not.toContain(`.panels[data-cols="${MAX_PANEL_COLUMNS + 1}"]`);
  });
});

describe("Board's lane heads", () => {
  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
    vi.spyOn(api, "board").mockResolvedValue(board);
    vi.spyOn(api, "folders").mockResolvedValue({ folders: [], more: 0 });
  });
  afterEach(() => vi.restoreAllMocks());

  function headIcon(container: HTMLElement, lane: (typeof LANES)[number]) {
    return Array.from(container.querySelectorAll(`svg[data-icon="lanes.${lane.id}"]`)).find(
      (svg) => svg.parentElement?.textContent === lane.name,
    );
  }

  it("draws each lane's icon before its name, at lg", async () => {
    const { container } = await renderBoard();
    for (const lane of LANES) {
      const icon = headIcon(container, lane);
      expect(icon, lane.id).toBeDefined();
      expect(icon).toHaveAttribute("data-size", "lg");
      expect(icon!.parentElement!.firstElementChild).toBe(icon);
    }
  });

  it("draws them at md in Compact", async () => {
    localStorage.setItem(COMPACT_KEY, "on");
    const { container } = await renderBoard();
    for (const lane of LANES) {
      expect(headIcon(container, lane), lane.id).toHaveAttribute("data-size", "md");
    }
  });
});

describe("Board, a Mockup card's link", () => {
  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
    vi.spyOn(api, "board").mockResolvedValue({ ...board, cards: [card("m1", "mockup")] });
    vi.spyOn(api, "folders").mockResolvedValue({ folders: [], more: 0 });
  });
  afterEach(() => vi.restoreAllMocks());

  // docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, The Board tile
  it("shows Open the mockup once a mockup.updated event names a mockup", async () => {
    await renderBoard();
    expect(screen.queryByRole("link", { name: "Open the mockup ↗" })).toBeNull();
    emit({
      type: "mockup.updated",
      cardId: "m1",
      mockup: {
        folder: "docs/mockups/m1", kept: null, files: [],
        current: { kind: "link", url: "https://claude.ai/design/x" },
      },
    });
    expect(screen.getByRole("link", { name: "Open the mockup ↗" })).toHaveAttribute("href", "https://claude.ai/design/x");
  });
});
