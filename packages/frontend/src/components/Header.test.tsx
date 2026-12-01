// The hive's icon beside the name in the header (docs/specs/2026-11-30-hive-icon-in-the-header-as-favicon-and-i.md,
// Header): icon and name are one link to the Board, still named "Claude Hive".
import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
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

// Home's header over its comb (docs/specs/2026-12-01-home-s-comb-as-a-quiet-backdrop.md, Verify 3): only a header given
// `clear` carries data-clear, so every other page's header is as it was. The CSS is pinned in styles/combBackdrop.test.ts.
describe("the header's clear prop", () => {
  function renderHeader(header: ReactElement) {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    return render(
      <MemoryRouter initialEntries={["/board"]}>
        <ForYouProvider>{header}</ForYouProvider>
      </MemoryRouter>,
    );
  }

  it("leaves data-clear off without the prop, as on the Board and every other page", async () => {
    const { container } = renderHeader(<Header />);
    await screen.findByRole("link", { name: "Claude Hive" });
    expect(container.querySelector("header")!.hasAttribute("data-clear")).toBe(false);
  });

  it("renders data-clear true and false for clear true and false", async () => {
    const { container, rerender } = renderHeader(<Header clear />);
    await screen.findByRole("link", { name: "Claude Hive" });
    expect(container.querySelector("header")!.getAttribute("data-clear")).toBe("true");
    rerender(
      <MemoryRouter initialEntries={["/board"]}>
        <ForYouProvider>
          <Header clear={false} />
        </ForYouProvider>
      </MemoryRouter>,
    );
    expect(container.querySelector("header")!.getAttribute("data-clear")).toBe("false");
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

describe("the header on a phone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the mark, Home with its count, New idea and the menu, and holds the rest in wrappers CSS hides", async () => {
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
    // The version is in the header's DOM; the phone's stylesheet hides it (styles/phoneWidth.test.ts checks the rule).
    expect(screen.getByText(APP_VERSION).className).toMatch(/version/);
  });
});
