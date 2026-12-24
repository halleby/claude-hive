import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION, type BoardResponse, type ProjectSummary, type SettingsResponse } from "@hive/shared";
import { binEntry } from "./binFixtures";
import { HeaderMenu } from "./HeaderMenu";
import { NotifySettingsProvider } from "./notifySettings";
import { startPhoneApp, stopPhoneApp } from "./phoneApp";
import { RemoteContext } from "./remote";
import { ProjectFilterProvider } from "./projectFilterContext";
import { UsageProvider } from "./usage";
import { api } from "../api/client";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
}));

const settings = (enabled: boolean, helper: boolean): SettingsResponse => ({
  notifications: {
    enabled,
    kinds: { questions: true, stuck: true, "usage-limit": true, "your-turn": true, ready: true, "chat-questions": true },
    sound: "default",
    texts: { title: "{project}", subtitle: "{card}", message: "{what}" },
    quietInFront: true,
  },
  status: {
    platform: "macos",
    canSend: true,
    windows: null,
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
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/projects", "/roles", "/stats", "/bin", "/settings"]);
    expect(links[0]!.textContent).toContain("Projects");
    expect(links[0]!.textContent).toContain("Colors, rulebooks, trust and removing a project");
    const link = screen.getByRole("link", { name: /Role prompts/ });
    expect(link).toHaveAttribute("href", "/roles");
    expect(link.textContent).toContain("What each lane's sessions are told");
    expect(screen.getByRole("link", { name: /Settings/ }).textContent).toContain("Look, notifications and remote access");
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
      ["navigation.stats"],
      ["navigation.bin"],
      ["navigation.settings"],
    ]);
    for (const link of links) {
      expect(link.firstElementChild?.tagName.toLowerCase()).toBe("svg");
      expect(link.firstElementChild).toHaveAttribute("aria-hidden", "true");
      expect(link.firstElementChild).toHaveAttribute("data-size", "lg");
    }
    expect(links.map((l) => l.textContent)).toEqual([
      "ProjectsColors, rulebooks, trust and removing a project",
      "Role promptsWhat each lane's sessions are told",
      "StatsWhat every role costs, and what the check roles catch",
      "BinDeleted cards, kept for an hour",
      "SettingsLook, notifications and remote access",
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

  it("counts what the bin holds in its note", async () => {
    vi.spyOn(api, "bin").mockResolvedValue([binEntry(), binEntry({ card: { id: "c2" } })]);
    show();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(await screen.findByText(/deleted cards you can restore/)).toHaveTextContent("2 deleted cards you can restore");
    expect(screen.getByRole("link", { name: /Bin/ })).toHaveAttribute("href", "/bin");
  });

  it("lists Stats with its note, and looks current on /stats", async () => {
    show("/stats");
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("data-current", "true");
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const link = screen.getByRole("link", { name: /Stats/ });
    expect(link).toHaveAttribute("href", "/stats");
    expect(link).toHaveAttribute("data-current", "true");
    expect(link.textContent).toContain("What every role costs, and what the check roles catch");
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

    it("is absent for Do not disturb alone on Windows, and shows for a turned-off app", async () => {
      const win = (setting: "on" | "off-for-app", doNotDisturb: boolean): SettingsResponse => {
        const base = settings(true, false);
        return { ...base, status: { ...base.status, platform: "windows", windows: { setting, doNotDisturb } } };
      };
      await showWith(win("on", true));
      expect(screen.getByRole("button", { name: "More" })).not.toHaveAttribute("data-warning");
      cleanup();
      await showWith(win("off-for-app", false));
      expect(await screen.findByRole("button", { name: "More: notifications can't reach you" })).toHaveAttribute(
        "data-warning",
        "true",
      );
    });

    it("is absent when notifications are off", async () => {
      await showWith(settings(false, false));
      expect(screen.getByRole("button", { name: "More" })).not.toHaveAttribute("data-warning");
    });

    it("is absent when on with no problem", async () => {
      await showWith(settings(true, true));
      expect(screen.getByRole("button", { name: "More" })).not.toHaveAttribute("data-warning");
    });

    it("is absent on a paired phone's page, whatever the desktop's notifications say", async () => {
      vi.spyOn(api, "settings").mockResolvedValue(settings(true, false));
      render(
        <MemoryRouter>
          <RemoteContext.Provider value={{ remote: true, mockupKey: null }}>
            <NotifySettingsProvider>
              <HeaderMenu />
            </NotifySettingsProvider>
          </RemoteContext.Provider>
        </MemoryRouter>,
      );
      await new Promise((r) => setTimeout(r, 0));
      const button = screen.getByRole("button", { name: "More" });
      expect(button).not.toHaveAttribute("data-warning");
      await userEvent.click(button);
      const item = screen.getByRole("link", { name: /Settings/ });
      expect(item).not.toHaveAttribute("data-warning");
      expect(item.textContent).not.toMatch(/can't reach you/);
    });
  });
});

describe("HeaderMenu on a phone", () => {
  const phoneStub = () =>
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const proj = (id: string, name: string) => ({ id, name, path: `/r/${id}`, color: "blue" }) as unknown as ProjectSummary;

  function showPhone() {
    phoneStub();
    vi.spyOn(api, "board").mockResolvedValue({
      projects: [proj("p1", "flux"), proj("p2", "hive")],
      cards: [],
      chats: [],
    } as BoardResponse);
    vi.spyOn(api, "usage").mockResolvedValue({
      status: "ok",
      windows: [
        { kind: "session", label: "Current session", percent: 42, resetsAt: null, severity: "normal" },
        { kind: "weekly_all", label: "Current week (all models)", percent: 17, resetsAt: null, severity: "normal" },
      ],
      tips: null,
      readAt: null,
      error: null,
      nextReadAt: null,
      limit: null,
    });
    return render(
      <MemoryRouter>
        <ProjectFilterProvider>
          <UsageProvider>
            <HeaderMenu />
          </UsageProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("opens with Board, Usage and the version, then today's links", async () => {
    showPhone();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual(["/board", "/next", "/usage", "/projects", "/roles", "/stats", "/bin", "/settings"]);
    // The windows are the Usage item's one line, each its name and figure.
    await waitFor(() => expect(screen.getByRole("link", { name: /Usage/ })).toHaveTextContent("Session 42% · Week 17%"));
    expect(screen.getByRole("link", { name: /Usage/ })).toHaveAttribute("href", "/usage");
    expect(screen.getByText(APP_VERSION)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Settings/ }).textContent).toContain(
      "Look, notifications and remote access",
    );
  });

  it("Next's item looks current on /next", async () => {
    phoneStub();
    vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] } as BoardResponse);
    vi.spyOn(api, "usage").mockRejectedValue(new Error("no usage"));
    for (const [path, current] of [["/next", true], ["/board", false]] as const) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[path]}>
          <UsageProvider>
            <HeaderMenu />
          </UsageProvider>
        </MemoryRouter>,
      );
      await userEvent.click(screen.getByRole("button", { name: "More" }));
      const next = screen.getByRole("link", { name: /^Next/ });
      expect(next).toHaveAttribute("href", "/next");
      expect(next.textContent).toContain("The ideas to start next, and work your repos list");
      expect([...next.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon"))).toEqual(["navigation.next"]);
      if (current) expect(next).toHaveAttribute("data-current", "true");
      else expect(next).not.toHaveAttribute("data-current");
      unmount();
    }
  });

  it("has no Projects shown section on a phone", async () => {
    showPhone();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await screen.findByText("42%");
    expect(screen.queryByText("Projects shown")).toBeNull();
    expect(screen.queryByRole("group", { name: "Projects shown" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("closes on a tap on the scrim and on Escape", async () => {
    showPhone();
    const button = screen.getByRole("button", { name: "More" });
    await userEvent.click(button);
    await userEvent.click(screen.getByTestId("menu-scrim"));
    expect(screen.queryByRole("link")).toBeNull();
    await userEvent.click(button);
    screen.getAllByRole("link")[0]!.focus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByTestId("menu-scrim")).toBeNull();
  });

  it("shows no phone section and no scrim on a desktop width", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByTestId("menu-scrim")).toBeNull();
    expect(screen.queryByRole("link", { name: "Board" })).toBeNull();
  });
});

describe("HeaderMenu: Install as an app and a remote page", () => {
  const stubMedia = (phone: boolean, standalone: boolean) =>
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 40rem)" ? phone : query === "(display-mode: standalone)" ? standalone : false,
      addEventListener() {},
      removeEventListener() {},
    }));

  function showMenu(remote = false) {
    vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] } as unknown as BoardResponse);
    vi.spyOn(api, "usage").mockResolvedValue({
      status: "ok",
      windows: [],
      tips: null,
      readAt: null,
      error: null,
      nextReadAt: null,
      limit: null,
    });
    return render(
      <MemoryRouter>
        <RemoteContext.Provider value={{ remote, mockupKey: null }}>
          <ProjectFilterProvider>
            <UsageProvider>
              <HeaderMenu />
            </UsageProvider>
          </ProjectFilterProvider>
        </RemoteContext.Provider>
      </MemoryRouter>,
    );
  }

  function holdOffer() {
    vi.spyOn(api, "patchPhone").mockResolvedValue({} as never);
    startPhoneApp(() => {});
    const prompt = vi.fn(async () => ({}));
    act(() => {
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt }));
    });
    return prompt;
  }

  afterEach(() => {
    stopPhoneApp();
    document.head.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("on a phone, offers Install as an app while an offer is held, and pressing it prompts and closes the menu", async () => {
    stubMedia(true, false);
    showMenu(true);
    const prompt = holdOffer();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const install = screen.getByRole("button", { name: /Install as an app/ });
    expect(install.textContent).toContain("Its own icon, full screen, and notifications");
    await userEvent.click(install);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("link")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("button", { name: /Install as an app/ })).toBeNull();
  });

  it("doesn't offer it without a held offer, in the installed app, or at desktop width", async () => {
    stubMedia(true, false);
    showMenu(true);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("button", { name: /Install as an app/ })).toBeNull();
    cleanup();
    stubMedia(true, true);
    showMenu(true);
    holdOffer();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("button", { name: /Install as an app/ })).toBeNull();
    cleanup();
    stubMedia(false, false);
    showMenu(true);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("button", { name: /Install as an app/ })).toBeNull();
  });

  it("on a remote page Settings' note reads Look and this phone's notifications; on the desktop it keeps its own", async () => {
    stubMedia(false, false);
    showMenu(true);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("link", { name: /Settings/ }).textContent).toContain("Look and this phone's notifications");
    cleanup();
    showMenu(false);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("link", { name: /Settings/ }).textContent).toContain("Look, notifications and remote access");
  });
});

// ☰'s phone sheet while the limit holds, and with a signed-in account (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, The phone).
describe("HeaderMenu on a phone: the limit and the account", () => {
  const usage = (over: Record<string, unknown>) => ({
    status: "ok",
    windows: [{ kind: "session", label: "Current session", percent: 42, resetsAt: null, severity: "normal" }],
    tips: null,
    readAt: null,
    error: null,
    nextReadAt: null,
    limit: null,
    ...over,
  });

  function showWith(info: ReturnType<typeof usage>, props: { open?: boolean; onOpenChange?: (open: boolean) => void } = {}) {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] } as BoardResponse);
    vi.spyOn(api, "usage").mockResolvedValue(info as never);
    return render(
      <MemoryRouter>
        <ProjectFilterProvider>
          <UsageProvider>
            <HeaderMenu {...props} />
          </UsageProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("puts the limit line and Retry all above the windows, and 'Signed in to <name> · <plan>' under them", async () => {
    showWith(
      usage({
        limit: { name: "5-hour limit", resetsAt: "2026-11-29T14:50:00Z", waiting: 2 },
        account: { id: "a1", name: "Ana", plan: "Max" },
      }),
      { open: true },
    );
    const retry = await screen.findByRole("button", { name: "Retry all" });
    const line = screen.getByRole("link", { name: /5-hour limit hit · 2 cards wait/ });
    const windows = (await screen.findAllByText("42%")).at(-1)!;
    const account = screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Signed in to Ana · Max");
    // The name in bold, as the mockup's <b> (phone-menu.html).
    expect(account.querySelector("b")).toHaveTextContent(/^Ana$/);
    // Document order: the limit line, Retry all, the windows, the account.
    const before = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(line, retry)).toBe(true);
    expect(before(retry, windows)).toBe(true);
    expect(before(windows, account)).toBe(true);
  });

  it("leaves the plan out when the account has none, and shows no account line without one", async () => {
    const { unmount } = showWith(usage({ account: { id: "a1", name: "Ana", plan: null } }), { open: true });
    expect(await screen.findByText((_, el) => el?.tagName === "P" && el.textContent === "Signed in to Ana")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry all" })).toBeNull();
    unmount();
    showWith(usage({}), { open: true });
    await screen.findByText("42%");
    expect(screen.queryByText(/Signed in to/)).toBeNull();
  });

  it("is opened and closed by the header when it is given the open state", async () => {
    const onOpenChange = vi.fn();
    showWith(usage({}), { open: false, onOpenChange });
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });
});
