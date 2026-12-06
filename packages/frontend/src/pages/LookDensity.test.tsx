// Settings' Density and Card state, beside the Skin and the Theme in the Look panel, and the Board's Compact switch as a
// second control for the Density (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md). Card state is a tick
// for each mark, in any mix, with the pill's style beside Pill (docs/changelog/2026-12-05-card-state-marks-you-mix.md).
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
import {
  CARD_MARKS_KEY,
  CARD_PILL_KEY,
  DENSITY_KEY,
  LEGACY_CARD_STATE_KEY,
  LEGACY_COMPACT_KEY,
  ThemeProvider,
} from "../components/theme";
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

const ticked = (group: HTMLElement) =>
  within(group)
    .getAllByRole("checkbox")
    .filter((box) => (box as HTMLInputElement).checked)
    .map((box) => box.closest("label")!.textContent);

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.cardMarks;
  delete document.documentElement.dataset.cardPill;
  delete document.documentElement.dataset.density;
});

afterEach(() => vi.restoreAllMocks());

describe("the Look panel's Density and Card state", () => {
  it("offers them in the Look panel, after the Skin and the Theme, Comfortable pressed and only Lit track ticked by default", () => {
    renderSettings();
    const theme = screen.getByRole("group", { name: "Theme" });
    const densityGroup = screen.getByRole("group", { name: "Density" });
    const cardState = screen.getByRole("group", { name: "Card state" });
    expect(within(densityGroup).getAllByRole("button").map((b) => b.textContent)).toEqual(["Comfortable", "Compact"]);
    const boxes = within(cardState).getAllByRole("checkbox");
    expect(boxes.map((box) => box.closest("label")!.textContent)).toEqual([
      "Lit track",
      "Icon by title",
      "Rail",
      "Pill",
      "Project mark",
    ]);
    expect(ticked(cardState)).toEqual(["Lit track"]);
    expect(within(cardState).getByRole("checkbox", { name: "Lit track" })).toBeDisabled();
    expect(boxes.filter((box) => (box as HTMLInputElement).disabled)).toHaveLength(1);
    const pillStyle = within(cardState).getByRole("group", { name: "Pill style" });
    expect(within(pillStyle).getAllByRole("button").map((b) => b.textContent)).toEqual(["Outlined", "Filled"]);
    expect(pressed(pillStyle)).toEqual(["Outlined"]);
    expect(pillStyle.closest("label")).toBeNull();
    expect(within(cardState).getByRole("checkbox", { name: "Pill" }).closest("div")).toBe(pillStyle.parentElement);
    expect(pressed(densityGroup)).toEqual(["Comfortable"]);
    expect(densityGroup.closest("section")).toBe(theme.closest("section"));
    expect(cardState.closest("section")).toBe(theme.closest("section"));
    expect(theme.compareDocumentPosition(densityGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(densityGroup.compareDocumentPosition(cardState) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("ticks marks and a pill style, and a density: the ticks, both <html> attributes and both stored keys follow", async () => {
    renderSettings();
    const cardState = screen.getByRole("group", { name: "Card state" });
    const box = (name: string) => within(cardState).getByRole("checkbox", { name });
    const look = () => [
      document.documentElement.dataset.cardMarks,
      document.documentElement.dataset.cardPill,
      localStorage.getItem(CARD_MARKS_KEY),
      localStorage.getItem(CARD_PILL_KEY),
    ];
    await userEvent.click(box("Rail"));
    expect(ticked(cardState)).toEqual(["Lit track", "Rail"]);
    expect(look()).toEqual(["track rail", "outline", "track rail", null]);
    await userEvent.click(box("Lit track"));
    expect(ticked(cardState)).toEqual(["Rail"]);
    expect(look()).toEqual(["rail", "outline", "rail", null]);
    // Filled while Pill is unticked asks for a pill, so it ticks Pill.
    await userEvent.click(within(cardState).getByRole("button", { name: "Filled" }));
    expect(ticked(cardState)).toEqual(["Rail", "Pill"]);
    expect(pressed(within(cardState).getByRole("group", { name: "Pill style" }))).toEqual(["Filled"]);
    expect(look()).toEqual(["rail pill", "filled", "rail pill", "filled"]);
    const densityGroup = screen.getByRole("group", { name: "Density" });
    await userEvent.click(within(densityGroup).getByRole("button", { name: "Compact" }));
    expect(pressed(densityGroup)).toEqual(["Compact"]);
    expect(document.documentElement.dataset.density).toBe("compact");
    expect(localStorage.getItem(DENSITY_KEY)).toBe("compact");
  });

  it("greys the last state mark's tick, never Project mark's, and gives the greyed tick the hint", async () => {
    renderSettings();
    const cardState = screen.getByRole("group", { name: "Card state" });
    const box = (name: string) => within(cardState).getByRole("checkbox", { name });
    await userEvent.click(box("Project mark"));
    await userEvent.click(box("Pill"));
    expect(box("Lit track")).not.toBeDisabled();
    expect(box("Pill")).not.toBeDisabled();
    await userEvent.click(box("Lit track"));
    expect(ticked(cardState)).toEqual(["Pill", "Project mark"]);
    expect(box("Pill")).toBeDisabled();
    expect(box("Project mark")).not.toBeDisabled();
    expect(box("Pill")).toHaveAccessibleDescription(/One of Lit track, Icon by title, Rail and Pill stays ticked\./);
    expect(box("Project mark")).not.toHaveAttribute("aria-describedby");
    // A greyed tick can't be cleared, so the Board never has cards with no state.
    await userEvent.click(box("Pill"));
    expect(ticked(cardState)).toEqual(["Pill", "Project mark"]);
    expect(document.documentElement.dataset.cardMarks).toBe("pill project");
  });

  it("keeps the pill style when Pill is unticked, for next time", async () => {
    localStorage.setItem(CARD_MARKS_KEY, "track pill");
    localStorage.setItem(CARD_PILL_KEY, "filled");
    renderSettings();
    const cardState = screen.getByRole("group", { name: "Card state" });
    await userEvent.click(within(cardState).getByRole("checkbox", { name: "Pill" }));
    expect(ticked(cardState)).toEqual(["Lit track"]);
    expect(pressed(within(cardState).getByRole("group", { name: "Pill style" }))).toEqual(["Filled"]);
    expect(document.documentElement.dataset.cardPill).toBe("filled");
  });

  it("opens on the old Card state pick's ticks when no marks are stored", () => {
    localStorage.setItem(LEGACY_CARD_STATE_KEY, "pill");
    renderSettings();
    const cardState = screen.getByRole("group", { name: "Card state" });
    expect(ticked(cardState)).toEqual(["Rail", "Pill", "Project mark"]);
    expect(pressed(within(cardState).getByRole("group", { name: "Pill style" }))).toEqual(["Filled"]);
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
