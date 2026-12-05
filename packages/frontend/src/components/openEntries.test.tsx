// Home's open entries (docs/specs/2026-12-04-collapsed-entries-on-home.md, Which entries are open).
import { act, cleanup, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ForYouItem } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { ForYouProvider, useForYou } from "./forYou";
import { ThemeProvider } from "./theme";
import { useOpenEntries } from "./openEntries";
import { ForYou } from "../pages/ForYou";

describe("useOpenEntries", () => {
  it("starts with every entry closed, opens and closes one at a time, and holds many", () => {
    const { result } = renderHook(({ ids }) => useOpenEntries(ids), { initialProps: { ids: ["a", "b", "c"] } });
    expect(["a", "b", "c"].map(result.current.isOpen)).toEqual([false, false, false]);
    act(() => result.current.setOpen("a", true));
    act(() => result.current.setOpen("c", true));
    expect(["a", "b", "c"].map(result.current.isOpen)).toEqual([true, false, true]);
    act(() => result.current.setOpen("a", false));
    expect(["a", "b", "c"].map(result.current.isOpen)).toEqual([false, false, true]);
  });

  it("drops a card that leaves the list, so it comes back closed", () => {
    const { result, rerender } = renderHook(({ ids }) => useOpenEntries(ids), { initialProps: { ids: ["a", "b"] } });
    act(() => result.current.setOpen("a", true));
    act(() => result.current.setOpen("b", true));
    rerender({ ids: ["b"] });
    rerender({ ids: ["a", "b"] });
    expect(result.current.isOpen("a")).toBe(false);
    expect(result.current.isOpen("b")).toBe(true);
  });
});

const entry = (id: string): ForYouItem => ({
  card: {
    id, projectId: "p", title: `Title ${id}`, lane: "build", state: "needs-you", moveError: null, queuePlace: null,
    waiting: null, turnStatus: null, waitsFor: null,
  },
  projectName: "flux",
  projectColor: "blue",
  projectIcon: "anchor",
  since: new Date(Date.now() - 3_600_000).toISOString(),
  kind: "stuck",
  text: `Stuck ${id}`,
  pending: null,
  actions: [],
  app: null,
  once: null,
  mockup: null,
  whatYouGet: null,
  idea: null,
});

let reload: () => Promise<void> = async () => {};
function Reloader() {
  reload = useForYou().reload;
  return null;
}

function home() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <ForYouProvider>
          <Reloader />
          <ForYou />
        </ForYouProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const toggle = (id: string) => screen.getByRole("button", { name: `Details for “Title ${id}”` });
const expanded = (ids: string[]) => ids.map((id) => toggle(id).getAttribute("aria-expanded"));

beforeEach(() => {
  vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Home's open entries", () => {
  it("keeps open entries open through a live update, and a new entry arrives closed", async () => {
    const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("a"), entry("b"), entry("c")] });
    home();
    await screen.findByText("Title a");
    await userEvent.click(toggle("a"));
    await userEvent.click(toggle("c"));
    forYou.mockResolvedValue({ items: [entry("a"), entry("b"), entry("c"), entry("d")] });
    await act(() => reload());
    await screen.findByText("Title d");
    expect(expanded(["a", "b", "c", "d"])).toEqual(["true", "false", "true", "false"]);
  });

  it("closes a card that leaves Home, so it comes back closed", async () => {
    const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("a"), entry("b")] });
    home();
    await screen.findByText("Title a");
    await userEvent.click(toggle("a"));
    forYou.mockResolvedValue({ items: [entry("b")] });
    await act(() => reload());
    expect(screen.queryByText("Title a")).toBeNull();
    forYou.mockResolvedValue({ items: [entry("a"), entry("b")] });
    await act(() => reload());
    expect(expanded(["a"])).toEqual(["false"]);
  });

  it("starts every entry closed on a new visit", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("a"), entry("b")] });
    const first = home();
    await screen.findByText("Title a");
    await userEvent.click(toggle("a"));
    first.unmount();
    home();
    await screen.findByText("Title a");
    expect(expanded(["a", "b"])).toEqual(["false", "false"]);
  });

  it("keeps entries open through a resize across 40rem and the phone's By status / By project switch", async () => {
    // Only the phone width changes: the theme's and the app's own queries never match, and never fire.
    let phone = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", (query: string) => {
      const isPhone = query === "(max-width: 40rem)";
      return {
        get matches() {
          return isPhone ? phone : false;
        },
        addEventListener: (_: string, fn: () => void) => isPhone && listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
      };
    });
    // By project lists a project's entries under its heading, so the board has the project.
    vi.spyOn(api, "board").mockResolvedValue({
      projects: [{ id: "p", name: "flux", path: "/r/p", trustWarning: false, notify: true, color: "blue", icon: "anchor" }],
      cards: [],
      chats: [],
    } as unknown as Awaited<ReturnType<typeof api.board>>);
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("a"), entry("b")] });
    home();
    await screen.findByText("Title a");
    await userEvent.click(toggle("a"));
    phone = true;
    act(() => listeners.forEach((fn) => fn()));
    await screen.findByRole("button", { name: "By project" });
    expect(expanded(["a", "b"])).toEqual(["true", "false"]);
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    expect(expanded(["a", "b"])).toEqual(["true", "false"]);
    expect(within(screen.getByRole("region", { name: "flux" })).getAllByRole("article")).toHaveLength(2);
  });
});
