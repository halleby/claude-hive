// The rail's Settings row and its warning mark (docs/changelog/2027-01-02-desktop-pages-after-the-audit.md): the mark is about the
// desktop's own notifications, so a paired device never shows it, as in ☰ (HeaderMenu.test.tsx).
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SettingsResponse } from "@hive/shared";
import { api } from "../api/client";
import { NotifySettingsProvider } from "./notifySettings";
import { RailLinks } from "./RailLinks";
import { RemoteContext } from "./remote";

// Notifications are on, and nothing on this Mac can send them.
const blocked: SettingsResponse = {
  notifications: {
    enabled: true,
    kinds: { questions: true, stuck: true, "usage-limit": true, "your-turn": true, ready: true, "chat-questions": true, landed: true },
    sound: "default",
    texts: { title: "{project}", subtitle: "{card}", message: "{what}" },
    quietInFront: true,
  },
  status: { platform: "macos", canSend: true, windows: null, helper: null, helperTooOld: false, lastFailure: null, lastSentAt: null },
  sounds: ["Glass"],
};

afterEach(() => vi.restoreAllMocks());

describe("the rail's Settings row", () => {
  const show = async (remote: boolean) => {
    vi.spyOn(api, "settings").mockResolvedValue(blocked);
    vi.spyOn(api, "bin").mockResolvedValue([]);
    render(
      <MemoryRouter initialEntries={["/board"]}>
        <RemoteContext.Provider value={{ remote, mockupKey: null }}>
          <NotifySettingsProvider>
            <RailLinks />
          </NotifySettingsProvider>
        </RemoteContext.Provider>
      </MemoryRouter>,
    );
    await new Promise((r) => setTimeout(r, 0));
  };

  it("carries the mark when notifications are on and can't reach you", async () => {
    await show(false);
    const row = await screen.findByRole("link", { name: /^Settings/ });
    expect(row).toHaveAttribute("data-warning", "true");
    expect(row.textContent).toBe("Settings (notifications can't reach you)");
  });

  it("carries no mark on a paired device, whose Settings has only its own panels", async () => {
    await show(true);
    const row = screen.getByRole("link", { name: /^Settings/ });
    expect(row).not.toHaveAttribute("data-warning");
    expect(row.textContent).not.toMatch(/can't reach you/);
  });
});
