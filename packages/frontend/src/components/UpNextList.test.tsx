// Up next on Home (docs/changelog/2026-12-12-up-next.md): the list, its head and line, Start, Show all, the column's
// next idea under each heading, the event that refreshes it, and Settings' Auto mode.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent, ProjectSummary, UpNextIdea, UpNextView } from "@hive/shared";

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
import { useUpNext } from "./upNext";
import { UP_NEXT_SHOWN, UpNextList } from "./UpNextList";

const project = (id: string, name: string): ProjectSummary => ({
  id, name, path: `~/${name}`, trustWarning: false, notify: true, color: "blue", icon: "anchor",
});
const flux = project("p1", "flux");
const hive = project("p2", "hive");

const idea = (n: number, projectId = "p1", reason: string | null = `Reason ${n}`): UpNextIdea => ({
  cardId: `c${n}`, projectId, title: `Idea ${n}`, reason,
});
const view = (over: Partial<UpNextView> = {}): UpNextView => ({
  ideas: [idea(1), idea(2, "p2")], rankedAt: new Date().toISOString(), ranking: false, line: null, auto: false, ...over,
});

function Home({ shown = null }: { shown?: ReadonlySet<string> | null }) {
  return <UpNextList upNext={useUpNext()} projects={[flux, hive]} shownIds={shown} />;
}

function show(shown: ReadonlySet<string> | null = null) {
  render(
    <MemoryRouter>
      <Home shown={shown} />
    </MemoryRouter>,
  );
}

beforeEach(() => listeners.clear());
afterEach(() => vi.restoreAllMocks());

describe("Up next on Home", () => {
  it("lists each idea with its project, its title linking to the card, its reason and Start", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view());
    show();
    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText("flux")).toBeTruthy();
    expect(within(items[0]!).getByRole("link", { name: "Idea 1" }).getAttribute("href")).toBe("/cards/c1");
    expect(within(items[0]!).getByText("Reason 1")).toBeTruthy();
    expect(within(items[1]!).getByText("hive")).toBeTruthy();
    expect(within(items[1]!).getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Up next" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/^Ranked \d\d:\d\d$/);
  });

  it("names the day of a ranking from another day", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view({ rankedAt: "2020-01-07T12:05:00Z" }));
    show();
    await screen.findAllByRole("listitem");
    expect(screen.getByRole("status").textContent).toMatch(/^Ranked \w{3} \d{1,2} \w{3} \d\d:\d\d$/);
  });

  it("shows only the ideas of the projects Home shows", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view());
    show(new Set(["p2"]));
    const items = await screen.findAllByRole("listitem");
    expect(items.map((item) => within(item).getByRole("link").textContent)).toEqual(["Idea 2"]);
  });

  it("says an idea isn't ranked yet, and says so in the head before the first ranking", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view({ ideas: [idea(1, "p1", null)], rankedAt: null }));
    show();
    expect(await screen.findByText("Not ranked yet", { selector: "span:not([role])" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Not ranked yet");
  });

  it("shows the first five, and Show all opens the rest", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view({ ideas: [1, 2, 3, 4, 5, 6, 7].map((n) => idea(n)) }));
    show();
    expect(await screen.findAllByRole("listitem")).toHaveLength(UP_NEXT_SHOWN);
    fireEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(UP_NEXT_SHOWN);
  });

  it("says when no idea can start", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view({ ideas: [] }));
    show();
    expect(await screen.findByText("No idea can start now.")).toBeTruthy();
  });

  it("shows the line that says why it waits or failed", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view({ line: "Up next waits for the 5-hour limit, and ranks again once it lifts." }));
    show();
    expect((await screen.findByRole("alert")).textContent).toBe("Up next waits for the 5-hour limit, and ranks again once it lifts.");
  });

  it("Start moves the idea to Refine, and shows a refusal by the idea", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view());
    const move = vi.spyOn(api, "moveCard").mockRejectedValue(new Error("Start waits until “Base” is on main."));
    show();
    const items = await screen.findAllByRole("listitem");
    fireEvent.click(within(items[0]!).getByRole("button", { name: "Start" }));
    expect(move).toHaveBeenCalledWith("c1", { lane: "refine" });
    expect((await within(items[0]!).findByRole("alert")).textContent).toBe("Start waits until “Base” is on main.");
    expect(within(items[0]!).getByRole("button", { name: "Start" })).toBeTruthy();
  });

  it("Rank again ranks, and is greyed while a ranking runs", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view());
    const rank = vi.spyOn(api, "rankUpNext").mockResolvedValue(view({ ideas: [idea(2, "p2"), idea(1)] }));
    show();
    await screen.findAllByRole("listitem");
    fireEvent.click(screen.getByRole("button", { name: "Rank again" }));
    expect(rank).toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByRole("link")[0]!.textContent).toBe("Idea 2"));
    act(() => {
      for (const listener of listeners) listener({ type: "upNext.updated", upNext: view({ ranking: true }) });
    });
    expect(screen.getByRole("status").textContent).toBe("Ranking…");
    expect((screen.getByRole("button", { name: "Rank again" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("follows the upNext.updated event", async () => {
    vi.spyOn(api, "upNext").mockResolvedValue(view());
    show();
    await screen.findAllByRole("listitem");
    act(() => {
      for (const listener of listeners) listener({ type: "upNext.updated", upNext: view({ ideas: [idea(9)] }) });
    });
    expect(screen.getAllByRole("listitem").map((item) => within(item).getByRole("link").textContent)).toEqual(["Idea 9"]);
  });

  it("draws nothing until the first read answers", () => {
    vi.spyOn(api, "upNext").mockReturnValue(new Promise(() => {}));
    show();
    expect(screen.queryByRole("heading", { name: "Up next" })).toBeNull();
  });
});
