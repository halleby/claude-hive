// The hive's icon beside the name in the header (docs/specs/2026-11-30-hive-icon-in-the-header-as-favicon-and-i.md,
// Header): icon and name are one link to the Board, still named "Claude Hive".
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION, type HiveEvent } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: (_handler: (event: HiveEvent) => void) => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { ProjectFilterProvider } from "./projectFilterContext";

afterEach(() => vi.restoreAllMocks());

function renderAt(path: string) {
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ForYouProvider>
        <Header />
        <Routes>
          <Route path="/" element={<p>The Board</p>} />
          <Route path="/settings" element={<p>Settings page</p>} />
        </Routes>
      </ForYouProvider>
    </MemoryRouter>,
  );
}

describe("the header's icon", () => {
  it("sits in the one link to the Board, before the name, and leaves the link's name as it was (Verify 1)", async () => {
    renderAt("/settings");
    const link = await screen.findByRole("link", { name: "Claude Hive" });
    expect(link.getAttribute("href")).toBe("/");
    const svg = link.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
    expect(link.firstElementChild).toBe(svg);
    expect(link.textContent).toBe("Claude Hive");
  });

  it("opens the Board from the icon (Verify 1)", async () => {
    const user = userEvent.setup();
    renderAt("/settings");
    const link = await screen.findByRole("link", { name: "Claude Hive" });
    expect(screen.getByText("Settings page")).toBeTruthy();
    await user.click(link.querySelector("svg")!);
    expect(await screen.findByText("The Board")).toBeTruthy();
  });

  it("opens the Board from the name (Verify 1)", async () => {
    const user = userEvent.setup();
    renderAt("/settings");
    await screen.findByRole("link", { name: "Claude Hive" });
    await user.click(screen.getByText("Claude Hive"));
    expect(await screen.findByText("The Board")).toBeTruthy();
  });
});

// The Next tab (docs/specs/2026-12-12-next-on-its-own-page.md): after Board, with no count, and the Projects filter
// beside the tabs on /next as on / and /board.
describe("the header's Next tab", () => {
  it("Next sits after Board, opens /next and is current there, and the Projects filter shows on /next", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    const project = (id: string, name: string) =>
      ({ id, name, path: `/r/${id}`, trustWarning: false, notify: true, color: "blue", icon: "anchor" }) as const;
    // Two projects, so the filter has something to narrow.
    const board = vi
      .spyOn(api, "board")
      .mockResolvedValue({ projects: [project("p1", "flux"), project("p2", "hive")], cards: [], chats: [] });
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <ProjectFilterProvider>
          <ForYouProvider>
            <Header />
            <Routes>
              <Route path="/settings" element={<p>Settings page</p>} />
              <Route path="/next" element={<p>Next page</p>} />
            </Routes>
          </ForYouProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
    const nav = screen.getByRole("navigation", { name: "Main" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Home", "Board", "Next"]);
    const next = within(nav).getByRole("link", { name: "Next" });
    expect(next).toHaveAttribute("href", "/next");
    expect(next).not.toHaveAttribute("aria-current");
    await waitFor(() => expect(board).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Projects:/ })).toBeNull();
    await user.click(next);
    expect(await screen.findByText("Next page")).toBeTruthy();
    expect(next).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("button", { name: "Projects: All projects" })).toBeTruthy();
  });
});

// The usage meter in the header while the plan's limit holds, and not (docs/specs/2026-12-01-bring-in-martin-s-18-new-commits-in-the.md,
// Martin's screens in the Instrument look): one line in the critical tint with the hourglass, still the link to Usage,
// with a compact Retry all; with no limit, the fork's meter, Fable's week included.
describe("the header's usage meter and the plan's limit", () => {
  const window = (over: Record<string, unknown>) => ({ percent: 3, resetsAt: "2026-12-06T02:00:00Z", severity: "normal", ...over });
  const usage = (over: Record<string, unknown>) => ({
    status: "ok", windows: [], tips: null, readAt: null, error: null, nextReadAt: null, limit: null, ...over,
  });

  async function renderWith(info: ReturnType<typeof usage>) {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "usage").mockResolvedValue(info as never);
    const { UsageProvider } = await import("./usage");
    return render(
      <MemoryRouter initialEntries={["/settings"]}>
        <ForYouProvider>
          <UsageProvider>
            <Header />
          </UsageProvider>
        </ForYouProvider>
      </MemoryRouter>,
    );
  }

  it("shows the limit line with the hourglass, as the link to Usage, and a compact Retry all", async () => {
    const { container } = await renderWith(
      usage({ windows: [window({ kind: "session", label: "Session" })], limit: { name: "5-hour limit", resetsAt: "2026-11-29T14:50:00Z", waiting: 2 } }),
    );
    const link = await screen.findByRole("link", { name: /5-hour limit hit · 2 cards wait/ });
    expect(link.getAttribute("href")).toBe("/usage");
    expect(link.querySelector('svg[data-icon="badges.limit-wait"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Retry all" })).toHaveAttribute("data-compact");
    expect(container.querySelector("header")!.textContent).not.toMatch(/Fable/);
  });

  it("keeps the session, week and Fable week when no limit holds", async () => {
    const { container } = await renderWith(
      usage({
        windows: [
          window({ kind: "session", label: "Session" }),
          window({ kind: "weekly_all", label: "Week" }),
          window({ kind: "weekly_scoped", label: "Fable", model: "Fable", percent: 2 }),
        ],
      }),
    );
    await screen.findByText("Fable");
    expect(screen.getByText("Session")).toBeTruthy();
    expect(screen.getByText("Week")).toBeTruthy();
    expect(container.querySelector('svg[data-icon="badges.limit-wait"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry all" })).toBeNull();
  });
});

describe("the version", () => {
  it("is at the foot of ☰, on the desktop too, and nowhere else in the header", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <MemoryRouter>
        <ForYouProvider>
          <Header />
        </ForYouProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByText(APP_VERSION)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const menu = screen.getByText(APP_VERSION).closest("ul")!;
    expect(menu.lastElementChild).toHaveTextContent(APP_VERSION);
  });
});

describe("the header on a phone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the mark, Home with its count, New idea and the menu, and leaves the version to ☰", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [{ card: { id: "c1" } } as unknown as import("@hive/shared").ForYouItem],
    });
    render(
      <MemoryRouter>
        <ForYouProvider>
          <Header />
        </ForYouProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: "Home, 1 waiting" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Claude Hive" }).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "New idea" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "More" })).toBeTruthy();
    expect(screen.queryByText(APP_VERSION)).toBeNull();
  });
});

// The phone's header with the usage meter and the red limit note (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, The phone).
describe("the header on a phone with usage", () => {
  const phoneStub = () =>
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const win = (over: Record<string, unknown>) => ({ percent: 3, resetsAt: "2099-12-06T02:00:00Z", severity: "normal", ...over });
  const info = (over: Record<string, unknown>) => ({
    status: "ok",
    windows: [win({ kind: "session", label: "Session" }), win({ kind: "weekly_all", label: "Week", percent: 12 })],
    tips: null,
    readAt: null,
    error: null,
    nextReadAt: null,
    limit: null,
    account: { id: "a1", name: "Ana", plan: "Max" },
    ...over,
  });

  async function renderPhone(usage: ReturnType<typeof info>) {
    phoneStub();
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [{ card: { id: "c1" } } as unknown as import("@hive/shared").ForYouItem],
    });
    vi.spyOn(api, "usage").mockResolvedValue(usage as never);
    const { UsageProvider } = await import("./usage");
    return render(
      <MemoryRouter>
        <ForYouProvider>
          <UsageProvider>
            <Header />
          </UsageProvider>
        </ForYouProvider>
      </MemoryRouter>,
    );
  }

  afterEach(() => vi.unstubAllGlobals());

  it("holds the mark, a stacked meter that links to /usage, Home with its count, a + and ☰, and no words 'Claude Hive' in view", async () => {
    const { container } = await renderPhone(info({}));
    const mark = screen.getByRole("link", { name: "Claude Hive" });
    expect(mark.getAttribute("href")).toBe("/");
    expect(mark.textContent).toBe("");
    expect(mark.querySelector("svg")).not.toBeNull();
    const meter = await screen.findByRole("link", { name: /Usage: session 3% used, week 12% used/ });
    expect(meter.getAttribute("href")).toBe("/usage");
    expect(meter.getAttribute("data-layout")).toBe("stacked");
    expect(meter.getAttribute("title")!.startsWith("Signed in to Ana (Max)\n")).toBe(true);
    expect(await screen.findByRole("link", { name: "Home, 1 waiting" })).toBeTruthy();
    const plus = screen.getByRole("button", { name: "New idea" });
    expect(plus.textContent).toBe("");
    expect(plus.querySelector('svg[data-icon="navigation.new-idea"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toBeTruthy();
    // One meter only: the desktop's is not drawn.
    expect(container.querySelectorAll('a[href="/usage"]')).toHaveLength(1);
  });

  it("order on the row: mark, meter, Home, +, ☰", async () => {
    await renderPhone(info({}));
    await screen.findByRole("link", { name: /Usage:/ });
    const order = [
      screen.getByRole("link", { name: "Claude Hive" }),
      screen.getByRole("link", { name: /Usage:/ }),
      screen.getByRole("link", { name: /^Home/ }),
      screen.getByRole("button", { name: "New idea" }),
      screen.getByRole("button", { name: "More" }),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(Boolean(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    }
  });

  it("while the limit holds a red note takes the meter's place, and a tap on it opens ☰ with the limit line, Retry all and the account", async () => {
    await renderPhone(
      info({ limit: { name: "5-hour limit", resetsAt: "2099-12-06T14:50:00Z", waiting: 2 } }),
    );
    const note = await screen.findByRole("button", { name: /5-hour limit hit · 2 cards wait/ });
    expect(note.textContent).toMatch(/^5-hour limit hitresets /);
    expect(screen.queryByRole("link", { name: /Usage:/ })).toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(note);
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByRole("button", { name: "Retry all" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /5-hour limit hit · 2 cards wait/ }).length).toBeGreaterThan(0);
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Signed in to Ana · Max")).toBeTruthy();
  });

  // Check round 1: a "Catching up…" line under the header must never wrap the row, so the row is a box of its own.
  it("holds the mark, the meter, Home, + and ☰ in one row box, the header's first child", async () => {
    const { container } = await renderPhone(info({}));
    await screen.findByRole("link", { name: /Usage:/ });
    const row = container.querySelector("header")!.firstElementChild!;
    for (const el of [
      screen.getByRole("link", { name: "Claude Hive" }),
      screen.getByRole("link", { name: /Usage:/ }),
      screen.getByRole("link", { name: /^Home/ }),
      screen.getByRole("button", { name: "New idea" }),
      screen.getByRole("button", { name: "More" }),
    ]) {
      expect(row.contains(el)).toBe(true);
    }
    expect(row.tagName).toBe("DIV");
  });

  it("opens ☰ from the red note with focus inside it, so Escape closes it; the note says expanded, not a menu", async () => {
    await renderPhone(info({ limit: { name: "5-hour limit", resetsAt: "2099-12-06T14:50:00Z", waiting: 2 } }));
    const note = await screen.findByRole("button", { name: /5-hour limit hit · 2 cards wait/ });
    expect(note).not.toHaveAttribute("aria-haspopup");
    expect(note).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(note);
    expect(note).toHaveAttribute("aria-expanded", "true");
    // The first item of ☰'s list, its Board link (the header's own Board link is hidden on a phone).
    expect(document.activeElement?.closest("ul")).not.toBeNull();
    expect(document.activeElement?.textContent).toBe("Board");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "false");
    expect(note).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the desktop header as it was above 40rem: the words, no stacked meter", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "usage").mockResolvedValue(info({}) as never);
    const { UsageProvider } = await import("./usage");
    render(
      <MemoryRouter>
        <ForYouProvider>
          <UsageProvider>
            <Header />
          </UsageProvider>
        </ForYouProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Claude Hive" }).textContent).toBe("Claude Hive");
    const meter = await screen.findByRole("link", { name: /Usage:/ });
    expect(meter.getAttribute("data-layout")).toBe("line");
    expect(screen.getByRole("button", { name: "New idea" }).textContent).toBe("New idea");
  });
});
