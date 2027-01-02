// A reading page's side column (docs/changelog/2027-01-02-command-menu-time-fold-and-side-column.md): in a window with
// the room, panels the page already has stand beside its own column, and in any other window the page is as it was.
import { fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse } from "@hive/shared";

vi.mock("../components/Header", () => ({ Header: () => null }));
vi.mock("../api/events", () => ({ useHiveEvents: () => {}, useStreamOpen: () => {} }));

import tokens from "../styles/tokens.css?raw";
import frameCss from "../components/PageFrame.module.css?raw";
import { api } from "../api/client";
import { NotifySettingsProvider } from "../components/notifySettings";
import { PageColumns } from "../components/PageFrame";
import { SIDE_COLUMN_ROOM, useSideColumn } from "../components/sideColumn";
import { ThemeProvider } from "../components/theme";
import { Bin } from "./Bin";
import { Projects } from "./Projects";
import { Settings } from "./Settings";

/** A window whose page has this many pixels beside the rail, with an observer that answers at once. */
function pageOf(px: number) {
  vi.spyOn(document.body, "clientWidth", "get").mockReturnValue(px);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly changed: () => void) {}
      observe() {
        this.changed();
      }
      disconnect() {}
    },
  );
}

const WIDE = 1440;
const NARROW = 1300;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the room for a side column", () => {
  const rems = (name: string) => Number(new RegExp(`${name}:\\s*([\\d.]+)rem`).exec(tokens)?.[1]);

  it("is the reading column, the gap, the side column and the two gutters, as tokens.css has them", () => {
    // --space-8 is 24px, the gap and each gutter: 1.5rem at the root's 16px.
    expect(tokens).toMatch(/--page-gutter:\s*var\(--space-8\)/);
    expect(SIDE_COLUMN_ROOM).toBe(rems("--page-reading-width") + rems("--page-side-width") + 3 * 1.5);
  });

  it("says no where nothing can be measured, and follows the page's width where it can", () => {
    expect(renderHook(() => useSideColumn()).result.current).toBe(false);
    pageOf(WIDE);
    expect(renderHook(() => useSideColumn()).result.current).toBe(true);
    pageOf(NARROW);
    expect(renderHook(() => useSideColumn()).result.current).toBe(false);
  });

  it("takes the rail's width out of the room", () => {
    pageOf(WIDE + 272);
    document.body.style.paddingLeft = "272px";
    expect(renderHook(() => useSideColumn()).result.current).toBe(true);
    pageOf(WIDE);
    expect(renderHook(() => useSideColumn()).result.current).toBe(false);
    document.body.style.paddingLeft = "";
  });
});

describe("PageColumns", () => {
  it("adds no box without a side column", () => {
    const { container } = render(
      <PageColumns sideLabel="More">
        <p>Panel</p>
      </PageColumns>,
    );
    expect(container.innerHTML).toBe("<p>Panel</p>");
  });

  it("draws the side as a named aside after the page's own column, which keeps the reading width", () => {
    render(
      <PageColumns sideLabel="More" side={<p>Beside</p>}>
        <p>Panel</p>
      </PageColumns>,
    );
    const side = screen.getByRole("complementary", { name: "More" });
    expect(within(side).getByText("Beside")).toBeInTheDocument();
    expect(screen.getByText("Panel").compareDocumentPosition(side) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(frameCss).toMatch(/\.column\s*\{[^}]*flex:\s*0 1 var\(--page-reading-width\)/);
    expect(frameCss).toMatch(/\.side\s*\{[^}]*max-width:\s*var\(--page-side-width\)/);
  });

  it("keeps the page's panels, and what they hold, when the side column comes and goes", () => {
    // A panel with something of its own to lose: a rulebook you are editing, a fold you opened.
    function Panel() {
      const [presses, setPresses] = useState(0);
      return (
        <button type="button" onClick={() => setPresses((n) => n + 1)}>
          Pressed {presses}
        </button>
      );
    }
    const page = (side: ReactNode) => (
      <PageColumns sideLabel="More" side={side}>
        <Panel />
      </PageColumns>
    );
    // A page hands null where the window has no room: no aside, and the same boxes.
    const { rerender } = render(page(null));
    expect(screen.queryByRole("complementary")).toBeNull();
    const panel = screen.getByRole("button");
    fireEvent.click(panel);
    expect(panel).toHaveTextContent("Pressed 1");

    rerender(page(<p>Beside</p>));
    expect(screen.getByRole("complementary", { name: "More" })).toBeInTheDocument();
    expect(screen.getByRole("button")).toBe(panel);
    expect(panel).toHaveTextContent("Pressed 1");

    rerender(page(null));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("button")).toBe(panel);
    expect(panel).toHaveTextContent("Pressed 1");
  });
});

describe("Settings' side column", () => {
  function renderSettings() {
    vi.spyOn(api, "settings").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "listProjects").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "remote").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "bin").mockResolvedValue([]);
    render(
      <ThemeProvider>
        <MemoryRouter>
          <NotifySettingsProvider>
            <Settings />
          </NotifySettingsProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
  }

  beforeEach(() => localStorage.clear());

  it("holds the pages behind Settings and Auto mode in a wide window, so Look starts the page", () => {
    pageOf(WIDE);
    renderSettings();
    const side = screen.getByRole("complementary", { name: "More pages, and Auto mode" });
    expect(within(side).getByRole("link", { name: /Role prompts/ })).toHaveAttribute("href", "/roles");
    expect(within(side).getByRole("link", { name: /Stats/ })).toHaveAttribute("href", "/stats");
    expect(within(side).getByRole("link", { name: /Bin/ })).toHaveAttribute("href", "/bin");
    expect(within(side).getByRole("heading", { name: "Auto mode" })).toBeInTheDocument();
    // Each stands once on the page.
    expect(screen.getAllByRole("link", { name: /Role prompts/ })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { name: "Auto mode" })).toHaveLength(1);
    expect(side.contains(screen.getByRole("heading", { name: "Look" }))).toBe(false);
  });

  it("is as it was in a narrower window: no side column, and the pages first", () => {
    pageOf(NARROW);
    renderSettings();
    expect(screen.queryByRole("complementary")).toBeNull();
    const roles = screen.getByRole("link", { name: /Role prompts/ });
    expect(roles.compareDocumentPosition(screen.getByRole("heading", { name: "Look" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Auto mode" })).toBeInTheDocument();
  });
});

describe("Projects' side column", () => {
  function renderProjects() {
    vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [] });
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
  }

  it("holds the form in a panel of its own in a wide window, and the title's row has none", () => {
    pageOf(WIDE);
    renderProjects();
    const side = screen.getByRole("complementary", { name: "Add a project" });
    expect(within(side).getByLabelText("Project path")).toBeInTheDocument();
    expect(within(side).getByRole("button", { name: "Add project" })).toBeDisabled();
    expect(screen.getAllByLabelText("Project path")).toHaveLength(1);
  });

  it("keeps the form in the title's row in a narrower window", () => {
    pageOf(NARROW);
    renderProjects();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Projects" }).parentElement).toContainElement(screen.getByLabelText("Project path"));
  });
});

describe("the bin in a wide window", () => {
  const entry = (id: string) => ({
    card: { id, title: `Card ${id}`, lane: "build", projectId: "p1" },
    binnedAt: new Date(2026, 11, 24, 15, 0).toISOString(),
    goesAt: new Date(2026, 11, 24, 16, 0).toISOString(),
    stopped: null,
    paused: false,
    ideas: [],
  });

  async function renderBin() {
    vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] } as unknown as BoardResponse);
    vi.spyOn(api, "bin").mockResolvedValue([entry("a"), entry("b")] as never);
    render(
      <MemoryRouter>
        <Bin />
      </MemoryRouter>,
    );
    return (await screen.findAllByRole("listitem"))[0]!.closest("ul")!;
  }

  it("sets its cards two to a row across both columns, since it has no second panel", async () => {
    pageOf(WIDE);
    expect(await renderBin()).toHaveAttribute("data-both-columns");
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("is one list in a narrower window", async () => {
    pageOf(NARROW);
    expect(await renderBin()).not.toHaveAttribute("data-both-columns");
  });
});
