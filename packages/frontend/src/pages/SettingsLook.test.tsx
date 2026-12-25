// Settings' Look panel (docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md): the Skin picker
// beside the Theme, both kept in this browser and both shown before the notification settings load.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../components/Header", () => ({ Header: () => null }));
vi.mock("../api/events", () => ({ useHiveEvents: () => {}, useStreamOpen: () => {} }));

import { api } from "../api/client";
import { NotifySettingsProvider } from "../components/notifySettings";
import { SKIN_KEY, ThemeProvider } from "../components/theme";
import { Settings } from "./Settings";

function renderPage() {
  // The notification settings never load here: the Look panel needs nothing from the server.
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

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.skin;
});

afterEach(() => vi.restoreAllMocks());

describe("the Look panel", () => {
  it("offers the six skins beside the Theme, in one panel, Andon pressed by default", () => {
    renderPage();
    const skins = screen.getByRole("group", { name: "Skin" });
    const theme = screen.getByRole("group", { name: "Theme" });
    expect(within(skins).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Andon",
      "Fluent calm",
      "Swiss precision",
      "Hyperlegible",
      "Hi-fi",
      "Munich '72",
    ]);
    expect(within(skins).getByRole("button", { name: "Andon" })).toHaveAttribute("aria-pressed", "true");
    expect(skins.closest("section")).toBe(theme.closest("section"));
    expect(screen.getByRole("heading", { name: "Look" })).toBeInTheDocument();
    expect(skins.compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("presses Swiss precision, then Hyperlegible: the pressed button, <html data-skin> and the stored skin follow", async () => {
    renderPage();
    const skins = screen.getByRole("group", { name: "Skin" });
    const pressed = () =>
      within(skins)
        .getAllByRole("button")
        .filter((b) => b.getAttribute("aria-pressed") === "true")
        .map((b) => b.textContent);
    for (const [label, value] of [
      ["Swiss precision", "swiss"],
      ["Hyperlegible", "legible"],
      ["Andon", "andon"],
    ] as const) {
      await userEvent.click(within(skins).getByRole("button", { name: label }));
      expect(pressed()).toEqual([label]);
      expect(document.documentElement.dataset.skin).toBe(value);
      expect(localStorage.getItem(SKIN_KEY)).toBe(value);
    }
  });

  it("opens on the stored skin", () => {
    localStorage.setItem(SKIN_KEY, "fluent");
    renderPage();
    expect(within(screen.getByRole("group", { name: "Skin" })).getByRole("button", { name: "Fluent calm" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(document.documentElement.dataset.skin).toBe("fluent");
  });
});
