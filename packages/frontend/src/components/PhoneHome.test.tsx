import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, CardSummary, ForYouItem, NextIdea, ProjectChatSummary, ProjectSummary } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { ForYouProvider } from "./forYou";
import { PhoneHome, HOME_BY_KEY } from "./PhoneHome";
import { PROJECT_FILTER_KEY, ProjectFilterProvider } from "./projectFilterContext";
import { FOLDED_PROJECTS_KEY, resetFoldedProjects } from "./foldedProjects";
import { RemoteContext } from "./remote";
import { NOTIFY_OFFER_KEY } from "./PhoneHome";
import { stopPhoneApp } from "./phoneApp";

const project = (id: string, name: string, color: ProjectSummary["color"]): ProjectSummary => ({
  id,
  name,
  path: `/r/${id}`,
  trustWarning: false,
  notify: true,
  color,
  icon: "anchor",
});
const card = (id: string, projectId: string, lane: CardSummary["lane"], state: CardSummary["state"] = "working"): CardSummary => ({
  id,
  projectId,
  title: `Card ${id}`,
  lane,
  state,
  moveError: null,
  queuePlace: null,
  waiting: null,
  turnStatus: null,
  waitsFor: [],
});
const entry = (id: string, projectId: string): ForYouItem => ({
  card: card(id, projectId, "tryit", "needs-you"),
  projectName: projectId === "p1" ? "flux" : "hive",
  projectColor: projectId === "p1" ? "blue" : "green",
  projectIcon: "anchor",
  since: "2026-11-27T10:00:00Z",
  kind: "try-it",
  text: `Text ${id}`,
  pending: null,
  actions: [],
  app: null,
  once: null,
  mockup: null,
  whatYouGet: null,
  idea: null,
});

const ALL_OPEN = { isOpen: () => true, setOpen: () => {} };
const flux = project("p1", "flux", "blue");
const hive = project("p2", "hive", "green");

function mockData(items: ForYouItem[], board: Partial<BoardResponse>) {
  vi.spyOn(api, "forYou").mockResolvedValue({ items });
  vi.spyOn(api, "board").mockResolvedValue({ projects: [flux, hive], cards: [], chats: [], ...board } as BoardResponse);
}

function show() {
  return render(
    <MemoryRouter>
      <ProjectFilterProvider>
        <ForYouProvider>
          <PhoneHome openEntries={ALL_OPEN} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
        </ForYouProvider>
      </ProjectFilterProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  // A phone: the project mark shows.
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PhoneHome by status", () => {
  it("shows what needs you in its group and Working, with their counts, leaving out a card that has a Home entry", async () => {
    mockData([entry("a", "p1")], {
      cards: [card("a", "p1", "tryit", "needs-you"), card("b", "p1", "build"), card("c", "p2", "plan")],
    });
    show();
    // A Try it card stands under Try and land (docs/changelog/2026-12-25-home-that-leads.md).
    const needs = await screen.findByRole("region", { name: "Try and land 1" });
    expect(screen.getAllByRole("region").map((s) => s.querySelector("h2")!.textContent!.trim())).toEqual(["Try and land 1", "Working 2", "Projects"]);
    expect(within(needs).getByText("Text a")).toBeTruthy();
    const working = await screen.findByRole("region", { name: /Working/ });
    await waitFor(() => expect(within(working).getByRole("heading", { name: "Working 2" })).toBeTruthy());
    expect(within(working).getByRole("link", { name: /^Card b/ })).toBeTruthy();
    expect(within(working).getByRole("link", { name: /^Card c/ })).toBeTruthy();
    expect(within(working).queryByRole("link", { name: /^Card a/ })).toBeNull();
    // The tile carries its project.
    expect(within(working).getAllByText("flux")).toHaveLength(1);
  });

  // docs/changelog/2026-12-23-waiting-chats-on-home.md
  it("lists a project chat that asks under Quick answers, counted, and in its project's group", async () => {
    mockData([entry("a", "p1")], { cards: [card("a", "p1", "tryit", "needs-you")] });
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [entry("a", "p1")],
      chats: [{
        chat: { id: "ch1", projectId: "p2", title: "Sizes" }, projectName: "hive", projectColor: "green", projectIcon: "anchor",
        since: "2026-11-27T10:30:00Z", text: "Which size?", pending: { id: "q1", kind: "question", questions: [] },
      }],
    });
    show();
    const needs = await screen.findByRole("region", { name: "Quick answers 1" });
    expect(screen.getByRole("region", { name: "Try and land 1" })).toBeTruthy();
    expect(within(needs).getByRole("link", { name: "Open the chat “Sizes”" })).toHaveAttribute("href", "/projects/p2/chat/ch1");
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    const group = screen.getByRole("region", { name: "hive" });
    expect(within(group).getByRole("heading", { level: 3, name: "Sizes" })).toBeTruthy();
    expect(within(group).getByRole("link", { name: "Open the chat “Sizes”" })).toBeTruthy();
    expect(within(group).queryByText("Nothing in progress.")).toBeNull();
  });

  it("lists a stopped card's entry under Quick answers, drawn as stopped, and not as a Working tile", async () => {
    const stopped: ForYouItem = { ...entry("a", "p1"), card: card("a", "p1", "build", "stopped"), kind: "stuck" };
    mockData([stopped], { cards: [card("a", "p1", "build", "stopped"), card("b", "p1", "plan")] });
    show();
    const needs = await screen.findByRole("region", { name: "Quick answers 1" });
    expect(within(needs).getByRole("article")).toHaveAttribute("data-state", "stopped");
    const working = await screen.findByRole("region", { name: /Working/ });
    await waitFor(() => expect(within(working).getByRole("heading", { name: "Working 1" })).toBeTruthy());
    expect(within(working).queryByRole("link", { name: /^Card a/ })).toBeNull();
  });

  it("says so when nothing is waiting and nothing works", async () => {
    mockData([], {});
    show();
    expect(await screen.findByText("Nothing is working right now.")).toBeTruthy();
    // An empty group isn't drawn: Working and Projects are all there is.
    expect(screen.getAllByRole("region").map((s) => s.querySelector("h2")!.textContent!.trim())).toEqual(["Working", "Projects"]);
    expect(document.querySelector("article")).toBeNull();
  });

  it("lists each shown project's heading with Chat, its asking form and Ideas", async () => {
    const chats: ProjectChatSummary[] = [
      { id: "ch1", projectId: "p1", title: "Chat", state: "asking", updatedAt: "2026-11-30T10:00:00.000Z" },
    ];
    mockData([], { cards: [card("i1", "p1", "ideas", "needs-you"), card("i2", "p1", "ideas", "needs-you")], chats });
    show();
    const projects = await screen.findByRole("region", { name: "Projects" });
    await waitFor(() => expect(within(projects).getByText("flux")).toBeTruthy());
    expect(within(projects).getByText("hive")).toBeTruthy();
    const chatLinks = within(projects).getAllByRole("link", { name: /Chat/ });
    expect(chatLinks).toHaveLength(2);
    expect(within(projects).getByRole("link", { name: "Ideas, 2" })).toBeTruthy();
    // The asking project's Chat is in its asking form (the heading draws the mark, no ● in the text).
    expect(chatLinks.filter((link) => link.hasAttribute("data-asking"))).toHaveLength(1);
  });

  it("draws the Projects list as quiet rows: each the small mark and the name", async () => {
    mockData([], {});
    show();
    const projects = await screen.findByRole("region", { name: "Projects" });
    await waitFor(() => expect(within(projects).getAllByRole("heading", { level: 3 })).toHaveLength(2));
    for (const heading of within(projects).getAllByRole("heading", { level: 3 })) {
      const title = heading.parentElement!;
      expect(title.getAttribute("data-size")).toBe("row");
      const mark = within(title).getByRole("button", { name: /^Color and icon of / }).firstElementChild;
      expect(mark).toHaveAttribute("data-size", "sm");
    }
  });
});

describe("PhoneHome by project", () => {
  it("goes in board order: entries, then tiles, or Nothing in progress, and hides the project mark", async () => {
    mockData([entry("a", "p1")], { cards: [card("a", "p1", "tryit", "needs-you"), card("b", "p1", "build")] });
    show();
    await screen.findByText("Text a");
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    await waitFor(() => expect(screen.getAllByRole("region")).toHaveLength(2));
    const sections = screen.getAllByRole("region");
    expect(sections.map((s) => s.getAttribute("aria-label"))).toEqual(["flux", "hive"]);
    const first = sections[0]!;
    const text = first.textContent ?? "";
    expect(text.indexOf("Text a")).toBeGreaterThan(-1);
    expect(text.indexOf("Text a")).toBeLessThan(text.indexOf("Card b"));
    expect(within(sections[1]!).getByText("Nothing in progress.")).toBeTruthy();
    // The heading names the project once; the entry and the tile don't repeat it.
    expect(within(first).getAllByText("flux")).toHaveLength(1);
    // Each group opens with the big heading: the large mark and the name.
    for (const section of sections) {
      const title = within(section).getByRole("heading", { level: 3, name: section.getAttribute("aria-label")! }).parentElement!;
      expect(title.getAttribute("data-size")).toBe("heading");
      const mark = within(title).getByRole("button", { name: /^Color and icon of / }).firstElementChild;
      expect(mark).toHaveAttribute("data-size", "lg");
    }
  });

  it("remembers the choice in hive.homeBy across a remount", async () => {
    mockData([], {});
    const { unmount } = show();
    await userEvent.click(await screen.findByRole("button", { name: "By project" }));
    expect(localStorage.getItem(HOME_BY_KEY)).toBe("project");
    unmount();
    show();
    await waitFor(() => expect(screen.getByRole("button", { name: "By project" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("button", { name: "By status" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("PhoneHome notification offer", () => {
  // What the hive is on this phone is read once per test (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md).
  afterEach(() => {
    stopPhoneApp();
    Reflect.deleteProperty(navigator, "getInstalledRelatedApps");
  });

  const settings = (subscribed = false) => ({
    publicKey: "AQID",
    subscribed,
    notify: { enabled: true, kinds: {} as never, projects: {}, status: true },
    problem: null as string | null,
  });

  function showOffer(permission: NotificationPermission | null, opts: { remote?: boolean; standalone?: boolean; subscribed?: boolean } = {}) {
    const { remote = true, standalone = true, subscribed = false } = opts;
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("display-mode") ? standalone : true,
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.stubGlobal("Notification", permission === null ? undefined : Object.assign(vi.fn(), { permission, requestPermission: vi.fn().mockResolvedValue(permission) }));
    vi.spyOn(api, "phone").mockResolvedValue(settings(subscribed));
    mockData([], {});
    return render(
      <RemoteContext.Provider value={{ remote, mockupKey: remote ? "k" : null }}>
        <MemoryRouter>
          <ProjectFilterProvider>
            <ForYouProvider>
              <PhoneHome openEntries={ALL_OPEN} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
            </ForYouProvider>
          </ProjectFilterProvider>
        </MemoryRouter>
      </RemoteContext.Provider>,
    );
  }

  it("heads Home in the installed app while the permission is default, and Not now hides it through hive.notifyOffer", async () => {
    showOffer("default");
    expect(await screen.findByText("Notifications on this phone")).toBeInTheDocument();
    expect(screen.getByText("Get a notification when a card needs you, even with the app closed.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn on notifications" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByText("Notifications on this phone")).toBeNull();
    expect(localStorage.getItem(NOTIFY_OFFER_KEY)).toBe("hidden");
  });

  it("stays hidden once set aside", async () => {
    localStorage.setItem(NOTIFY_OFFER_KEY, "hidden");
    showOffer("default");
    await screen.findByRole("button", { name: "By status" });
    await waitFor(() => expect(api.phone).toHaveBeenCalled());
    expect(screen.queryByText("Notifications on this phone")).toBeNull();
  });

  it("offers it again when the permission is granted but the hive holds no subscription", async () => {
    showOffer("granted", { subscribed: false });
    expect(await screen.findByText("Notifications on this phone")).toBeInTheDocument();
  });

  it("no offer when granted and subscribed", async () => {
    showOffer("granted", { subscribed: true });
    await screen.findByRole("button", { name: "By status" });
    await waitFor(() => expect(api.phone).toHaveBeenCalled());
    expect(screen.queryByText("Notifications on this phone")).toBeNull();
  });

  it("denied: the Android-blocks warning takes its place", async () => {
    // A real app, which Chrome lists: the Android warning is a real app's.
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      value: async () => [{ platform: "webapp", url: "https://100.74.12.9:4317/manifest.webmanifest" }],
      configurable: true,
      writable: true,
    });
    showOffer("denied");
    expect(await screen.findByText("Android blocks notifications from Claude Hive")).toBeInTheDocument();
    expect(screen.getByText(/Allow them in Android's Settings › Apps › Claude Hive › Notifications\. Android won't ask again from here\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Turn on notifications" })).toBeNull();
  });

  it("after Allow, the offer becomes the on line", async () => {
    const put = vi.fn().mockResolvedValue(settings(true));
    vi.stubGlobal("PushManager", class {});
    const subscription = { endpoint: "https://fcm.googleapis.com/x", toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "a", auth: "b" } }) };
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe: async () => subscription } }) },
    });
    showOffer("granted");
    vi.spyOn(api, "patchPhone").mockResolvedValue(settings(false));
    vi.spyOn(api, "putPhonePush").mockImplementation(put);
    await userEvent.click(await screen.findByRole("button", { name: "Turn on notifications" }));
    expect(await screen.findByText("✓ Notifications are on for this phone.")).toBeInTheDocument();
    expect(put).toHaveBeenCalled();
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  });

  it("no offer in a browser tab, or on the desktop", async () => {
    showOffer("default", { standalone: false });
    await screen.findByRole("button", { name: "By status" });
    expect(screen.queryByText("Notifications on this phone")).toBeNull();
    cleanup();
    showOffer("default", { remote: false });
    await screen.findByRole("button", { name: "By status" });
    expect(screen.queryByText("Notifications on this phone")).toBeNull();
  });

  // docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, The blocked hint. The offer shows only
  // standalone, so on Home the kind is a real app or a shortcut; a tab's wording is Settings' alone.
  describe("the blocked warning follows what the hive is on this phone", () => {
    function listing(apps: Array<{ platform: string; url: string }>) {
      Object.defineProperty(navigator, "getInstalledRelatedApps", {
        value: vi.fn(async () => apps),
        configurable: true,
        writable: true,
      });
    }

    it("denied on a shortcut: Chrome blocks notifications from the hive, with Chrome's path for this origin", async () => {
      listing([]);
      showOffer("denied");
      expect(await screen.findByText("Chrome blocks notifications from the hive")).toBeInTheDocument();
      expect(
        screen.getByText(
          `Allow them in Chrome: ⋮ › Settings › Site settings › Notifications › ${window.location.origin}. If that's already allowed, turn on Chrome's notifications in Android's Settings › Apps › Chrome › Notifications. Chrome won't ask again from here.`,
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText("Android blocks notifications from Claude Hive")).toBeNull();
      expect(screen.queryByRole("button", { name: "Turn on notifications" })).toBeNull();
    });

    it("denied on a real app keeps Android blocks notifications from Claude Hive", async () => {
      listing([{ platform: "webapp", url: "https://100.74.12.9:4317/manifest.webmanifest" }]);
      showOffer("denied");
      expect(await screen.findByText("Android blocks notifications from Claude Hive")).toBeInTheDocument();
      expect(
        screen.getByText(
          "Allow them in Android's Settings › Apps › Claude Hive › Notifications. Android won't ask again from here.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText("Chrome blocks notifications from the hive")).toBeNull();
    });
  });
});

describe("PhoneHome, paused", () => {
  it("lists a paused card under Paused, after Working, and not under Working", async () => {
    const pausedCard: CardSummary = {
      ...card("c9", "p1", "build", "paused"),
      paused: { since: "2026-12-04T14:02:00", stopped: null, leftQueue: false },
    };
    mockData([], { cards: [card("c8", "p1", "build", "working"), pausedCard] });
    show();
    const paused = await screen.findByRole("heading", { name: /Paused/ });
    const working = screen.getByRole("heading", { name: /Working/ });
    expect(working.compareDocumentPosition(paused) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const pausedSection = paused.closest("section")!;
    expect(within(pausedSection).getByText(/Card c9/)).toBeInTheDocument();
    const workingSection = working.closest("section")!;
    expect(within(workingSection).queryByText(/Card c9/)).toBeNull();
    expect(within(workingSection).getByText(/Card c8/)).toBeInTheDocument();
  });

  it("has no Paused section while nothing is paused", async () => {
    mockData([], { cards: [card("c8", "p1", "build", "working")] });
    show();
    await screen.findByText(/Card c8/);
    expect(screen.queryByRole("heading", { name: /Paused/ })).toBeNull();
  });
});

describe("PhoneHome's CSS", () => {
  /** PhoneHome's stylesheet, read as the styling rules test reads it. */
  const source = Object.entries(
    import.meta.glob<string>("./PhoneHome.module.css", { query: "?raw", import: "default", eager: true }),
  )[0]![1];
  const rule = (selector: string) => {
    const start = source.indexOf(`${selector} {`);
    return start === -1 ? "" : source.slice(start, source.indexOf("}", start));
  };

  it("sets By project's groups apart with no rule", () => {
    expect(source).not.toContain("data-by");
    expect(rule(".section")).not.toContain("border");
  });

  it("sets By status's sections apart with space alone, as By project's", () => {
    expect(rule(".section + .section")).toContain("padding-top: var(--space-6)");
    expect(rule(".section + .section")).not.toContain("border");
  });
});

describe("PhoneHome folds and filters", () => {
  beforeEach(() => resetFoldedProjects());
  afterEach(() => {
    localStorage.clear();
    resetFoldedProjects();
  });

  it("shows the Projects filter beside By status / By project, and the filter narrows the phone's Home", async () => {
    mockData([], { cards: [card("c1", "p1", "build"), card("c2", "p2", "build")] });
    show();
    await screen.findByText(/Card c1/);
    const sort = screen.getByRole("group", { name: "Sort Home" });
    const filter = await screen.findByRole("button", { name: "Projects: All projects" });
    expect(sort.parentElement).toBe(filter.parentElement!.parentElement);
    expect(sort.compareDocumentPosition(filter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(filter);
    await userEvent.click(screen.getByRole("button", { name: "Only hive" }));
    await waitFor(() => expect(screen.queryByText(/Card c1/)).toBeNull());
    expect(screen.getByText(/Card c2/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(PROJECT_FILTER_KEY)!)).toEqual(["p1"]);
    // A tap on the scrim closes the sheet, as ☰'s does.
    await userEvent.click(screen.getByTestId("filter-scrim"));
    expect(screen.queryByRole("checkbox", { name: "hive" })).toBeNull();
  });

  it("folds a project's entries and tiles in By project, keeps the heading, and remembers it in this browser", async () => {
    mockData([entry("a", "p1")], { cards: [card("a", "p1", "tryit", "needs-you"), card("b", "p1", "build")] });
    const { unmount } = show();
    await screen.findByText("Text a");
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    const fluxGroup = await screen.findByRole("region", { name: "flux" });
    await userEvent.click(within(fluxGroup).getByRole("button", { name: "Fold flux" }));
    expect(within(fluxGroup).getByRole("button", { name: "Unfold flux" })).toHaveAttribute("aria-expanded", "false");
    expect(within(fluxGroup).getByText("Text a")).not.toBeVisible();
    expect(within(fluxGroup).getByText(/Card b/)).not.toBeVisible();
    expect(within(fluxGroup).getByRole("heading", { level: 3, name: "flux" })).toBeVisible();
    expect(within(screen.getByRole("region", { name: "hive" })).getByText("Nothing in progress.")).toBeVisible();
    expect(JSON.parse(localStorage.getItem(FOLDED_PROJECTS_KEY)!)).toEqual(["p1"]);
    unmount();
    resetFoldedProjects();
    show();
    const again = await screen.findByRole("region", { name: "flux" });
    expect(within(again).getByRole("button", { name: "Unfold flux" })).toBeInTheDocument();
  });

  it("offers no fold in By status's Projects list", async () => {
    mockData([], { cards: [card("c1", "p1", "build")] });
    show();
    await screen.findByRole("heading", { name: "Projects" });
    await screen.findByText(/Card c1/);
    expect(screen.queryByRole("button", { name: /^(Fold|Unfold) / })).toBeNull();
  });

  it("sets By project's groups apart with space alone, twice the gap inside a group, and no rule", () => {
    const source = Object.entries(
      import.meta.glob<string>("./PhoneHome.module.css", { query: "?raw", import: "default", eager: true }),
    )[0]![1];
    const rule = (selector: string) => {
      const start = source.indexOf(`${selector} {`);
      return start === -1 ? "" : source.slice(start, source.indexOf("}", start));
    };
    expect(rule(".section")).not.toContain("border-top");
    expect(rule(".section + .section")).toContain("padding-top: var(--space-6)");
    expect(source).not.toContain("--project-rule-width");
  });
});

describe("PhoneHome with project folders", () => {
  const at = (id: string, name: string, path: string): ProjectSummary => ({ ...project(id, name, "blue"), path });
  const loose = at("p1", "claude-hive", "C:/code/claude-hive");
  const appA = at("p2", "a", "C:/code/clau-apps/a");
  const appB = at("p3", "b", "C:/code/clau-apps/b");

  function showAt(url: string, next?: ReadonlyMap<string, NextIdea>) {
    return render(
      <MemoryRouter initialEntries={[url]}>
        <ProjectFilterProvider>
          <ForYouProvider>
            <PhoneHome openEntries={ALL_OPEN} nowMs={Date.parse("2026-11-27T11:00:00Z")} next={next} />
          </ForYouProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
  }
  function data(by: "project" | "status") {
    localStorage.setItem(HOME_BY_KEY, by);
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [{ ...entry("e", "p2"), projectName: "a" }] });
    vi.spyOn(api, "board").mockResolvedValue({
      projects: [loose, appA, appB],
      cards: [card("e", "p2", "tryit", "needs-you"), card("t", "p2", "build")],
      chats: [],
    } as BoardResponse);
  }

  it("By project at / shows the folder as one row, with no move button and no inner headings", async () => {
    data("project");
    showAt("/");
    expect(await screen.findByRole("link", { name: /^Open clau-apps: 2 projects/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move the clau-apps folder" })).toBeNull();
    expect(screen.getByRole("region", { name: "claude-hive" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "a" })).toBeNull();
    expect(screen.queryByRole("region", { name: "b" })).toBeNull();
  });

  it("By project at /?folder= shows Back to Home, the folder's name and only its projects", async () => {
    data("project");
    showAt("/?folder=clau-apps");
    expect(await screen.findByRole("link", { name: /^Back to Home/ })).toHaveAttribute("href", "/");
    expect(screen.getByRole("heading", { level: 2, name: "clau-apps" })).toBeTruthy();
    const a = await screen.findByRole("region", { name: "a" });
    expect(within(a).getByText("Text e")).toBeTruthy();
    expect(within(a).getByRole("link", { name: /^Card t/ })).toBeTruthy();
    expect(screen.getByRole("region", { name: "b" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "claude-hive" })).toBeNull();
  });

  it("By project names each project's next idea under its heading, inside a folder too; By status's Projects list doesn't", async () => {
    const next = new Map<string, NextIdea>([
      ["p1", { cardId: "i1", projectId: "p1", title: "Idea one", reason: "It unblocks the rest" }],
      ["p3", { cardId: "i3", projectId: "p3", title: "Idea three", reason: null }],
    ]);
    data("project");
    const top = showAt("/", next);
    const loose = await screen.findByRole("region", { name: "claude-hive" });
    const link = await within(loose).findByRole("link", { name: "Idea one" });
    expect(link).toHaveAttribute("href", "/cards/i1");
    expect(link).toHaveAttribute("title", "It unblocks the rest");
    expect(link.parentElement!.textContent).toBe("Next: Idea one");
    // Folded, the project's Next line folds away with its cards, as on the desktop.
    await userEvent.click(within(loose).getByRole("button", { name: "Fold claude-hive" }));
    expect(within(loose).getByRole("link", { name: "Idea one", hidden: true }).closest("[hidden]")).not.toBeNull();
    await userEvent.click(within(loose).getByRole("button", { name: "Unfold claude-hive" }));
    top.unmount();

    const inside = showAt("/?folder=clau-apps", next);
    const b = await screen.findByRole("region", { name: "b" });
    expect(within(b).getByRole("link", { name: "Idea three" }).parentElement!.textContent).toBe("Next: Idea three");
    expect(within(screen.getByRole("region", { name: "a" })).queryByText("Next:")).toBeNull();
    inside.unmount();

    localStorage.setItem(HOME_BY_KEY, "status");
    showAt("/", next);
    const projects = await screen.findByRole("region", { name: "Projects" });
    await waitFor(() => expect(within(projects).getByText("claude-hive")).toBeTruthy());
    expect(screen.queryByText("Next:")).toBeNull();
  });

  // docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md
  /** By project's sections by name, and its line as "line". */
  const byProjectOrder = () =>
    Array.from(document.querySelectorAll("main > section, main > hr")).map((el) =>
      el.tagName === "HR" ? "line" : el.getAttribute("aria-label"),
    );

  it("By project at / shows the clau-apps row first, a hairline, then claude-hive", async () => {
    data("project");
    showAt("/");
    await screen.findByRole("link", { name: /^Open clau-apps: 2 projects/ });
    expect(byProjectOrder()).toEqual(["clau-apps", "line", "claude-hive"]);
  });

  it("By project at /?folder= draws no line", async () => {
    data("project");
    showAt("/?folder=clau-apps");
    await screen.findByRole("region", { name: "a" });
    expect(byProjectOrder()).toEqual(["a", "b"]);
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("folding a By project heading hides its Next line with its entries and tiles, and unfolding shows them", async () => {
    const next = new Map<string, NextIdea>([["p2", { cardId: "i2", projectId: "p2", title: "Idea two", reason: null }]]);
    data("project");
    showAt("/?folder=clau-apps", next);
    const a = await screen.findByRole("region", { name: "a" });
    await within(a).findByText("Text e");
    await userEvent.click(within(a).getByRole("button", { name: "Fold a" }));
    expect(within(a).getByRole("link", { name: "Idea two", hidden: true })).not.toBeVisible();
    expect(within(a).getByText("Text e")).not.toBeVisible();
    expect(within(a).getByRole("link", { name: /^Card t/, hidden: true })).not.toBeVisible();
    expect(within(a).getByRole("heading", { level: 3, name: "a" })).toBeVisible();
    await userEvent.click(within(a).getByRole("button", { name: "Unfold a" }));
    expect(within(a).getByRole("link", { name: "Idea two" })).toBeVisible();
    expect(within(a).getByText("Text e")).toBeVisible();
  });

  it("By status lists only the folder's projects and cards, flat, with the way back", async () => {
    data("status");
    showAt("/?folder=clau-apps");
    const projects = await screen.findByRole("region", { name: "Projects" });
    await waitFor(() => expect(within(projects).getByText("a")).toBeTruthy());
    expect(within(projects).getByText("b")).toBeTruthy();
    expect(within(projects).queryByText("claude-hive")).toBeNull();
    expect(screen.getByText("Text e")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /Back to Home/ })[0]).toHaveAttribute("href", "/");
  });
});
