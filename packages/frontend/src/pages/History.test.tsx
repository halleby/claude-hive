import { act, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardDetail, CardTokens, HiveEvent, VisitEntry } from "@hive/shared";

const listeners = new Set<(event: HiveEvent) => void>();
vi.mock("../api/events", () => ({
  useHiveEvents: (h: (event: HiveEvent) => void) => {
    listeners.clear();
    listeners.add(h);
  },
}));
vi.mock("../components/Header", () => ({ Header: () => null }));

import { api } from "../api/client";
import { History } from "./History";

const emit = (event: HiveEvent) => act(async () => listeners.forEach((l) => l(event)));
const at = (d: number, h: number, m: number) => new Date(2026, 10, d, h, m).toISOString();

const entry = (over: Partial<VisitEntry> & Pick<VisitEntry, "id" | "lane">): VisitEntry => ({
  n: 1, times: { kind: "recorded", enteredAt: at(30, 9, 12), leftAt: at(30, 10, 0) }, amendment: null, current: false,
  cause: null, sessions: [], chat: [], artifact: null, ...over,
});

const bug = { where: "src/a.ts:1", problem: "Crashes on empty" };
const loop: VisitEntry[] = [
  entry({ id: "v1", lane: "build", sessions: [{ sessionId: "dev", role: "developer", lane: "build", sessionLabel: null, ride: null, firstTurn: 3, lastTurn: 4 }] }),
  entry({ id: "v2", lane: "check", times: { kind: "recorded", enteredAt: at(30, 10, 0), leftAt: at(30, 10, 30) } }),
  entry({
    id: "v3", lane: "build", n: 2, times: { kind: "recorded", enteredAt: at(30, 10, 30), leftAt: at(30, 11, 0) },
    cause: { from: "check", kind: "bugs", short: "From Check: 1 bug", detail: { round: 1, bugs: [bug] } },
  }),
  entry({ id: "v4", lane: "check", n: 2, current: true, times: { kind: "recorded", enteredAt: at(30, 11, 0), leftAt: null } }),
];

const round = (n: number, rows = 1): CardTokens["lanes"][number]["rounds"][number] => ({
  n, amendment: null, startedAt: at(30, 9, 0), endedAt: null,
  rows: rows
    ? [{ role: "developer", sessionId: "dev", sessionLabel: null, ride: null, turns: 1, running: 0, notRecorded: 0, cutOff: 0,
        models: { "claude-opus-5-5": { input: 1_000_000, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 0, output: 0 } }, subagents: [] }]
    : [],
});
const tokens: CardTokens = { lanes: [{ lane: "build", rounds: [round(1), round(2)] }] };

const card = (over = {}) =>
  ({ id: "c1", title: "Adjustable font", projectColor: "orange", lane: "check", state: "working", landed: null, ...over }) as unknown as CardDetail;

function mount(path = "/cards/c1/history") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/cards/:id/history" element={<History />} />
        <Route path="/cards/:id/history/:visitId" element={<History />} />
      </Routes>
    </MemoryRouter>,
  );
}
const list = () => within(screen.getByRole("navigation", { name: "Visits" }));
const css = Object.values(import.meta.glob<string>("./History.module.css", { query: "?raw", import: "default", eager: true }))[0]!;

/**
 * The open visit's chip whose whole text matches: its words and its mono time are separate elements
 * (docs/specs/2026-12-01-bring-in-martin-s-18-new-commits-in-the.md, History), so the chip is the element holding the
 * time as a direct child.
 */
const chip = (text: string | RegExp) =>
  screen.getByText((_, el) => {
    if (!el || !el.querySelector(":scope > [data-time]")) return false;
    const whole = el.textContent ?? "";
    return typeof text === "string" ? whole === text : text.test(whole);
  });
const findChip = (text: string | RegExp) => waitFor(() => chip(text));

describe("History", () => {
  beforeEach(() => {
    listeners.clear();
    vi.spyOn(api, "card").mockResolvedValue(card());
    vi.spyOn(api, "tokens").mockResolvedValue(tokens);
    vi.spyOn(api, "visits").mockResolvedValue({ visits: loop });
  });
  afterEach(() => vi.restoreAllMocks());

  it("lists every visit with its times and what sent it back, and opens the newest it has left", async () => {
    mount();
    await screen.findByRole("navigation", { name: "Visits" });
    expect(await list().findByText("09:12 – 10:00 · 48 min")).toBeInTheDocument();
    const links = list().getAllByRole("link");
    expect(links).toHaveLength(4);
    expect(links[2]).toHaveTextContent("Build");
    expect(links[2]).toHaveTextContent("· 2nd time");
    expect(links[2]).toHaveTextContent("From Check: 1 bug");
    expect(links[2]).not.toHaveTextContent("↩");
    // The sent-back line carries the back icon for the lane it went to
    expect(links[2]!.querySelector('svg[data-icon="laneActions.back-to-build"]')).not.toBeNull();
    // A lane visited more than once numbers every visit, the first too.
    expect(links[0]).toHaveTextContent("· 1st time");
    expect(links[3]).toHaveTextContent("Check");
    expect(links[3]).toHaveTextContent("· 2nd time");
    expect(links[3]).toHaveTextContent("Since 11:00");
    // The current visit's status is the Instrument's pill, never a glyph
    expect(links[3]).toHaveTextContent("Working");
    expect(links[3]).not.toHaveTextContent("▶");
    expect(links[3]!.querySelector('svg[data-icon="badges.working"]')).not.toBeNull();
    // Opens Build, 2nd time: the newest visit it has left.
    expect(links[2]).toHaveAttribute("aria-current", "page");
    expect(screen.getByText(/^Sent back from/)).toHaveTextContent("Sent back from Check");
    expect(screen.getByText("Crashes on empty")).toBeInTheDocument();
    expect(screen.getByText(/· since Mon 30 Nov 09:12 · sent back once · in Check now|since Mon 30 Nov 09:12/)).toBeInTheDocument();
  });

  it("sets the open visit's times in mono chips, and keeps their words in the UI font", async () => {
    mount("/cards/c1/history/v3");
    const cameIn = await findChip("Came in Mon 30 Nov 10:30");
    const times = [cameIn, chip("Left 11:00"), chip("Stayed 30 min")].map((c) => c.querySelector(":scope > [data-time]")!);
    expect(times.map((t) => t.textContent)).toEqual(["Mon 30 Nov 10:30", "11:00", "30 min"]);
    for (const time of times) expect(time.className).toMatch(/chipTime/);
    // Only the time is in the mono span: the words sit beside it in the chip itself.
    expect(cameIn.firstChild?.textContent).toBe("Came in");
    const rule = css.match(/\.chipTime\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("font-family: var(--font-mono)");
    expect(rule).toContain("font-variant-numeric: tabular-nums");
  });

  it("links the open visit's tokens round with its dollars, and a session by name with its turns", async () => {
    mount("/cards/c1/history/v1");
    const tokensLink = await screen.findByRole("link", { name: "Build, round 1" });
    expect(tokensLink).toHaveAttribute("href", "/cards/c1/tokens#build-1");
    expect(tokensLink.parentElement).toHaveTextContent("≈ $");
    const session = screen.getByRole("link", { name: "Developer" });
    expect(session).toHaveAttribute("href", "/cards/c1/sessions/dev");
    expect(session.parentElement).toHaveTextContent("turns 3–4");
  });

  it("says Nothing used for Ideas and Done, and an unrecorded entry's tokens link is the -before round", async () => {
    vi.spyOn(api, "visits").mockResolvedValue({
      visits: [
        entry({ id: "before-ideas", lane: "ideas", n: null, times: { kind: "unrecorded" } }),
        entry({ id: "before-spec", lane: "spec", n: null, times: { kind: "unrecorded" } }),
        entry({ id: "v9", lane: "done", times: { kind: "recorded", enteredAt: at(1, 9, 0), leftAt: null }, current: true }),
      ],
    });
    mount("/cards/c1/history/before-ideas");
    expect(await screen.findByText("Nothing used")).toBeInTheDocument();
    await act(async () => {});
    screen.getAllByRole("link", { name: /Spec/ })[0]!.click();
    expect(await screen.findByRole("link", { name: "Before rounds were recorded" })).toHaveAttribute("href", "/cards/c1/tokens#spec-before");
  });

  it("says Not recorded for a round whose turns weren't counted, and how long ago a Done card landed", async () => {
    const uncounted = { ...round(1), n: null, rows: [{ ...round(1).rows[0]!, turns: null, models: {} }] };
    vi.spyOn(api, "tokens").mockResolvedValue({ lanes: [{ lane: "spec", rounds: [uncounted] }] });
    vi.spyOn(api, "visits").mockResolvedValue({
      visits: [
        entry({ id: "before-spec", lane: "spec", n: null, times: { kind: "unrecorded" } }),
        entry({ id: "v9", lane: "done", times: { kind: "recorded", enteredAt: new Date(Date.now() - 90 * 60_000).toISOString(), leftAt: null }, current: true }),
      ],
    });
    const first = mount("/cards/c1/history/before-spec");
    expect(await screen.findByText("· Not recorded")).toBeInTheDocument();
    first.unmount();
    mount("/cards/c1/history/v9");
    expect(await findChip("Landed 1 h 30 min ago")).toBeInTheDocument();
  });

  it("shows the hive's copy of the spec, and on a landed card says it's the only one", async () => {
    const spec = (n: number | null) =>
      entry({ id: "s1", lane: "spec", n, artifact: { lane: "spec", spec: { source: "copy", path: "docs/specs/x.md", text: "# T\n\n## Outcome\n\n- a", at: at(30, 13, 2), commit: null } } });
    vi.spyOn(api, "visits").mockResolvedValue({ visits: [spec(1), entry({ id: "s2", lane: "plan", current: true, times: { kind: "recorded", enteredAt: at(30, 14, 0), leftAt: null } })] });
    const first = mount("/cards/c1/history/s1");
    expect(await screen.findByText("The hive's copy")).toBeInTheDocument();
    expect(screen.getByText(/the spec as it stood when this visit ended, at Mon 30 Nov 13:02/i)).toBeInTheDocument();
    expect(screen.queryByText(/the only one/)).toBeNull();
    first.unmount();
    vi.spyOn(api, "card").mockResolvedValue(card({ landed: { commit: "abc1234" } }));
    mount("/cards/c1/history/s1");
    expect(await screen.findByText(/The card's branch went when it landed, so this copy is the only one\./)).toBeInTheDocument();
  });

  it("handles an older card: unrecorded entries, since-recording times, spec from git, and a gone spec", async () => {
    vi.spyOn(api, "card").mockResolvedValue(card({ landed: { commit: "abc1234" } }));
    vi.spyOn(api, "visits").mockResolvedValue({
      visits: [
        entry({ id: "before-refine", lane: "refine", n: null, times: { kind: "unrecorded" } }),
        entry({
          id: "before-spec", lane: "spec", n: null, times: { kind: "unrecorded" },
          artifact: { lane: "spec", spec: { source: "gone", path: "docs/specs/x.md", text: null, at: null, commit: null } },
        }),
        entry({
          id: "v1", lane: "plan", times: { kind: "since-recording", enteredAt: at(29, 14, 2), leftAt: at(29, 14, 40) },
        }),
        entry({
          id: "v2", lane: "build", times: { kind: "recorded", enteredAt: at(29, 14, 40), leftAt: null }, current: true,
        }),
        entry({
          id: "g", lane: "spec", n: 2, times: { kind: "recorded", enteredAt: at(30, 9, 0), leftAt: at(30, 9, 5) },
          artifact: { lane: "spec", spec: { source: "git", path: "docs/specs/x.md", text: "# T", at: at(28, 16, 12), commit: "9c41e0b1234" } },
        }),
      ],
    });
    mount("/cards/c1/history/v1");
    await screen.findByText("Before visits were recorded");
    expect(list().getAllByText("Times not recorded")).toHaveLength(2);
    expect(list().getByText("In before 14:02 · left 14:40")).toBeInTheDocument();
    expect(chip(/Came in before Sun 29 Nov 14:02, when the hive started recording visits/)).toBeInTheDocument();
    expect(chip("Stayed at least 38 min")).toBeInTheDocument();
    list().getAllByRole("link", { name: /^Spec/ })[0]!.click();
    expect(await screen.findByText("This version of the spec is gone.")).toBeInTheDocument();
    expect(screen.getByText(/the card's branch went when it landed/)).toBeInTheDocument();
    expect(screen.getByText("docs/specs/x.md")).toBeInTheDocument();
    expect(screen.getByText(/Visits weren't recorded yet when the card was here/)).toBeInTheDocument();
    // A lane with one recorded visit reads as its name alone.
    expect(list().getByRole("link", { name: /^Plan/ })).not.toHaveTextContent("time");
    list().getByRole("link", { name: /^Spec.*09:00/ }).click();
    expect(await screen.findByText("From git")).toBeInTheDocument();
    expect(screen.getByText("9c41e0b")).toBeInTheDocument();
    expect(screen.getByText(/the spec as committed 28 Nov 16:12/)).toBeInTheDocument();
  });

  it("says a gone spec on a card that hasn't landed couldn't be read from its branch, and points at nothing on main", async () => {
    vi.spyOn(api, "card").mockResolvedValue(card({ landed: null }));
    vi.spyOn(api, "visits").mockResolvedValue({
      visits: [
        entry({
          id: "before-spec", lane: "spec", n: null, times: { kind: "unrecorded" },
          artifact: { lane: "spec", spec: { source: "gone", path: "docs/specs/x.md", text: null, at: null, commit: null } },
        }),
        entry({ id: "v2", lane: "build", times: { kind: "since-recording", enteredAt: at(29, 14, 40), leftAt: null }, current: true }),
      ],
    });
    mount("/cards/c1/history/before-spec");
    expect(await screen.findByText("This version of the spec is gone.")).toBeInTheDocument();
    expect(
      screen.getByText("The hive kept no copy yet when the card was in Spec, and this version couldn't be read from the card's branch."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/when it landed/)).toBeNull();
    expect(screen.queryByText(/on main/)).toBeNull();
    expect(screen.queryByText("docs/specs/x.md")).toBeNull();
  });

  it("opens the URL's visit, else the newest left one, else the only one; an unknown id falls back", async () => {
    mount("/cards/c1/history/v1");
    await screen.findByRole("navigation", { name: "Visits" });
    expect(await list().findByRole("link", { name: /Build.*09:12/ })).toHaveAttribute("aria-current", "page");
    document.body.innerHTML = "";
    vi.spyOn(api, "visits").mockResolvedValue({ visits: [loop[3]!] });
    mount("/cards/c1/history/nope");
    await screen.findByRole("navigation", { name: "Visits" });
    const only = await list().findByRole("link");
    expect(only).toHaveAttribute("aria-current", "page");
  });

  it("falls back to the newest visit it has left for an unknown id", async () => {
    mount("/cards/c1/history/nope");
    await screen.findByRole("navigation", { name: "Visits" });
    const links = await list().findAllByRole("link");
    expect(links[2]).toHaveAttribute("aria-current", "page");
  });

  it("draws Earlier and Later with their icons, and the link back with the back icon", async () => {
    mount();
    const earlier = await screen.findByRole("link", { name: "Earlier" });
    expect(earlier.querySelector('svg[data-icon="controls.earlier"]')).not.toBeNull();
    expect(earlier).not.toHaveTextContent("←");
    const later = screen.getByRole("link", { name: "Later" });
    expect(later.querySelector('svg[data-icon="controls.later"]')).not.toBeNull();
    expect(later).not.toHaveTextContent("→");
    const back = screen.getByRole("link", { name: /Adjustable font/ });
    expect(back.querySelector('svg[data-icon="navigation.back"]')).not.toBeNull();
  });

  it("says nothing is finished for the current visit with no artifact, and links to the card", async () => {
    mount("/cards/c1/history/v4");
    expect(await screen.findByText(/Nothing finished yet\. What Check is producing shows on the card\./)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Open the card" })[0]).toHaveAttribute("href", "/cards/c1");
  });

  it("has no lane action and no reply box", async () => {
    mount("/cards/c1/history/v4");
    await screen.findByText(/Nothing finished yet/);
    for (const name of ["Retry", "Stop", "Back to Build", "Move on", "Send", "Good", "Sign off"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("fetches one at a time through a burst of events", async () => {
    let release: (v: { visits: VisitEntry[] }) => void = () => {};
    const visits = vi.spyOn(api, "visits").mockImplementation(() => new Promise((r) => (release = r)));
    mount();
    expect(visits).toHaveBeenCalledTimes(1);
    for (const event of [
      { type: "card.updated", card: { id: "c1" } },
      { type: "chat.message", cardId: "c1" },
      { type: "turn.started", cardId: "c1" },
      { type: "turn.ended", cardId: "c1" },
      { type: "tokens.updated", cardId: "c1" },
    ] as unknown as HiveEvent[]) await emit(event);
    expect(visits).toHaveBeenCalledTimes(1);
    await act(async () => release({ visits: loop }));
    expect(visits).toHaveBeenCalledTimes(2);
    await emit({ type: "turn.started", cardId: "other" });
    expect(visits).toHaveBeenCalledTimes(2);
  });
});
