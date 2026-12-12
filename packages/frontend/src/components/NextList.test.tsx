// Next on Home (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md): the list,
// its head and line, Start, Show all, the suggestions with Add and Decline, and the event that refreshes it.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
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

import { api } from "../api/client";
import { useNext } from "./next";
import { NEXT_FOLDED_KEY, resetNextFoldedForTests } from "./nextFolded";
import { NEXT_SHOWN, NextList } from "./NextList";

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

function Home({ shown = null }: { shown?: ReadonlySet<string> | null }) {
  return <NextList next={useNext()} projects={[flux, hive]} shownIds={shown} />;
}

function show(shown: ReadonlySet<string> | null = null) {
  render(
    <MemoryRouter>
      <Home shown={shown} />
    </MemoryRouter>,
  );
}

/** The rows of the list of ideas, or of the suggestions. */
const ideaRows = () => within(screen.getByRole("list", { name: "Ideas to start" })).getAllByRole("listitem");
const suggestionRows = () =>
  within(within(screen.getByRole("region", { name: "Suggested from your repos" })).getByRole("list")).getAllByRole("listitem");

beforeEach(() => {
  listeners.clear();
  localStorage.clear();
  resetNextFoldedForTests();
});
afterEach(() => vi.restoreAllMocks());

describe("Next on Home", () => {
  it("lists each idea with its project, its title linking to the card, its reason and Start", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show();
    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText("flux")).toBeTruthy();
    expect(within(items[0]!).getByRole("link", { name: "Idea 1" }).getAttribute("href")).toBe("/cards/c1");
    expect(within(items[0]!).getByText("Reason 1")).toBeTruthy();
    expect(within(items[1]!).getByText("hive")).toBeTruthy();
    expect(within(items[1]!).getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Next" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/^Ranked \d\d:\d\d$/);
  });

  it("names the day of a ranking from another day", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ rankedAt: "2020-01-07T12:05:00Z" }));
    show();
    await screen.findAllByRole("listitem");
    expect(screen.getByRole("status").textContent).toMatch(/^Ranked \w{3} \d{1,2} \w{3} \d\d:\d\d$/);
  });

  it("shows only the ideas of the projects Home shows", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show(new Set(["p2"]));
    const items = await screen.findAllByRole("listitem");
    expect(items.map((item) => within(item).getByRole("link").textContent)).toEqual(["Idea 2"]);
  });

  it("says an idea isn't ranked yet, and says so in the head before the first ranking", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ ideas: [idea(1, "p1", null)], rankedAt: null }));
    show();
    expect(await screen.findByText("Not ranked yet", { selector: "span:not([role])" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Not ranked yet");
  });

  it("shows the first five, and Show all opens the rest", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ ideas: [1, 2, 3, 4, 5, 6, 7].map((n) => idea(n)) }));
    show();
    expect(await screen.findAllByRole("listitem")).toHaveLength(NEXT_SHOWN);
    fireEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(NEXT_SHOWN);
  });

  it("says when no idea can start", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ ideas: [] }));
    show();
    expect(await screen.findByText("No idea can start now.")).toBeTruthy();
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

  it("Rank again ranks, and is greyed while a ranking runs", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    const rank = vi.spyOn(api, "rankNext").mockResolvedValue(view({ ideas: [idea(2, "p2"), idea(1)] }));
    show();
    await screen.findAllByRole("listitem");
    fireEvent.click(screen.getByRole("button", { name: "Rank again" }));
    expect(rank).toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByRole("link")[0]!.textContent).toBe("Idea 2"));
    act(() => {
      for (const listener of listeners) listener({ type: "next.updated", next: view({ ranking: true }) });
    });
    expect(screen.getByRole("status").textContent).toBe("Ranking…");
    expect((screen.getByRole("button", { name: "Rank again" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("follows the next.updated event", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show();
    await screen.findAllByRole("listitem");
    act(() => {
      for (const listener of listeners) listener({ type: "next.updated", next: view({ ideas: [idea(9)] }) });
    });
    expect(screen.getAllByRole("listitem").map((item) => within(item).getByRole("link").textContent)).toEqual(["Idea 9"]);
  });

  it("starts open; its title folds it to the head, which says how many wait, and the fold is kept in this browser", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1)] }));
    show();
    const toggle = await screen.findByRole("button", { name: "Next" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("list", { name: "Ideas to start" })).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list", { name: "Ideas to start" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Suggested from your repos" })).toBeNull();
    expect(screen.getByRole("region", { name: "Next" }).textContent).toContain("2 ideas · 1 suggested");
    expect(screen.getByRole("button", { name: "Rank again" })).toBeTruthy(); // the head keeps it
    expect(localStorage.getItem(NEXT_FOLDED_KEY)).toBe("true");
    fireEvent.click(toggle);
    expect(screen.getByRole("list", { name: "Ideas to start" })).toBeTruthy();
    expect(localStorage.getItem(NEXT_FOLDED_KEY)).toBe("false");
  });

  it("says why Rank again was refused while folded", async () => {
    localStorage.setItem(NEXT_FOLDED_KEY, "true");
    resetNextFoldedForTests();
    vi.spyOn(api, "next").mockResolvedValue(view());
    vi.spyOn(api, "rankNext").mockRejectedValue(new Error("Next waits for the 5-hour limit."));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Rank again" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Next waits for the 5-hour limit.");
  });

  it("opens folded when this browser kept it folded", async () => {
    localStorage.setItem(NEXT_FOLDED_KEY, "true");
    resetNextFoldedForTests();
    vi.spyOn(api, "next").mockResolvedValue(view());
    show();
    expect(await screen.findByRole("button", { name: "Next" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list", { name: "Ideas to start" })).toBeNull();
  });

  it("draws nothing until the first read answers", () => {
    vi.spyOn(api, "next").mockReturnValue(new Promise(() => {}));
    show();
    expect(screen.queryByRole("heading", { name: "Next" })).toBeNull();
  });
});

describe("Next's suggestions", () => {
  it("lists each under its heading, with its project, title, text, where it was found, Add and Decline", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1), suggestion(2, "p2")] }));
    show();
    await screen.findByRole("heading", { name: "Suggested from your repos" });
    const rows = suggestionRows();
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("flux")).toBeTruthy();
    expect(within(rows[0]!).getByText("Work 1")).toBeTruthy();
    expect(within(rows[0]!).getByText("Do work 1.")).toBeTruthy();
    expect(within(rows[0]!).getByText("From docs/TODO.md: Work 1")).toBeTruthy();
    expect(within(rows[0]!).queryByRole("link")).toBeNull(); // no card yet
    const add = within(rows[1]!).getByRole("button", { name: "Add" });
    expect(add).toHaveAccessibleDescription("Work 2");
    expect(within(rows[1]!).getByRole("button", { name: "Decline" })).toBeTruthy();
    expect(ideaRows()).toHaveLength(2); // the ideas stay a list of their own
  });

  it("shows only the suggestions of the projects Home shows", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1), suggestion(2, "p2")] }));
    show(new Set(["p2"]));
    await screen.findByRole("heading", { name: "Suggested from your repos" });
    expect(suggestionRows().map((row) => within(row).getByText(/^Work/).textContent)).toEqual(["Work 2"]);
  });

  it("draws no heading when there's nothing to suggest", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view());
    show();
    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("heading", { name: "Suggested from your repos" })).toBeNull();
  });

  it("Add adds it, and the row leaves with the hive's answer", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1), suggestion(2)] }));
    const add = vi.spyOn(api, "addSuggestion").mockResolvedValue(view({ suggestions: [suggestion(2)] }));
    show();
    await screen.findByRole("heading", { name: "Suggested from your repos" });
    fireEvent.click(within(suggestionRows()[0]!).getByRole("button", { name: "Add" }));
    expect(add).toHaveBeenCalledWith("s1");
    await waitFor(() => expect(suggestionRows()).toHaveLength(1));
    expect(within(suggestionRows()[0]!).getByText("Work 2")).toBeTruthy();
  });

  it("Decline declines it, and the row leaves with the hive's answer", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1)] }));
    const decline = vi.spyOn(api, "declineSuggestion").mockResolvedValue(view());
    show();
    await screen.findByRole("heading", { name: "Suggested from your repos" });
    fireEvent.click(within(suggestionRows()[0]!).getByRole("button", { name: "Decline" }));
    expect(decline).toHaveBeenCalledWith("s1");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Suggested from your repos" })).toBeNull());
  });

  it("greys both buttons while Add runs, then shows a refusal on the row and offers both again", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [suggestion(1)] }));
    let refuse: (error: Error) => void = () => {};
    vi.spyOn(api, "addSuggestion").mockReturnValue(new Promise((_resolve, reject) => {
      refuse = reject;
    }));
    show();
    await screen.findByRole("heading", { name: "Suggested from your repos" });
    const row = suggestionRows()[0]!;
    fireEvent.click(within(row).getByRole("button", { name: "Add" }));
    expect(within(row).getByRole("button", { name: "Adding…" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Decline" })).toBeDisabled();
    await act(async () => refuse(new Error("That suggestion is gone: Next ranked again since.")));
    expect(within(row).getByRole("alert").textContent).toBe("That suggestion is gone: Next ranked again since.");
    expect(within(row).getByRole("button", { name: "Add" })).not.toBeDisabled();
    expect(within(row).getByRole("button", { name: "Decline" })).not.toBeDisabled();
  });

  it("shows the first five, and Show all opens the rest", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view({ suggestions: [1, 2, 3, 4, 5, 6].map((n) => suggestion(n)) }));
    show();
    await screen.findByRole("heading", { name: "Suggested from your repos" });
    expect(suggestionRows()).toHaveLength(NEXT_SHOWN);
    fireEvent.click(screen.getByRole("button", { name: "Show all 6" }));
    expect(suggestionRows()).toHaveLength(6);
  });
});
