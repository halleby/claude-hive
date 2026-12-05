// The card page in the skins (docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md): the coupon
// track as its lane strip, the card's stub the one place its state shows, and one lit thing at a time: while a question
// waits, the question is lit and the lane's actions, the reply's Send and the stub go quiet. Stop sits beside the turn
// it stops, once.
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardDetail, PendingItem } from "@hive/shared";
import type { CardLive } from "../components/cardState";
import { Card } from "./Card";

vi.mock("../components/Header", () => ({ Header: () => null }));
const liveCard = vi.hoisted(() => ({ current: null as CardLive | null }));
vi.mock("../components/useCardLive", () => ({
  useCardLive: () => ({ live: liveCard.current, error: null, reload: async () => {}, gone: false }),
}));

const card: CardDetail = {
  id: "c1",
  projectId: "p1",
  projectName: "flux",
  projectColor: "blue",
  projectIcon: "anchor",
  title: "Adjustable printer font",
  ideaTitle: "i",
  ideaText: "i",
  lane: "refine",
  state: "needs-you",
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: null,
  branch: null,
  worktreePath: null,
  brief: null,
  mockup: null,
  spec: null,
  specPath: null,
  plan: null,
  build: null,
  check: null,
  setup: null,
  port: null,
  feedback: null,
  shipAfterCheck: false,
  checklist: null,
  apps: [],
  appStopped: false,
  once: null,
  ticks: {},
  issues: [],
  decisions: [],
  chat: [],
  pastChats: {},
  history: { plans: [], builds: [], checks: [], tryit: [] },
  pending: null,
  turnRunning: false,
  landed: null,
  landing: false,
  sendBack: null,
  amendment: null,
  fromChat: null,
  sessionCount: 0,
  waitedBy: [],
};

const question: PendingItem = {
  id: "q1",
  kind: "question",
  questions: [
    {
      question: "Per printer, or one size for all printers?",
      header: "Scope",
      multiSelect: false,
      options: [
        { label: "Per printer", description: "Each printer keeps its own size." },
        { label: "All printers", description: "One size everywhere." },
      ],
    },
  ],
};

function page(over: Partial<CardDetail>) {
  liveCard.current = { detail: { ...card, ...over }, streaming: "", activity: null, activityWait: false };
  render(
    <MemoryRouter initialEntries={["/cards/c1"]}>
      <Routes>
        <Route path="/cards/:id" element={<Card />} />
      </Routes>
    </MemoryRouter>,
  );
}

const css = import.meta.glob<string>("../components/LaneSteps.module.css", { query: "?raw", import: "default", eager: true })[
  "../components/LaneSteps.module.css"
]!;
/** The body of the first rule whose selector list starts with `selector`. */
const cssRule = (selector: string) => {
  const start = css.indexOf(selector);
  return start === -1 ? "" : css.slice(start, css.indexOf("}", start));
};

/** A window as narrow as a phone: PHONE_QUERY matches. */
function phoneWidth() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (media: string) => ({
      matches: media === "(max-width: 40rem)",
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

const track = () => screen.getByRole("list", { name: "Lanes" });
const stub = (name: string) => within(track()).getByText(name).closest("li")!;
const laneBarGroup = () => screen.getByRole("group", { name: "Lane actions" });
const laneBar = () => within(laneBarGroup());

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("the coupon track on the card page", () => {
  it("has ten stubs: the lanes behind the card filled and linked, a skipped one still skipped, its own carrying its state, the rest to come", () => {
    // No mockup: the card went from Refine straight to Spec.
    page({ lane: "build", state: "working" });
    const stubs = within(track()).getAllByRole("listitem");
    expect(stubs).toHaveLength(10);
    expect(stubs.map((li) => li.getAttribute("data-status"))).toEqual([
      "past", "past", "skipped", "past", "past", "current", "future", "future", "future", "future",
    ]);
    expect(stubs[2]).toHaveTextContent(/^Mockup, skipped$/);
    expect(within(track()).queryByRole("link", { name: /Mockup/ })).toBeNull();
    expect(stub("Build")).toHaveAttribute("data-state", "working");
    expect(stub("Build")).toHaveAttribute("aria-current", "step");
    expect(within(track()).getByRole("link", { name: "Plan" })).toHaveAttribute("href", "/cards/c1?lane=plan");
    for (const li of stubs) if (li !== stub("Build")) expect(li).not.toHaveAttribute("data-state");
    expect(track()).not.toHaveAttribute("data-dim");
  });

  it("lights the card's stub for needs you, and takes its lamp and colour away while a question waits", () => {
    page({ lane: "refine" });
    expect(stub("Refine")).toHaveAttribute("data-state", "needs-you");
    expect(track()).not.toHaveAttribute("data-dim");
    cleanup();
    page({ lane: "refine", pending: question });
    expect(stub("Refine")).toHaveAttribute("data-state", "needs-you");
    expect(track()).toHaveAttribute("data-dim", "true");
    // Lit: the lamp, border and fill; dimmed: the plain current outline, no state colour at all.
    expect(cssRule('.step[data-status="current"][data-state="needs-you"]')).toContain("background: var(--state-lamp)");
    const dimmed = cssRule('.steps[data-dim] .step[data-status="current"][data-state] {');
    expect(dimmed).toContain("border-color: var(--color-stub-current-border)");
    expect(dimmed).toContain("background: var(--color-surface)");
    expect(dimmed).not.toContain("--state");
  });

  it("keeps a working stub quiet: the plain outline, the loader in secondary ink, never its colour", () => {
    page({ lane: "build", state: "working" });
    const build = stub("Build");
    expect(build.querySelector('svg[data-icon="badges.working"]')).toHaveAttribute("aria-hidden", "true");
    expect(css).not.toMatch(/data-state="working"\]/);
    expect(css).not.toMatch(/\[data-state\]\s*\{[^}]*--state-(color|tint|lamp)/);
    expect(cssRule(".mark {")).toContain("color: var(--color-text-secondary)");
  });

  it("carries no state on an idea's stub, and done on a landed card's", () => {
    page({ lane: "ideas" });
    expect(stub("Ideas")).not.toHaveAttribute("data-state");
    cleanup();
    page({ lane: "done" });
    expect(stub("Done")).toHaveAttribute("data-state", "done");
  });

  it("names every stub by its lane, a tooltip included for when only its icon shows, the card's with its state", () => {
    page({ lane: "spec" });
    for (const li of within(track()).getAllByRole("listitem")) {
      const name = li.querySelector("span")!.textContent;
      expect(li.getAttribute("title")).toBe(li === stub("Spec") ? `${name} · Needs you` : name);
    }
  });

  it("shows the state on the card's stub only: its mark after the name and its word in its spoken name, nothing by the title", () => {
    page({ lane: "refine" });
    const refine = stub("Refine");
    expect(refine).toHaveTextContent(/^Refine, Needs you$/);
    expect([...refine.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon"))).toEqual([
      "lanes.refine",
      "badges.needs-you",
    ]);
    // The word is the stub's alone: no pill and no hidden word by the title.
    expect(screen.getAllByText("Needs you")).toHaveLength(1);
    expect(refine).toContainElement(screen.getByText("Needs you"));
    expect(document.querySelector("span[data-tone]")).toBeNull();
    const titleGroup = screen.getByRole("heading", { level: 1 }).closest("div")!.parentElement!;
    expect(titleGroup).not.toHaveTextContent(/Needs you|Working/);
    cleanup();
    page({ lane: "build", state: "working" });
    expect(screen.getAllByText("Working")).toHaveLength(1);
    expect(stub("Build")).toContainElement(screen.getByText("Working"));
  });
});

describe("one lit thing at a time", () => {
  it("draws the lane's main action and Send as primary while nothing waits", () => {
    page({ lane: "refine", turnStatus: { status: "ready", waitingFor: null } });
    expect(laneBar().getByRole("button", { name: "Good · on to Mockup" })).toHaveAttribute("data-variant", "primary");
    expect(screen.getByRole("group", { name: "Lane actions" })).not.toHaveAttribute("data-quiet");
    expect(screen.getByRole("button", { name: "Send" })).toHaveAttribute("data-variant", "primary");
  });

  it("quiets the lane bar, the Send row and the reply's Send while a question waits, and lights the question", () => {
    page({ lane: "refine", pending: question });
    expect(screen.getByRole("group", { name: "Lane actions" })).toHaveAttribute("data-quiet", "true");
    for (const button of laneBar().getAllByRole("button")) expect(button).not.toHaveAttribute("data-variant", "primary");
    const replySend = screen.getAllByRole("button", { name: "Send" }).find((b) => b.getAttribute("type") === "submit")!;
    expect(replySend).not.toHaveAttribute("data-variant", "primary");
    for (const button of within(replySend.parentElement!).getAllByRole("button")) {
      expect(button).not.toHaveAttribute("data-variant", "primary");
    }
    // The question card's own Send is the one primary action, with the lamp in front of its question.
    const log = within(screen.getByRole("log"));
    expect(log.getByRole("button", { name: "Send" })).toHaveAttribute("data-variant", "primary");
    const legend = screen.getByRole("log").querySelector("legend")!;
    expect(legend.querySelector('svg[data-icon="badges.needs-you"]')).not.toBeNull();
  });

  it("marks a picked option with a check as well as its tint, apart from the focus ring", async () => {
    page({ lane: "refine", pending: question });
    const option = screen.getByRole("button", { name: "Per printer" });
    expect(option.querySelector('svg[data-icon="laneActions.accept"]')).toBeNull();
    await userEvent.click(option);
    expect(option).toHaveAttribute("aria-pressed", "true");
    expect(option.querySelector('svg[data-icon="laneActions.accept"]')).toHaveAttribute("aria-hidden", "true");
    expect(option).toHaveTextContent(/^Per printer$/);
    expect(screen.getByRole("button", { name: "All printers" }).querySelector("svg")).toBeNull();
  });
});

describe("Stop, beside the turn it stops", () => {
  it("sits beside the activity line in a chat with no reply box, in the row right after the log", () => {
    page({ lane: "build", state: "working", turnRunning: true });
    const log = screen.getByRole("log");
    const stop = screen.getAllByRole("button", { name: "Stop" }).find((button) => !laneBarGroup().contains(button))!;
    expect(stop.parentElement).toContainElement(screen.getByText("Thinking…"));
    expect(log.nextElementSibling).toBe(stop.parentElement);
    expect(laneBar().getByRole("button", { name: "Stop" })).toBeInTheDocument();
  });

  it("keeps Stop out of every live region, so a screen reader isn't told Stop each turn, and announces the line beside it", () => {
    page({ lane: "build", state: "working", turnRunning: true });
    const live = screen.getByRole("log");
    expect(live).toHaveAttribute("aria-live", "polite");
    for (const stop of screen.getAllByRole("button", { name: "Stop" })) expect(stop.closest('[role="log"], [aria-live]')).toBeNull();
    expect(live.contains(screen.getByText("Thinking…"))).toBe(false);
    expect(screen.getByText("Thinking…").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
  });

  it("keeps a Build question in the log, with Stop alone in the row after it, while the question waits", () => {
    page({ lane: "build", state: "needs-you", turnRunning: true, pending: question });
    const live = screen.getByRole("log");
    for (const stop of screen.getAllByRole("button", { name: "Stop" })) expect(live.contains(stop)).toBe(false);
    expect(live.querySelector("legend")).not.toBeNull();
    expect(live.nextElementSibling).toHaveTextContent(/^Stop$/);
  });

  it("shows once on a phone: the chat's, and the lane bar leaves it out", () => {
    phoneWidth();
    page({ lane: "build", state: "working", turnRunning: true });
    expect(screen.getAllByRole("button", { name: "Stop" })).toHaveLength(1);
    expect(screen.getByRole("log").nextElementSibling).toContainElement(screen.getByRole("button", { name: "Stop" }));
    // The bar keeps Pause only (docs/specs/2026-12-04-pause-a-card.md).
    expect(within(screen.getByRole("group", { name: "Lane actions" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Pause"]);
  });

  it("keeps Stop beside Send in Refine on a phone, once", () => {
    phoneWidth();
    page({ lane: "refine", turnRunning: true });
    const stops = screen.getAllByRole("button", { name: "Stop" });
    expect(stops).toHaveLength(1);
    expect(stops[0]!.closest("form")).not.toBeNull();
  });
});

describe("a paused card (docs/specs/2026-12-04-pause-a-card.md)", () => {
  const paused = { since: "2026-12-04T14:02:00", stopped: "developer", leftQueue: false };

  it("says 'Build, paused' on the card's stub, with the lane bar holding Resume and no Pause", () => {
    page({ lane: "build", state: "paused", paused });
    expect(screen.getByRole("listitem", { name: /Build.*paused/i })).toBeInTheDocument();
    const bar = within(screen.getByRole("group", { name: "Lane actions" }));
    expect(bar.getByRole("button", { name: "Resume" })).toBeEnabled();
    expect(bar.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(bar.getByRole("status")).toHaveTextContent("Nothing runs until you resume.");
  });

  it("draws the Hive lines from `paused` and no moving activity line", () => {
    page({ lane: "build", state: "paused", paused, turnRunning: true });
    expect(screen.getByText(/You paused the card at/)).toBeInTheDocument();
    expect(screen.getByText("The developer's turn stopped. Resume runs it again in the same session.")).toBeInTheDocument();
    expect(screen.queryByText("Thinking…")).toBeNull();
  });

  it("greys the reply box with 'Resume the card to reply', and Resume sits next to Send, never Pause", () => {
    page({ lane: "refine", state: "paused", paused: { ...paused, stopped: null } });
    expect(screen.getByRole("textbox", { name: "Your reply" })).toBeDisabled();
    expect(screen.getByText("Resume the card to reply")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Resume" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("keeps Pause off the Send row of an unpaused chat lane, and on the bar", () => {
    page({ lane: "refine" });
    const form = screen.getByRole("textbox", { name: "Your reply" }).closest("form")!;
    expect(within(form).queryByRole("button", { name: "Pause" })).toBeNull();
    expect(within(screen.getByRole("group", { name: "Lane actions" })).getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("greys Try it's feedback box and its Start", () => {
    page({ lane: "tryit", state: "paused", paused: { ...paused, stopped: null }, appStopped: true });
    expect(screen.getByRole("textbox", { name: "What you found" })).toBeDisabled();
    expect(screen.getByText("Resume the card to send feedback")).toBeInTheDocument();
  });
});
