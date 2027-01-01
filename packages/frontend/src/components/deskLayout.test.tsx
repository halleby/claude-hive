// The desktop's layout (docs/changelog/2027-01-01-three-desktop-layouts.md): kept in this browser, written on <html>, and
// the rail only in a window wide enough for it.
import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: (_handler: (event: HiveEvent) => void) => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import {
  DESK_LAYOUT_KEY, DESK_LAYOUTS, RAIL_QUERY, readDeskLayout, resetDeskLayoutForTests, useDeskLayout, useRail,
  useWorkbench,
} from "./deskLayout";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { ProjectFilterProvider } from "./projectFilterContext";

/** A window that matches the queries named, and no other. */
function windowMatching(...queries: string[]) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({
      media,
      matches: queries.includes(media),
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

beforeEach(() => {
  localStorage.clear();
  resetDeskLayoutForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetDeskLayoutForTests();
});

describe("the desktop's layout", () => {
  it("offers Tightened, Rail and Workbench, and is Tightened until you pick", () => {
    expect(DESK_LAYOUTS.map((entry) => entry.label)).toEqual(["Top bar", "Rail", "Workbench"]);
    expect(readDeskLayout()).toBe("tightened");
    const { result } = renderHook(() => useDeskLayout());
    expect(result.current.layout).toBe("tightened");
    expect(document.documentElement.dataset.desk).toBe("tightened");
  });

  it("keeps a pick in this browser and writes it on <html data-desk>, never data-layout", () => {
    const { result } = renderHook(() => useDeskLayout());
    act(() => result.current.setLayout("workbench"));
    expect(result.current.layout).toBe("workbench");
    expect(localStorage.getItem(DESK_LAYOUT_KEY)).toBe("workbench");
    expect(document.documentElement.dataset.desk).toBe("workbench");
    // The card page's columns carry data-layout: the page's own must not answer for it.
    expect(document.documentElement.dataset.layout).toBeUndefined();
  });

  it("reads a stored pick, and takes anything else as Tightened", () => {
    localStorage.setItem(DESK_LAYOUT_KEY, "rail");
    expect(readDeskLayout()).toBe("rail");
    localStorage.setItem(DESK_LAYOUT_KEY, "sideways");
    expect(readDeskLayout()).toBe("tightened");
  });

  it("follows a pick made in another tab", () => {
    const { result } = renderHook(() => useDeskLayout());
    localStorage.setItem(DESK_LAYOUT_KEY, "rail");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: DESK_LAYOUT_KEY }));
    });
    expect(result.current.layout).toBe("rail");
    expect(document.documentElement.dataset.desk).toBe("rail");
  });

  it("has the rail only for Rail and Workbench, in a window wide enough", () => {
    windowMatching(RAIL_QUERY);
    const rail = renderHook(() => ({ rail: useRail(), layout: useDeskLayout() }));
    expect(rail.result.current.rail).toBe(false);
    act(() => rail.result.current.layout.setLayout("rail"));
    expect(rail.result.current.rail).toBe(true);
    act(() => rail.result.current.layout.setLayout("workbench"));
    expect(rail.result.current.rail).toBe(true);
    rail.unmount();

    windowMatching();
    const narrow = renderHook(() => useRail());
    expect(narrow.result.current).toBe(false);
  });

  it("is the workbench only for Workbench, wherever the rail stands", () => {
    localStorage.setItem(DESK_LAYOUT_KEY, "workbench");
    windowMatching();
    expect(renderHook(() => useWorkbench()).result.current).toBe(false);
    windowMatching(RAIL_QUERY);
    expect(renderHook(() => useWorkbench()).result.current).toBe(true);
    localStorage.setItem(DESK_LAYOUT_KEY, "rail");
    resetDeskLayoutForTests();
    expect(renderHook(() => useWorkbench()).result.current).toBe(false);
  });
});

describe("the header as a rail", () => {
  function renderHeader() {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "board").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "listProjects").mockReturnValue(new Promise(() => {}));
    return render(
      <MemoryRouter initialEntries={["/settings"]}>
        <ProjectFilterProvider>
          <ForYouProvider>
            <Header />
          </ForYouProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
  }

  it("stays the top bar in Tightened", async () => {
    windowMatching(RAIL_QUERY);
    renderHeader();
    const header = await screen.findByRole("banner");
    expect(header).not.toHaveAttribute("data-rail");
    expect(header).toHaveAttribute("data-shell");
  });

  it("is the rail in Rail: the name, New idea, the three tabs and the projects, in the shell's colours", async () => {
    localStorage.setItem(DESK_LAYOUT_KEY, "rail");
    windowMatching(RAIL_QUERY);
    renderHeader();
    const header = await screen.findByRole("banner");
    expect(header).toHaveAttribute("data-rail");
    expect(header).toHaveAttribute("data-shell");
    expect(screen.getByRole("link", { name: "Claude Hive" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("button", { name: "New idea" })).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Main" });
    expect(Array.from(tabs.querySelectorAll("a")).map((link) => link.textContent)).toEqual(["Home", "Board", "Next"]);
    // The projects stand before the page's own title, so their label is no heading: it is the link to the Projects page.
    expect(screen.getByText("Projects").tagName).toBe("A");
    expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute("href", "/projects");
    expect(screen.queryByRole("heading", { name: "Projects" })).toBeNull();
    // The rail has no ☰: the pages it held stand at the rail's foot by name.
    expect(screen.queryByRole("button", { name: /^More/ })).toBeNull();
    const hive = screen.getByRole("navigation", { name: "The hive" });
    expect(Array.from(hive.querySelectorAll("a")).map((link) => link.getAttribute("href"))).toEqual(["/settings", "/computer"]);
    expect(within(hive).getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  });

  it("keeps the top bar in Rail while the window is too narrow for the rail", async () => {
    localStorage.setItem(DESK_LAYOUT_KEY, "rail");
    windowMatching();
    renderHeader();
    expect(await screen.findByRole("banner")).not.toHaveAttribute("data-rail");
  });

  it("turns into the rail when you pick Rail, with no reload", async () => {
    windowMatching(RAIL_QUERY);
    renderHeader();
    const header = await screen.findByRole("banner");
    expect(header).not.toHaveAttribute("data-rail");
    const pick = renderHook(() => useDeskLayout());
    act(() => pick.result.current.setLayout("rail"));
    await waitFor(() => expect(screen.getByRole("banner")).toHaveAttribute("data-rail"));
  });
});
