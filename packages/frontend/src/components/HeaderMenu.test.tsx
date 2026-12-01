import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { SettingsResponse } from "@hive/shared";
import { HeaderMenu } from "./HeaderMenu";
import { NotifySettingsProvider } from "./notifySettings";
import { api } from "../api/client";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
}));

const settings = (enabled: boolean, helper: boolean): SettingsResponse => ({
  notifications: {
    enabled,
    kinds: { questions: true, stuck: true, "your-turn": true, ready: true, "chat-questions": true },
    sound: "default",
    texts: { title: "{project}", subtitle: "{card}", message: "{what}" },
    quietInFront: true,
  },
  status: {
    macos: true,
    helper: helper ? { path: "/x", version: "3.0.0" } : null,
    helperTooOld: false,
    lastFailure: null,
    lastSentAt: null,
  },
  sounds: ["Glass"],
});

const show = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <HeaderMenu />
      <button>outside</button>
    </MemoryRouter>,
  );

describe("HeaderMenu", () => {
  it("opens to its links and reports it through aria-expanded", async () => {
    show();
    const button = screen.getByRole("button", { name: "More" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link")).toBeNull();
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/projects", "/roles", "/settings"]);
    expect(links[0]!.textContent).toContain("Projects");
    expect(links[0]!.textContent).toContain("Colors, trust and removing a project");
    const link = screen.getByRole("link", { name: /Role prompts/ });
    expect(link).toHaveAttribute("href", "/roles");
    expect(link.textContent).toContain("What each lane's sessions are told");
    expect(screen.getByRole("link", { name: /Settings/ }).textContent).toContain("Theme and notifications");
  });

  it("draws ☰ as the menu icon, and each item's icon before its name, which stays the item's words", async () => {
    show();
    const button = screen.getByRole("button", { name: "More" });
    expect([...button.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon"))).toEqual(["navigation.menu"]);
    expect(button).toHaveTextContent("");
    await userEvent.click(button);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => [...l.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon")))).toEqual([
      ["navigation.projects"],
      ["navigation.role-prompts"],
      ["navigation.settings"],
    ]);
    for (const link of links) {
      expect(link.firstElementChild?.tagName.toLowerCase()).toBe("svg");
      expect(link.firstElementChild).toHaveAttribute("aria-hidden", "true");
      expect(link.firstElementChild).toHaveAttribute("data-size", "lg");
    }
    expect(links.map((l) => l.textContent)).toEqual([
      "ProjectsColors, trust and removing a project",
      "Role promptsWhat each lane's sessions are told",
      "SettingsTheme and notifications",
    ]);
  });

  it("closes on Escape, with focus back on the button", async () => {
    show();
    const button = screen.getByRole("button", { name: "More" });
    await userEvent.click(button);
    screen.getAllByRole("link")[0]!.focus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("link")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("closes on a click outside, and on choosing the link", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await userEvent.click(screen.getByRole("button", { name: "outside" }));
    expect(screen.queryByRole("link")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await userEvent.click(screen.getAllByRole("link")[0]!);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("looks current on /projects", () => {
    show("/projects");
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("data-current", "true");
  });

  it("looks current on /roles and /roles/*, and not elsewhere", () => {
    const { unmount } = show("/roles/developer");
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("data-current", "true");
    unmount();
    show("/");
    expect(screen.getByRole("button", { name: "More" })).not.toHaveAttribute("data-current");
  });

  it("looks current on /settings", () => {
    show("/settings");
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("data-current", "true");
  });

  describe("warning mark", () => {
    const showWith = async (response: SettingsResponse) => {
      vi.spyOn(api, "settings").mockResolvedValue(response);
      render(
        <MemoryRouter>
          <NotifySettingsProvider>
            <HeaderMenu />
          </NotifySettingsProvider>
        </MemoryRouter>,
      );
      await new Promise((r) => setTimeout(r, 0));
    };

    it("shows when notifications are on and something blocks them", async () => {
      await showWith(settings(true, false));
      const button = await screen.findByRole("button", { name: "More: notifications can't reach you" });
      expect(button).toHaveAttribute("data-warning", "true");
      await userEvent.click(button);
      const item = screen.getByRole("link", { name: /Settings/ });
      expect(item).toHaveAttribute("data-warning", "true");
      // The mark stays on the name, beside the icon, which is the menu's icon and not a warning of its own
      expect(item.querySelector("svg")).toHaveAttribute("data-icon", "navigation.settings");
      expect(item.querySelector("svg + span")?.textContent).toBe("Settings (notifications can't reach you)");
    });

    it("is absent when notifications are off", async () => {
      await showWith(settings(false, false));
      expect(screen.getByRole("button", { name: "More" })).not.toHaveAttribute("data-warning");
    });

    it("is absent when on with no problem", async () => {
      await showWith(settings(true, true));
      expect(screen.getByRole("button", { name: "More" })).not.toHaveAttribute("data-warning");
    });
  });
});
