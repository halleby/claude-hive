// Settings' Density and Card state, beside the Skin and the Theme in the Look panel, and the Board's Compact switch as a
// second control for the Density (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md).
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse } from "@hive/shared";

vi.mock("../components/Header", () => ({ Header: () => null }));
vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { NotifySettingsProvider } from "../components/notifySettings";
import { CARD_STATE_KEY, DENSITY_KEY, LEGACY_COMPACT_KEY, ThemeProvider } from "../components/theme";
import { Board } from "./Board";
import { Settings } from "./Settings";

const board: BoardResponse = {
  projects: [{ id: "p1", name: "flux", path: "~/work/flux", trustWarning: false, notify: true, color: "blue", icon: "anchor" }],
  cards: [
    {
      id: "r1", projectId: "p1", title: "Card r1", lane: "refine", state: "needs-you",
      moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: null,
    },
  ],
  chats: [],
};

function renderSettings() {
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

const pressed = (group: HTMLElement) =>
  within(group)
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.textContent);

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.cardState;
  delete document.documentElement.dataset.density;
});

afterEach(() => vi.restoreAllMocks());

describe("the Look panel's Density and Card state", () => {
  it("offers them in the Look panel, after the Skin and the Theme, Comfortable and Coupon track pressed by default", () => {
    renderSettings();
    const theme = screen.getByRole("group", { name: "Theme" });
    const densityGroup = screen.getByRole("group", { name: "Density" });
    const cardState = screen.getByRole("group", { name: "Card state" });
    expect(within(densityGroup).getAllByRole("button").map((b) => b.textContent)).toEqual(["Comfortable", "Compact"]);
    expect(within(cardState).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Coupon track",
      "Icon by title",
      "Rail and icon",
      "Outlined pill",
      "Pill, rail and icon",
    ]);
    expect(pressed(densityGroup)).toEqual(["Comfortable"]);
    expect(pressed(cardState)).toEqual(["Coupon track"]);
    expect(densityGroup.closest("section")).toBe(theme.closest("section"));
    expect(cardState.closest("section")).toBe(theme.closest("section"));
    expect(theme.compareDocumentPosition(densityGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(densityGroup.compareDocumentPosition(cardState) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("presses a card state and a density: the pressed button, the <html> attribute and the stored pick follow", async () => {
    renderSettings();
    const cardState = screen.getByRole("group", { name: "Card state" });
    for (const [label, value] of [
      ["Outlined pill", "outline"],
      ["Rail and icon", "rail"],
      ["Coupon track", "coupon"],
    ] as const) {
      await userEvent.click(within(cardState).getByRole("button", { name: label }));
      expect(pressed(cardState)).toEqual([label]);
      expect(document.documentElement.dataset.cardState).toBe(value);
      expect(localStorage.getItem(CARD_STATE_KEY)).toBe(value);
    }
    const densityGroup = screen.getByRole("group", { name: "Density" });
    await userEvent.click(within(densityGroup).getByRole("button", { name: "Compact" }));
    expect(pressed(densityGroup)).toEqual(["Compact"]);
    expect(document.documentElement.dataset.density).toBe("compact");
    expect(localStorage.getItem(DENSITY_KEY)).toBe("compact");
  });

  it("opens on the Board's old Compact choice when no density is stored", () => {
    localStorage.setItem(LEGACY_COMPACT_KEY, "on");
    renderSettings();
    expect(pressed(screen.getByRole("group", { name: "Density" }))).toEqual(["Compact"]);
  });
});

describe("the Board's Compact switch", () => {
  beforeEach(() => {
    vi.spyOn(api, "board").mockResolvedValue(board);
    vi.spyOn(api, "folders").mockResolvedValue({ folders: [], more: 0 });
  });

  it("is the app-wide Density: it sets <html data-density> and the stored density", async () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <Board />
        </MemoryRouter>
      </ThemeProvider>,
    );
    await screen.findByText(/1 project/);
    const toggle = screen.getByRole("switch", { name: "Compact" });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(document.documentElement.dataset.density).toBe("compact");
    expect(localStorage.getItem(DENSITY_KEY)).toBe("compact");
    expect(document.querySelector("[data-compact]")).not.toBeNull();
  });

  it("opens checked on a density Settings stored", async () => {
    localStorage.setItem(DENSITY_KEY, "compact");
    render(
      <MemoryRouter>
        <Board />
      </MemoryRouter>,
    );
    await screen.findByText(/1 project/);
    expect(screen.getByRole("switch", { name: "Compact" })).toBeChecked();
  });
});
