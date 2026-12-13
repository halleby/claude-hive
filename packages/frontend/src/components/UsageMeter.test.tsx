import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetWords, type UsageInfo, type UsageWindow } from "@hive/shared";

let current: UsageInfo;
vi.mock("./usage", () => ({ useUsage: () => current }));

import css from "./UsageMeter.module.css?raw";
import { api } from "../api/client";
import { UsageBar } from "./UsageBar";
import { UsageMeter } from "./UsageMeter";
import { clockTime } from "./usageTime";

const session: UsageWindow = {
  kind: "session",
  label: "Current session",
  percent: 16,
  resetsAt: "2026-11-29T11:00:00Z",
  severity: "warning",
};
const week: UsageWindow = {
  kind: "weekly_all",
  label: "Current week (all models)",
  percent: 2,
  resetsAt: "2026-12-06T02:00:00Z",
  severity: "normal",
};
const scoped: UsageWindow = { ...week, kind: "weekly_scoped", label: "Current week (Fable)", percent: 1 };

const base: UsageInfo = { status: "ok", windows: [], tips: null, readAt: null, error: null, nextReadAt: null, limit: null };

function show(over: Partial<UsageInfo>) {
  current = { ...base, ...over };
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <UsageMeter />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-29T10:30:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("UsageMeter", () => {
  it("shows session and week with severity per window, as a link to /usage", () => {
    const { container } = show({ windows: [session, scoped, week], readAt: "2026-11-29T10:28:00Z" });
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/usage");
    expect(link.getAttribute("aria-label")).toBe("Usage: session 16% used, week 2% used");
    expect(screen.getByText("Session")).toBeTruthy();
    expect(screen.getByText("Week")).toBeTruthy();
    expect(screen.getByText("16%")).toBeTruthy();
    expect(screen.getByText("2%")).toBeTruthy();
    expect(screen.queryByText("1%")).toBeNull();
    const severities = [...container.querySelectorAll("[data-severity]")]
      .filter((el) => el.tagName !== "svg")
      .map((el) => el.getAttribute("data-severity"));
    expect(severities).toEqual(["warning", "normal"]);
    const title = link.getAttribute("title")!;
    expect(title).toContain("Session 16% used, resets");
    expect(title).toContain("Week 2% used, resets");
    expect(title).toContain("Updated 2 min ago");
  });

  it("shows Fable's week last as just 'Fable 1%': no bar, no countdown, picked on its model and not its label", () => {
    const fable: UsageWindow = { ...scoped, model: "Fable", severity: "critical" };
    const other: UsageWindow = { ...scoped, label: "Current week (Fable)", model: "Opus", percent: 7 };
    const { container } = show({ windows: [session, other, fable, week] });
    const link = screen.getByRole("link");
    expect(link.getAttribute("aria-label")).toBe("Usage: session 16% used, week 2% used, Fable 1% used");
    const item = screen.getByText("Fable").parentElement!;
    expect(item.textContent).toBe("Fable1%");
    expect(item.getAttribute("data-severity")).toBe("critical");
    expect(item.querySelector("svg")).toBeNull();
    expect(container.querySelectorAll("svg:not([data-icon])")).toHaveLength(2);
    expect(container.querySelectorAll('svg[data-icon="navigation.usage"]')).toHaveLength(1);
    expect(container.querySelectorAll("svg[data-icon]")).toHaveLength(1);
    expect(screen.queryByText("7%")).toBeNull();
    expect(link.getAttribute("title")).toContain("Fable 1% used, resets");
  });

  it("shows Fable alone when it's the only window it knows", () => {
    show({ windows: [{ ...scoped, model: "Fable" }] });
    expect(screen.getByRole("link").textContent).toBe("Fable1%");
  });

  it("shows only the windows sent, and 'Usage' when neither is there", () => {
    const { unmount } = show({ windows: [week] });
    expect(screen.queryByText("Session")).toBeNull();
    expect(screen.getByRole("link").getAttribute("aria-label")).toBe("Usage: week 2% used");
    unmount();
    show({ windows: [scoped] });
    expect(screen.getByRole("link").textContent).toBe("Usage");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/usage");
  });

  it("says what is going on for the other statuses, and failed never says No plan limits", () => {
    const { unmount } = show({ status: "reading" });
    expect(screen.getByText("Reading usage…")).toBeTruthy();
    unmount();
    const second = show({ status: "no-limits" });
    expect(screen.getByText("No plan limits")).toBeTruthy();
    second.unmount();
    show({ status: "failed", error: "timed out", nextReadAt: "2026-11-29T10:35:30Z", windows: [session] });
    expect(screen.getByText("Usage unavailable")).toBeTruthy();
    expect(screen.queryByText(/No plan limits/)).toBeNull();
    expect(screen.getByRole("link").getAttribute("title")).toContain("timed out");
  });
});

describe("UsageMeter countdowns", () => {
  const link = () => screen.getByRole("link");

  /** Fake the clock and its timeouts from `at`, off the whole second as a real first render almost always is. */
  function ticking(at: string) {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date(at));
  }
  const tree = () => (
    <MemoryRouter initialEntries={["/"]}>
      <UsageMeter />
    </MemoryRouter>
  );
  const advance = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  const sessionCountdown = () => screen.getByText("16%").nextElementSibling?.textContent;

  it("shows the time left after each percentage, in its own span, in two units", () => {
    show({ windows: [session, week] });
    const pct = screen.getByText("16%");
    expect(pct.nextElementSibling?.textContent).toBe("· 30m 00s");
    expect(screen.getByText("2%").nextElementSibling?.textContent).toBe("· 6d 15h");
  });

  it("counts down on its own and follows a new read", () => {
    ticking("2026-11-29T10:29:59.300Z");
    current = { ...base, windows: [session, week] };
    const { rerender } = render(tree());
    expect(link().textContent).toContain("· 30m 00s");
    // One second per act: each tick's render schedules the next timeout once act returns.
    for (let i = 0; i < 60; i++) advance(1_000);
    expect(link().textContent).toContain("· 29m 00s");
    current = { ...base, windows: [{ ...session, resetsAt: "2026-11-29T12:00:00Z" }, week] };
    rerender(tree());
    expect(link().textContent).toContain("· 1h 29m");
  });

  it("ticks by the second under an hour, without a reload, and follows a new read", () => {
    ticking("2026-11-29T10:30:00.300Z");
    current = { ...base, windows: [{ ...session, resetsAt: "2026-11-29T10:42:05.731Z" }, week] };
    const { rerender } = render(tree());
    expect(sessionCountdown()).toBe("· 12m 05s");
    advance(704);
    expect(sessionCountdown()).toBe("· 12m 05s");
    advance(1);
    expect(sessionCountdown()).toBe("· 12m 04s");
    advance(1_000);
    expect(sessionCountdown()).toBe("· 12m 03s");
    expect(screen.getByText("2%").nextElementSibling?.textContent).toBe("· 6d 15h");
    // A new read: the session now resets 4 hours and 30 seconds out.
    current = { ...base, windows: [{ ...session, resetsAt: "2026-11-29T14:30:32.005Z" }, week] };
    rerender(tree());
    expect(sessionCountdown()).toBe("· 4h 00m");
  });

  it("ticks by the second when only a window it doesn't show is under an hour", () => {
    // The session's minute changes 5 s in: 3h 00m until 10:30:05, then 2h 59m.
    const far = { ...session, resetsAt: "2026-11-29T13:30:05Z" };
    const run = (windows: UsageWindow[]) => {
      ticking("2026-11-29T10:30:00.300Z");
      current = { ...base, windows };
      const view = render(tree());
      expect(sessionCountdown()).toBe("· 3h 00m");
      for (let i = 0; i < 5; i++) advance(1_000);
      const shown = sessionCountdown();
      view.unmount();
      return shown;
    };
    // A Fable week 30 minutes out, not shown in the meter, still makes its clock tick by the second.
    expect(run([far, week, { ...scoped, resetsAt: "2026-11-29T11:00:00Z" }])).toBe("· 2h 59m");
    // Without it the meter waits for its 30 s tick.
    expect(run([far, week, scoped])).toBe("· 3h 00m");
    expect(screen.queryByText("1%")).toBeNull();
  });

  it("keeps its clock ticking by the second in failed, from the last windows, as the Usage page's does", () => {
    ticking("2026-11-29T10:30:00.300Z");
    current = {
      ...base,
      status: "failed",
      error: "timed out",
      nextReadAt: "2026-11-29T10:30:45Z",
      windows: [{ ...session, resetsAt: "2026-11-29T10:42:05Z" }, week],
    };
    render(tree());
    // No reset countdown shows, but the tooltip's retry text moves with the same clock.
    expect(link().textContent).not.toContain("·");
    expect(link().getAttribute("title")).toBe("Usage unavailable: timed out. Tries again in 44s.");
    expect(link().getAttribute("aria-label")).toBe("Usage unavailable");
    advance(1_000);
    expect(link().getAttribute("title")).toBe("Usage unavailable: timed out. Tries again in 43s.");
    expect(link().textContent).not.toContain("·");
    expect(link().getAttribute("aria-label")).toBe("Usage unavailable");
  });

  it("ends the failed tooltip at the error with no next read, and says Trying again… once it has passed", () => {
    ticking("2026-11-29T10:30:00.300Z");
    const failed = { ...base, status: "failed" as const, error: "timed out", windows: [session, week] };
    const { unmount } = show({ ...failed, nextReadAt: null });
    expect(link().getAttribute("title")).toBe("Usage unavailable: timed out.");
    unmount();
    show({ ...failed, nextReadAt: "2026-11-29T10:29:00Z" });
    expect(link().getAttribute("title")).toBe("Usage unavailable: timed out. Trying again…");
    expect(link().getAttribute("title")).not.toContain("The hive");
    expect(link().getAttribute("aria-label")).toBe("Usage unavailable");
  });

  it("counts a reset 20 seconds out down to 1s, one second at a time, then says now", () => {
    ticking("2026-11-29T10:30:00.300Z");
    current = { ...base, windows: [{ ...session, resetsAt: "2026-11-29T10:30:20.731Z" }, week] };
    render(tree());
    const seen = [sessionCountdown()];
    for (let i = 0; i < 20; i++) {
      advance(1_000);
      seen.push(sessionCountdown());
    }
    expect(seen).toEqual([...Array.from({ length: 20 }, (_, i) => `· ${20 - i}s`), "· now"]);
  });

  it("makes nothing up for a missing or unreadable reset, and says now for a passed one", () => {
    const { unmount } = show({ windows: [{ ...session, resetsAt: null }, { ...week, resetsAt: "garbage" }] });
    expect(screen.getByText("16%")).toBeTruthy();
    expect(screen.getByText("2%")).toBeTruthy();
    expect(link().textContent).not.toContain("·");
    unmount();
    show({ windows: [{ ...session, resetsAt: "2026-11-29T10:00:00Z" }, week] });
    expect(screen.getByText("16%").nextElementSibling?.textContent).toBe("· now");
  });

  it("shows no countdown for failed, reading or no-limits", () => {
    const failed = show({ status: "failed", error: "timed out", windows: [session, week] });
    expect(link().textContent).not.toContain("·");
    failed.unmount();
    const reading = show({ status: "reading" });
    expect(link().textContent).not.toContain("·");
    reading.unmount();
    show({ status: "no-limits" });
    expect(link().textContent).not.toContain("·");
  });

  it("hides the countdowns below 94rem", () => {
    expect(css).toMatch(/@media \(max-width: 94rem\)\s*\{\s*\.reset\s*\{[^}]*display:\s*none/);
  });
});

describe("UsageMeter while the limit holds", () => {
  const hit = (over: Partial<NonNullable<UsageInfo["limit"]>> = {}): Partial<UsageInfo> => ({
    windows: [session, week],
    limit: { name: "5-hour limit", resetsAt: "2026-11-29T14:50:00Z", waiting: 3, ...over },
  });
  const resets = () => resetWords("2026-11-29T14:50:00Z");

  afterEach(() => vi.restoreAllMocks());

  it("becomes one line to the Usage page, with the bars gone", () => {
    show(hit());
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/usage");
    expect(link.textContent).toBe(`5-hour limit hit · 3 cards wait · resets ${resets()}`);
    expect(screen.queryByText("Session")).toBeNull();
    expect(link.getAttribute("title")).toContain("carry on by themselves");
    expect(link.getAttribute("title")).toContain("every minute");
    expect(screen.getByRole("button", { name: "Retry all" }).getAttribute("title")).toContain("Start every waiting card's turn now");
  });

  it("is drawn in the critical tint with the hourglass, the figures in mono and a compact Retry all", () => {
    show(hit());
    const link = screen.getByRole("link");
    expect(link.querySelector('svg[data-icon="badges.limit-wait"]')).not.toBeNull();
    expect(link.querySelector('[class*="limitTime"]')).toHaveTextContent(resets());
    expect(screen.getByRole("button", { name: "Retry all" })).toHaveAttribute("data-compact");
    const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split("}")[0] ?? "";
    expect(rule(".limitMeter")).toMatch(/background:\s*var\(--color-stopped-bg\)/);
    expect(rule(".limitMeter")).toMatch(/border:[^;]*var\(--color-stopped-border\)/);
    expect(rule(".limitMeter")).toMatch(/color:\s*var\(--color-stopped-text\)/);
    expect(rule(".limitTime")).toMatch(/font-family:\s*var\(--font-mono\)/);
    expect(rule(".limitTime")).toMatch(/tabular-nums/);
  });

  it("keeps Fable's week and the bars when no limit holds, with no hourglass", () => {
    const fable: UsageWindow = { ...scoped, model: "Fable", percent: 2 };
    const { container } = show({ windows: [session, week, fable], limit: null });
    expect(screen.getByText("Fable")).toBeTruthy();
    expect(container.querySelector('svg[data-icon="badges.limit-wait"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry all" })).toBeNull();
  });

  it("capitalises the name, says 1 card waits, and leaves out a zero count and an unknown reset", () => {
    const { unmount } = show(hit({ name: "weekly limit", waiting: 1 }));
    expect(screen.getByRole("link").textContent).toMatch(/^Weekly limit hit · 1 card waits · resets /);
    unmount();
    show(hit({ waiting: 0, resetsAt: null }));
    expect(screen.getByRole("link").textContent).toBe("5-hour limit hit");
  });

  it("brings the bars back when the limit is gone", () => {
    const { unmount } = show(hit());
    unmount();
    show({ windows: [session, week], limit: null });
    expect(screen.getByText("Session")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry all" })).toBeNull();
  });

  it("calls retry-all once for a double click, and greys the button while it runs", async () => {
    let finish: () => void = () => {};
    const retryAll = vi.spyOn(api, "retryAll").mockImplementation(
      () => new Promise<UsageInfo>((resolve) => { finish = () => resolve({ ...base }); }),
    );
    show(hit());
    const button = screen.getByRole("button", { name: "Retry all" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(retryAll).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(button).toBeDisabled());
    await act(async () => finish());
    await waitFor(() => expect(button).toBeEnabled());
  });
});

describe("UsageBar", () => {
  const width = (percent: number) => {
    const { container, unmount } = render(<UsageBar percent={percent} severity="normal" />);
    const rects = container.querySelectorAll("rect");
    const w = rects[1]!.getAttribute("width");
    unmount();
    return w;
  };
  it("draws the fill at the percent, clamped to 0–100", () => {
    expect(width(16)).toBe("16");
    expect(width(-5)).toBe("0");
    expect(width(140)).toBe("100");
  });
});

describe("UsageMeter's gauge icon", () => {
  it("draws navigation.usage first in the meter form, inside the link", () => {
    show({ windows: [session, week] });
    expect(screen.getByRole("link").firstElementChild?.getAttribute("data-icon")).toBe("navigation.usage");
  });

  it.each([
    ["reading", { status: "reading" }],
    ["no-limits", { status: "no-limits" }],
    ["failed", { status: "failed", error: "x" }],
    ["no windows", { windows: [scoped] }],
  ] as const)("draws navigation.usage first in the Note form (%s)", (_name, over) => {
    show(over as Partial<UsageInfo>);
    expect(screen.getByRole("link").firstElementChild?.getAttribute("data-icon")).toBe("navigation.usage");
  });
});

// The three layouts and the signed-in account (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, The phone).
describe("UsageMeter's layouts", () => {
  function showLayout(over: Partial<UsageInfo>, layout: "line" | "rows" | "stacked", onOpenMenu?: () => void) {
    current = { ...base, ...over };
    return render(
      <MemoryRouter initialEntries={["/"]}>
        <UsageMeter layout={layout} onOpenMenu={onOpenMenu} />
      </MemoryRouter>,
    );
  }
  const hit = (over: Partial<NonNullable<UsageInfo["limit"]>> = {}): Partial<UsageInfo> => ({
    windows: [session, week],
    limit: { name: "5-hour limit", resetsAt: "2026-11-29T14:50:00Z", waiting: 3, ...over },
  });

  it("marks each layout with data-layout", () => {
    for (const layout of ["line", "rows", "stacked"] as const) {
      const { unmount } = showLayout({ windows: [session, week] }, layout);
      expect(screen.getByRole("link").getAttribute("data-layout")).toBe(layout);
      unmount();
    }
  });

  // The approved mockup (phone-home.html) writes the words, not Martin's letters.
  it("stacked: the link to /usage holds session over week as its word, a bar and a percentage, with no countdown and no gauge", () => {
    const { container } = showLayout({ windows: [session, week, { ...scoped, model: "Fable" }] }, "stacked");
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/usage");
    const windows = [...link.querySelectorAll('[class*="window"]')];
    expect(windows).toHaveLength(2);
    expect(windows[0]!.textContent).toBe("Session16%");
    expect(windows[1]!.textContent).toBe("Week2%");
    expect(container.querySelector('svg[data-icon="navigation.usage"]')).toBeNull();
    expect(link.querySelectorAll("svg")).toHaveLength(2);
  });

  it("stacked: every window has its three cells, with a reset or without, so the next line stays in its columns", () => {
    showLayout({ windows: [{ ...session, resetsAt: null }, week] }, "stacked");
    for (const window of screen.getByRole("link").querySelectorAll('[class*="window"]')) {
      expect(window.children).toHaveLength(3);
      expect(window.lastElementChild!.textContent).toMatch(/^\d+%$/);
    }
  });

  it("stacked: reading, unavailable and no-limits are one short note each, still a link to Usage", () => {
    for (const [status, text] of [
      ["reading", "Reading usage…"],
      ["failed", "Usage unavailable"],
      ["no-limits", "No plan limits"],
    ] as const) {
      const { unmount } = showLayout({ status, error: "timed out" }, "stacked");
      const link = screen.getByRole("link", { name: text });
      expect(link.getAttribute("href")).toBe("/usage");
      expect(link.getAttribute("data-layout")).toBe("stacked");
      unmount();
    }
  });

  it("stacked while the limit holds: a red note button, not a link, named with the full line, that opens ☰", () => {
    const open = vi.fn();
    showLayout(hit(), "stacked", open);
    expect(screen.queryByRole("link")).toBeNull();
    const note = screen.getByRole("button", { name: `5-hour limit hit · 3 cards wait · resets ${resetWords("2026-11-29T14:50:00Z")}` });
    expect(note.textContent).toMatch(/^5-hour limit hitresets /);
    expect(note.textContent).toMatch(/resets \d\d:\d\d$/);
    // The time is a mono figure, as the mockup's <time> is.
    expect(note.querySelector("time")).toHaveTextContent(/^\d\d:\d\d$/);
    expect(note.querySelector("time")!.className).toMatch(/limitTime/);
    expect(screen.queryByRole("button", { name: "Retry all" })).toBeNull();
    fireEvent.click(note);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("stacked note: the reset is a weekday and clock for another day", () => {
    showLayout(hit({ name: "weekly limit", resetsAt: "2026-12-05T02:00:00Z" }), "stacked");
    expect(screen.getByRole("button").textContent).toMatch(/^Weekly limit hitresets (Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d\d:\d\d$/);
  });

  it("rows keeps the desktop's limit line with Retry all", () => {
    showLayout(hit(), "rows");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/usage");
    expect(screen.getByRole("button", { name: "Retry all" })).toBeTruthy();
  });

  it("starts every layout's tooltip with 'Signed in to <name> (<plan>)', and leaves the plan out when it has none", () => {
    for (const layout of ["line", "rows", "stacked"] as const) {
      const { unmount } = showLayout({ windows: [session, week], account: { id: "a1", name: "Ana", plan: "Max" } }, layout);
      expect(screen.getByRole("link").getAttribute("title")!.startsWith("Signed in to Ana (Max)\n")).toBe(true);
      unmount();
    }
    showLayout({ windows: [session, week], account: { id: "a1", name: "Ana", plan: null } }, "line");
    expect(screen.getByRole("link").getAttribute("title")!.startsWith("Signed in to Ana\n")).toBe(true);
  });

  it("puts the account in the limit's tooltip and the red note's, and in the notes'", () => {
    const account = { id: "a1", name: "Ana", plan: "Max" };
    const a = showLayout({ ...hit(), account }, "line");
    expect(screen.getByRole("link").getAttribute("title")!.startsWith("Signed in to Ana (Max)\n")).toBe(true);
    a.unmount();
    const b = showLayout({ ...hit(), account }, "stacked");
    expect(screen.getByRole("button").getAttribute("title")!.startsWith("Signed in to Ana (Max)\n")).toBe(true);
    b.unmount();
    showLayout({ status: "reading", account }, "stacked");
    expect(screen.getByRole("link").getAttribute("title")!.startsWith("Signed in to Ana (Max)\n")).toBe(true);
  });

  it("says no signed-in line without an account", () => {
    showLayout({ windows: [session, week] }, "line");
    expect(screen.getByRole("link").getAttribute("title")).not.toContain("Signed in to");
  });

  it("styles stacked as one three-column grid between the two bar tokens, windows as display: contents", () => {
    const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split("}")[0] ?? "";
    expect(rule('.meter[data-layout="stacked"]:not([data-note])')).toMatch(
      /grid-template-columns:\s*auto minmax\(var\(--usage-phone-bar-min\), var\(--usage-phone-bar-max\)\) auto;/,
    );
    expect(rule('.meter[data-layout="stacked"] .window')).toMatch(/display:\s*contents/);
    // The last block of that selector is the red note's own; the first is the group it shares with the grid.
    const note = css.slice(css.lastIndexOf('.limitNote[data-layout="stacked"] {')).split("}")[0] ?? "";
    expect(note).toMatch(/color:\s*var\(--color-usage-critical-text\)/);
    expect(note).toMatch(/border:[^;]*var\(--color-stopped-border\)/);
  });
});

describe("UsageMeter after a failed read that kept its windows", () => {
  const readAt = "2026-11-29T10:18:00Z";
  const failedInfo = (over: Partial<UsageInfo> = {}): Partial<UsageInfo> => ({
    status: "failed",
    error: "timed out",
    windowsLive: true,
    windows: [session, week],
    readAt,
    nextReadAt: "2026-11-29T10:34:59Z",
    ...over,
  });
  function showIn(over: Partial<UsageInfo>, layout: "line" | "rows" | "stacked") {
    current = { ...base, ...over };
    return render(
      <MemoryRouter initialEntries={["/"]}>
        <UsageMeter layout={layout} />
      </MemoryRouter>,
    );
  }

  it.each(["line", "rows", "stacked"] as const)("draws the greyed meter in %s", (layout) => {
    const { container } = showIn(failedInfo({ account: { id: "a", name: "Ana", plan: "Max" } }), layout);
    const link = screen.getByRole("link");
    expect(link.hasAttribute("data-stale")).toBe(true);
    expect(link.hasAttribute("data-note")).toBe(false);
    expect(screen.getByText("16%")).toBeTruthy();
    expect(container.querySelectorAll("svg[data-stale]").length).toBe(2);
    expect(link.getAttribute("aria-label")).toBe(
      "Usage from 12 min ago: session 16% used, week 2% used. The last read failed.",
    );
    expect(link.getAttribute("title")!.split("\n")).toEqual([
      "Signed in to Ana (Max)",
      "Usage unavailable: timed out.",
      expect.stringMatching(/^Session 16% used, resets /),
      expect.stringMatching(/^Week 2% used, resets /),
      `Last read at ${clockTime(readAt)}, 12 min ago.`,
      "Tries again in 4m 59s.",
    ]);
  });

  it.each(["line", "rows", "stacked"] as const)("keeps the Usage unavailable note in %s without windowsLive or windows", (layout) => {
    const a = showIn(failedInfo({ windowsLive: false }), layout);
    expect(screen.getByText("Usage unavailable")).toBeTruthy();
    expect(screen.getByRole("link").hasAttribute("data-stale")).toBe(false);
    a.unmount();
    const b = showIn(failedInfo({ windowsLive: undefined }), layout);
    expect(screen.getByText("Usage unavailable")).toBeTruthy();
    b.unmount();
    showIn(failedInfo({ windows: [] }), layout);
    expect(screen.getByText("Usage unavailable")).toBeTruthy();
  });

  it("shows a window reset since the read as an empty bar and no figure", () => {
    const reset = { ...session, resetsAt: "2026-11-29T10:25:00Z" };
    const { container } = showIn(failedInfo({ windows: [reset, week] }), "line");
    expect(screen.queryByText("16%")).toBeNull();
    expect(screen.getByText("2%")).toBeTruthy();
    expect(container.querySelector('[data-name="Session"] svg rect:last-of-type')?.getAttribute("width")).toBe("0");
    expect(screen.getByRole("link").getAttribute("title")).toContain(
      `Session reset at ${resetWords(reset.resetsAt, new Date("2026-11-29T10:30:00Z"))}, after this read`,
    );
  });

  it("greys a stale window while the read is ok", () => {
    const { container } = showIn({ windows: [{ ...session, stale: true }, week], readAt }, "line");
    expect(screen.getByRole("link").hasAttribute("data-stale")).toBe(false);
    expect(container.querySelector('[data-name="Session"]')?.hasAttribute("data-stale")).toBe(true);
    expect(container.querySelector('[data-name="Week"]')?.hasAttribute("data-stale")).toBe(false);
    expect(container.querySelectorAll("svg[data-stale]").length).toBe(1);
  });

  it("styles the grey with a role token, over a severity's colour", () => {
    expect(css).toMatch(/\.meter\[data-stale\] \.window \.percent \{\s*color: var\(--color-text-muted\)/);
  });
});
