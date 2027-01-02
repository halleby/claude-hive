// The command menu: Ctrl+K on every page, a search box that jumps to a card, a project or a page, or runs an action.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, CardSummary, HiveEvent, ProjectSummary } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: (_handler: (event: HiveEvent) => void) => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));
// Restart and update as the page holds it: off unless a test turns it on.
const openPanel = vi.fn();
let restartOn = false;
vi.mock("./restart", () => ({
  useRestart: () => ({ info: restartOn ? { on: true } : null, panelOpen: false, openPanel, closePanel: () => {} }),
}));

import { api } from "../api/client";
import { CommandMenu } from "./CommandMenu";
import { openCommandMenu, resetCommandMenuForTests } from "./commandMenuStore";
import { DESK_LAYOUT_KEY, RAIL_QUERY, resetDeskLayoutForTests } from "./deskLayout";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { NewIdeaProvider, useNewIdea } from "./newIdeaContext";
import { PHONE_QUERY } from "./phone";
import { ProjectFilterProvider } from "./projectFilterContext";
import { RemoteContext } from "./remote";
import { THEME_KEY, ThemeProvider } from "./theme";

const project = (id: string, name: string): ProjectSummary => ({
  id, name, path: `/r/${id}`, trustWarning: false, notify: true, color: "blue", icon: "anchor",
});
const card = (
  id: string,
  title: string,
  lane: CardSummary["lane"],
  state: CardSummary["state"] = "working",
  over: Partial<CardSummary> = {},
): CardSummary => ({
  id, projectId: "p1", title, lane, state, moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [], ...over,
});
const BOARD: BoardResponse = {
  projects: [project("p1", "flux"), project("p2", "hive")],
  cards: [
    card("c1", "Printer font", "build", "working"),
    card("c2", "Label overlap", "tryit", "needs-you"),
    card("c3", "Dark theme", "check", "stopped", { projectId: "p2" }),
    card("c4", "Parked plan", "plan", "paused", { paused: { since: "2026-12-25T10:00:00Z", stopped: null, leftQueue: false } }),
    card("c5", "Export to CSV", "ideas"),
  ],
  chats: [],
};

/** A window that matches the queries named, and no other. */
function windowMatching(...queries: string[]) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({ media, matches: queries.includes(media), addEventListener: () => {}, removeEventListener: () => {} })),
  );
}

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

/** What New idea was opened with, as its form would read it. */
function NewIdeaProbe() {
  const { open, preset } = useNewIdea();
  return <p data-testid="new-idea">{open ? `open:${preset.title ?? ""}` : "closed"}</p>;
}

function show({ path = "/settings", header = false, remote = false }: { path?: string; header?: boolean; remote?: boolean } = {}) {
  if (header) {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "listProjects").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "adb").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "bin").mockResolvedValue([]);
  }
  const page = (
    <NewIdeaProvider>
      {header ? <Header /> : null}
      <button type="button">Somewhere on the page</button>
      <Where />
      <NewIdeaProbe />
      <CommandMenu />
    </NewIdeaProvider>
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <RemoteContext.Provider value={{ remote, mockupKey: null }}>
          {/* The header's own providers read the board too: without it, the menu's reads are the only ones. */}
          {header ? (
            <ProjectFilterProvider>
              <ForYouProvider>{page}</ForYouProvider>
            </ProjectFilterProvider>
          ) : (
            page
          )}
        </RemoteContext.Provider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const pressKey = (init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "k", ctrlKey: true, ...init });
const dialog = () => screen.queryByRole("dialog", { name: "Command menu" });
const field = () => screen.getByRole("combobox");
const options = () => screen.getAllByRole("option").map((option) => option.textContent);
const highlighted = () => screen.getAllByRole("option").filter((option) => option.getAttribute("aria-selected") === "true");
const groups = () => screen.getAllByRole("group").map((group) => group.firstElementChild!.textContent);

/** The open menu, with the board read. */
async function opened(options: Parameters<typeof show>[0] = {}) {
  const view = show(options);
  pressKey();
  await screen.findByRole("group", { name: "Needs you" });
  return view;
}

beforeEach(() => {
  localStorage.clear();
  resetDeskLayoutForTests();
  resetCommandMenuForTests();
  restartOn = false;
  openPanel.mockClear();
  vi.spyOn(api, "board").mockResolvedValue(BOARD);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetDeskLayoutForTests();
  resetCommandMenuForTests();
});

describe("opening and closing", () => {
  it("opens on Ctrl+K as a dialog that takes Esc first, and closes on Ctrl+K again", async () => {
    show();
    expect(dialog()).toBeNull();
    expect(pressKey()).toBe(false);
    const menu = dialog()!;
    expect(menu).toHaveAttribute("aria-modal", "true");
    expect(menu).toHaveAttribute("data-takes-escape");
    expect(document.querySelector("[data-takes-escape]")).toBe(menu);
    pressKey();
    expect(dialog()).toBeNull();
    expect(document.querySelector("[data-takes-escape]")).toBeNull();
  });

  it("leaves the key alone with Shift or Alt, without Ctrl, and while it repeats", () => {
    show();
    expect(pressKey({ shiftKey: true })).toBe(true);
    expect(pressKey({ altKey: true })).toBe(true);
    expect(pressKey({ ctrlKey: false })).toBe(true);
    expect(pressKey({ repeat: true })).toBe(true);
    expect(pressKey({ ctrlKey: false, metaKey: true })).toBe(true);
    expect(dialog()).toBeNull();
  });

  it("is Cmd+K on a Mac", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    show();
    pressKey();
    expect(dialog()).toBeNull();
    pressKey({ ctrlKey: false, metaKey: true });
    expect(dialog()).not.toBeNull();
  });

  it("opens while the cursor is in a text box, and gives the focus back to it on Esc", async () => {
    const user = userEvent.setup();
    const view = show();
    const box = document.createElement("textarea");
    view.container.appendChild(box);
    box.focus();
    pressKey();
    expect(field()).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(dialog()).toBeNull();
    expect(box).toHaveFocus();
  });

  it("closes on a click on the scrim, and gives the focus back", async () => {
    const user = userEvent.setup();
    show();
    const before = screen.getByRole("button", { name: "Somewhere on the page" });
    before.focus();
    pressKey();
    expect(field()).toHaveFocus();
    await user.click(screen.getByTestId("command-menu-scrim"));
    expect(dialog()).toBeNull();
    expect(before).toHaveFocus();
  });

  it("keeps Esc to itself: what listens on the window never hears it", async () => {
    const user = userEvent.setup();
    const heard = vi.fn();
    window.addEventListener("keydown", heard);
    show();
    pressKey();
    heard.mockClear();
    await user.keyboard("{Escape}");
    window.removeEventListener("keydown", heard);
    expect(dialog()).toBeNull();
    expect(heard).not.toHaveBeenCalled();
  });

  it("keeps Tab in the field, its one tab stop", async () => {
    const user = userEvent.setup();
    await opened();
    await user.tab();
    expect(field()).toHaveFocus();
    await user.tab({ shift: true });
    expect(field()).toHaveFocus();
    expect(dialog()!.querySelectorAll("button, a, [tabindex]")).toHaveLength(0);
  });

  it("starts with an empty field each time it opens", async () => {
    const user = userEvent.setup();
    await opened();
    await user.type(field(), "board");
    await user.keyboard("{Escape}");
    pressKey();
    expect(field()).toHaveValue("");
  });
});

describe("the field and the list", () => {
  it("is a combobox over a listbox, with the first row highlighted", async () => {
    await opened();
    const box = field();
    expect(box).toHaveAttribute("type", "text");
    expect(box).toHaveAttribute("aria-expanded", "true");
    expect(box).toHaveAttribute("aria-autocomplete", "list");
    expect(box).toHaveAttribute("placeholder", "Jump to a card, a project or a page, or run an action");
    const list = screen.getByRole("listbox");
    expect(box).toHaveAttribute("aria-controls", list.id);
    const [first] = highlighted();
    expect(highlighted()).toHaveLength(1);
    expect(first).toBe(screen.getAllByRole("option")[0]);
    expect(box).toHaveAttribute("aria-activedescendant", first!.id);
  });

  it("lists what needs you, the pages and the actions while the field is empty, under labels that are no headings", async () => {
    await opened();
    expect(groups()).toEqual(["Needs you", "Pages", "Actions"]);
    const needs = within(screen.getByRole("group", { name: "Needs you" })).getAllByRole("option");
    expect(needs.map((row) => row.textContent)).toEqual(["Label overlapfluxTry it · Needs you", "Dark themehiveCheck · Stopped"]);
    expect(needs.map((row) => row.getAttribute("data-state"))).toEqual(["needs-you", "stopped"]);
    expect(needs[0]!.querySelector('[data-icon="projects.anchor"]')).not.toBeNull();
    expect(within(screen.getByRole("group", { name: "Pages" })).getAllByRole("option").map((row) => row.textContent)).toEqual([
      "Home", "Board", "Next", "Projects", "Usage", "Computer", "Settings", "Role prompts", "Stats", "Bin",
    ]);
    expect(screen.getByRole("option", { name: "Board" }).querySelector('[data-icon="navigation.board"]')).not.toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    // No other card, and no project, until you type.
    expect(screen.queryByRole("option", { name: /Printer font/ })).toBeNull();
    expect(screen.queryByRole("option", { name: /Chat · flux/ })).toBeNull();
  });

  it("finds cards, projects, pages and actions for the words, in every project", async () => {
    const user = userEvent.setup();
    await opened();
    await user.type(field(), "the");
    expect(groups()).toEqual(["Cards", "Actions"]);
    expect(options()).toEqual(["Dark themehiveCheck · Stopped", "Theme: Light", "Theme: Dark", "Theme: Match systemCurrent", "New idea: “the”"]);
    await user.clear(field());
    await user.type(field(), "flux");
    expect(groups()).toEqual(["Cards", "Projects", "Actions"]);
    expect(within(screen.getByRole("group", { name: "Projects" })).getAllByRole("option").map((row) => row.textContent)).toEqual([
      "flux", "Chat · flux", "Ideas · flux",
    ]);
    // A card's words in plain ink unless it needs you or has stopped.
    expect(screen.getByRole("option", { name: /Printer font/ })).not.toHaveAttribute("data-state");
    expect(screen.getByRole("option", { name: /Export to CSV/ }).textContent).toBe("Export to CSVfluxIdeas");
  });

  it("moves the highlight with ↓ and ↑, around the ends, and with the pointer", async () => {
    const user = userEvent.setup();
    await opened();
    const rows = screen.getAllByRole("option");
    await user.keyboard("{ArrowDown}");
    expect(highlighted()).toEqual([rows[1]]);
    expect(field()).toHaveAttribute("aria-activedescendant", rows[1]!.id);
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(highlighted()).toEqual([rows[rows.length - 1]]);
    await user.keyboard("{ArrowDown}");
    expect(highlighted()).toEqual([rows[0]]);
    fireEvent.mouseMove(rows[4]!);
    expect(highlighted()).toEqual([rows[4]]);
    // Typing puts it back on the first row.
    await user.type(field(), "b");
    expect(highlighted()).toEqual([screen.getAllByRole("option")[0]]);
  });

  it("scrolls the highlighted row into view inside the list", async () => {
    const user = userEvent.setup();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    try {
      await opened();
      scrolled.mockClear();
      await user.keyboard("{ArrowDown}");
      expect(scrolled).toHaveBeenCalledWith({ block: "nearest" });
      expect(scrolled.mock.contexts[0]).toBe(screen.getAllByRole("option")[1]);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("says which keys it takes, as keys", async () => {
    await opened();
    const keys = Array.from(dialog()!.querySelectorAll("kbd")).map((key) => key.textContent);
    expect(keys).toEqual(["↑", "↓", "Enter", "Esc"]);
    expect(dialog()!.querySelector("kbd")!.parentElement!.textContent).toBe("↑ ↓ to move, Enter to open, Esc to close");
  });

  it("says when the list was cut at 30 cards", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 57 }, (_, at) => card(`m${at}`, `Many ${at}`, "build"));
    vi.spyOn(api, "board").mockResolvedValue({ ...BOARD, cards: many });
    show();
    pressKey();
    await waitFor(() => expect(screen.queryByText("Looking for cards…")).toBeNull());
    await user.type(field(), "many");
    expect(within(screen.getByRole("group", { name: "Cards" })).getAllByRole("option")).toHaveLength(30);
    expect(screen.getByText("30 of 57 cards. Type more to narrow it.")).toBeInTheDocument();
  });
});

describe("where the rows come from", () => {
  it("reads the board on each open, and shows the pages and actions with a quiet line until it answers", async () => {
    let answer: (board: BoardResponse) => void = () => {};
    const board = vi.spyOn(api, "board").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show();
    pressKey();
    expect(board).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Looking for cards…");
    expect(groups()).toEqual(["Pages", "Actions"]);
    expect(highlighted()[0]!.textContent).toBe("Home");
    await act(async () => answer(BOARD));
    expect(screen.queryByRole("status")).toBeNull();
    expect(groups()).toEqual(["Needs you", "Pages", "Actions"]);
    // The highlight is on the first row there is.
    expect(highlighted()[0]!.textContent).toMatch(/^Label overlap/);
    pressKey();
    pressKey();
    expect(board).toHaveBeenCalledTimes(2);
  });

  it("still offers the pages and actions when the board can't be read", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "board").mockRejectedValue(new Error("offline"));
    show();
    pressKey();
    expect(await screen.findByText("Couldn't read the cards.")).toHaveAttribute("role", "status");
    expect(groups()).toEqual(["Pages", "Actions"]);
    await user.type(field(), "usage{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/usage");
    expect(dialog()).toBeNull();
  });

  it("drops a late answer from an earlier open", async () => {
    const answers: ((board: BoardResponse) => void)[] = [];
    vi.spyOn(api, "board").mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    show();
    pressKey();
    pressKey();
    pressKey();
    expect(answers).toHaveLength(2);
    await act(async () => answers[0]!({ ...BOARD, cards: [card("old", "An old card", "refine", "needs-you")] }));
    expect(screen.getByRole("status")).toHaveTextContent("Looking for cards…");
    expect(screen.queryByRole("option", { name: /An old card/ })).toBeNull();
    await act(async () => answers[1]!(BOARD));
    expect(screen.getByRole("option", { name: /Label overlap/ })).toBeInTheDocument();
  });
});

describe("running a row", () => {
  it("jumps to the highlighted card on Enter, and leaves the focus to the new page", async () => {
    const user = userEvent.setup();
    const view = show();
    const before = screen.getByRole("button", { name: "Somewhere on the page" });
    before.focus();
    pressKey();
    await screen.findByRole("group", { name: "Needs you" });
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/cards/c3");
    expect(dialog()).toBeNull();
    expect(before).not.toHaveFocus();
    view.unmount();
  });

  it("jumps to a card you type for, a landed or an idea too", async () => {
    const user = userEvent.setup();
    await opened();
    await user.type(field(), "export{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/cards/c5");
  });

  it("jumps to a page, and to a project's Chat and Ideas", async () => {
    const user = userEvent.setup();
    await opened();
    await user.type(field(), "role{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/roles");
    pressKey();
    await user.type(field(), "ideas hive{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/projects/p2/ideas");
    pressKey();
    await screen.findByRole("group", { name: "Needs you" });
    await user.type(field(), "chat");
    await user.click(screen.getByRole("option", { name: "Chat · flux" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/projects/p1/chat");
    expect(dialog()).toBeNull();
  });

  it("does nothing on Enter while an input method is picking a word", async () => {
    await opened();
    fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
    fireEvent.keyDown(field(), { key: "Enter", keyCode: 229 });
    expect(dialog()).not.toBeNull();
    expect(screen.getByTestId("where")).toHaveTextContent("/settings");
  });

  it("opens New idea, and with words in the field opens it with them as its title", async () => {
    const user = userEvent.setup();
    await opened();
    await user.click(screen.getByRole("option", { name: "New idea" }));
    expect(dialog()).toBeNull();
    expect(screen.getByTestId("new-idea")).toHaveTextContent("open:");
    expect(screen.getByTestId("new-idea").textContent).toBe("open:");

    pressKey();
    await user.type(field(), "A slider for the font size");
    const rows = screen.getAllByRole("option");
    expect(rows[rows.length - 1]!.textContent).toBe("New idea: “A slider for the font size”");
    await user.click(rows[rows.length - 1]!);
    expect(dialog()).toBeNull();
    expect(screen.getByTestId("new-idea").textContent).toBe("open:A slider for the font size");
  });

  it("pauses a card and closes, saying Pausing… while the call runs", async () => {
    const user = userEvent.setup();
    let answer: (card: CardSummary) => void = () => {};
    const pause = vi.spyOn(api, "pause").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await opened();
    await user.type(field(), "pause printer");
    const row = screen.getByRole("option", { name: "Pause “Printer font”" });
    expect(row.querySelector('[data-icon="laneActions.pause"]')).not.toBeNull();
    expect(highlighted()).toEqual([row]);
    await user.keyboard("{Enter}");
    expect(pause).toHaveBeenCalledWith("c1");
    expect(row.textContent).toBe("Pausing…");
    // Further Enters do nothing while it runs.
    await user.keyboard("{Enter}{Enter}");
    expect(pause).toHaveBeenCalledTimes(1);
    expect(dialog()).not.toBeNull();
    await act(async () => answer(BOARD.cards[0]!));
    expect(dialog()).toBeNull();
    expect(screen.getByTestId("where")).toHaveTextContent("/settings");
  });

  it("stays open and says why when the hive refuses a Pause", async () => {
    const user = userEvent.setup();
    const pause = vi.spyOn(api, "pause").mockRejectedValue(new Error("It can't pause while it lands on main."));
    await opened();
    await user.type(field(), "pause label{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("It can't pause while it lands on main.");
    expect(dialog()).not.toBeNull();
    expect(screen.getByRole("option", { name: "Pause “Label overlap”" })).toBeInTheDocument();
    // The row answers again.
    await user.keyboard("{Enter}");
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it("resumes a paused card", async () => {
    const user = userEvent.setup();
    const resume = vi.spyOn(api, "resume").mockResolvedValue(BOARD.cards[3]!);
    await opened();
    await user.type(field(), "resume");
    expect(within(screen.getByRole("group", { name: "Actions" })).getAllByRole("option").map((row) => row.textContent)).toEqual([
      "Resume “Parked plan”", "New idea: “resume”",
    ]);
    await user.click(screen.getByRole("option", { name: "Resume “Parked plan”" }));
    expect(resume).toHaveBeenCalledWith("c4");
    await waitFor(() => expect(dialog()).toBeNull());
  });

  it("picks a layout and a theme, and marks the ones the page is in", async () => {
    const user = userEvent.setup();
    await opened();
    expect(screen.getByRole("option", { name: /^Layout: Top bar\s*Current$/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^Theme: Match system\s*Current$/ })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Layout: Workbench" }));
    expect(dialog()).toBeNull();
    expect(localStorage.getItem(DESK_LAYOUT_KEY)).toBe("workbench");
    expect(document.documentElement.dataset.desk).toBe("workbench");

    pressKey();
    // "theme dark" alone finds the card "Dark theme" first: the colon makes it the action.
    await user.type(field(), "theme: dark{Enter}");
    expect(dialog()).toBeNull();
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");

    // The current one just closes the menu.
    pressKey();
    await user.click(screen.getByRole("option", { name: /^Theme: Dark\s*Current$/ }));
    expect(dialog()).toBeNull();
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(localStorage.getItem(DESK_LAYOUT_KEY)).toBe("workbench");
  });

  it("offers no layout at phone width", async () => {
    windowMatching(PHONE_QUERY);
    await opened();
    expect(screen.queryByRole("option", { name: /^Layout:/ })).toBeNull();
    expect(screen.getByRole("option", { name: "Theme: Light" })).toBeInTheDocument();
  });

  it("opens Restart and update's panel, only where it is on and not on a paired phone", async () => {
    const user = userEvent.setup();
    const first = await opened();
    expect(screen.queryByRole("option", { name: "Restart and update" })).toBeNull();
    first.unmount();
    resetCommandMenuForTests();

    restartOn = true;
    const paired = await opened({ remote: true });
    expect(screen.queryByRole("option", { name: "Restart and update" })).toBeNull();
    paired.unmount();
    resetCommandMenuForTests();

    await opened();
    await user.click(screen.getByRole("option", { name: "Restart and update" }));
    expect(openPanel).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });
});

describe("the header's way in", () => {
  it("is a button in the top bar, before New idea, that opens the menu and takes the focus back", async () => {
    const user = userEvent.setup();
    show({ header: true });
    const button = await screen.findByRole("button", { name: "Jump to: open the command menu" });
    expect(button.textContent).toBe("Jump to…Ctrl K");
    expect(button.querySelector("kbd")!.textContent).toBe("Ctrl K");
    expect(button).toHaveAttribute("aria-keyshortcuts", "Control+K");
    expect(screen.getByRole("banner")).not.toHaveAttribute("data-rail");
    const newIdea = screen.getByRole("button", { name: "New idea" });
    expect(Boolean(button.compareDocumentPosition(newIdea) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    await user.click(button);
    expect(field()).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(dialog()).toBeNull();
    expect(button).toHaveFocus();
  });

  it("is a button in the rail, under New idea and over the tabs", async () => {
    const user = userEvent.setup();
    localStorage.setItem(DESK_LAYOUT_KEY, "rail");
    windowMatching(RAIL_QUERY);
    show({ header: true });
    const button = await screen.findByRole("button", { name: "Jump to: open the command menu" });
    const rail = screen.getByRole("banner");
    expect(rail).toHaveAttribute("data-rail");
    expect(button.parentElement).toBe(rail);
    expect(button.previousElementSibling!.contains(screen.getByRole("button", { name: "New idea" }))).toBe(true);
    expect(button.nextElementSibling).toBe(screen.getByRole("navigation", { name: "Main" }));
    await user.click(button);
    expect(dialog()).not.toBeNull();
  });

  it("says ⌘ K on a Mac", async () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    show({ header: true });
    const button = await screen.findByRole("button", { name: "Jump to: open the command menu" });
    expect(button.querySelector("kbd")!.textContent).toBe("⌘ K");
    expect(button).toHaveAttribute("aria-keyshortcuts", "Meta+K");
  });

  it("isn't drawn at phone width, where the key still opens the menu", async () => {
    windowMatching(PHONE_QUERY);
    show({ header: true });
    await screen.findByRole("button", { name: "New idea" });
    expect(screen.queryByRole("button", { name: "Jump to: open the command menu" })).toBeNull();
    pressKey();
    expect(dialog()).not.toBeNull();
  });

  it("opens from the store, for whatever else wants to open it", () => {
    show();
    act(() => openCommandMenu());
    expect(dialog()).not.toBeNull();
  });
});

describe("the edges of the list and the focus", () => {
  it("says how many cards need you when it lists only the first eight", async () => {
    const waiting = Array.from({ length: 10 }, (_, at) => card(`w${at}`, `Waiting ${at}`, "refine", "needs-you"));
    vi.spyOn(api, "board").mockResolvedValue({ ...BOARD, cards: waiting });
    await opened();
    expect(within(screen.getByRole("group", { name: "Needs you" })).getAllByRole("option")).toHaveLength(8);
    expect(screen.getByText("8 of 10 cards that need you. Home lists them all.")).toBeInTheDocument();
  });

  it("waits for the cards before Enter makes an idea of words that may name one", async () => {
    const user = userEvent.setup();
    let answer: (board: BoardResponse) => void = () => {};
    vi.spyOn(api, "board").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show();
    pressKey();
    await user.type(field(), "printer{Enter}");
    // Only the row that makes an idea of the words is there so far, and Enter leaves it.
    expect(options()).toEqual(["New idea: “printer”"]);
    expect(dialog()).not.toBeNull();
    expect(screen.getByTestId("new-idea")).toHaveTextContent("closed");
    await act(async () => answer(BOARD));
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/cards/c1");
  });

  it("still makes an idea of the words on Enter once the cards are read, or couldn't be", async () => {
    const user = userEvent.setup();
    await opened();
    await user.type(field(), "zzz{Enter}");
    expect(screen.getByTestId("new-idea").textContent).toBe("open:zzz");

    vi.spyOn(api, "board").mockRejectedValue(new Error("offline"));
    pressKey();
    await screen.findByText("Couldn't read the cards.");
    await user.type(field(), "yyy{Enter}");
    expect(screen.getByTestId("new-idea").textContent).toBe("open:yyy");
  });

  it("takes the cursor back when something under it takes it, so Esc still closes it", async () => {
    const user = userEvent.setup();
    await opened();
    // What stands open under the menu took Esc first and gave the cursor to its own button.
    act(() => screen.getByRole("button", { name: "Somewhere on the page" }).focus());
    expect(field()).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(dialog()).toBeNull();
  });

  it("offers no New idea on the mockup's page, which has no header to draw its form", async () => {
    const user = userEvent.setup();
    await opened({ path: "/cards/c1/mockup" });
    expect(screen.queryByRole("option", { name: "New idea" })).toBeNull();
    await user.type(field(), "zzz");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("new-idea")).toHaveTextContent("closed");
  });
});
