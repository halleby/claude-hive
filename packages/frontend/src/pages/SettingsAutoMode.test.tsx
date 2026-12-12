// Settings' Auto mode (docs/changelog/2026-12-12-up-next.md): one switch, saved in the hive, on the desktop only.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent, NextView } from "@hive/shared";

vi.mock("../components/Header", () => ({ Header: () => null }));
vi.mock("../api/events", () => ({
  useHiveEvents: (_handler: (event: HiveEvent) => void) => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { NotifySettingsProvider } from "../components/notifySettings";
import { RemoteContext } from "../components/remote";
import { ThemeProvider } from "../components/theme";
import { Settings } from "./Settings";

const view = (auto: boolean): NextView => ({ ideas: [], suggestions: [], rankedAt: null, ranking: false, line: null, auto });

function renderPage(remote = false) {
  vi.spyOn(api, "settings").mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, "remote").mockReturnValue(new Promise(() => {}));
  render(
    <ThemeProvider>
      <MemoryRouter>
        <RemoteContext.Provider value={{ remote, mockupKey: remote ? "k" : null }}>
          <NotifySettingsProvider>
            <Settings />
          </NotifySettingsProvider>
        </RemoteContext.Provider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("Settings' Auto mode", () => {
  it("shows the hive's setting, off by default, and saves a flip", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view(false));
    const save = vi.spyOn(api, "setAutoMode").mockResolvedValue(view(true));
    renderPage();
    const toggle = await screen.findByRole("switch", { name: "Start the next idea by itself" });
    await waitFor(() => expect(toggle).not.toBeDisabled());
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(save).toHaveBeenCalledWith(true);
    await waitFor(() => expect(toggle).toBeChecked());
  });

  it("says a failed save, and keeps the switch as the hive has it", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view(false));
    vi.spyOn(api, "setAutoMode").mockRejectedValue(new Error("offline"));
    renderPage();
    const toggle = await screen.findByRole("switch", { name: "Start the next idea by itself" });
    await waitFor(() => expect(toggle).not.toBeDisabled());
    await userEvent.click(toggle);
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't save Auto mode: offline");
    expect(toggle).not.toBeChecked();
  });

  it("isn't on a paired phone", async () => {
    vi.spyOn(api, "next").mockResolvedValue(view(true));
    renderPage(true);
    await screen.findByRole("group", { name: "Theme" });
    expect(screen.queryByRole("heading", { name: "Auto mode" })).toBeNull();
  });
});
