// Settings' Layout (docs/changelog/2027-01-01-three-desktop-layouts.md): the desktop's three layouts, in the Look panel,
// kept in this browser.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../components/Header", () => ({ Header: () => null }));
vi.mock("../api/events", () => ({ useHiveEvents: () => {}, useStreamOpen: () => {} }));

import { api } from "../api/client";
import { DESK_LAYOUT_KEY, RAIL_QUERY, resetDeskLayoutForTests } from "../components/deskLayout";
import { NotifySettingsProvider } from "../components/notifySettings";
import { ThemeProvider } from "../components/theme";
import { Settings } from "./Settings";

function renderPage() {
  vi.spyOn(api, "settings").mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, "listProjects").mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, "remote").mockReturnValue(new Promise(() => {}));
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

/** A window wide enough for the rail, or not. */
function windowWide(wide: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({ media, matches: wide && media === RAIL_QUERY, addEventListener: () => {}, removeEventListener: () => {} })),
  );
}

beforeEach(() => {
  localStorage.clear();
  resetDeskLayoutForTests();
  windowWide(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetDeskLayoutForTests();
});

describe("Settings' Layout", () => {
  it("offers the three layouts in the Look panel, Tightened pressed by default, with a line on what it is", () => {
    renderPage();
    const layout = screen.getByRole("group", { name: "Layout" });
    expect(within(layout).getAllByRole("button").map((button) => button.textContent)).toEqual(["Tightened", "Rail", "Workbench"]);
    expect(within(layout).getByRole("button", { name: "Tightened" })).toHaveAttribute("aria-pressed", "true");
    expect(layout.closest("section")).toBe(screen.getByRole("group", { name: "Skin" }).closest("section"));
    expect(screen.getByText("The top bar, with the projects beside Home's list.")).toBeInTheDocument();
  });

  it("presses Workbench, then Rail: the pressed button, <html data-desk>, the stored pick and the line follow", async () => {
    const user = userEvent.setup();
    renderPage();
    const layout = screen.getByRole("group", { name: "Layout" });
    await user.click(within(layout).getByRole("button", { name: "Workbench" }));
    expect(within(layout).getByRole("button", { name: "Workbench" })).toHaveAttribute("aria-pressed", "true");
    expect(within(layout).getByRole("button", { name: "Tightened" })).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.dataset.desk).toBe("workbench");
    expect(localStorage.getItem(DESK_LAYOUT_KEY)).toBe("workbench");
    expect(screen.getByText("The rail, and Home as a list with the picked card open beside it.")).toBeInTheDocument();

    await user.click(within(layout).getByRole("button", { name: "Rail" }));
    expect(document.documentElement.dataset.desk).toBe("rail");
    expect(localStorage.getItem(DESK_LAYOUT_KEY)).toBe("rail");
  });

  it("says so under the pick while the window is too narrow for the rail", async () => {
    windowWide(false);
    const user = userEvent.setup();
    renderPage();
    const layout = screen.getByRole("group", { name: "Layout" });
    // Tightened has no rail to wait for.
    expect(screen.getByText("The top bar, with the projects beside Home's list.")).toBeInTheDocument();
    await user.click(within(layout).getByRole("button", { name: "Rail" }));
    expect(
      screen.getByText(
        "A rail on the left with your projects and their running cards, on every page. It shows in a wider window: this one keeps the top bar.",
      ),
    ).toBeInTheDocument();
  });

  it("opens on the layout kept in this browser", () => {
    localStorage.setItem(DESK_LAYOUT_KEY, "rail");
    renderPage();
    expect(within(screen.getByRole("group", { name: "Layout" })).getByRole("button", { name: "Rail" })).toHaveAttribute("aria-pressed", "true");
  });
});
