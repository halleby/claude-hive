// The Next page (docs/specs/2026-12-12-next-on-its-own-page.md, docs/changelog/2026-12-12-up-next.md,
// docs/changelog/2026-12-12-next-suggests-missing-work.md): its head with the ranking state and Rank again, Auto mode,
// the line, Rank with Start, Scan with Add and Decline, the Projects filter, and the event that refreshes it.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent, NextIdea, NextSuggestion, NextView, ProjectSummary } from "@hive/shared";

const listeners = new Set<(event: HiveEvent) => void>();
vi.mock("../api/events", () => ({
  useHiveEvents: (handler: (event: HiveEvent) => void) => {
    listeners.add(handler);
  },
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));
vi.mock("../components/Header", () => ({ Header: () => null }));

import { api } from "../api/client";
import { NotifySettingsProvider } from "../components/notifySettings";
import { PROJECT_FILTER_KEY, ProjectFilterProvider } from "../components/projectFilterContext";
import { RemoteContext } from "../components/remote";
import { ThemeProvider } from "../components/theme";
import { Next } from "./Next";
import { Settings } from "./Settings";

const project = (id: string, name: string): ProjectSummary => ({
  id, name, path: `~/${name}`, trustWarning: false, notify: true, color: "blue", icon: "anchor",
});
const flux = project("p1", "flux");
const hive = project("p2", "hive");

const idea = (n: number, projectId = "p1", reason: string | null = `Reason ${n}`): NextIdea => ({
  cardId: `c${n}`, projectId, title: `Idea ${n}`, reason,
});
const suggestion = (n: number, projectId = "p1"): NextSuggestion => ({
  id: `s${n}`, projectId, title: `Work ${n}`, text: `Do work ${n}.`, source: `docs/TODO.md: Work ${n}`,
});
const view = (over: Partial<NextView> = {}): NextView => ({
  ideas: [idea(1), idea(2, "p2")], suggestions: [], rankedAt: new Date().toISOString(), ranking: false, line: null,
  auto: false, ...over,
});

/** The Next page at /next, under the Projects filter. `hidden` is what the filter hides, as this browser stored it. */
function show({ hidden = [] }: { hidden?: string[] } = {}) {
  if (hidden.length > 0) localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(hidden));
  render(
    <MemoryRouter initialEntries={["/next"]}>
      <ProjectFilterProvider>
        <Routes>
          <Route path="/next" element={<Next />} />
          <Route path="/cards/:id" element={<CardProbe />} />
        </Routes>
      </ProjectFilterProvider>
    </MemoryRouter>,
  );
}

/** Where an idea's link lands: the card's address, and the location state it was opened with. */
function CardProbe() {
  const location = useLocation();
  return <p data-testid="card">{`${location.pathname} ${JSON.stringify(location.state ?? null)}`}</p>;
}

const emit = (next: NextView) =>
  act(() => {
    for (const listener of listeners) listener({ type: "next.updated", next });
  });

/** The page's head, where the ranking state and Rank again stand. */
const head = () => screen.getByRole("heading", { level: 1, name: "Next" }).parentElement!;
const headState = () => within(head()).getByRole("status");
/** The rows of the list of ideas, or of the suggestions. */
const ideaRows = () => within(screen.getByRole("list", { name: "Ideas to start" })).getAllByRole("listitem");
const suggestionRows = () =>
  within(within(screen.getByRole("region", { name: "Scan" })).getByRole("list")).getAllByRole("listitem");
/** Auto mode's switch and the line under it. */
const autoBox = () => screen.getByRole("switch", { name: "Auto mode" }).closest("label")!.parentElement!;

beforeEach(() => {
  listeners.clear();
  localStorage.clear();
  vi.spyOn(api, "board").mockResolvedValue({ projects: [flux, hive], cards: [], chats: [] });
});
afterEach(() => vi.restoreAllMocks());

describe("the Next page", () => {
  it("lists each idea with its project, its title linking to the card, its reason and Start", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show();
    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    await waitFor(() => expect(within(items[0]!).getByText("flux")).toBeTruthy());
    expect(within(items[0]!).getByRole("link", { name: "Idea 1" }).getAttribute("href")).toBe("/cards/c1");
    expect(within(items[0]!).getByText("Reason 1")).toBeTruthy();
    expect(within(items[1]!).getByText("hive")).toBeTruthy();
    expect(within(items[1]!).getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Next" })).toBeTruthy();
    expect(headState().textContent).toMatch(/^Ranked \d\d:\d\d$/);
  });

  it("names the day of a ranking from another day", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ rankedAt: "2020-01-07T12:05:00Z" }));
    show();
    await screen.findAllByRole("listitem");
    expect(headState().textContent).toMatch(/^Ranked \w{3} \d{1,2} \w{3} \d\d:\d\d$/);
  });

  it("shows only the ideas of the projects the Projects filter shows", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show({ hidden: ["p1"] });
    const items = await screen.findAllByRole("listitem");
    expect(items.map((item) => within(item).getByRole("link").textContent)).toEqual(["Idea 2"]);
  });

  it("says an idea isn't ranked yet, and says so in the head before the first ranking", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ ideas: [idea(1, "p1", null)], rankedAt: null }));
    show();
    expect(await screen.findByText("Not ranked yet", { selector: "span:not([role])" })).toBeTruthy();
    expect(headState().textContent).toBe("Not ranked yet");
  });

  it("shows every idea, with no Show all", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ ideas: [1, 2, 3, 4, 5, 6, 7].map((n) => idea(n)) }));
    show();
    await screen.findAllByRole("listitem");
    expect(ideaRows()).toHaveLength(7);
    expect(ideaRows().map((row) => row.firstElementChild!.textContent)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    expect(screen.queryByRole("button", { name: /^Show all/ })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Rank" })).getByText("ideas", { exact: false }).textContent).toBe(
      "7 ideas",
    );
  });

  it("numbers only the ranked ideas, from 1, and an idea not ranked yet has no number", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ ideas: [idea(1), idea(2), idea(3, "p1", null)] }));
    show();
    await screen.findAllByRole("listitem");
    await waitFor(() =>
      expect(ideaRows().map((row) => row.firstElementChild!.textContent)).toEqual(["1", "2", "flux"]),
    );
  });

  it("says when no idea can start", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ ideas: [] }));
    show();
    expect(await screen.findByText("No idea can start now.")).toBeTruthy();
  });

  it("says no idea can start, and nothing to suggest, in the projects shown while the filter hides a project", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ ideas: [idea(1)], suggestions: [suggestion(1)] }));
    show({ hidden: ["p1"] });
    expect(await screen.findByText("No idea can start in the projects shown.")).toBeTruthy();
    expect(screen.getByText("Nothing to suggest in the projects shown.")).toBeTruthy();
  });

  it("shows the line that says why it waits or failed", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ line: "Next waits for the 5-hour limit, and ranks again once it lifts." }));
    show();
    expect((await screen.findByRole("alert")).textContent).toBe("Next waits for the 5-hour limit, and ranks again once it lifts.");
  });

  it("Start moves the idea to Refine, and shows a refusal by the idea", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    const move = vi.spyOn(api, "moveCard").mockRejectedValue(new Error("Start waits until “Base” is on main."));
    show();
    const items = await screen.findAllByRole("listitem");
    fireEvent.click(within(items[0]!).getByRole("button", { name: "Start" }));
    expect(move).toHaveBeenCalledWith("c1", { lane: "refine" });
    expect((await within(items[0]!).findByRole("alert")).textContent).toBe("Start waits until “Base” is on main.");
    expect(within(items[0]!).getByRole("button", { name: "Start" })).toBeTruthy();
  });

  it("Start: the row leaves with the hive's answer, and the line says “Idea 1” is in Refine now, with Open the card", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    vi.spyOn(api, "moveCard").mockResolvedValue(undefined as never);
    show();
    await screen.findAllByRole("listitem");
    fireEvent.click(within(ideaRows()[0]!).getByRole("button", { name: "Start" }));
    const rank = screen.getByRole("region", { name: "Rank" });
    const started = await within(rank).findByRole("status");
    expect(started.textContent).toBe("“Idea 1” is in Refine now. Open the card");
    expect(within(started).getByRole("link", { name: "Open the card" })).toHaveAttribute("href", "/cards/c1");
    emit(view({ ideas: [idea(2, "p2")] }));
    expect(ideaRows().map((row) => within(row).getByRole("link").textContent)).toEqual(["Idea 2"]);
    expect(within(rank).getByRole("status").textContent).toBe("“Idea 1” is in Refine now. Open the card");
  });

  it("an idea's link carries no Home state", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show();
    await screen.findAllByRole("listitem");
    fireEvent.click(within(ideaRows()[0]!).getByRole("link", { name: "Idea 1" }));
    expect((await screen.findByTestId("card")).textContent).toBe("/cards/c1 null");
  });

  it("Rank again ranks, and is greyed while a ranking runs", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    const rank = vi.spyOn(api, "rankNext").mockResolvedValue(view({ ideas: [idea(2, "p2"), idea(1)] }));
    show();
    await screen.findAllByRole("listitem");
    fireEvent.click(screen.getByRole("button", { name: "Rank again" }));
    expect(rank).toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByRole("link")[0]!.textContent).toBe("Idea 2"));
    emit(view({ ranking: true }));
    expect(headState().textContent).toBe("Ranking…");
    expect((screen.getByRole("button", { name: "Rank again" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Rank again: the head says Ranking…, then Ranked <time>", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ rankedAt: null }));
    const rank = vi.spyOn(api, "rankNext").mockResolvedValue(view({ rankedAt: null }));
    show();
    await screen.findAllByRole("listitem");
    expect(headState().textContent).toBe("Not ranked yet");
    const button = screen.getByRole("button", { name: "Rank again" });
    fireEvent.click(button);
    expect(rank).toHaveBeenCalled();
    expect(button).toBeDisabled(); // while the press runs
    await waitFor(() => expect(button).not.toBeDisabled()); // the hive answered
    emit(view({ rankedAt: null, ranking: true }));
    expect(headState().textContent).toBe("Ranking…");
    expect(button).toBeDisabled();
    emit(view({ ranking: false, rankedAt: new Date().toISOString() }));
    expect(headState().textContent).toMatch(/^Ranked \d\d:\d\d$/);
    expect(button).not.toBeDisabled();
  });

  it("follows the next.updated event", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show();
    await screen.findAllByRole("listitem");
    emit(view({ ideas: [idea(9)] }));
    expect(screen.getAllByRole("listitem").map((item) => within(item).getByRole("link").textContent)).toEqual(["Idea 9"]);
  });

  it("shows only the head until the first read answers", () => {
    vi.spyOn(api, "next").mockReturnValue(new Promise(() => {}));
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Next" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rank again" })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("region", { name: "Rank" })).toBeNull();
    expect(screen.getByRole("main").children).toHaveLength(1);
  });

  it("says Couldn't read Next when the read fails", async () => {
    vi.spyOn(api, "next").mockRejectedValue(new Error("offline"));
    show();
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't read Next: offline");
    expect(screen.queryByRole("button", { name: "Rank again" })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("Auto mode on the Next page", () => {
  it("Auto mode on the page saves the hive's setting, and Settings shows it on", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    const save = vi.spyOn(api, "setAutoMode").mockResolvedValue(view({ auto: true }));
    show();
    const toggle = await screen.findByRole("switch", { name: "Auto mode" });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(save).toHaveBeenCalledWith(true);
    await waitFor(() => expect(toggle).toBeChecked());
    cleanup();

    // Settings reads the hive's setting as the page saved it.
    vi.spyOn(api, "next").mockResolvedValue(view({ auto: true }));
    vi.spyOn(api, "settings").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "remote").mockReturnValue(new Promise(() => {}));
    render(
      <ThemeProvider>
        <MemoryRouter>
          <RemoteContext.Provider value={{ remote: false, mockupKey: null }}>
            <NotifySettingsProvider>
              <Settings />
            </NotifySettingsProvider>
          </RemoteContext.Provider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    const settings = await screen.findByRole("switch", { name: "Start the next idea by itself" });
    await waitFor(() => expect(settings).toBeChecked());
  });

  it("a refused Rank again shows in the line, never under the switch; a failed Auto mode press shows under the switch, never in the line", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    vi.spyOn(api, "setAutoMode").mockRejectedValue(new Error("offline"));
    vi.spyOn(api, "rankNext").mockRejectedValue(new Error("Next waits for the 5-hour limit."));
    show();
    const toggle = await screen.findByRole("switch", { name: "Auto mode" });
    await userEvent.click(toggle);
    expect((await within(autoBox()).findByRole("alert")).textContent).toBe("Couldn't save Auto mode: offline");
    expect(screen.getAllByRole("alert")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Rank again" }));
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    const line = screen.getAllByRole("alert").find((alert) => !autoBox().contains(alert))!;
    expect(line.textContent).toBe("Next waits for the 5-hour limit.");
    expect(within(autoBox()).getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Couldn't save Auto mode: offline",
    ]);
  });
});

describe("the Scan panel", () => {
  it("lists each under its heading, with its project, title, text, where it was found, Add and Decline", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1), suggestion(2, "p2")] }));
    show();
    await screen.findByRole("region", { name: "Scan" });
    const rows = suggestionRows();
    expect(rows).toHaveLength(2);
    await waitFor(() => expect(within(rows[0]!).getByText("flux")).toBeTruthy());
    expect(within(rows[0]!).getByText("Work 1")).toBeTruthy();
    expect(within(rows[0]!).getByText("Do work 1.")).toBeTruthy();
    expect(within(rows[0]!).getByText("From docs/TODO.md: Work 1")).toBeTruthy();
    expect(within(rows[0]!).queryByRole("link")).toBeNull(); // no card yet
    const add = within(rows[1]!).getByRole("button", { name: "Add" });
    expect(add).toHaveAccessibleDescription("Work 2");
    expect(within(rows[1]!).getByRole("button", { name: "Decline" })).toBeTruthy();
    expect(ideaRows()).toHaveLength(2); // the ideas stay a list of their own
  });

  it("shows only the suggestions of the projects the Projects filter shows", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1), suggestion(2, "p2")] }));
    show({ hidden: ["p1"] });
    await screen.findByRole("region", { name: "Scan" });
    expect(suggestionRows().map((row) => within(row).getByText(/^Work/).textContent)).toEqual(["Work 2"]);
  });

  it("Scan says there's nothing to suggest", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show();
    const scan = await screen.findByRole("region", { name: "Scan" });
    expect(within(scan).getByText("Nothing to suggest.")).toBeTruthy();
    expect(within(scan).queryByRole("list")).toBeNull();
  });

  it("Add adds it, and the row leaves with the hive's answer", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1), suggestion(2)] }));
    const add = vi.spyOn(api, "addSuggestion").mockResolvedValue(view({ suggestions: [suggestion(2)] }));
    show();
    await screen.findByRole("region", { name: "Scan" });
    fireEvent.click(within(suggestionRows()[0]!).getByRole("button", { name: "Add" }));
    expect(add).toHaveBeenCalledWith("s1");
    await waitFor(() => expect(suggestionRows()).toHaveLength(1));
    expect(within(suggestionRows()[0]!).getByText("Work 2")).toBeTruthy();
  });

  it("Decline declines it, and the row leaves with the hive's answer", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1)] }));
    const decline = vi.spyOn(api, "declineSuggestion").mockResolvedValue(view());
    show();
    await screen.findByRole("region", { name: "Scan" });
    fireEvent.click(within(suggestionRows()[0]!).getByRole("button", { name: "Decline" }));
    expect(decline).toHaveBeenCalledWith("s1");
    const scan = screen.getByRole("region", { name: "Scan" });
    await waitFor(() => expect(within(scan).queryByRole("listitem")).toBeNull());
    expect(screen.getByRole("region", { name: "Scan" })).toBe(scan);
  });

  it("greys both buttons while Add runs, then shows a refusal on the row and offers both again", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1)] }));
    let refuse: (error: Error) => void = () => {};
    vi.spyOn(api, "addSuggestion").mockReturnValue(new Promise((_resolve, reject) => {
      refuse = reject;
    }));
    show();
    await screen.findByRole("region", { name: "Scan" });
    const row = suggestionRows()[0]!;
    fireEvent.click(within(row).getByRole("button", { name: "Add" }));
    expect(within(row).getByRole("button", { name: "Adding…" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Decline" })).toBeDisabled();
    await act(async () => refuse(new Error("That suggestion is gone: Next ranked again since.")));
    expect(within(row).getByRole("alert").textContent).toBe("That suggestion is gone: Next ranked again since.");
    expect(within(row).getByRole("button", { name: "Add" })).not.toBeDisabled();
    expect(within(row).getByRole("button", { name: "Decline" })).not.toBeDisabled();
  });

  it("shows every suggestion, with no Show all", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [1, 2, 3, 4, 5, 6].map((n) => suggestion(n)) }));
    show();
    await screen.findByRole("region", { name: "Scan" });
    expect(suggestionRows()).toHaveLength(6);
    expect(screen.queryByRole("button", { name: /^Show all/ })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Scan" })).getByText("suggested", { exact: false }).textContent).toBe(
      "6 suggested",
    );
  });
});
