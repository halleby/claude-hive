import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  BoardResponse,
  CardSummary,
  ForYouItem,
  HiveEvent,
  ProjectChatSummary,
  ProjectSummary,
  ProjectsResponse,
} from "@hive/shared";

// Subscribes in an effect, as the real hook does, so every mounted listener hears every event.
const listeners = new Set<(event: HiveEvent) => void>();
/** The column's own handler for a stream that opened again. */
const reopen = vi.hoisted(() => ({ current: () => {} }));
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
    useStreamOpen: (handler: () => void) => {
      reopen.current = handler;
    },
    subscribe: () => () => {},
    onStreamOpen: () => () => {},
  };
});

import { api, HttpError } from "../api/client";
import { InProgressColumn } from "./InProgressColumn";
import { FOLDED_PROJECTS_KEY, resetFoldedProjects } from "./foldedProjects";
import { ForYouProvider } from "./forYou";
import { PROJECT_FILTER_KEY, ProjectFilterProvider } from "./projectFilterContext";

const project = (id: string, name: string, color: ProjectSummary["color"]): ProjectSummary => ({
  id,
  name,
  path: `/r/${id}`,
  trustWarning: false,
  notify: true,
  color,
  icon: "anchor",
});
const card = (id: string, projectId: string, lane: CardSummary["lane"], state: CardSummary["state"] = "working"): CardSummary => ({
  id,
  projectId,
  title: `Card ${id}`,
  lane,
  state,
  moveError: null,
  queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
});

const chat = (id: string, projectId: string, state: ProjectChatSummary["state"] = "idle"): ProjectChatSummary => ({
  id,
  projectId,
  title: `Chat ${id}`,
  state,
  updatedAt: "2026-11-30T10:00:00.000Z",
});

const flux = project("p1", "flux", "blue");
const hive = project("p2", "hive", "green");
const empty = project("p3", "empty", "pink");

const board: BoardResponse = {
  projects: [flux, hive, empty],
  cards: [
    card("f-ship", "p1", "ship"),
    card("f-idea", "p1", "ideas", "needs-you"),
    card("h-tryit", "p2", "tryit", "needs-you"),
    card("f-refine", "p1", "refine", "needs-you"),
    card("f-done", "p1", "done"),
    card("h-spec", "p2", "spec"),
    card("e-idea", "p3", "ideas"),
    card("e-idea2", "p3", "ideas"),
  ],
  chats: [chat("c-flux", "p1")],
};

/** A CSS module's text, read as the styling rules test reads it. */
const css = (name: string) =>
  Object.entries(import.meta.glob<string>("../**/*.module.css", { query: "?raw", import: "default", eager: true })).find(
    ([path]) => path.endsWith(name),
  )![1];

/** One rule's body, from its selector to its closing brace, searched from `from`. */
const rule = (source: string, selector: string, from = 0) => {
  const start = source.indexOf(`${selector} {`, from);
  return start === -1 ? "" : source.slice(start, source.indexOf("}", start));
};

/** The text inside a media query, up to the next top-level rule. */
const media = (source: string, query: string) => source.slice(source.indexOf(`@media ${query}`));

function emit(event: HiveEvent) {
  act(() => {
    for (const listener of listeners) listener(event);
  });
}

function show(withFilter = false) {
  const column = (
    <MemoryRouter>
      <InProgressColumn />
    </MemoryRouter>
  );
  return render(withFilter ? <ProjectFilterProvider>{column}</ProjectFilterProvider> : column);
}

const column = () => screen.getByRole("complementary", { name: "In progress" });
/** The mini tiles' names, leaving out the headings' Chat and Ideas links. */
const tileNames = () =>
  Array.from(column().querySelectorAll("section ul > li > a")).map((link) => link.getAttribute("aria-label"));
const sectionNames = () => within(column()).queryAllByRole("region").map((section) => section.getAttribute("aria-label"));

describe("InProgressColumn", () => {
  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it("is an aside labelled In progress, with the count beside its heading", async () => {
    vi.spyOn(api, "board").mockResolvedValue(board);
    show();
    const heading = await screen.findByRole("heading", { level: 2, name: "In progress" });
    await waitFor(() => expect(heading.parentElement?.textContent).toBe("In progress4"));
    expect(column()).toBeTruthy();
  });

  it("shows a section and heading for every project in board order, tiles in lane order", async () => {
    vi.spyOn(api, "board").mockResolvedValue(board);
    show();
    const fluxSection = await screen.findByRole("region", { name: "flux" });
    const hiveSection = screen.getByRole("region", { name: "hive" });
    expect(sectionNames()).toEqual(["flux", "hive", "empty"]);
    within(fluxSection).getByRole("heading", { level: 3, name: "flux" });
    // The mark is the button beside the h3 that opens the project's picker.
    const markButton = within(fluxSection).getByRole("button", { name: "Color and icon of flux" });
    const mark = markButton.querySelector('[aria-hidden="true"][data-project-color="blue"]')!;
    expect(mark).toHaveAttribute("data-size", "lg");
    expect(mark.querySelector("svg")).toHaveAttribute("data-icon", "projects.anchor");
    expect(within(fluxSection).getByRole("link", { name: "Chat" }).getAttribute("href")).toBe("/projects/p1/chat/c-flux");
    expect(within(fluxSection).getByRole("link", { name: "Ideas, 1" }).getAttribute("href")).toBe("/projects/p1/ideas");
    expect(within(hiveSection).getByRole("link", { name: "Ideas" }).textContent).toBe("Ideas");
    expect(tileNames()).toEqual([
      "Card f-refine, Refine, needs you",
      "Card f-ship, Ship, working",
      "Card h-spec, Spec, working",
      "Card h-tryit, Try it, needs you",
    ]);
    // A tile never carries its project's colour: the mark by the heading's name does.
    expect(hiveSection.querySelector("ul a")!.hasAttribute("data-project-color")).toBe(false);
    expect(hiveSection.querySelector("ul a")!.getAttribute("data-state")).toBe("working");
  });

  it("shows a project with none as its heading and Ideas count, with no line under it", async () => {
    vi.spyOn(api, "board").mockResolvedValue(board);
    show();
    const emptySection = await screen.findByRole("region", { name: "empty" });
    expect(within(emptySection).getByRole("heading", { level: 3, name: "empty" })).toBeTruthy();
    expect(within(emptySection).queryByText("Nothing in progress.")).toBeNull();
    expect(within(emptySection).getByRole("link", { name: "Ideas, 2" })).toBeTruthy();
    expect(within(emptySection).queryByRole("list")).toBeNull();
    expect(screen.queryByText("No cards in progress.")).toBeNull();
  });

  it("shows only the heading before the first load", () => {
    vi.spyOn(api, "board").mockImplementation(() => new Promise(() => {}));
    show();
    expect(column().textContent).toBe("In progress");
  });

  it("keeps every heading when no card is in progress, and leaves the count out", async () => {
    vi.spyOn(api, "board").mockResolvedValue({ ...board, cards: [card("e-idea", "p3", "ideas"), card("f-done", "p1", "done")] });
    show();
    await screen.findByRole("region", { name: "flux" });
    expect(sectionNames()).toEqual(["flux", "hive", "empty"]);
    expect(screen.queryByText("Nothing in progress.")).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Fold|Unfold) / })).toBeNull();
    expect(screen.queryByText("No cards in progress.")).toBeNull();
    expect(column().querySelector("h2")?.parentElement?.textContent).toBe("In progress");
  });

  it("says No cards in progress. only for a hive with no projects", async () => {
    vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] });
    show();
    expect(await screen.findByText("No cards in progress.")).toBeTruthy();
    expect(within(column()).queryAllByRole("region")).toEqual([]);
  });

  it("says so when a load fails, and leaves the count out", async () => {
    vi.spyOn(api, "board").mockRejectedValue(new Error("down"));
    show();
    expect(await screen.findByText("Couldn't load the cards in progress.")).toBeTruthy();
    expect(screen.queryByText("No cards in progress.")).toBeNull();
    expect(column().querySelector("h2")?.parentElement?.textContent).toBe("In progress");
  });

  // docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md
  it("keeps the cards it has when a later load fails", async () => {
    vi.spyOn(api, "board").mockResolvedValueOnce(board).mockRejectedValue(new Error("down"));
    show();
    await screen.findByRole("region", { name: "flux" });
    act(() => reopen.current());
    expect(await screen.findByText("Couldn't load the cards in progress.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "flux" })).toBeTruthy();
  });

  it("follows the Projects filter, down to a project with none in progress", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p1", "p3"]));
    vi.spyOn(api, "board").mockResolvedValue(board);
    const view = show(true);
    await screen.findByRole("region", { name: "hive" });
    expect(sectionNames()).toEqual(["hive"]);
    expect(column().querySelector("h2")?.parentElement?.textContent).toBe("In progress2");
    view.unmount();

    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p1", "p2"]));
    show(true);
    const emptySection = await screen.findByRole("region", { name: "empty" });
    expect(sectionNames()).toEqual(["empty"]);
    expect(emptySection.textContent).toBe("emptyChatIdeas2");
    expect(screen.queryByText("No cards in progress.")).toBeNull();
  });

  describe("live", () => {
    beforeEach(() => {
      vi.spyOn(api, "board").mockResolvedValue(board);
    });

    it("moves a tile's lane and strip when its card changes lane", async () => {
      show();
      const fluxSection = await screen.findByRole("region", { name: "flux" });
      emit({ type: "card.updated", card: card("f-refine", "p1", "plan", "working") });
      const tile = within(fluxSection).getByRole("link", { name: "Card f-refine, Plan, working" });
      expect(within(tile).getByText("Plan")).toBeTruthy();
      const segments = tile.querySelectorAll("ol li");
      expect(Array.from(segments).findIndex((li) => li.getAttribute("data-status") === "current")).toBe(4);
    });

    it("flips a badge to Needs you without moving the tile within its lane", async () => {
      show();
      await screen.findByRole("region", { name: "hive" });
      emit({ type: "card.updated", card: card("h-spec2", "p2", "spec") });
      emit({ type: "card.updated", card: card("h-spec", "p2", "spec", "needs-you") });
      expect(tileNames().slice(2)).toEqual([
        "Card h-spec, Spec, needs you",
        "Card h-spec2, Spec, working",
        "Card h-tryit, Try it, needs you",
      ]);
      expect(within(screen.getByRole("link", { name: "Card h-spec, Spec, needs you" })).getByText("Needs you")).toBeTruthy();
    });

    it("drops a tile when its card lands, and the count follows", async () => {
      show();
      await screen.findByRole("region", { name: "flux" });
      emit({ type: "card.updated", card: card("f-ship", "p1", "done") });
      expect(tileNames()).not.toContain("Card f-ship, Ship, working");
      expect(column().querySelector("h2")?.parentElement?.textContent).toBe("In progress3");
    });

    it("shows a queued card's place", async () => {
      show();
      await screen.findByRole("region", { name: "flux" });
      emit({ type: "card.updated", card: { ...card("f-ship", "p1", "ship"), queuePlace: 1 } });
      const tile = screen.getByRole("link", { name: "Card f-ship, Ship, working, queued 1st" });
      expect(within(tile).getByText("Queued · 1st")).toBeTruthy();
    });

    it("gives an idea that's started a tile in Refine, and takes it off the Ideas count", async () => {
      show();
      await screen.findByRole("region", { name: "flux" });
      emit({ type: "card.updated", card: card("e-idea", "p3", "refine") });
      const section = screen.getByRole("region", { name: "empty" });
      expect(within(section).getByRole("link", { name: "Card e-idea, Refine, working" })).toBeTruthy();
      expect(within(section).queryByText("Nothing in progress.")).toBeNull();
      expect(within(section).getByRole("link", { name: "Ideas, 1" })).toBeTruthy();
    });

    it("counts a new idea on its project's heading", async () => {
      show();
      const hiveSection = await screen.findByRole("region", { name: "hive" });
      emit({ type: "card.updated", card: card("h-idea", "p2", "ideas", "needs-you") });
      expect(within(hiveSection).getByRole("link", { name: "Ideas, 1" })).toBeTruthy();
      emit({ type: "card.deleted", cardId: "h-idea" });
      expect(within(hiveSection).getByRole("link", { name: "Ideas" })).toBeTruthy();
    });

    it("draws Chat in its asking form while a chat asks, pointing at it, and takes it off again", async () => {
      show();
      const fluxSection = await screen.findByRole("region", { name: "flux" });
      emit({ type: "projectChat.updated", chat: chat("c-flux", "p1", "asking") });
      const asking = within(fluxSection).getByRole("link", { name: "Chat, a question waits" });
      expect(asking.getAttribute("href")).toBe("/projects/p1/chat/c-flux");
      expect(asking.textContent).toBe("Chat");
      expect(asking.getAttribute("data-asking")).toBe("true");
      // Only that project's heading asks.
      expect(within(screen.getByRole("region", { name: "hive" })).getByRole("link", { name: "Chat" })).toBeTruthy();
      emit({ type: "projectChat.updated", chat: chat("c-flux", "p1", "idle") });
      const idle = within(fluxSection).getByRole("link", { name: "Chat" });
      expect(idle.getAttribute("href")).toBe("/projects/p1/chat/c-flux");
      expect(idle.textContent).toBe("Chat");
    });

    it("drops a deleted chat's ●, and a removed project's heading", async () => {
      show();
      const hiveSection = await screen.findByRole("region", { name: "hive" });
      emit({ type: "projectChat.updated", chat: chat("c-hive", "p2", "asking") });
      expect(within(hiveSection).getByRole("link", { name: "Chat, a question waits" })).toBeTruthy();
      emit({ type: "projectChat.deleted", chatId: "c-hive" });
      expect(within(hiveSection).getByRole("link", { name: "Chat" }).getAttribute("href")).toBe("/projects/p2/chat");
      emit({ type: "project.deleted", projectId: "p2" });
      expect(sectionNames()).toEqual(["flux", "empty"]);
    });
  });

  describe("moving a project", () => {
    // docs/specs/2026-12-02-project-sorting-order.md, Home: moving a project. jsdom lays nothing out, so every element
    // in a section stands where its section's place in the column puts it: 40px a project, from the column's top.
    const ROW = 40;
    let saves: { ids: string[]; resolve: (r: ProjectsResponse) => void; reject: (e: Error) => void }[];
    let saveSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      saves = [];
      vi.spyOn(api, "board").mockResolvedValue(board);
      saveSpy = vi.spyOn(api, "reorderProjects").mockImplementation(
        (ids: string[]) => new Promise<ProjectsResponse>((resolve, reject) => saves.push({ ids, resolve, reject })),
      );
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const section = this.closest("section");
        const aside = this.closest("aside");
        const index = section && aside ? Array.from(aside.querySelectorAll(":scope > section")).indexOf(section) : -1;
        const top = this.tagName === "ASIDE" ? 0 : index * ROW;
        const height = this.tagName === "ASIDE" ? 10 * ROW : index === -1 ? 0 : ROW;
        return { top, bottom: top + height, left: 0, right: 200, width: 200, height, x: 0, y: top, toJSON: () => ({}) };
      });
    });

    const grip = (name: string) => screen.getByRole("button", { name: `Move ${name}` });
    const live = () => column().querySelector('[aria-live="polite"]')!.textContent;
    const at = (clientY: number) => ({ pointerId: 1, clientX: 10, clientY });
    /** Presses `name`'s grip in the middle of its heading and drags it until the copy's middle is at `y`. */
    function drag(name: string, y: number) {
      const handle = grip(name);
      const start = sectionNames().indexOf(name) * ROW + ROW / 2;
      fireEvent.pointerDown(handle, { ...at(start), button: 0 });
      fireEvent.pointerMove(handle, at(start - 5));
      fireEvent.pointerMove(handle, at(y));
      return handle;
    }

    it("drags a project above another, shows it there, and saves the shown order once", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      const handle = drag("empty", 10);
      expect(sectionNames()).toEqual(["empty", "flux", "hive"]);
      expect(column().hasAttribute("data-folded")).toBe(true);
      expect(column().hasAttribute("data-takes-escape")).toBe(true);
      expect(screen.getByRole("region", { name: "empty" }).hasAttribute("data-slot")).toBe(true);
      expect(column().querySelector('[inert][aria-hidden="true"]')?.textContent).toContain("empty");
      fireEvent.pointerUp(handle, at(10));
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith(["p3", "p1", "p2"]);
      expect(sectionNames()).toEqual(["empty", "flux", "hive"]);
      expect(column().hasAttribute("data-folded")).toBe(false);
      expect(column().hasAttribute("data-takes-escape")).toBe(false);
      expect(column().querySelector("[inert]")).toBeNull();
      expect(live()).toBe("Dropped empty at position 1 of 3.");
    });

    it("keeps the lifted copy inside the window, however far the pointer goes", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      const handle = drag("flux", window.innerHeight + 500);
      const copy = column().querySelector<HTMLElement>('[inert][aria-hidden="true"]')!;
      expect(copy.style.getPropertyValue("--lifted-top")).toBe(`${window.innerHeight - ROW}px`);
      fireEvent.pointerMove(handle, at(-500));
      expect(copy.style.getPropertyValue("--lifted-top")).toBe("0px");
      fireEvent.pointerCancel(handle, at(-500));
    });

    it("scrolls what holds the column when the column doesn't scroll itself, beside one card at a time", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      const holder = column().parentElement!;
      holder.setAttribute("data-scrolls-column", "");
      const handle = drag("flux", 300);
      await waitFor(() => expect(holder.scrollTop).toBeGreaterThan(0));
      expect(column().scrollTop).toBe(0);
      fireEvent.pointerCancel(handle, at(300));
    });

    it("does nothing for a press that moves less than 4px", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      const handle = grip("empty");
      fireEvent.pointerDown(handle, { ...at(100), button: 0 });
      fireEvent.pointerMove(handle, at(97));
      expect(column().hasAttribute("data-folded")).toBe(false);
      fireEvent.pointerUp(handle, at(97));
      expect(saveSpy).not.toHaveBeenCalled();
      expect(sectionNames()).toEqual(["flux", "hive", "empty"]);
    });

    it("puts the project back on Esc mid-drag, and saves nothing", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      const handle = drag("empty", 10);
      expect(sectionNames()).toEqual(["empty", "flux", "hive"]);
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(sectionNames()).toEqual(["flux", "hive", "empty"]);
      expect(column().hasAttribute("data-folded")).toBe(false);
      expect(live()).toBe("empty is back at position 3 of 3.");
      fireEvent.pointerUp(handle, at(10));
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it("puts the project back when the pointer is cancelled", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      const handle = drag("empty", 10);
      fireEvent.pointerCancel(handle, at(10));
      expect(sectionNames()).toEqual(["flux", "hive", "empty"]);
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it("moves a project with Space, the arrows and Space, keeping focus on its grip", async () => {
      show();
      await screen.findByRole("region", { name: "flux" });
      const handle = grip("flux");
      act(() => handle.focus());
      fireEvent.keyDown(handle, { key: " " });
      expect(column().hasAttribute("data-folded")).toBe(true);
      expect(column().hasAttribute("data-takes-escape")).toBe(true);
      expect(screen.getByRole("region", { name: "flux" }).hasAttribute("data-lifted")).toBe(true);
      expect(handle.hasAttribute("data-lifted")).toBe(true);
      expect(live()).toBe("Picked up flux, position 1 of 3.");
      fireEvent.keyDown(handle, { key: "ArrowDown" });
      expect(sectionNames()).toEqual(["hive", "flux", "empty"]);
      expect(live()).toBe("flux, position 2 of 3.");
      expect(document.activeElement).toBe(grip("flux"));
      fireEvent.keyDown(grip("flux"), { key: " " });
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith(["p2", "p1", "p3"]);
      expect(live()).toBe("Dropped flux at position 2 of 3.");
      expect(column().hasAttribute("data-folded")).toBe(false);
      expect(document.activeElement).toBe(grip("flux"));
    });

    it("moves up too, and no further than the top", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      act(() => grip("empty").focus());
      fireEvent.keyDown(grip("empty"), { key: "Enter" });
      fireEvent.keyDown(grip("empty"), { key: "ArrowUp" });
      fireEvent.keyDown(grip("empty"), { key: "ArrowUp" });
      fireEvent.keyDown(grip("empty"), { key: "ArrowUp" });
      expect(sectionNames()).toEqual(["empty", "flux", "hive"]);
      expect(document.activeElement).toBe(grip("empty"));
      fireEvent.keyDown(grip("empty"), { key: "Enter" });
      expect(saveSpy).toHaveBeenCalledWith(["p3", "p1", "p2"]);
    });

    it("puts it back on Esc, saving nothing", async () => {
      show();
      await screen.findByRole("region", { name: "flux" });
      act(() => grip("flux").focus());
      fireEvent.keyDown(grip("flux"), { key: " " });
      fireEvent.keyDown(grip("flux"), { key: "ArrowDown" });
      fireEvent.keyDown(grip("flux"), { key: "Escape" });
      expect(sectionNames()).toEqual(["flux", "hive", "empty"]);
      expect(live()).toBe("flux is back at position 1 of 3.");
      expect(column().hasAttribute("data-takes-escape")).toBe(false);
      expect(saveSpy).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(grip("flux"));
    });

    it("drops and saves when focus leaves mid-move", async () => {
      show();
      await screen.findByRole("region", { name: "flux" });
      act(() => grip("flux").focus());
      fireEvent.keyDown(grip("flux"), { key: " " });
      fireEvent.keyDown(grip("flux"), { key: "ArrowDown" });
      const link = within(screen.getByRole("region", { name: "empty" })).getByRole("link", { name: "Ideas, 2" });
      await act(async () => link.focus());
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith(["p2", "p1", "p3"]);
      expect(column().hasAttribute("data-folded")).toBe(false);
      expect(document.activeElement).toBe(link);
    });

    it("points every grip at the keys line", async () => {
      show();
      await screen.findByRole("region", { name: "flux" });
      const ids = ["flux", "hive", "empty"].map((name) => grip(name).getAttribute("aria-describedby"));
      expect(new Set(ids).size).toBe(1);
      expect(document.getElementById(ids[0]!)?.textContent).toBe(
        "Press Space to pick it up, the up and down arrows to move it, Space to drop it, and Escape to put it back.",
      );
    });

    it("shows no grip with one project", async () => {
      vi.spyOn(api, "board").mockResolvedValue({ ...board, projects: [flux] });
      show();
      await screen.findByRole("region", { name: "flux" });
      expect(screen.queryByRole("button", { name: /^Move/ })).toBeNull();
    });

    it("puts the projects back and says so when the save fails, and the next save that works clears it", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      fireEvent.pointerUp(drag("empty", 10), at(10));
      expect(sectionNames()).toEqual(["empty", "flux", "hive"]);
      await act(async () => saves[0]!.reject(new HttpError("Could not reach the hive.", 502)));
      expect(sectionNames()).toEqual(["flux", "hive", "empty"]);
      expect(screen.getByRole("alert").textContent).toBe(
        "Couldn't save the order: Could not reach the hive. The projects are back where they were.",
      );
      fireEvent.pointerUp(drag("hive", 10), at(10));
      await act(async () => saves[1]!.resolve({ projects: [hive, flux, empty] }));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(sectionNames()).toEqual(["hive", "flux", "empty"]);
    });

    it("ends the move when the moved project is deleted mid-drag", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      const handle = drag("empty", 10);
      emit({ type: "project.deleted", projectId: "p3" });
      expect(sectionNames()).toEqual(["flux", "hive"]);
      expect(column().hasAttribute("data-folded")).toBe(false);
      expect(column().querySelector("[inert]")).toBeNull();
      fireEvent.pointerUp(handle, at(10));
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it("keeps its own order through a project added mid-move, which goes last", async () => {
      show();
      await screen.findByRole("region", { name: "empty" });
      const handle = drag("empty", 10);
      emit({ type: "project.updated", project: project("p4", "fresh", "teal") });
      expect(sectionNames()).toEqual(["empty", "flux", "hive", "fresh"]);
      emit({ type: "projects.reordered", projectIds: ["p2", "p1", "p3", "p4"] });
      expect(sectionNames()).toEqual(["empty", "flux", "hive", "fresh"]);
      fireEvent.pointerUp(handle, at(10));
      expect(saveSpy).toHaveBeenCalledWith(["p3", "p1", "p2", "p4"]);
    });

    it("marks the column still under Reduce motion", async () => {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: vi.fn(() => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })),
      });
      try {
        show();
        await screen.findByRole("region", { name: "flux" });
        expect(column().hasAttribute("data-still")).toBe(true);
      } finally {
        delete (window as { matchMedia?: unknown }).matchMedia;
      }
    });

    it("isn't still without Reduce motion", async () => {
      show();
      await screen.findByRole("region", { name: "flux" });
      expect(column().hasAttribute("data-still")).toBe(false);
    });
  });

  describe("CSS", () => {
    it("sticks, scrolls on its own, and hides below 60rem", () => {
      const source = css("/InProgressColumn.module.css");
      const column = rule(source, ".column");
      expect(column).toContain("position: sticky");
      expect(column).toContain("max-height:");
      expect(column).toContain("overflow-y: auto");
      expect(rule(media(source, "(max-width: 60rem)"), ".column")).toContain("display: none");
    });

    it("raises the lifted heading as a popover, and takes its still form from data-still, never a media query", () => {
      const source = css("/InProgressColumn.module.css");
      const lifted = rule(source, ".lifted");
      expect(lifted).toContain("background: var(--color-popover-bg)");
      expect(lifted).toContain("box-shadow: var(--shadow-popover)");
      expect(source).not.toContain("prefers-reduced-motion");
      expect(rule(source, ".column[data-still] .lifted")).toContain("transition: none");
    });

    it("sets every project's group apart by space alone, with no rule, and keeps the projects' old small headings and the quiet project's line gone", () => {
      const source = css("/InProgressColumn.module.css");
      const project = rule(source, ".project");
      expect(project).not.toContain("border-top");
      expect(source).not.toContain(".project + .project");
      expect(rule(source, ".column")).toContain("gap: var(--space-7)");
      expect(source).not.toContain(".projectName");
      expect(source).not.toContain(".none");
    });

    it("steps the column's title down to a small label, so the project names are the loudest thing in it", () => {
      const source = css("/InProgressColumn.module.css");
      const title = rule(source, ".title");
      expect(title).toContain("font-family: var(--font-label)");
      expect(title).toContain("font-size: var(--text-md)");
      expect(title).toContain("font-weight: var(--weight-label)");
      expect(title).toContain("color: var(--color-text-secondary)");
      expect(rule(source, ".count")).toContain("font-size: var(--text-sm)");
    });

    it("gives the heading no min-height, since Home has no title beside it", () => {
      expect(rule(css("/InProgressColumn.module.css"), ".heading")).not.toContain("min-height");
    });

    it("makes Home a grid of the list and the column, and the list alone below the same 60rem", () => {
      const source = css("/ForYou.module.css");
      expect(rule(source, ".main")).toContain("grid-template-columns: minmax(0, 1fr) var(--progress-col-width)");
      expect(rule(media(source, "(max-width: 60rem)"), ".main")).toContain("grid-template-columns: minmax(0, 1fr)");
    });
  });
});

describe("InProgressColumn folds", () => {
  beforeEach(() => {
    localStorage.clear();
    resetFoldedProjects();
    listeners.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetFoldedProjects();
  });

  const foldButton = (name: string) =>
    within(screen.getByRole("region", { name })).getByRole("button", { name: new RegExp(`^(Fold|Unfold) ${name}$`) });

  it("folds a project's tiles away under its heading, keeps it in this browser, and unfolds them", async () => {
    vi.spyOn(api, "board").mockResolvedValue(board);
    const { unmount } = show();
    const fluxSection = await screen.findByRole("region", { name: "flux" });
    const fold = foldButton("flux");
    expect(fold).toHaveAccessibleName("Fold flux");
    expect(fold).toHaveAttribute("aria-expanded", "true");
    const tiles = document.getElementById(fold.getAttribute("aria-controls")!)!;
    expect(tiles.tagName).toBe("DIV");
    expect(fluxSection).toContainElement(tiles);
    expect(within(tiles).getByRole("link", { name: "Card f-refine, Refine, needs you" })).toBeTruthy();
    await act(async () => fold.click());
    expect(foldButton("flux")).toHaveAccessibleName("Unfold flux");
    expect(foldButton("flux")).toHaveAttribute("aria-expanded", "false");
    expect(tiles).not.toBeVisible();
    expect(within(fluxSection).getByRole("heading", { level: 3, name: "flux" })).toBeVisible();
    // The other projects stay as they were.
    expect(within(screen.getByRole("region", { name: "hive" })).getByRole("link", { name: "Card h-spec, Spec, working" })).toBeVisible();
    expect(JSON.parse(localStorage.getItem(FOLDED_PROJECTS_KEY)!)).toEqual(["p1"]);

    unmount();
    resetFoldedProjects();
    show();
    await screen.findByRole("region", { name: "flux" });
    expect(foldButton("flux")).toHaveAttribute("aria-expanded", "false");
    await act(async () => foldButton("flux").click());
    expect(foldButton("flux")).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByRole("region", { name: "flux" })).getByRole("link", { name: "Card f-refine, Refine, needs you" })).toBeVisible();
    expect(JSON.parse(localStorage.getItem(FOLDED_PROJECTS_KEY)!)).toEqual([]);
  });

  it("has no chevron for a project with no tiles, and keeps its fold for when a card starts", async () => {
    localStorage.setItem(FOLDED_PROJECTS_KEY, JSON.stringify(["p3"]));
    vi.spyOn(api, "board").mockResolvedValue(board);
    show();
    const section = await screen.findByRole("region", { name: "empty" });
    expect(within(section).queryByRole("button", { name: /^(Fold|Unfold) / })).toBeNull();
    emit({ type: "card.updated", card: card("e-idea", "p3", "refine") });
    expect(foldButton("empty")).toHaveAttribute("aria-expanded", "false");
    expect(within(section).getByText("Card e-idea")).not.toBeVisible();
  });

  it("has no rule between projects: space alone sets the groups apart", () => {
    const source = css("/InProgressColumn.module.css");
    const project = rule(source, ".project");
    expect(project).not.toContain("border");
    expect(project).not.toContain("--project-rule-width");
    expect(rule(source, ".column")).toContain("gap: var(--space-7)");
    expect(project).toContain("gap: var(--space-3)");
    expect(source).toMatch(/\.foldable\[hidden\]\s*\{\s*display: none;/);
  });

  // docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md: the fold takes the Next line.
  const nextFlux = new Map([["p1", { cardId: "f-idea", projectId: "p1", title: "Card f-idea", reason: "It's first." }]]);
  const showWithNext = () =>
    render(
      <MemoryRouter>
        <InProgressColumn next={nextFlux} />
      </MemoryRouter>,
    );

  it("folds a project's Next line away with its tiles, keeps it folded after a remount, and unfolds both", async () => {
    vi.spyOn(api, "board").mockResolvedValue(board);
    const { unmount } = showWithNext();
    const fluxSection = await screen.findByRole("region", { name: "flux" });
    const wrapper = document.getElementById(foldButton("flux").getAttribute("aria-controls")!)!;
    const nextLink = within(fluxSection).getByRole("link", { name: "Card f-idea" });
    expect(wrapper).toContainElement(nextLink);
    expect(within(wrapper).getByRole("link", { name: "Card f-refine, Refine, needs you" })).toBeTruthy();
    await act(async () => foldButton("flux").click());
    expect(nextLink).not.toBeVisible();
    expect(within(fluxSection).getByRole("link", { name: "Card f-refine, Refine, needs you", hidden: true })).not.toBeVisible();

    unmount();
    resetFoldedProjects();
    showWithNext();
    await screen.findByRole("region", { name: "flux" });
    expect(foldButton("flux")).toHaveAttribute("aria-expanded", "false");
    expect(
      within(screen.getByRole("region", { name: "flux" })).getByRole("link", { name: "Card f-idea", hidden: true }),
    ).not.toBeVisible();
    await act(async () => foldButton("flux").click());
    const again = screen.getByRole("region", { name: "flux" });
    expect(within(again).getByRole("link", { name: "Card f-idea" })).toBeVisible();
    expect(within(again).getByRole("link", { name: "Card f-refine, Refine, needs you" })).toBeVisible();
  });

  it("folds each project to its heading during a move, Next lines included", async () => {
    vi.spyOn(api, "board").mockResolvedValue(board);
    showWithNext();
    const fluxSection = await screen.findByRole("region", { name: "flux" });
    const handle = within(fluxSection).getByRole("button", { name: "Move flux" });
    act(() => handle.focus());
    fireEvent.keyDown(handle, { key: " " });
    expect(column().hasAttribute("data-folded")).toBe(true);
    // Each Next line and each project's tiles sit in the wrapper the move folds away.
    for (const section of within(column()).getAllByRole("region")) {
      const wrapper = section.querySelector(":scope > div[id]")!;
      expect(wrapper).not.toBeNull();
      for (const child of Array.from(section.children).slice(1)) expect(child).toBe(wrapper);
    }
    expect(within(fluxSection).getByRole("link", { name: "Card f-idea" }).closest("section > div[id]")).not.toBeNull();
    const source = css("/InProgressColumn.module.css");
    expect(rule(source, ".column[data-folded] .foldable")).toContain("display: none");
    expect(rule(source, ".foldable")).toContain("display: contents");
    expect(source).not.toContain(".column[data-folded] .tiles");
    fireEvent.keyDown(handle, { key: "Escape" });
  });
});

describe("InProgressColumn folders", () => {
  // docs/specs/2026-12-06-project-folders-on-home.md. clau-apps sits in C:\code beside claude-hive and flux, so it's a
  // folder; its projects come in the stored order between the loose ones.
  const at = (id: string, name: string, path: string): ProjectSummary => ({ ...project(id, name, "blue"), path });
  const hiveP = at("p-hive", "claude-hive", "C:\\code\\claude-hive");
  const doe = at("p-doe", "claudoes", "C:\\code\\clau-apps\\claudoes");
  const fluxP = at("p-flux", "flux", "C:\\code\\flux");
  const focus = at("p-focus", "claufocus", "C:\\code\\clau-apps\\claufocus");
  const zap = at("p-zap", "clauzap", "C:\\code\\clau-apps\\clauzap");
  const folderBoard: BoardResponse = {
    projects: [hiveP, doe, fluxP, focus, zap],
    cards: [card("d-build", "p-doe", "build"), card("f-spec", "p-focus", "spec", "needs-you"), card("h-tryit", "p-hive", "tryit", "needs-you")],
    chats: [],
  };
  const entry = (cardId: string, projectId: string): ForYouItem => ({
    card: { ...card(cardId, projectId, "spec", "needs-you"), title: `Title ${cardId}` },
    projectName: "x",
    projectColor: "blue",
    projectIcon: "anchor",
    since: new Date().toISOString(),
    kind: "stuck",
    text: "It stopped",
    pending: null,
    actions: [],
    app: null,
    once: null,
    mockup: null,
    whatYouGet: null,
    idea: null,
  });

  function Where() {
    const location = useLocation();
    return <p data-testid="where">{location.pathname + location.search}</p>;
  }

  function showAt(path = "/") {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <ProjectFilterProvider>
          <ForYouProvider>
            <Where />
            <InProgressColumn />
          </ForYouProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
  }

  const where = () => screen.getByTestId("where").textContent;
  const row = () => screen.getByRole("link", { name: /^Open clau-apps: / });

  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
    vi.spyOn(api, "board").mockResolvedValue(folderBoard);
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  });
  afterEach(() => vi.restoreAllMocks());

  it("shows one clau-apps row among the loose projects' headings, with its counts", async () => {
    showAt();
    await screen.findByRole("region", { name: "clau-apps" });
    expect(sectionNames()).toEqual(["clau-apps", "claude-hive", "flux"]);
    expect(row()).toHaveAccessibleName("Open clau-apps: 3 projects · 2 in progress");
    expect(row().getAttribute("href")).toBe("/?folder=clau-apps");
    expect(screen.queryByRole("heading", { name: "claudoes" })).toBeNull();
    expect(within(screen.getByRole("region", { name: "clau-apps" })).queryByRole("link", { name: "Chat" })).toBeNull();
  });

  it("lights the row's lamp while a folder card needs you, and names it and an asking chat", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("f-spec", "p-focus")] });
    vi.spyOn(api, "board").mockResolvedValue({ ...folderBoard, chats: [chat("c-zap", "p-zap", "asking")] });
    showAt();
    await waitFor(() => expect(row()).toHaveAccessibleName("Open clau-apps: 3 projects · 2 in progress, needs you"));
    expect(row().querySelector("[data-lamp]")?.getAttribute("title")).toBe("Needs you: Title f-spec and clauzap's chat");
  });

  // docs/changelog/2026-12-12-project-chat-unread-replies.md
  it("shows the new-reply dot, with no lamp, while only a folder project's chat has a new reply, and the lamp wins", async () => {
    const replied = { ...chat("c-doe", "p-doe", "idle"), unread: true as const };
    vi.spyOn(api, "board").mockResolvedValue({ ...folderBoard, chats: [replied] });
    const { unmount } = showAt();
    await waitFor(() => expect(row()).toHaveAccessibleName("Open clau-apps: 3 projects · 2 in progress, a chat replied"));
    expect(row().querySelector("[data-lamp]")).toBeNull();
    expect(row().querySelector('[title="New reply in claudoes\'s chat"]')).not.toBeNull();
    unmount();

    vi.spyOn(api, "board").mockResolvedValue({ ...folderBoard, chats: [replied, chat("c-zap", "p-zap", "asking")] });
    showAt();
    await waitFor(() => expect(row()).toHaveAccessibleName("Open clau-apps: 3 projects · 2 in progress, needs you"));
    expect(row().querySelector('[title^="New repl"]')).toBeNull();
  });

  it("keeps the lamp dark while only a loose project needs you", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("h-tryit", "p-hive")] });
    showAt();
    await screen.findByRole("region", { name: "clau-apps" });
    await waitFor(() => expect(api.forYou).toHaveBeenCalled());
    await act(async () => {});
    expect(row()).toHaveAccessibleName("Open clau-apps: 3 projects · 2 in progress");
    expect(row().querySelector("[data-lamp]")).toBeNull();
  });

  it("opens Home for the folder alone, and Back to Home comes back out to the row", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("h-tryit", "p-hive")] });
    showAt();
    await screen.findByRole("region", { name: "clau-apps" });
    fireEvent.click(row());
    expect(where()).toBe("/?folder=clau-apps");
    const all = await screen.findByRole("link", { name: /^Back to Home/ });
    expect(screen.getByRole("complementary", { name: "clau-apps" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "clau-apps" })).toBeTruthy();
    const folderColumn = screen.getByRole("complementary", { name: "clau-apps" });
    expect(within(folderColumn).getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual([
      "claudoes",
      "claufocus",
      "clauzap",
    ]);
    expect(document.activeElement).toBe(all);
    // A loose project's entry waits: the link counts it and names it, and stays plain.
    await waitFor(() => expect(all).toHaveTextContent("Back to Home · 1 waiting"));
    expect(all.hasAttribute("data-asking")).toBe(false);
    expect(all.getAttribute("title")).toBe("Needs you: Title h-tryit");
    fireEvent.click(all);
    expect(where()).toBe("/");
    await screen.findByRole("region", { name: "clau-apps" });
    expect(document.activeElement).toBe(row());
  });

  it("stays inside the folder on a fresh load at its address, with the folder's counts", async () => {
    showAt("/?folder=clau-apps");
    await screen.findByRole("heading", { level: 2, name: "clau-apps" });
    expect(screen.getByRole("complementary", { name: "clau-apps" }).textContent).toContain("3 projects · 2 in progress");
    expect(screen.queryByRole("region", { name: "claude-hive" })).toBeNull();
  });

  it("counts only the shown projects, and drops the row when the filter hides all of them", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p-zap"]));
    const view = showAt();
    await screen.findByRole("region", { name: "clau-apps" });
    expect(row()).toHaveAccessibleName("Open clau-apps: 2 projects · 2 in progress");
    view.unmount();
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p-zap", "p-doe", "p-focus"]));
    showAt();
    await screen.findByRole("region", { name: "flux" });
    expect(sectionNames()).toEqual(["claude-hive", "flux"]);
  });

  // docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md: the folders first, then one hairline.
  /** The column's top-level children, sections by name and the line as "line". */
  const columnOrder = (name = "In progress") =>
    Array.from(screen.getByRole("complementary", { name }).querySelectorAll(":scope > section, :scope > hr")).map((el) =>
      el.tagName === "HR" ? "line" : el.getAttribute("aria-label"),
    );

  it("draws one hairline between the clau-apps row and the first loose project", async () => {
    showAt();
    await screen.findByRole("region", { name: "clau-apps" });
    expect(columnOrder()).toEqual(["clau-apps", "line", "claude-hive", "flux"]);
    expect(screen.getByRole("separator")).toBeTruthy();
  });

  it("draws no line with only the folder shown, with only loose projects, or inside the folder", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p-hive", "p-flux"]));
    const view = showAt();
    await screen.findByRole("region", { name: "clau-apps" });
    expect(columnOrder()).toEqual(["clau-apps"]);
    view.unmount();

    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p-doe", "p-focus", "p-zap"]));
    const loose = showAt();
    await screen.findByRole("region", { name: "flux" });
    expect(columnOrder()).toEqual(["claude-hive", "flux"]);
    loose.unmount();

    localStorage.clear();
    showAt("/?folder=clau-apps");
    await screen.findByRole("region", { name: "claufocus" });
    expect(columnOrder("clau-apps")).toEqual(["claudoes", "claufocus", "clauzap"]);
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("gives a lone folder row no grip, since it has nowhere to go", async () => {
    showAt();
    await screen.findByRole("region", { name: "clau-apps" });
    expect(screen.queryByRole("button", { name: "Move the clau-apps folder" })).toBeNull();
    expect(screen.getByRole("button", { name: "Move claude-hive" })).toBeTruthy();
  });

  describe("moving", () => {
    const ROW = 40;
    let saveSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      saveSpy = vi.spyOn(api, "reorderProjects").mockImplementation(() => new Promise<ProjectsResponse>(() => {}));
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const section = this.closest("section");
        const aside = this.closest("aside");
        const index = section && aside ? Array.from(aside.querySelectorAll(":scope > section")).indexOf(section) : -1;
        const top = this.tagName === "ASIDE" ? 0 : index * ROW;
        const height = this.tagName === "ASIDE" ? 10 * ROW : index === -1 ? 0 : ROW;
        return { top, bottom: top + height, left: 0, right: 200, width: 200, height, x: 0, y: top, toJSON: () => ({}) };
      });
    });

    const live = (name: string) =>
      screen.getByRole("complementary", { name }).querySelector('[aria-live="polite"]')!.textContent;

    it("drags flux above claude-hive and saves every project, the folder's first and side by side, hidden ones too", async () => {
      localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p-zap"]));
      showAt();
      await screen.findByRole("region", { name: "clau-apps" });
      const handle = screen.getByRole("button", { name: "Move flux" });
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 2 * ROW + ROW / 2, button: 0 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 2 * ROW + ROW / 2 - 5 });
      expect(live("In progress")).toBe("Picked up flux, position 2 of 2.");
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: ROW + 10 });
      expect(sectionNames()).toEqual(["clau-apps", "flux", "claude-hive"]);
      fireEvent.pointerUp(handle, { pointerId: 1, clientX: 10, clientY: ROW + 10 });
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith(["p-doe", "p-focus", "p-zap", "p-flux", "p-hive"]);
      expect(live("In progress")).toBe("Dropped flux at position 1 of 2.");
    });

    it("drops claude-hive dragged above the line first under the line, counting within the loose projects", async () => {
      // flux comes before claude-hive in the stored order, so claude-hive starts second under the line.
      vi.spyOn(api, "board").mockResolvedValue({ ...folderBoard, projects: [doe, fluxP, focus, zap, hiveP] });
      showAt();
      await screen.findByRole("region", { name: "clau-apps" });
      expect(columnOrder()).toEqual(["clau-apps", "line", "flux", "claude-hive"]);
      const handle = screen.getByRole("button", { name: "Move claude-hive" });
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 2 * ROW + ROW / 2, button: 0 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 2 * ROW + ROW / 2 - 5 });
      expect(live("In progress")).toBe("Picked up claude-hive, position 2 of 2.");
      // Above the clau-apps row: the slot stays under the line, first among the loose projects.
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 10, clientY: 0 });
      expect(columnOrder()).toEqual(["clau-apps", "line", "claude-hive", "flux"]);
      fireEvent.pointerUp(handle, { pointerId: 1, clientX: 10, clientY: 0 });
      expect(saveSpy).toHaveBeenCalledWith(["p-doe", "p-focus", "p-zap", "p-hive", "p-flux"]);
      expect(live("In progress")).toBe("Dropped claude-hive at position 1 of 2.");
    });

    it("keeps the first loose project under the line on ArrowUp", async () => {
      showAt();
      await screen.findByRole("region", { name: "clau-apps" });
      const handle = screen.getByRole("button", { name: "Move claude-hive" });
      act(() => handle.focus());
      fireEvent.keyDown(handle, { key: " " });
      expect(live("In progress")).toBe("Picked up claude-hive, position 1 of 2.");
      fireEvent.keyDown(handle, { key: "ArrowUp" });
      expect(columnOrder()).toEqual(["clau-apps", "line", "claude-hive", "flux"]);
      expect(live("In progress")).toBe("Picked up claude-hive, position 1 of 2.");
      fireEvent.keyDown(screen.getByRole("button", { name: "Move claude-hive" }), { key: "Escape" });
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it("saves every clau-apps project first, then the loose projects in Home's order, on a drop", async () => {
      // Stored: claude-hive, claudoes, flux, claufocus, clauzap. Home shows clau-apps first.
      showAt();
      await screen.findByRole("region", { name: "clau-apps" });
      const handle = screen.getByRole("button", { name: "Move flux" });
      act(() => handle.focus());
      fireEvent.keyDown(handle, { key: " " });
      fireEvent.keyDown(screen.getByRole("button", { name: "Move flux" }), { key: " " });
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith(["p-doe", "p-focus", "p-zap", "p-hive", "p-flux"]);
    });

    it("moves a project inside the folder with Space and the arrows, saving only the folder's shown projects", async () => {
      showAt("/?folder=clau-apps");
      await screen.findByRole("region", { name: "claufocus" });
      const handle = screen.getByRole("button", { name: "Move claufocus" });
      expect(handle.getAttribute("title")).toBe("Drag to change the order of projects in clau-apps");
      act(() => handle.focus());
      fireEvent.keyDown(handle, { key: " " });
      fireEvent.keyDown(handle, { key: "ArrowUp" });
      fireEvent.keyDown(screen.getByRole("button", { name: "Move claufocus" }), { key: " " });
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith(["p-focus", "p-doe", "p-zap"]);
      expect(live("clau-apps")).toBe("Dropped claufocus at position 1 of 3.");
    });
  });
});

describe("InProgressColumn's next idea (docs/changelog/2026-12-12-up-next.md)", () => {
  beforeEach(() => {
    localStorage.clear();
    listeners.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it("names each project's next idea in Next under its heading, linking to the card, and nothing for a project without one", async () => {
    vi.spyOn(api, "board").mockResolvedValue(board);
    const next = new Map([["p3", { cardId: "e-idea2", projectId: "p3", title: "Card e-idea2", reason: "It unblocks two." }]]);
    render(
      <MemoryRouter>
        <InProgressColumn next={next} />
      </MemoryRouter>,
    );
    const emptySection = await screen.findByRole("region", { name: "empty" });
    const link = within(emptySection).getByRole("link", { name: "Card e-idea2" });
    expect(link.getAttribute("href")).toBe("/cards/e-idea2");
    expect(link.getAttribute("title")).toBe("It unblocks two.");
    expect(link.closest("p")!.textContent).toBe("Next: Card e-idea2");
    expect(within(screen.getByRole("region", { name: "flux" })).queryByText("Next:")).toBeNull();
  });
});

// docs/changelog/2027-01-02-quiet-projects-and-pages-beside-the-rail.md
describe("InProgressColumn's quiet projects", () => {
  beforeEach(() => {
    localStorage.clear();
    resetFoldedProjects();
    listeners.clear();
    vi.spyOn(api, "board").mockResolvedValue(board);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetFoldedProjects();
  });

  const next = new Map([["p3", { cardId: "e-idea", projectId: "p3", title: "Card e-idea", reason: null }]]);
  const showWith = (props: Partial<Parameters<typeof InProgressColumn>[0]>) =>
    render(
      <MemoryRouter>
        <InProgressColumn {...props} />
      </MemoryRouter>,
    );
  const sectionOf = (name: string) => screen.findByRole("region", { name });
  const chevron = (section: HTMLElement) => within(section).queryByRole("button", { name: /^(Fold|Unfold) / });

  it("is a heading alone with nothing in progress: no line and no chevron, whose place stays empty", async () => {
    showWith({});
    const section = await sectionOf("empty");
    expect(section.textContent).toBe("emptyChatIdeas2");
    expect(chevron(section)).toBeNull();
    expect(section.querySelector("[data-no-fold]")).not.toBeNull();
    expect(chevron(await sectionOf("flux"))).not.toBeNull();
  });

  it("gets its chevron when a card starts, and loses it when the last one lands", async () => {
    showWith({});
    const section = await sectionOf("empty");
    emit({ type: "card.updated", card: card("e-idea", "p3", "refine") });
    expect(chevron(section)).toHaveAccessibleName("Fold empty");
    emit({ type: "card.updated", card: card("e-idea", "p3", "done") });
    expect(chevron(section)).toBeNull();
  });

  it("keeps the chevron for a Next line alone in the column, and not in the rail, which draws no Next line", async () => {
    const view = showWith({ next });
    expect(chevron(await sectionOf("empty"))).not.toBeNull();
    view.unmount();
    showWith({ next, rail: true });
    expect(chevron(await sectionOf("empty"))).toBeNull();
  });

  it("has no chevron over cards that Home lists, since none of them stands here", async () => {
    showWith({ rail: true, waiting: new Set(["h-spec", "h-tryit"]) });
    expect(chevron(await sectionOf("hive"))).toBeNull();
    expect(chevron(await sectionOf("flux"))).not.toBeNull();
  });

  it("stands the folders a whole gap from the line, as far in the rail as in the column", () => {
    const source = css("/InProgressColumn.module.css");
    expect(rule(source, ".divider")).toContain("margin: 0;");
    // In the rail the line also starts and ends on the text edge.
    const gap = "calc(var(--space-7) - var(--space-6))";
    const inRail = rule(source, ".column[data-rail] > .divider");
    expect(inRail).toContain(`margin: ${gap} var(--rail-inset) ${gap} 0`);
    expect(inRail).toContain("border-top-color: var(--color-header-border)");
  });

  it("sets a folder's name in the rail as the projects' names are set there", () => {
    const row = rule(css("/FolderRow.module.css"), ":global([data-rail]) .row");
    expect(row).toContain("--name-size: var(--text-md)");
    expect(row).toContain("--name-face: var(--font-label)");
    expect(row).toContain("--name-weight: var(--weight-semibold)");
  });

  it("keeps a folder's name on a quiet Home in the heading face beside the rail, where <main> carries data-rail too", () => {
    const source = css("/FolderRow.module.css");
    const lead = rule(source, ".row[data-lead]");
    expect(lead).toContain("--name-face: var(--font-head)");
    expect(lead).toContain("--name-weight: var(--weight-head)");
    // The two rules weigh the same, so the later one wins.
    expect(source.indexOf(".row[data-lead] {")).toBeGreaterThan(source.indexOf(":global([data-rail]) .row {"));
  });
});
