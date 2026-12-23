import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent, UsageHistory, UsageInfo } from "@hive/shared";

const listeners = new Set<(event: HiveEvent) => void>();
vi.mock("../api/events", () => ({
  useHiveEvents: (handler: (event: HiveEvent) => void) => {
    listeners.add(handler);
  },
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { UsageProvider } from "../components/usage";
import { Usage } from "./Usage";

const windows: UsageInfo["windows"] = [
  { kind: "session", label: "Current session", percent: 41, resetsAt: "2026-11-29T09:59:59.731Z", severity: "normal" },
  { kind: "weekly_all", label: "Current week (all models)", percent: 5, resetsAt: "2026-12-06T01:59:59.731Z", severity: "normal" },
  { kind: "weekly_scoped", label: "Current week (Fable)", percent: 2, resetsAt: "2026-12-06T01:59:59.731Z", severity: "normal" },
];

const tips: UsageInfo["tips"] = {
  kind: "parsed",
  note: "Approximate · sessions on this machine only · shares overlap",
  periods: [
    {
      name: "Last 24h",
      requests: 5496,
      sessions: 148,
      tips: [
        { share: 59, title: "Start fresh when you switch tasks", detail: "run /clear" },
        { share: 23, title: "Check which model subagents use", detail: null },
      ],
      tops: [
        { name: "skills", items: [{ name: "/code-review", share: 3 }] },
        { name: "MCP servers", items: [{ name: "playwright", share: 8 }] },
      ],
    },
    {
      name: "Last 7d",
      requests: 22300,
      sessions: 316,
      tips: [{ share: 75, title: "Run fewer sessions at once", detail: "up to 20 at once" }],
      tops: [],
    },
  ],
};

const base: UsageInfo = {
  status: "ok",
  windows,
  tips,
  readAt: "2026-11-29T09:00:00Z",
  error: null,
  nextReadAt: null,
  limit: null,
};

beforeEach(() => {
  listeners.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-29T09:41:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function show(info: UsageInfo) {
  vi.spyOn(api, "usage").mockResolvedValue(info);
  const result = render(
    <MemoryRouter initialEntries={["/usage"]}>
      <UsageProvider>
        <Usage />
      </UsageProvider>
    </MemoryRouter>,
  );
  await act(async () => {});
  return result;
}

describe("Usage page", () => {
  it("lists every window in server order with its percent, bar and reset text", async () => {
    await show(base);
    expect(screen.getByText(/Read from Claude Code’s \/usage and this PC’s transcripts, updated 41 min ago/)).toBeTruthy();
    const limits = screen.getByRole("region", { name: "Plan limits" });
    const names = [...limits.querySelectorAll("span")]
      .map((s) => s.textContent)
      .filter((t) => t?.startsWith("Current"));
    expect(names).toEqual(["Current session", "Current week (all models)", "Current week (Fable)"]);
    expect(within(limits).getByText("41%").parentElement).toHaveTextContent("41% used");
    expect(within(limits).getByText("2%").parentElement).toHaveTextContent("2% used");
    const bar = within(limits).getByRole("meter", { name: "Current week (Fable)" });
    expect(bar.getAttribute("aria-valuenow")).toBe("2");
    expect(bar.querySelectorAll("rect")[1]!.getAttribute("width")).toBe("2");
    expect(limits.textContent).toContain("Resets ");
    expect(limits.querySelector("[data-stale]")).toBeNull();
  });

  it("shows both periods at once, with tips and top-list chips", async () => {
    await show(base);
    expect(screen.getByText("Approximate · sessions on this machine only · shares overlap")).toBeTruthy();
    const day = screen.getByRole("region", { name: "Last 24h" });
    expect(within(day).getByText("5,496 requests · 148 sessions")).toBeTruthy();
    expect(within(day).getByText("59%")).toBeTruthy();
    expect(within(day).getByText("Start fresh when you switch tasks")).toBeTruthy();
    expect(within(day).getByText("run /clear")).toBeTruthy();
    expect(within(day).getByText("Top skills")).toBeTruthy();
    expect(within(day).getByText("Top MCP servers")).toBeTruthy();
    expect(within(day).getByText("playwright 8%")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Last 7d" })).toBeTruthy();
    expect(screen.queryByTestId("tips-skeleton")).toBeNull();
  });

  it("shows a raw result in a monospace block, and says when Claude Code listed nothing", async () => {
    const { unmount } = await show({ ...base, tips: { kind: "raw", text: "Top skills: ???\n  odd line" } });
    const pre = document.querySelector("pre")!;
    expect(pre.textContent).toBe("Top skills: ???\n  odd line");
    unmount();
    await show({ ...base, tips: { kind: "parsed", note: null, periods: [] } });
    expect(screen.getByText("Claude Code listed nothing.")).toBeTruthy();
  });

  it("shows the spinner and skeletons while reading", async () => {
    await show({ ...base, status: "reading", windows: [], tips: null, readAt: null });
    expect(screen.getByText("Reading usage from Claude Code…")).toBeTruthy();
    expect(screen.getByText(/Gathering tips/)).toBeTruthy();
    expect(screen.getByTestId("tips-skeleton")).toBeTruthy();
  });

  it("says so when there are no plan limits", async () => {
    await show({ ...base, status: "no-limits", windows: [] });
    expect(screen.getByText("No plan limits could be shown.")).toBeTruthy();
  });

  it("greys a stale window's row while the read is ok", async () => {
    await show({ ...base, windows: windows.map((w, i) => (i === 1 ? { ...w, stale: true } : w)) });
    const limits = screen.getByRole("region", { name: "Plan limits" });
    const rowOf = (name: string) => within(limits).getByRole("meter", { name }).closest("[data-severity]")!;
    expect(rowOf("Current session").hasAttribute("data-stale")).toBe(false);
    expect(rowOf("Current week (all models)").hasAttribute("data-stale")).toBe(true);
    expect(rowOf("Current week (Fable)").hasAttribute("data-stale")).toBe(false);
    expect(within(limits).getByRole("meter", { name: "Current week (all models)" }).hasAttribute("data-stale")).toBe(true);
  });

  it("on failed shows the alert, and the last windows and tips greyed", async () => {
    const { container } = await show({
      ...base,
      status: "failed",
      error: "claude -p /usage didn't answer within 30 s.",
      nextReadAt: "2026-11-29T09:46:00Z",
    });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("claude -p /usage didn't answer within 30 s.");
    expect(alert.parentElement?.textContent).toBe("claude -p /usage didn't answer within 30 s. Tries again in 5m 00s.");
    expect(screen.getByText(/Last read at \d\d:\d\d, 41 min ago\. These may be out of date\./)).toBeTruthy();
    expect(container.querySelectorAll("[data-stale]").length).toBeGreaterThanOrEqual(5);
    expect(screen.getByText("Start fresh when you switch tasks")).toBeTruthy();
  });

  it("greys the stale numbers by colour, in muted ink that keeps AA, never by opacity", () => {
    // docs/specs/2026-12-01-restyle-hive-fully-in-the-cockpit-s-inst.md: no text below 4.5:1 but disabled controls.
    // An opacity of 0.55 took the stale text to 2.6:1 in Dark; muted ink holds 4.5:1 on every surface.
    const css = import.meta
      .glob<string>("./Usage.module.css", { query: "?raw", import: "default", eager: true })["./Usage.module.css"]!
      .replace(/\r\n/g, "\n")
      .replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (selector: string) => {
      const start = css.indexOf(`${selector} {`);
      return start === -1 ? "" : css.slice(start, css.indexOf("}", start));
    };
    expect(css).not.toMatch(/\[data-stale\][^{]*\{[^}]*opacity/);
    const stale = rule(".limits[data-stale],\n.limits[data-stale] *,\n.tipsBody[data-stale],\n.tipsBody[data-stale] *");
    expect(stale).toContain("color: var(--color-text-muted)");
    // The warning and critical figures grey too, since their own rule has one class fewer than this one.
    expect(rule(".limits[data-stale] .limit .limitPercent")).toContain("color: var(--color-text-muted)");
    expect(css.indexOf(".limits[data-stale] .limit .limitPercent")).toBeGreaterThan(
      css.indexOf('.limit[data-severity="critical"] .limitPercent'),
    );
  });

  it("keeps the retry text out of every live region", async () => {
    const { container } = await show({
      ...base, status: "failed", error: "timed out", nextReadAt: "2026-11-29T09:46:00Z",
    });
    const retry = screen.getByText("Tries again in 5m 00s.");
    expect(retry.closest("[role=alert], [aria-live]")).toBeNull();
    expect(container.querySelectorAll("[aria-live]").length).toBe(0);
  });

  it("draws the retry countdown in mono tabular figures, as the reset countdowns are in tabular figures", async () => {
    await show({ ...base, status: "failed", error: "timed out", nextReadAt: "2026-11-29T09:46:00Z" });
    const retry = screen.getByText("Tries again in 5m 00s.");
    expect(retry.className).toMatch(/retry/);
    const css = import.meta
      .glob<string>("./Usage.module.css", { query: "?raw", import: "default", eager: true })["./Usage.module.css"]!;
    const rule = /\.retry\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("font-family: var(--font-mono)");
    expect(rule).toContain("font-variant-numeric: tabular-nums");
  });

  it("shows the error sentence alone for a failed read with no next read", async () => {
    await show({ ...base, status: "failed", error: "timed out", nextReadAt: null });
    expect(screen.getByRole("alert").parentElement?.textContent).toBe("timed out.");
  });

  it("on failed with no windows shows just the alert, with no spinner and never No plan limits", async () => {
    await show({
      ...base, status: "failed", windows: [], tips: null, readAt: null,
      error: "Claude Code didn't answer within 30 s", nextReadAt: "2026-11-29T09:41:30Z",
    });
    expect(screen.getByRole("alert").textContent).toBe("Claude Code didn't answer within 30 s.");
    expect(screen.getByRole("alert").parentElement?.textContent).toBe(
      "Claude Code didn't answer within 30 s. Tries again in 30s.",
    );
    expect(screen.queryByText(/out of date/)).toBeNull();
    expect(screen.queryByText(/No plan limits/)).toBeNull();
    expect(screen.queryByText(/Gathering tips/)).toBeNull();
    expect(screen.queryByTestId("tips-skeleton")).toBeNull();
    expect(screen.getByText("No usage has been read since the hive started.")).toBeTruthy();
    expect(screen.getByText("No tips have been read since the hive started.")).toBeTruthy();
  });

  it("re-renders on a usage.updated event", async () => {
    await show(base);
    act(() => {
      listeners.forEach((l) =>
        l({ type: "usage.updated", usage: { ...base, windows: [{ ...windows[0]!, percent: 77 }] } }),
      );
    });
    // The figure is in a span of its own, then " used"; the header's meter shows "77%" too.
    const figure = screen.getAllByText("77%").find((el) => el.parentElement?.textContent === "77% used");
    expect(figure).toBeTruthy();
    expect(screen.queryByText("41%")).toBeNull();
  });
});

describe("Usage page and header countdowns", () => {
  // Local Date values, so the tests pass in any timezone. Sunday 29 Nov 2026, off the whole second.
  const local = (d: number, h: number, mi: number, s = 0, ms = 0) => new Date(2026, 10, d, h, mi, s, ms);
  const start = local(29, 13, 30, 0, 300);
  // The weekly reset, Tuesday 1 Dec at 13:00: 47½ hours after start.
  const tuesday = new Date(2026, 11, 1, 13, 0);

  function ticking() {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(start);
  }
  const at = (date: Date) => date.toISOString();
  const withResets = (session: Date, week: Date): UsageInfo => ({
    ...base,
    windows: [
      { ...windows[0]!, resetsAt: at(session) },
      { ...windows[1]!, resetsAt: at(week) },
      { ...windows[2]!, resetsAt: at(week) },
    ],
  });
  /** The header meter's countdowns, session then week, without their "· ". */
  const header = () =>
    [...screen.getByRole("link", { name: /^Usage:/ }).querySelectorAll("span")]
      .map((s) => s.textContent ?? "")
      .filter((t) => t.startsWith("· "))
      .map((t) => t.slice(2));
  /** The page's reset lines, in window order. */
  const lines = () =>
    within(screen.getByRole("region", { name: "Plan limits" }))
      .getAllByText(/^Reset/)
      .map((p) => p.textContent ?? "");
  const after = (line: string) => line.split(" · in ")[1];
  const MIN_MS = 60_000;
  const advance = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });

  it("shows the week 47½ hours out as 1d 23h in both, and the page ends with the header's countdown", async () => {
    ticking();
    await show(withResets(local(29, 15, 0), tuesday));
    expect(lines()[1]).toBe("Resets Tue 1 Dec at 13:00 · in 1d 23h");
    expect(header()).toEqual(["1h 29m", "1d 23h"]);
    expect(lines().map(after)).toEqual(["1h 29m", "1d 23h", "1d 23h"]);
  });

  it("ticks every second together under an hour, never skipping or repeating one", async () => {
    ticking();
    await show(withResets(local(29, 13, 42, 5, 731), tuesday));
    const seen: string[] = [];
    for (let i = 0; i <= 70; i++) {
      if (i > 0) advance(1_000);
      const [inHeader] = header();
      const onPage = after(lines()[0]!);
      expect(onPage, `second ${i}`).toBe(inHeader);
      seen.push(inHeader!);
    }
    expect(seen[0]).toBe("12m 05s");
    expect(seen[70]).toBe("10m 55s");
    const seconds = seen.map((t) => {
      const [, m, s] = /^(\d+)m (\d\d)s$/.exec(t)!;
      return Number(m) * 60 + Number(s);
    });
    seconds.slice(1).forEach((n, i) => expect(n, `${seen[i]} then ${seen[i + 1]}`).toBe(seconds[i]! - 1));
  });

  it("keeps the header with the page when only the Fable week is under an hour", async () => {
    ticking();
    // The session's minute changes 5 s in; only the Fable week, which the header doesn't show, is under an hour.
    await show({
      ...base,
      windows: [
        { ...windows[0]!, resetsAt: at(local(29, 16, 30, 5)) },
        { ...windows[1]!, resetsAt: at(tuesday) },
        { ...windows[2]!, resetsAt: at(local(29, 14, 0)) },
      ],
    });
    const seen: string[] = [];
    for (let i = 0; i <= 40; i++) {
      if (i > 0) advance(1_000);
      const [session, week] = header();
      const [onPageSession, onPageWeek, onPageFable] = lines().map(after);
      expect(onPageSession, `second ${i}`).toBe(session);
      expect(onPageWeek, `second ${i}`).toBe(week);
      expect(onPageFable).toMatch(/^\d+m \d\ds$/);
      seen.push(session!);
    }
    expect(seen.slice(0, 5).every((t) => t === "3h 00m")).toBe(true);
    expect(seen.slice(5).every((t) => t === "2h 59m")).toBe(true);
  });

  it("stays in step with the header after a read fails while live and a later read succeeds", async () => {
    ticking();
    const live = withResets(local(29, 13, 30, 10), tuesday); // the session resets 9.7 s in
    await show(live);
    const send = (usage: UsageInfo) =>
      act(() => {
        listeners.forEach((l) => l({ type: "usage.updated", usage }));
      });
    for (let i = 0; i < 3; i++) advance(1_000);
    // A read fails at an odd moment and keeps the last windows: both clocks keep ticking by the second. Once the
    // session passes, the retry time (13:35) keeps both on second ticks until it passes too.
    send({ ...live, status: "failed", error: "timed out", nextReadAt: at(local(29, 13, 35)) });
    for (let i = 0; i < 12; i++) advance(1_000); // the session passes at 13:30:10, both drop to 30 s ticks
    // A good read with nothing under an hour: the session's minute changes at 13:30:36.
    send(withResets(local(29, 18, 31, 36), tuesday));
    const seen: string[] = [];
    for (let i = 0; i < 60; i++) {
      advance(1_000);
      const [inHeader] = header();
      expect(after(lines()[0]!), `second ${i}`).toBe(inHeader);
      seen.push(inHeader!);
    }
    expect(new Set(seen)).toEqual(new Set(["5h 01m", "5h 00m"]));
  });

  it("counts a reset 20 seconds out down to 1s in both, then now and Resetting now", async () => {
    ticking();
    await show(withResets(local(29, 13, 30, 20, 731), tuesday));
    for (let left = 20; left >= 1; left--) {
      expect(header()[0]).toBe(`${left}s`);
      expect(lines()[0]).toBe(`Resets today at 13:30 · in ${left}s`);
      advance(1_000);
    }
    expect(header()[0]).toBe("now");
    expect(lines()[0]).toBe("Resetting now");
  });

  describe("while a read has failed", () => {
    const send = (usage: UsageInfo) =>
      act(() => {
        listeners.forEach((l) => l({ type: "usage.updated", usage }));
      });
    const pageRetry = () => screen.getByRole("alert").parentElement!.textContent!.replace(/^.*?\. /, "");
    const meterTitle = () => screen.getByRole("link", { name: "Usage unavailable" }).getAttribute("title")!;
    const far = withResets(local(29, 20, 0), tuesday);
    const failed = (usage: UsageInfo, nextReadAt: Date): UsageInfo => ({
      ...usage,
      status: "failed",
      error: "timed out",
      nextReadAt: at(nextReadAt),
    });

    it("counts down every second from a fresh now, with the meter's tooltip saying the same", async () => {
      ticking();
      await show(far);
      advance(30_000);
      advance(10_000); // 10 s after the last 30 s tick: the clock's now is up to 30 s old
      const nextRead = new Date(Date.now() + 30_000);
      send(failed(far, nextRead));
      expect(pageRetry()).toBe("Tries again in 29s.");
      expect(meterTitle()).toBe("Usage unavailable: timed out. Tries again in 29s.");
      for (let left = 28; left >= 1; left--) {
        advance(1_000);
        expect(pageRetry(), `${left}`).toBe(`Tries again in ${left}s.`);
        expect(meterTitle().endsWith(pageRetry()), `${left}`).toBe(true);
      }
    });

    it("changes the reset line's seconds and the retry's seconds in the same advance", async () => {
      ticking();
      const session = withResets(local(29, 13, 42, 0, 731), tuesday);
      await show(session);
      send(failed(session, new Date(Date.now() + 5 * MIN_MS)));
      const secondsOf = (text: string) => {
        const [, m, sec] = /(?:(\d+)m )?(\d+)s/.exec(text)!;
        return Number(m ?? 0) * 60 + Number(sec);
      };
      let lastReset = secondsOf(after(lines()[0]!)!);
      let lastRetry = secondsOf(pageRetry());
      for (let i = 0; i < 20; i++) {
        advance(1_000);
        const reset = secondsOf(after(lines()[0]!)!);
        const retry = secondsOf(pageRetry());
        expect(lastReset - reset, `reset ${i}`).toBe(1);
        expect(lastRetry - retry, `retry ${i}`).toBe(1);
        lastReset = reset;
        lastRetry = retry;
      }
    });

    it("says Trying again… at zero and stays so, starts a new countdown at once, and a good read removes the line", async () => {
      ticking();
      await show(far);
      send(failed(far, new Date(Date.now() + 3_000)));
      for (let i = 0; i < 3; i++) advance(1_000);
      expect(pageRetry()).toBe("Trying again…");
      expect(meterTitle()).toBe("Usage unavailable: timed out. Trying again…");
      advance(40_000);
      expect(pageRetry()).toBe("Trying again…");
      // Another failed read: the new countdown is worked out from now, not from the clock's old tick.
      advance(10_000);
      send(failed(far, new Date(Date.now() + 5 * MIN_MS)));
      expect(pageRetry()).toBe("Tries again in 4m 59s.");
      advance(1_000);
      expect(pageRetry()).toBe("Tries again in 4m 58s.");
      send(far);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByText(/Tries again|Trying again/)).toBeNull();
      expect(document.querySelectorAll("[data-stale]").length).toBe(0);
    });
  });
});

// ---------- Usage history (docs/specs/2026-12-03-usage-history-on-the-usage-page.md) ----------

const lo = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi);

/** A ready history at Thursday 3 Dec 2026, 21:12 local: 13 days with figures, from 21 Nov. */
function historyOf(overrides: Partial<UsageHistory> = {}): UsageHistory {
  const hours = Array.from({ length: 24 }, (_, h) => ({
    start: lo(2026, 12, 3, h).toISOString(),
    dollars: h >= 9 && h < 21 ? 1 : 0,
    tokens: h >= 9 && h < 21 ? 1000 : 0,
  }));
  const days = Array.from({ length: 30 }, (_, i) => ({
    start: lo(2026, 12, 3 - (29 - i)).toISOString(),
    dollars: i >= 17 ? 2 + (i - 17) : 0,
    tokens: i >= 17 ? 1_000_000 : 0,
  }));
  const top = (name: string, dollars: number) => ({ name, path: `C:/${name}`, dollars, tokens: dollars * 1000 });
  const sevenTop = [top("claude-hive", 40), top("flux", 20), top("hallebrews", 10), top("clau-apps", 4), top("ClaudeCode", 2)];
  const heat = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  heat[3]![21] = 12.4; // Thursday 21:00
  heat[0]![9] = 3.1; // Monday 09:00
  return {
    status: "ready",
    progress: null,
    folder: "C:/Users/x/.claude/projects",
    firstDay: "2026-11-21",
    hours,
    days,
    projects: {
      today: { top: sevenTop.slice(0, 2), rest: { count: 0, dollars: 0, tokens: 0 }, dollars: 12, tokens: 12_000, unpriced: 0 },
      "7d": { top: sevenTop, rest: { count: 3, dollars: 1, tokens: 1000 }, dollars: 77, tokens: 7_000_000, unpriced: 0 },
      "30d": { top: sevenTop, rest: { count: 5, dollars: 3, tokens: 3000 }, dollars: 104, tokens: 13_000_000, unpriced: 0 },
    },
    heat,
    ...overrides,
  };
}

async function showWith(info: UsageInfo, history: UsageHistory | Error) {
  const spy = vi.spyOn(api, "usageHistory");
  if (history instanceof Error) spy.mockRejectedValue(history);
  else spy.mockResolvedValue(history);
  const result = await show(info);
  return { ...result, spy };
}

// The mock above adds a handler on every render, where the real stream has one subscription per hook. So an event goes
// to the newest handler that reacts to it: the History hook's own, for usage.history.
const emit = (event: HiveEvent) =>
  act(async () => {
    const mine = [...listeners].filter((l) => String(l).includes(event.type));
    mine.at(-1)?.(event);
  });

describe("Usage page: the account", () => {
  const withAccount = (account: UsageInfo["account"]) => ({ ...base, account });

  it("names the account with a plan chip, for a Max and a Team plan", async () => {
    const first = await showWith(withAccount({ id: "1111111111111111", name: "Hallaxy 💫", plan: "Max plan" }), historyOf());
    const box = screen.getByLabelText("Account");
    expect(within(box).getByText("Claude Code is signed in to")).toBeTruthy();
    expect(within(box).getByText("Hallaxy 💫")).toBeTruthy();
    expect(within(box).getByText("Max plan")).toBeTruthy();
    first.unmount();
    await showWith(withAccount({ id: "1111111111111111", name: "Hallaxy", plan: "Team plan" }), historyOf());
    expect(within(screen.getByLabelText("Account")).getByText("Team plan")).toBeTruthy();
  });

  it("shows the name alone for no plan, and no block for a null or missing account", async () => {
    const first = await showWith(withAccount({ id: "1111111111111111", name: "Hallaxy", plan: null }), historyOf());
    const box = screen.getByLabelText("Account");
    expect(box.textContent).toBe("Claude Code is signed in toHallaxy");
    first.unmount();
    const second = await showWith(withAccount(null), historyOf());
    expect(screen.queryByLabelText("Account")).toBeNull();
    second.unmount();
    await showWith(base, historyOf());
    expect(screen.queryByLabelText("Account")).toBeNull();
  });

  it("words the subtitle with the transcripts", async () => {
    await showWith(base, historyOf());
    expect(screen.getByText("Read from Claude Code’s /usage and this PC’s transcripts, updated 41 min ago.")).toBeTruthy();
  });
});

describe("Usage page: pace", () => {
  it("puts the mark at the share gone, titled in words, on every window with a pace", async () => {
    await showWith(base, historyOf());
    const limits = screen.getByRole("region", { name: "Plan limits" });
    const lines = [...limits.querySelectorAll("svg line")];
    expect(lines).toHaveLength(3);
    // The session: reset 09:59:59.731, now 09:41:00, 5 h long
    const gone = 1 - (Date.parse("2026-11-29T09:59:59.731Z") - Date.now()) / (5 * 3_600_000);
    expect(Number(lines[0]!.getAttribute("x1"))).toBeCloseTo(gone * 100, 5);
    expect(lines[0]!.getAttribute("x2")).toBe(lines[0]!.getAttribute("x1"));
    expect(lines[0]!.closest("svg")!.getAttribute("aria-hidden")).toBe("true");
    expect(lines[0]!.closest("svg")!.querySelector("title")!.textContent).toBe("94% of the session gone");
    expect(lines[1]!.closest("svg")!.querySelector("title")!.textContent).toBe("5% of the week gone");
  });

  it("shows the pace line once 5% has gone, and the key line closes the panel", async () => {
    await showWith(base, historyOf());
    const limits = screen.getByRole("region", { name: "Plan limits" });
    // The session has 94% gone and 41% used: 0.44× pace, 44% by the reset. The weeks have 4.6% gone: no line yet.
    const paces = [...limits.querySelectorAll("p")].filter((p) => p.textContent?.includes("× pace"));
    expect(paces.map((p) => p.textContent)).toEqual(["0.44× pace · 44% by the reset"]);
    expect(limits.querySelectorAll("p[data-tone]")).toHaveLength(0);
    expect(limits.querySelectorAll("[data-icon]")).toHaveLength(0);
    expect(limits.textContent).toContain("The mark on each bar is how much of the window has gone");
  });

  it("turns amber with the hourglass when the window fills before it resets", async () => {
    const hot = { ...base, windows: [{ ...windows[0]!, percent: 95 }, windows[1]!, windows[2]!] };
    await showWith(hot, historyOf());
    const limits = screen.getByRole("region", { name: "Plan limits" });
    const pace = limits.querySelector("p[data-tone='ahead']")!;
    expect(pace.textContent).toMatch(/^1\.01× pace · 100% today at \d\d:\d\d$/);
    expect(pace.querySelector("[data-icon='usage.pace-ahead']")).toBeTruthy();
  });

  it("shows no pace and no key for a window kind it cannot time", async () => {
    const odd: UsageInfo = {
      ...base,
      windows: [{ kind: "daily", label: "Today", percent: 10, resetsAt: windows[0]!.resetsAt, severity: "normal" }],
    };
    await showWith(odd, historyOf());
    const limits = screen.getByRole("region", { name: "Plan limits" });
    expect(limits.querySelectorAll("line")).toHaveLength(0);
    expect(limits.textContent).not.toContain("The mark on each bar");
  });
});

describe("Usage page: History", () => {
  beforeEach(() => vi.setSystemTime(lo(2026, 12, 3, 21, 12)));

  const history = () => screen.getByRole("region", { name: "History" });

  it("opens on 7 days with its totals, and switches to Today and 30 days", async () => {
    await showWith(base, historyOf());
    const panel = history();
    expect(within(panel).getByRole("button", { name: "7 days" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(panel).getByText("Estimated cost, last 7 days")).toBeTruthy();
    expect(within(panel).getByText("≈ $77.00")).toBeTruthy();
    expect(within(panel).getByText("over 7 days")).toBeTruthy();
    expect(within(panel).getByText("Top projects, last 7 days")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Today" }));
    expect(within(panel).getByRole("button", { name: "Today" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(panel).getByText("Estimated cost today, until 21:12")).toBeTruthy();
    expect(within(panel).getByText("Busiest hour")).toBeTruthy();
    expect(within(panel).getByText("Top projects, today")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "30 days" }));
    expect(within(panel).getByText("over the 13 days with history")).toBeTruthy();
    expect(within(panel).getByText("Top projects, last 30 days")).toBeTruthy();
  });

  it("draws one grey band for the days before the first day, and says so", async () => {
    await showWith(base, historyOf());
    const panel = history();
    expect(within(panel).queryByTestId("no-history-band")).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "30 days" }));
    const band = within(panel).getByTestId("no-history-band");
    expect(band.textContent).toBe("No history before 21 Nov");
    expect(panel.querySelectorAll("[data-testid='no-history-band']")).toHaveLength(1);
    // 13 bars with cost: the 17 days before have none
    expect(panel.querySelectorAll("svg[role='img'] path")).toHaveLength(13);
  });

  it("shows a tip with the day's cost and tokens when a bar is pointed at", async () => {
    await showWith(base, historyOf());
    const panel = history();
    const hits = within(panel).getAllByTestId("chart-hit");
    expect(hits).toHaveLength(7);
    fireEvent.pointerEnter(hits[6]!);
    const tip = within(panel).getByTestId("chart-tip");
    expect(tip.textContent).toContain("Today, until 21:12");
    expect(tip.textContent).toContain("≈ $14.00");
    expect(tip.textContent).toContain("1.00M");
    fireEvent.pointerLeave(hits[6]!);
    expect(within(panel).queryByTestId("chart-tip")).toBeNull();
  });

  it("lists the top projects with a share bar, and the rest as N more projects", async () => {
    await showWith(base, historyOf());
    const rows = history().querySelectorAll("ol li");
    expect(rows).toHaveLength(6);
    expect(rows[0]!.textContent).toContain("claude-hive");
    expect(rows[0]!.textContent).toContain("≈ $40.00");
    // The share bar is relative to the first: flux is half of claude-hive
    expect(rows[1]!.querySelectorAll("svg rect")[1]!.getAttribute("width")).toBe("50");
    expect(rows[0]!.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
    expect(rows[5]!.textContent).toContain("3 more projects");
    expect(history().textContent).toContain("99% of the cost");
  });

  it("notes what is counted and the price date, and adds the unpriced line only when there is one", async () => {
    const first = await showWith(base, historyOf());
    expect(history().textContent).toContain("Every Claude Code session on this PC");
    expect(history().textContent).toContain("checked 23 Dec");
    expect(history().textContent).not.toContain("Leaves out");
    first.unmount();
    const h = historyOf();
    h.projects["7d"] = { ...h.projects["7d"], unpriced: 1234 };
    await showWith(base, h);
    expect(screen.getByText("Leaves out 1,234 tokens of models the price table has no price for.")).toBeTruthy();
  });

  it("says the first read is under way, with its files, and the heatmap waits", async () => {
    await showWith(base, historyOf({ status: "reading", progress: { done: 812, total: 2140 } }));
    expect(
      screen.getByText(
        "Reading Claude Code’s transcripts on this PC: 812 of 2,140 files. This happens once; after it, each turn adds its own.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Shown once the transcripts are read.")).toBeTruthy();
    expect(screen.queryByRole("img", { name: /by weekday and hour/ })).toBeNull();
  });

  it("names the folder when the transcripts are missing", async () => {
    await showWith(base, historyOf({ status: "missing", folder: "C:/Users/x/.claude/projects" }));
    expect(screen.getByText(/Claude Code’s transcripts folder wasn’t found: C:\/Users\/x\/\.claude\/projects\./)).toBeTruthy();
  });

  it("says a failed fetch in a plain line, never as an alert", async () => {
    await showWith(base, new Error("boom"));
    expect(screen.getByText(/Couldn’t read the history/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refetches on usage.history, one fetch at a time: a second event during a fetch gives exactly one more", async () => {
    const { spy } = await showWith(base, historyOf());
    expect(spy).toHaveBeenCalledTimes(1);
    await emit({ type: "usage.history" });
    expect(spy).toHaveBeenCalledTimes(2);

    const waiting: ((h: UsageHistory) => void)[] = [];
    spy.mockImplementation(() => new Promise<UsageHistory>((resolve) => waiting.push(resolve)));
    await emit({ type: "usage.history" });
    expect(spy).toHaveBeenCalledTimes(3);
    await emit({ type: "usage.history" });
    await emit({ type: "usage.history" });
    expect(spy).toHaveBeenCalledTimes(3);
    await act(async () => waiting.shift()!(historyOf()));
    expect(spy).toHaveBeenCalledTimes(4);
    await act(async () => waiting.shift()!(historyOf()));
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it("pulses the figures that changed, and keeps still under reduced motion", async () => {
    const reduced = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal("matchMedia", reduced);
    try {
      const { spy } = await showWith(base, historyOf());
      expect(history().querySelector("[data-fresh]")).toBeNull();
      const more = historyOf();
      more.days[29] = { ...more.days[29]!, dollars: 18.5 };
      const seven = more.projects["7d"];
      more.projects["7d"] = { ...seven, dollars: 81.5, top: [{ ...seven.top[0]!, dollars: 44.5 }, ...seven.top.slice(1)] };
      spy.mockResolvedValue(more);
      await emit({ type: "usage.history" });
      const fresh = [...history().querySelectorAll("[data-fresh]")].map((n) => n.textContent);
      expect(fresh).toContain("≈ $81.50");
      expect(fresh).toContain("≈ $44.50");
      expect(history().getAttribute("data-still")).toBe("true");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("carries no style attribute anywhere on the page", async () => {
    await showWith({ ...base, account: { id: "1111111111111111", name: "Hallaxy", plan: "Max plan" } }, historyOf());
    fireEvent.click(within(history()).getByRole("button", { name: "30 days" }));
    expect(document.querySelectorAll("[style]")).toHaveLength(0);
  });
});

describe("Usage page: Busiest hours", () => {
  beforeEach(() => vi.setSystemTime(lo(2026, 12, 3, 21, 12)));

  const grid = () => screen.getByRole("img", { name: "Estimated cost by weekday and hour, last 30 days" });

  it("draws 168 cells, Monday first, in steps by the square root of the share", async () => {
    await showWith(base, historyOf());
    const svg = grid();
    const cells = [...svg.querySelectorAll("rect")].filter((r) => r.hasAttribute("data-step"));
    expect(cells).toHaveLength(168);
    const labels = [...svg.querySelectorAll("text")].map((t) => t.textContent).filter((t) => /^[A-Z][a-z]{2}$/.test(t ?? ""));
    expect(labels).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    // Monday 09:00 is the first row's tenth cell; Thursday 21:00 the fourth row's 22nd
    expect(cells[9]!.getAttribute("data-step")).toBe("3"); // 3.1 / 12.4 = 25%: sqrt .5 × 5 = 2.5, up to 3
    expect(cells[3 * 24 + 21]!.getAttribute("data-step")).toBe("5");
    expect(cells[0]!.getAttribute("data-step")).toBe("0");
  });

  it("shows a tip inside the SVG, and the foot with the days that have figures", async () => {
    await showWith(base, historyOf());
    const cells = [...grid().querySelectorAll("rect")].filter((r) => r.hasAttribute("data-step"));
    fireEvent.pointerEnter(cells[3 * 24 + 21]!);
    expect(within(grid() as unknown as HTMLElement).getByTestId("heat-tip").textContent).toBe(
      "Thursdays 21:00–22:00 · ≈ $12.40 in the last 30 days",
    );
    expect(screen.getByText("History starts 21 Nov, so 13 of the 30 days have figures.")).toBeTruthy();
    expect(screen.getByText("Less")).toBeTruthy();
    expect(screen.getByText("More")).toBeTruthy();
  });

  it("labels every third hour, and every sixth at phone width", async () => {
    const hourLabels = () => [...grid().querySelectorAll("text")].map((t) => t.textContent).filter((t) => /^\d\d$/.test(t ?? ""));
    const first = await showWith(base, historyOf());
    expect(hourLabels()).toEqual(["00", "03", "06", "09", "12", "15", "18", "21"]);
    first.unmount();
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("max-width"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );
    try {
      await showWith(base, historyOf());
      expect(hourLabels()).toEqual(["00", "06", "12", "18"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Usage page: Refresh", () => {
  it("shows Refresh after the updated line, and a press sends one request and says Reading… while it runs", async () => {
    let finish: (info: UsageInfo) => void = () => {};
    const refresh = vi.spyOn(api, "refreshUsage").mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await showWith(base, historyOf());
    const button = screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    act(() => {
      button.click();
      button.click();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    const reading = screen.getByRole("button", { name: "Reading…" }) as HTMLButtonElement;
    expect(reading.disabled).toBe(true);
    await act(async () => finish(base));
    expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("is greyed while the hive's own read runs, and swallows a failed request", async () => {
    const refresh = vi.spyOn(api, "refreshUsage").mockRejectedValue(new Error("offline"));
    const first = await showWith({ ...base, status: "reading", windows: [], tips: null, readAt: null }, historyOf());
    expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(true);
    first.unmount();
    await showWith(base, historyOf());
    await act(async () => screen.getByRole("button", { name: "Refresh" }).click());
    expect(refresh).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says Trying again… in place of the retry countdown while a refresh runs after a failed read", async () => {
    vi.spyOn(api, "refreshUsage").mockReturnValue(new Promise(() => {}));
    const failed: UsageInfo = { ...base, status: "failed", error: "offline", nextReadAt: "2026-11-29T09:45:00Z" };
    await showWith(failed, historyOf());
    expect(screen.getByText("Tries again in 4m 00s.")).toBeTruthy();
    await act(async () => screen.getByRole("button", { name: "Refresh" }).click());
    expect(screen.getByText("Trying again…")).toBeTruthy();
    expect(screen.queryByText(/Tries again in/)).toBeNull();
  });

  it("says the usage is fixed and hides Refresh", async () => {
    await showWith({ ...base, fixedFrom: "C:/hive/fixed-usage.json" }, historyOf());
    expect(screen.getByText("Fixed usage from C:/hive/fixed-usage.json: a test file, not /usage.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Refresh|Reading/ })).toBeNull();
  });
});

describe("Usage page: other subscriptions", () => {
  const local = (d: number, h: number, mi: number) => new Date(2026, 10, d, h, mi);
  const win = (label: string, percent: number, resetsAt: Date): UsageInfo["windows"][number] => ({
    kind: "session",
    label,
    percent,
    resetsAt: resetsAt.toISOString(),
    severity: "warning",
  });
  const account = { id: "aaaaaaaaaaaaaaaa", name: "FOSS (Corvus)", plan: "Team plan" };
  const other = {
    id: "bbbbbbbbbbbbbbbb",
    name: "Acme",
    plan: "Max plan",
    readAt: local(29, 13, 5).toISOString(),
    windows: [win("Acme session", 64, local(29, 18, 0)), { ...win("Acme old", 30, local(29, 13, 50)), kind: "weekly_all" }],
  };
  const withOthers: UsageInfo = { ...base, account, others: [other], readAt: local(29, 13, 6).toISOString() };

  beforeEach(() => vi.setSystemTime(local(29, 14, 0)));

  it("says whom Claude Code is signed in to, with the plan, and leaves the plan out when there is none", async () => {
    const first = await showWith({ ...base, account }, historyOf());
    const box = screen.getByLabelText("Account");
    expect(within(box).getByText("Claude Code is signed in to")).toBeTruthy();
    expect(within(box).getByText("FOSS (Corvus)")).toBeTruthy();
    expect(within(box).getByText("Team plan")).toBeTruthy();
    first.unmount();
    await showWith({ ...base, account: { ...account, plan: null } }, historyOf());
    expect(screen.getByLabelText("Account").textContent).toBe("Claude Code is signed in toFOSS (Corvus)");
  });

  it("lists each other subscription with its name, plan, read time and age, Forget, and its windows", async () => {
    await showWith(withOthers, historyOf());
    const panel = screen.getByRole("region", { name: "Other subscriptions" });
    expect(within(panel).getByText("Last known usage, read while you were signed in to each.")).toBeTruthy();
    const section = within(panel).getByRole("region", { name: "Acme" });
    expect(within(section).getByText("Max plan")).toBeTruthy();
    expect(within(section).getByText("Read today at 13:05 · 55 min ago")).toBeTruthy();
    expect(within(section).getByText("Acme session")).toBeTruthy();
    expect(within(section).getByText("64%").parentElement).toHaveTextContent("64% used");
    expect(within(section).getByRole("button", { name: "Forget" })).toBeTruthy();
  });

  it("shows a window whose reset passed since its read with an empty bar and the reset time", async () => {
    await showWith(withOthers, historyOf());
    const section = screen.getByRole("region", { name: "Acme" });
    expect(within(section).getByText("Reset at 13:50, after this read")).toBeTruthy();
    expect(within(section).queryByText("30%")).toBeNull();
    const meter = within(section).getByRole("meter", { name: "Acme old" });
    expect(meter.getAttribute("aria-valuenow")).toBe("0");
  });

  // Check round 1: the rules that hold for Other subscriptions hold for Plan limits after a failed read too.
  it("shows a Plan limits window whose reset passed since a failed read's windows were read as reset", async () => {
    const failed: UsageInfo = {
      ...base, status: "failed", error: "Claude Code didn't answer within 30 s", account, others: [],
      readAt: other.readAt, windows: other.windows,
    };
    await showWith(failed, historyOf());
    const limits = screen.getByRole("region", { name: "Plan limits" });
    expect(within(limits).getByText("Reset at 13:50, after this read")).toBeTruthy();
    expect(within(limits).queryByText("30%")).toBeNull();
    expect(within(limits).getByRole("meter", { name: "Acme old" }).getAttribute("aria-valuenow")).toBe("0");
    // A window whose reset is still to come keeps its figure.
    expect(within(limits).getByText("64%").parentElement).toHaveTextContent("64% used");
  });

  it("says no usage has been read for this subscription after a failed read names one with nothing stored", async () => {
    const failed: UsageInfo = { ...base, status: "failed", error: "It failed", account, windows: [], readAt: null, others: [] };
    const first = await showWith(failed, historyOf());
    const limits = screen.getByRole("region", { name: "Plan limits" });
    expect(within(limits).getByText("No usage has been read for this subscription yet.")).toBeTruthy();
    first.unmount();
    // A read that named no subscription, with others stored: the hive has read usage before.
    await showWith({ ...failed, account: null, others: [other] }, historyOf());
    expect(screen.getByText("No usage has been read for the account Claude Code is signed in with.")).toBeTruthy();
  });

  it("hides Forget while the usage is fixed from a file", async () => {
    await showWith({ ...withOthers, fixedFrom: "C:/hive/fixed-usage.json" }, historyOf());
    const section = screen.getByRole("region", { name: "Acme" });
    expect(within(section).queryByRole("button", { name: "Forget" })).toBeNull();
  });

  it("calls forgetSubscription with the id once on a double click, and drops the section on a usage.updated without it", async () => {
    let finish: (info: UsageInfo) => void = () => {};
    const forget = vi.spyOn(api, "forgetSubscription").mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await showWith(withOthers, historyOf());
    const button = screen.getByRole("button", { name: "Forget" });
    act(() => {
      button.click();
      button.click();
    });
    expect(forget).toHaveBeenCalledTimes(1);
    expect(forget).toHaveBeenCalledWith("bbbbbbbbbbbbbbbb");
    await emit({ type: "usage.updated", usage: { ...withOthers, others: [] } });
    expect(screen.queryByRole("region", { name: "Acme" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Other subscriptions" })).toBeNull();
    await act(async () => finish({ ...withOthers, others: [] }));
  });

  it("leaves the panel out with no other subscriptions, or with the field missing", async () => {
    const first = await showWith({ ...withOthers, others: [] }, historyOf());
    expect(screen.queryByRole("region", { name: "Other subscriptions" })).toBeNull();
    first.unmount();
    await showWith(base, historyOf());
    expect(screen.queryByRole("region", { name: "Other subscriptions" })).toBeNull();
  });
});
