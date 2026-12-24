import { useRef, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AmendmentInfo, CardDetail, ChatItem, ErrorAction, ForYouItem, PendingItem, ShipPlan } from "@hive/shared";
import { NO_BRIEF } from "@hive/shared";
import { api } from "../api/client";
import type { CardLive } from "../components/cardState";
import { ForYouProvider, useForYou } from "../components/forYou";
import { tagText } from "../components/ForYouEntry";
import { waitProject } from "../components/waitFixtures";
import { FROM_FOR_YOU } from "../components/fromForYou";
import { ThemeProvider } from "../components/theme";
import { Card, LaneView, lookBackLanes, showsWorkingLayout } from "./Card";
import { ForYou } from "./ForYou";
import { skippedLanes } from "../components/skippedLanes";
import { OPEN_FOLDS_KEY, resetOpenFoldsForTests } from "../components/openFolds";
import { laneActionsFor } from "../components/laneActions";

// The full page is rendered with its header stubbed and its live state handed in, so these tests reach no backend.
vi.mock("../components/Header", () => ({ Header: () => null }));
const liveCard = vi.hoisted(() => ({ current: null as CardLive | null }));
vi.mock("../components/useCardLive", () => ({
  useCardLive: () => ({ live: liveCard.current, error: null, reload: async () => {}, gone: false }),
}));

const detail: CardDetail = {
  id: "c1",
  projectId: "p1",
  projectName: "m",
  projectColor: "blue",
  projectIcon: "anchor",
  title: "T",
  ideaTitle: "i",
  ideaText: "i",
  lane: "mockup",
  state: "needs-you",
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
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
  setupPlace: null,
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

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetOpenFoldsForTests();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

/** The lane bar over the lane's work; every lane action on offer is in it, once on the page. */
const laneBar = () => within(screen.getByRole("group", { name: "Lane actions" }));
/** The reply form around the reply box's Send button: the box and Send, nothing else. */
const replyForm = () => screen.getByRole("button", { name: "Send" }).closest("form")!;

/** Each label shows on exactly one button on the page (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md). */
function onceOnPage(...labels: string[]) {
  for (const name of labels) expect(screen.getAllByRole("button", { name }), name).toHaveLength(1);
}

/** A window 60rem wide or narrower: the card page stacks. `phone` makes PHONE_QUERY match too. */
function stackedWidth(phone = false) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (media: string) => ({
      matches: media === "(max-width: 60rem)" || (phone && media === "(max-width: 40rem)"),
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

function show(over: Partial<CardDetail>) {
  render(
    <MemoryRouter>
      <LaneView live={{ detail: { ...detail, ...over }, streaming: "", activity: null, activityWait: false }} onMoved={() => {}} />
    </MemoryRouter>,
  );
}

describe("LaneView", () => {
  it("gives Mockup the Designer chat with its Good buttons in the bar, and the Mockup panel above the Brief's fold", () => {
    show({ mockup: { folder: "docs/mockups/c1", current: null, kept: null, files: [] } });
    expect(screen.getByRole("heading", { name: "Designer" })).toBeInTheDocument();
    expect(laneBar().getByRole("button", { name: "Good · keep in docs/mockups" })).toBeInTheDocument();
    expect(laneBar().getByRole("button", { name: "Good · don't keep" })).toBeInTheDocument();
    onceOnPage("Good · keep in docs/mockups", "Good · don't keep");
    expect(screen.getByText("The designer's mockup shows here once it has one.")).toBeInTheDocument();
    const mockup = screen.getByRole("heading", { name: "Mockup" });
    const brief = screen.getByRole("button", { name: /^Brief/ });
    expect(brief).toHaveAttribute("aria-expanded", "false");
    expect(mockup.compareDocumentPosition(brief) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("folds Mockup's brief to a row with its summary, and opens it to the brief", async () => {
    const brief = {
      title: "Font", problem: "Too small.", whoItsFor: "Users.", whatDoneLooksLike: ["a", "b", "c", "d", "e", "f"],
      outOfScope: ["w", "x", "y", "z"], openPoints: [],
    } as unknown as CardDetail["brief"];
    show({ brief, mockup: { folder: "docs/mockups/c1", current: null, kept: null, files: [] } });
    const row = screen.getByRole("button", { name: /^Brief/ });
    expect(row).toHaveTextContent("What done looks like: 6 points · Out of scope: 4");
    expect(screen.queryByText("Too small.")).toBeNull();
    await userEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Too small.")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(OPEN_FOLDS_KEY)!)).toEqual(["mockup:brief"]);
  });

  it("shows the amendment band above the Spec when the card carries one", () => {
    show({ lane: "spec", amendment: { ...amendment, summary: null, signedOff: null } });
    const band = screen.getByRole("note");
    expect(within(band).getByText("Amendment 1")).toBeInTheDocument();
    expect(within(band).getByText("Make it per printer")).toBeInTheDocument();
    expect(within(band).queryByText("Settings are now per printer.")).toBeNull();
  });

  it("gives Refine two Good buttons, once, in the bar, and none in the reply form", () => {
    show({ lane: "refine" });
    expect(laneBar().getByRole("button", { name: "Good · on to Mockup" })).toBeInTheDocument();
    expect(laneBar().getByRole("button", { name: "Good · skip to Spec" })).toBeInTheDocument();
    onceOnPage("Good · on to Mockup", "Good · skip to Spec");
    expect([...replyForm().querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Send"]);
  });

  it("offers Keep it after all in Spec for a mockup that wasn't kept", () => {
    show({
      lane: "spec",
      mockup: { folder: "docs/mockups/c1", current: { kind: "pages", page: "docs/mockups/c1/index.html" }, kept: false, files: ["index.html"] },
    });
    expect(screen.getByRole("button", { name: "Keep it after all" })).toBeInTheDocument();
  });

  it("gives Ship its panel and a Landing chat", async () => {
    vi.spyOn(api, "shipPlan").mockResolvedValue({
      base: "origin/main",
      uncommitted: [],
      unpushed: 0,
      tests: "npm test",
      noTestsReason: null,
      checkoutBlocks: false,
      wouldQueue: null,
    });
    show({ lane: "ship" });
    expect(await laneBar().findByRole("button", { name: "Land on main" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Landing" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Land on main will:" })).toBeInTheDocument();
  });

  it("shows the Done panel", () => {
    show({ lane: "done", landed: { commit: "abcdef1234", subject: "Add it", base: "origin/main", remote: true, checkout: "updated" } });
    expect(screen.getByText("abcdef1")).toBeInTheDocument();
  });
});

describe("the live Build lane's right column", () => {
  const plan = { steps: [], chunks: [], tests: ["t"] } as unknown as CardDetail["plan"];
  const check = { round: 1, summary: "Off by one", bugs: [{ where: "a.ts:3", problem: "floor, not round" }] };

  it("shows no Plan panel, and the empty line when there's no checklist", () => {
    show({ lane: "build", plan });
    expect(screen.queryByRole("heading", { name: "Plan" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Checklist" })).toBeInTheDocument();
    expect(screen.getByText("The developer's checklist shows here once it starts one.")).toBeInTheDocument();
    expect(screen.queryByText(/Sent back from/)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Check found" })).toBeNull();
  });

  it("shows the empty line for an empty list", () => {
    show({ lane: "build", checklist: [] });
    expect(screen.getByText("The developer's checklist shows here once it starts one.")).toBeInTheDocument();
  });

  it("lists the checklist with each item's status", () => {
    show({
      lane: "build",
      checklist: [
        { id: "1", text: "Read", status: "completed" },
        { id: "2", text: "Write", status: "in_progress" },
        { id: "3", text: "Test", status: "pending" },
      ],
    });
    const rows = screen.getAllByRole("listitem").filter((r) => r.hasAttribute("data-status"));
    expect(rows.map((r) => [r.textContent, r.getAttribute("data-status")])).toEqual([
      ["Done: Read", "completed"],
      ["In progress: Write", "in_progress"],
      ["Waiting: Test", "pending"],
    ]);
    expect(screen.queryByText("The developer's checklist shows here once it starts one.")).toBeNull();
  });

  it("names where the feedback came from and keeps its text", () => {
    show({ lane: "build", feedback: "Line one\nLine two" });
    expect(screen.getByRole("heading", { name: "Sent back from Try it" })).toBeInTheDocument();
    expect(screen.getByText(/Line one/).textContent).toBe("Line one\nLine two");
    document.body.innerHTML = "";
    show({ lane: "build", feedback: "Conflict", shipAfterCheck: true });
    expect(screen.getByRole("heading", { name: "Sent back from Ship" })).toBeInTheDocument();
  });

  // docs/changelog/2026-12-23-pasted-images.md: a screenshot sent back shows as a thumbnail, never a marker.
  it("shows the feedback's screenshot above its words", () => {
    const id = "0b6d7c4e-1f2a-4b3c-8d9e-0a1b2c3d4e5f";
    show({ lane: "build", feedback: `It crashes here.\n\n[[image:${id}]]` });
    const panel = screen.getByRole("heading", { name: "Sent back from Try it" }).closest("section") ?? document.body;
    expect(within(panel as HTMLElement).getByRole("button", { name: "Open image 1 of 1" }).querySelector("img"))
      .toHaveAttribute("src", `/api/images/${id}`);
    expect(screen.getByText("It crashes here.")).toBeInTheDocument();
    expect(screen.queryByText(/\[\[image:/)).toBeNull();
  });

  it("puts Check found above the checklist", () => {
    show({ lane: "build", check });
    const found = screen.getByRole("heading", { name: "Check found" });
    const list = screen.getByRole("heading", { name: "Checklist" });
    expect(found.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

const chat = (from: "you" | "product-owner" | "designer" | "spec-writer" | "hive", text: string, id: string) =>
  ({ kind: "message", id, at: "t", from, text }) as const;

/** The hive's aside: a setup's end, on the hive's own clock (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md). */
const aside = { kind: "message", id: "a1", at: "t", from: "hive", text: "The worktree is set up.", aside: true } as const;

const specCard: CardDetail = {
  ...detail,
  lane: "spec",
  ideaTitle: "Bigger font",
  ideaText: "Some users can't read the labels.",
  brief: {
    title: "Adjustable printer font",
    problem: "Labels are too small to read.",
    whoItsFor: "Operators",
    whatDoneLooksLike: ["Font size per printer"],
    outOfScope: [],
    openPoints: [],
  },
  spec: { path: "docs/specs/x.md", text: "# The spec", review: "none", signoffAfterReview: false, signoffAfterAnswers: false },
  specPath: "docs/specs/x.md",
  chat: [chat("spec-writer", "Here's the spec.", "s1")],
  pastChats: { refine: [chat("product-owner", "Per printer, or for all?", "r1"), chat("you", "Per printer.", "r2")] },
};

function page(card: CardDetail, url: string) {
  liveCard.current = { detail: card, streaming: "", activity: null, activityWait: false };
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/cards/:id" element={<Card />} />
      </Routes>
    </MemoryRouter>,
  );
}

const amendment: AmendmentInfo = {
  n: 1,
  words: "Make it per printer",
  points: [{ what: "Per printer", kind: "spec", why: "the what was wrong" }],
  summary: "Settings are now per printer.",
  signedOff: "auto",
  reviewed: false,
};
const emptyHistory = { plans: [], builds: [], checks: [], tryit: [] };
const done = (history: Partial<CardDetail["history"]>, over: Partial<CardDetail> = {}): CardDetail => ({
  ...specCard,
  lane: "done",
  history: { ...emptyHistory, ...history },
  ...over,
});
const foldOf = (heading: string) => screen.getByText(heading).closest("details");

describe("looking back at the later lanes' rounds", () => {
  const buildRound = (summary: string) => ({
    summary,
    departures: [],
    issues: [{ where: "Rounds", problem: `${summary} problem`, guess: "built it so" }],
    decisions: [{ what: `${summary} decision`, alternative: "the other way" }],
  });

  it("lists Build rounds newest on top by position, newest open, older folded, files only on the newest", () => {
    const files = [{ path: "src/a.ts", added: 1, removed: 2 }];
    page(
      done(
        { builds: [buildRound("Third"), buildRound("Second"), buildRound("First")] },
        { build: { summary: "x", departures: [], files } as CardDetail["build"] },
      ),
      "/cards/c1?lane=build",
    );
    const headings = screen.getAllByText(/^Round \d$/).map((h) => h.textContent);
    expect(headings).toEqual(["Round 3", "Round 2", "Round 1"]);
    expect(screen.getByRole("heading", { name: "Round 3" })).toBeInTheDocument();
    expect(foldOf("Round 2")).not.toHaveAttribute("open");
    expect(foldOf("Round 1")).not.toHaveAttribute("open");
    expect(screen.getByText("Third problem")).toBeInTheDocument();
    expect(screen.getByText("Third decision")).toBeInTheDocument();
    expect(screen.getAllByText("src/a.ts")).toHaveLength(1);
    expect(screen.getAllByText("Files changed")).toHaveLength(1);
  });

  it("doesn't carry a fold you opened in one lane over to another", () => {
    const check = (summary: string) => ({ round: 1, summary, bugs: [], issues: [] });
    page(
      done({ builds: [buildRound("Second"), buildRound("First")], checks: [check("Newer"), check("Older")] }),
      "/cards/c1?lane=build",
    );
    (foldOf("Round 1") as HTMLDetailsElement).open = true;
    fireEvent.click(within(screen.getByRole("list", { name: "Lanes" })).getByRole("link", { name: "Check" }));
    expect(screen.getByText("Older")).toBeInTheDocument();
    expect(foldOf("Round 1")).not.toHaveAttribute("open");
  });

  it("shows one round open with nothing folded", () => {
    page(done({ builds: [buildRound("Only")] }), "/cards/c1?lane=build");
    expect(screen.getByRole("heading", { name: "Round 1" })).toBeInTheDocument();
    expect(document.querySelector("details")).toBeNull();
  });

  it("numbers plans by position", () => {
    const plan = (summary: string) => ({ summary, steps: [], chunks: [], tests: [] }) as unknown as CardDetail["plan"];
    page(done({ plans: [plan("B")!, plan("A")!] }), "/cards/c1?lane=plan");
    expect(screen.getAllByText(/^Plan \d$/).map((h) => h.textContent)).toEqual(["Plan 2", "Plan 1"]);
  });

  it("shows Check rounds with their reported spec issues", () => {
    const record = (n: number, summary: string, issues: { where: string; problem: string; guess: string }[]) => ({
      round: 1,
      summary,
      bugs: [],
      issues,
      n,
    });
    page(
      done({
        checks: [
          record(2, "Newest summary", [{ where: "Spec §4", problem: "Unclear order", guess: "oldest first" }]),
          record(1, "Older summary", []),
        ],
      }),
      "/cards/c1?lane=check",
    );
    expect(screen.getAllByText(/^Round \d$/).map((h) => h.textContent)).toEqual(["Round 2", "Round 1"]);
    expect(screen.getByText("Unclear order")).toBeInTheDocument();
    expect(screen.getByText("Built as: oldest first")).toBeInTheDocument();
    expect(foldOf("Round 1")).not.toHaveAttribute("open");
  });

  it("shows Accepted, then Feedback rounds as written, counting only feedback", () => {
    page(
      done({
        tryit: [
          { kind: "accepted" },
          { kind: "feedback", text: "second line one\nsecond line two" },
          { kind: "feedback", text: "first" },
        ],
      }),
      "/cards/c1?lane=tryit",
    );
    expect(screen.getByText("Accepted")).toBeInTheDocument();
    expect(screen.getAllByText(/^Feedback \d$/).map((h) => h.textContent)).toEqual(["Feedback 2", "Feedback 1"]);
    expect(screen.getByText(/second line one/).textContent).toBe("second line one\nsecond line two");
    expect(foldOf("Feedback 1")).not.toHaveAttribute("open");
  });

  it("shows an amendment round with its words, summary and sign-off, apart from the feedback count", () => {
    page(
      done({
        tryit: [
          { kind: "amendment", amendment },
          { kind: "feedback", text: "first" },
        ],
      }),
      "/cards/c1?lane=tryit",
    );
    // The heading shows on the left, over your words, and on the right, over the summary.
    expect(screen.getAllByRole("heading", { name: "Amendment 1" })).toHaveLength(2);
    expect(screen.getByText("Make it per printer")).toBeInTheDocument();
    expect(screen.getByText("Settings are now per printer.")).toBeInTheDocument();
    expect(screen.getByText("signed off on its own, review skipped")).toBeInTheDocument();
    expect(foldOf("Feedback 1")).not.toBeNull();
  });

  it("shows no Accepted when the card wasn't accepted", () => {
    page(done({ tryit: [{ kind: "feedback", text: "only" }] }), "/cards/c1?lane=tryit");
    expect(screen.queryByText("Accepted")).toBeNull();
    expect(screen.getByRole("heading", { name: "Feedback 1" })).toBeInTheDocument();
  });

  it("falls back to today's view when a lane's list is empty", () => {
    page(done({}), "/cards/c1?lane=build");
    expect(screen.getByText("No build report is kept.")).toBeInTheDocument();
    document.body.innerHTML = "";
    page(done({}), "/cards/c1?lane=check");
    expect(screen.getByText("No Check round is kept.")).toBeInTheDocument();
    document.body.innerHTML = "";
    page(done({}), "/cards/c1?lane=tryit");
    expect(screen.getByText("No feedback or acceptance is kept.")).toBeInTheDocument();
    document.body.innerHTML = "";
    page(done({}), "/cards/c1?lane=plan");
    expect(screen.getByText("No plan is kept.")).toBeInTheDocument();
  });
});

describe("looking back at a finished lane", () => {
  it("shows Refine's chat read-only next to the brief, with the way back to the current lane", () => {
    page(specCard, "/cards/c1?lane=refine");
    expect(screen.getByText(/Looking back at Refine/)).toBeInTheDocument();
    expect(screen.getByText("Per printer, or for all?")).toBeInTheDocument();
    expect(screen.getByText("Per printer.")).toBeInTheDocument();
    expect(screen.getByText("Labels are too small to read.")).toBeInTheDocument();
    // Nothing to type into or press: no reply box, no Send, no Good, no Review. Only the title row's Delete is left.
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Card menu"]);
    // The spec writer's live chat isn't shown while looking back.
    expect(screen.queryByText("Here's the spec.")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to Spec" })).toBeInTheDocument();
  });

  it("shows a typed idea's own title and text for Ideas, alone on the right, with no chat panel", () => {
    page(specCard, "/cards/c1?lane=ideas");
    expect(screen.getByText("Bigger font")).toBeInTheDocument();
    expect(screen.getByText("Some users can't read the labels.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Idea" })).toBeInTheDocument();
    // A typed idea never had a chat (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md, The card page).
    expect(screen.queryByText("No chat in this lane.")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Project chat" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  describe("an idea made from a project chat", () => {
    const copy: CardDetail["chat"] = [
      { kind: "message", id: "k1", at: "t", from: "you", text: "Could the font be bigger?" },
      { kind: "message", id: "k2", at: "t", from: "project-chat", text: "It is set in the print dialog." },
    ];
    const idea = (over: Partial<CardDetail>): CardDetail => ({ ...specCard, lane: "ideas", pastChats: {}, ...over });

    it("shows the copy in a Project chat panel on the left, with a link to the chat", () => {
      page(idea({ chat: copy, fromChat: { id: "ch7", title: "Font" } }), "/cards/c1");
      expect(screen.getByRole("heading", { name: "Project chat" })).toBeInTheDocument();
      expect(screen.getByText("It is set in the print dialog.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open the chat" })).toHaveAttribute("href", "/projects/p1/chat/ch7");
      expect(screen.getByRole("textbox", { name: "Title" })).toBeInTheDocument();
    });

    it("shows the copy without the link when the chat is gone", () => {
      page(idea({ chat: copy, fromChat: null }), "/cards/c1");
      expect(screen.getByText("Could the font be bigger?")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Open the chat" })).toBeNull();
    });

    it("shows no left panel for a typed idea", () => {
      page(idea({ chat: [] }), "/cards/c1");
      expect(screen.queryByRole("heading", { name: "Project chat" })).toBeNull();
      expect(screen.getByRole("textbox", { name: "Title" })).toBeInTheDocument();
    });

    it("titles the look-back at Ideas 'Project chat', with the copy on the left of the idea", () => {
      page({ ...specCard, pastChats: { ideas: copy } }, "/cards/c1?lane=ideas");
      expect(screen.getByRole("heading", { name: "Project chat" })).toBeInTheDocument();
      const said = screen.getByText("It is set in the print dialog.");
      expect(said.compareDocumentPosition(screen.getByText("Bigger font")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  it("says where the spec is when it can't be read, as on a landed card", () => {
    const landed = { commit: "abcdef1234", subject: "Add it", base: "origin/main", remote: true, checkout: "updated" };
    page({ ...specCard, lane: "done", spec: null, landed, pastChats: {} }, "/cards/c1?lane=spec");
    expect(screen.getByText("The spec can't be shown here: it's on main at docs/specs/x.md.")).toBeInTheDocument();
    expect(screen.getByText("No chat in this lane.")).toBeInTheDocument();
  });

  it("doesn't say the spec is on main for a card that hasn't landed", () => {
    page({ ...specCard, lane: "plan", spec: null, landed: null, pastChats: {} }, "/cards/c1?lane=spec");
    expect(screen.getByText("The spec can't be shown here.")).toBeInTheDocument();
  });

  it("shows the current lane for anything that isn't a finished lane", () => {
    for (const lane of ["spec", "plan", "mockup", "done", "nonsense"]) {
      page(specCard, `/cards/c1?lane=${lane}`);
      expect(screen.queryByText(/Looking back/)).toBeNull();
      expect(screen.getByRole("heading", { name: "Spec writer" })).toBeInTheDocument();
      document.body.innerHTML = "";
    }
  });

  it("links finished lanes in the strip, skips Mockup, and links the current lane only as the way back", () => {
    page(specCard, "/cards/c1");
    const strip = screen.getByRole("list", { name: "Lanes" });
    expect(within(strip).getByRole("link", { name: "Ideas" })).toHaveAttribute("href", "/cards/c1?lane=ideas");
    expect(within(strip).getByRole("link", { name: "Refine" })).toHaveAttribute("href", "/cards/c1?lane=refine");
    expect(within(strip).getByText("Mockup")).not.toHaveAttribute("href");
    expect(within(strip).getByText("Mockup").closest("li")).toHaveAttribute("data-status", "skipped");
    expect(within(strip).queryByRole("link", { name: /Spec/ })).toBeNull();
    expect(within(strip).queryByRole("link", { name: /Plan/ })).toBeNull();

    fireEvent.click(within(strip).getByRole("link", { name: "Refine" }));
    expect(screen.getByText(/Looking back at Refine/)).toBeInTheDocument();
    expect(within(strip).getByText("Refine")).toHaveAttribute("aria-current", "page");
    fireEvent.click(within(strip).getByRole("link", { name: "Spec, Needs you" }));
    expect(screen.queryByText(/Looking back/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Spec writer" })).toBeInTheDocument();
  });

  it("gives an idea's page the editor and no badge, as on the board", () => {
    page({ ...specCard, lane: "ideas", pastChats: {} }, "/cards/c1");
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Bigger font");
    expect(screen.getByRole("textbox", { name: "Idea" })).toHaveValue("Some users can't read the labels.");
    expect(screen.queryByText("Needs you")).toBeNull();
  });

  it("counts every lane before the current one as finished, except a skipped one", () => {
    expect(lookBackLanes("ideas")).toEqual([]);
    expect(lookBackLanes("plan", ["mockup"])).toEqual(["ideas", "refine", "spec"]);
    expect(lookBackLanes("plan")).toEqual(["ideas", "refine", "mockup", "spec"]);
    expect(skippedLanes(specCard)).toEqual(["mockup"]);
  });

  const withMockup = (over: Partial<NonNullable<CardDetail["mockup"]>> = {}): CardDetail => ({
    ...specCard,
    pastChats: { ...specCard.pastChats, mockup: [chat("designer", "Here's a first mockup.", "m1")] },
    mockup: {
      folder: "docs/mockups/c1",
      current: { kind: "pages", page: "docs/mockups/c1/index.html" },
      kept: true,
      files: ["index.html"],
      ...over,
    },
  });

  it("links Mockup in the strip for a card that made one, and looks back at the Designer chat and the mockup", () => {
    page({ ...withMockup(), worktreePath: "/r/.claude/worktrees/c1" }, "/cards/c1");
    const strip = screen.getByRole("list", { name: "Lanes" });
    expect(within(strip).getByRole("link", { name: "Mockup" })).toHaveAttribute("href", "/cards/c1?lane=mockup");
    fireEvent.click(within(strip).getByRole("link", { name: "Mockup" }));
    expect(screen.getByText(/Looking back at Mockup/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Designer" })).toBeInTheDocument();
    expect(screen.getByText("Here's a first mockup.")).toBeInTheDocument();
    expect(screen.getByText("Kept in docs/mockups/c1/")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "index.html" })).toHaveAttribute("href", "/api/cards/c1/mockup/index.html");
  });

  it("shows no Mockup look-back for a skipped lane, even when asked for by address", () => {
    page(specCard, "/cards/c1?lane=mockup");
    expect(screen.queryByText(/Looking back/)).toBeNull();
  });
});

describe("the card page's top band", () => {
  const kept = { ...specCard, branch: "hive/bigger-font-1", worktreePath: "/repo/.claude/worktrees/bigger-font-1" };

  it("has no breadcrumb, and keeps the branch and path inside the title's hover card", () => {
    page(kept, "/cards/c1");
    expect(screen.queryByRole("link", { name: "Board" })).toBeNull();
    expect(screen.queryByText(/›/)).toBeNull();
    const tooltip = screen.getByRole("tooltip");
    expect(within(tooltip).getByText("hive/bigger-font-1")).toBeInTheDocument();
    expect(within(tooltip).getByText("/repo/.claude/worktrees/bigger-font-1")).toBeInTheDocument();
    expect(screen.getAllByText("hive/bigger-font-1")).toHaveLength(1);
    expect(screen.getAllByText("/repo/.claude/worktrees/bigger-font-1")).toHaveLength(1);
  });

  it("puts the lane strip and the card's ☰ menu in one group beside the title's, inside one band", () => {
    page(kept, "/cards/c1");
    const strip = screen.getByRole("list", { name: "Lanes" });
    const menu = screen.getByRole("button", { name: "Card menu" });
    const endGroup = strip.parentElement!;
    expect(menu.parentElement!.parentElement).toBe(endGroup);
    expect(screen.queryByRole("button", { name: "Delete card" })).toBeNull();
    const titleGroup = screen.getByRole("heading", { level: 1, name: "T" }).closest("div")!.parentElement!;
    expect(titleGroup).not.toBe(endGroup);
    expect(titleGroup.parentElement).toBe(endGroup.parentElement);
  });

  it("puts Sessions with their count and Tokens in the ☰ menu after the lane strip, and only Delete card at 0", () => {
    page({ ...kept, sessionCount: 7 }, "/cards/c1");
    vi.spyOn(api, "tokens").mockResolvedValue({ lanes: [] });
    expect(screen.queryByRole("link", { name: /^Sessions/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Card menu" }));
    expect(screen.getByRole("link", { name: /^Sessions\s*7/ })).toHaveAttribute("href", "/cards/c1/sessions");
    expect(screen.getByRole("link", { name: /^Tokens/ })).toHaveAttribute("href", "/cards/c1/tokens");
    cleanup();
    page({ ...kept, sessionCount: 0 }, "/cards/c1");
    fireEvent.click(screen.getByRole("button", { name: "Card menu" }));
    expect(screen.queryByRole("link", { name: /^Sessions/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete card" })).toBeInTheDocument();
  });

  it("shows the queue place beside the Working pill in the top band", () => {
    vi.spyOn(api, "shipPlan").mockResolvedValue({
      base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
    });
    page({ ...kept, lane: "ship", state: "working", queuePlace: 2 }, "/cards/c1");
    expect(screen.getByText("Working")).toBeInTheDocument();
    // In Ship the place is said once, in the bar's line, not by the band
    expect(screen.getAllByText("Queued · 2nd. It lands when its turn comes.")).toHaveLength(1);
  });

  it("leaves the title plain on an idea and on a landed card", () => {
    page({ ...specCard, lane: "ideas", pastChats: {} }, "/cards/c1");
    expect(screen.getByRole("heading", { level: 1, name: "T" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "T" })).toBeNull();
    expect(screen.queryByText("Click to copy the path")).toBeNull();
  });

  it("leaves the title plain on a landed card too", () => {
    page(done({}), "/cards/c1");
    expect(screen.queryByRole("button", { name: "T" })).toBeNull();
    expect(screen.queryByText("Click to copy the path")).toBeNull();
    expect(screen.queryByText("Needs you")).toBeNull();
  });

  it("opens the delete confirm in the strip's group, after the strip", () => {
    page(kept, "/cards/c1");
    const endGroup = screen.getByRole("list", { name: "Lanes" }).parentElement!;
    fireEvent.click(screen.getByRole("button", { name: "Card menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete card" }));
    const confirm = screen.getByRole("group", { name: "Delete this card" });
    expect(confirm.parentElement).toBe(endGroup);
    expect(endGroup.lastElementChild).toBe(confirm);
  });
});

describe("the card page's chat panels", () => {
  it("frames the chat in a chat lane, with Good in the bar and not in the reply form in Refine", () => {
    show({ lane: "refine" });
    expect(screen.getByRole("log").closest("[data-framed]")).not.toBeNull();
    expect(within(replyForm()).queryByRole("button", { name: "Good · on to Mockup" })).toBeNull();
    expect(laneBar().getByRole("button", { name: "Good · on to Mockup" })).toBeInTheDocument();
  });

  // docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, How to verify 1.
  it("gives a running Build card the side layout, with Stop once, in the bar, and none in the chat", () => {
    show({ lane: "build", state: "working", turnRunning: true });
    const chatPanel = screen.getByRole("log").closest("section")!;
    expect(chatPanel.parentElement).toHaveAttribute("data-layout", "side");
    onceOnPage("Stop");
    expect(laneBar().getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(within(chatPanel).queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("frames Ship's Landing chat, like Plan, Build and Check", async () => {
    vi.spyOn(api, "shipPlan").mockResolvedValue({
      base: "origin/main",
      uncommitted: [],
      unpushed: 0,
      tests: "npm test",
      noTestsReason: null,
      checkoutBlocks: false,
      wouldQueue: null,
    });
    show({ lane: "ship" });
    await laneBar().findByRole("button", { name: "Land on main" });
    expect(screen.getByRole("log").closest("[data-framed]")).not.toBeNull();
    for (const lane of ["plan", "build", "check"] as const) {
      cleanup();
      show({ lane });
      expect(screen.getByRole("log").closest("[data-framed]"), lane).not.toBeNull();
    }
  });
});

describe("the card page's project label", () => {
  it("puts the project's mark and name before the title, and the hover card still names the project", () => {
    page({ ...specCard, projectName: "flux-app", projectColor: "orange", projectIcon: "bee", worktreePath: "/r/w", branch: "hive/x" }, "/cards/c1");
    const label = screen.getByTitle("flux-app");
    const mark = label.querySelector("[data-project-color]")!;
    expect(mark).toHaveAttribute("data-project-color", "orange");
    expect(mark).toHaveAttribute("data-size", "md");
    expect(mark.querySelector('svg[data-icon="projects.bee"]')).not.toBeNull();
    expect(label).toHaveTextContent("flux-app");
    const title = screen.getByRole("button", { name: specCard.title });
    expect(label.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole("tooltip")).getByText("flux-app")).toBeInTheDocument();
  });
});

// docs/specs/2026-11-28-back-to-for-you-after-a-lane-action.md
describe("back to For you after a lane action", () => {
  type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
  const deferred = <T,>(): Deferred<T> => {
    let resolve: (value: T) => void = () => {};
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  };
  const entry = (kind: ForYouItem["kind"], lane: CardDetail["lane"]): ForYouItem => ({
    card: { id: "c1", projectId: "p1", title: "T", lane, state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] },
    projectName: "m",
    projectColor: "blue",
    projectIcon: "anchor",
    since: new Date().toISOString(),
    kind,
    text: "Waiting for you",
    pending: null,
    actions: [],
    app: null,
    once: null,
    mockup: null,
    whatYouGet: null,
    idea: null,
  });
  const cleanPlan: ShipPlan = {
    base: "origin/main",
    uncommitted: [],
    unpushed: 0,
    tests: "npm test",
    noTestsReason: null,
    checkoutBlocks: false,
    wouldQueue: null,
  };
  const errorLine = (...actions: ErrorAction[]) =>
    ({ kind: "error", id: "e1", at: "t", message: "The turn failed.", actions }) as const;
  const refineCard: CardDetail = { ...detail, lane: "refine", brief: specCard.brief, chat: [chat("product-owner", "Ready when you are.", "p1")] };
  const tryItCard: CardDetail = { ...specCard, lane: "tryit", spec: { ...specCard.spec!, review: "fresh" }, chat: [] };
  // A finished setup, so Land on main and Accept & land on main ask nothing first
  // (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
  const finishedSetup: CardDetail["setup"] = {
    status: "done", reason: null, copied: [], leftOut: [], installed: "", start: [], test: "npm test", shared: [], notes: "",
  };

  let go: (to: string) => void = () => {};
  function Nav() {
    const navigate = useNavigate();
    go = (to) => void navigate(to);
    return null;
  }
  function Where() {
    return <p data-testid="where">{useLocation().pathname}</p>;
  }
  const where = () => screen.getByTestId("where").textContent;

  /** The card page inside the app's providers, with a stand-in For you page unless one is given. */
  function open(card: CardDetail, opts: { url?: string; state?: unknown; forYou?: ReactNode } = {}) {
    const { url = "/cards/c1", forYou = <p>Home page</p> } = opts;
    // An explicit `state: undefined` is a visit with no state, not a default.
    const state = "state" in opts ? opts.state : FROM_FOR_YOU;
    liveCard.current = { detail: card, streaming: "", activity: null, activityWait: false };
    const [pathname, search = ""] = url.split("?");
    // For you's In progress column loads the board: an empty one here, so nothing reaches fetch.
    vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] });
    // ThemeProvider, outermost as in main.tsx.
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[{ pathname, search: search ? `?${search}` : "", state }]}>
          <ForYouProvider>
            <Nav />
            <Where />
            <Routes>
              <Route path="/cards/:id" element={<Card />} />
              <Route path="/" element={forYou} />
            </Routes>
          </ForYouProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
  }

  it("goes back to For you after Good, once the list has reloaded, and the card isn't listed (How to verify 1)", async () => {
    const reloaded = deferred<{ items: ForYouItem[] }>();
    const forYou = vi
      .spyOn(api, "forYou")
      .mockResolvedValueOnce({ items: [entry("your-turn", "refine")] })
      .mockReturnValueOnce(reloaded.promise);
    const good = vi.spyOn(api, "good").mockResolvedValue({} as never);
    open(refineCard, { forYou: <ForYou /> });
    await waitFor(() => expect(forYou).toHaveBeenCalledTimes(1));
    await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Good · on to Mockup" })));
    expect(good).toHaveBeenCalledWith("c1", { skipMockup: false });
    expect(forYou).toHaveBeenCalledTimes(2);
    // The reload is held: still on the card.
    expect(where()).toBe("/cards/c1");
    expect(screen.getByRole("heading", { name: "Product owner" })).toBeInTheDocument();
    await act(async () => reloaded.resolve({ items: [] }));
    expect(where()).toBe("/");
    const list = document.querySelector("main > div:last-child")!;
    expect(list.children).toHaveLength(0);
    expect(screen.queryByText(/Nothing is waiting/)).toBeNull();
    expect(screen.queryByText("m · T")).toBeNull();
  });

  it("keeps the memory while looking back at a lane, and goes back to For you after Review (How to verify 2)", async () => {
    for (const way of ["Back to Spec link", "Spec in the strip"]) {
      const forYou = vi
        .spyOn(api, "forYou")
        .mockResolvedValueOnce({ items: [entry("your-turn", "spec")] })
        .mockResolvedValueOnce({ items: [] });
      vi.spyOn(api, "review").mockResolvedValue({} as never);
      open(specCard, { forYou: <ForYou /> });
      await waitFor(() => expect(forYou).toHaveBeenCalledTimes(1));
      const strip = screen.getByRole("list", { name: "Lanes" });
      fireEvent.click(within(strip).getByRole("link", { name: "Refine" }));
      expect(screen.getByText(/Looking back at Refine/)).toBeInTheDocument();
      if (way === "Back to Spec link") fireEvent.click(screen.getByRole("link", { name: "Back to Spec" }));
      else fireEvent.click(within(strip).getByRole("link", { name: "Spec, Needs you" }));
      expect(screen.queryByText(/Looking back/)).toBeNull();
      await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Review" })));
      await waitFor(() => expect(where()).toBe("/"));
      expect(forYou).toHaveBeenCalledTimes(2);
      const list = document.querySelector("main > div:last-child")!;
      expect(list.children).toHaveLength(0);
      expect(screen.queryByText(/Nothing is waiting/)).toBeNull();
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it("lands on a fresh For you after Accept, with the card as Ship · land on main from the first render (How to verify 3)", async () => {
    const firstRender: string[][] = [];
    function FirstRender() {
      const { items } = useForYou();
      const seen = useRef(false);
      if (!seen.current) {
        seen.current = true;
        firstRender.push(items.map(tagText));
      }
      return <ForYou />;
    }
    vi.spyOn(api, "forYou")
      .mockResolvedValueOnce({ items: [entry("try-it", "tryit")] })
      .mockResolvedValueOnce({ items: [entry("land", "ship")] });
    vi.spyOn(api, "accept").mockResolvedValue({} as never);
    open(tryItCard, { forYou: <FirstRender /> });
    await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Accept" })));
    await waitFor(() => expect(where()).toBe("/"));
    expect(firstRender).toEqual([["Ship · land on main"]]);
    expect(screen.getByText("Ship · land on main")).toBeInTheDocument();
  });

  // docs/changelog/2026-12-10-upstream-through-013e445.md, Accept & land on main
  it("accepts and lands at once from the lane bar, with no confirm, and goes back to Home", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    open({ ...tryItCard, setup: finishedSetup });
    await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Accept & land on main" })));
    expect(accept).toHaveBeenCalledWith("c1", { land: true });
    await waitFor(() => expect(where()).toBe("/"));
  });

  it("asks Land with no tests? on a Ship card with no finished setup, and sends untested on confirm", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(cleanPlan);
    const land = vi.spyOn(api, "land").mockResolvedValue({ ok: true });
    open({ ...detail, lane: "ship", setup: null });
    await waitFor(() => expect(laneBar().getByRole("button", { name: "Land on main" })).toBeEnabled());
    await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Land on main" })));
    const row = await screen.findByRole("group", { name: "Confirm Land on main" });
    expect(row).toHaveTextContent("Land with no tests? The setup didn't finish.");
    expect(land).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(row).getByRole("button", { name: "Land on main" })));
    expect(land).toHaveBeenCalledWith("c1", false, false, true);
  });

  it("asks on Accept & land on main with no finished setup and sends land and untested; Cancel calls nothing", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    open({ ...tryItCard, setup: null });
    await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Accept & land on main" })));
    const row = await screen.findByRole("group", { name: "Confirm Accept & land on main" });
    expect(row).toHaveTextContent("Land with no tests? The setup didn't finish.");
    await act(async () => fireEvent.click(within(row).getByRole("button", { name: "Cancel" })));
    expect(accept).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Accept & land on main" })));
    const again = await screen.findByRole("group", { name: "Confirm Accept & land on main" });
    await act(async () => fireEvent.click(within(again).getByRole("button", { name: "Accept & land on main" })));
    expect(accept).toHaveBeenCalledWith("c1", { land: true, untested: true });
  });

  it("stays on the card with the refusal when Accept & land on main is refused", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "accept").mockRejectedValue(new Error("Your local main has 1 commit that isn't on origin."));
    open({ ...tryItCard, setup: finishedSetup });
    await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Accept & land on main" })));
    expect(await laneBar().findByRole("alert")).toHaveTextContent("isn't on origin");
    expect(where()).toBe("/cards/c1");
  });

  it("stays on the card with the refusal when Land on main is refused (How to verify 4)", async () => {
    const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("land", "ship")] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(cleanPlan);
    const land = vi
      .spyOn(api, "land")
      .mockRejectedValue(new Error("The card's worktree has uncommitted work. Commit it, or discard it and land."));
    open({ ...detail, lane: "ship", setup: finishedSetup });
    const button = await laneBar().findByRole("button", { name: "Land on main" });
    await waitFor(() => expect(button).toBeEnabled());
    await act(async () => fireEvent.click(button));
    expect(land).toHaveBeenCalledWith("c1");
    expect(await laneBar().findByRole("alert")).toHaveTextContent("uncommitted work");
    expect(where()).toBe("/cards/c1");
    expect(forYou).toHaveBeenCalledTimes(1);
  });

  it("stays on a card opened from the board or a typed address (How to verify 5)", async () => {
    for (const state of [null, undefined, { from: "board" }]) {
      const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [entry("your-turn", "refine")] });
      const good = vi.spyOn(api, "good").mockResolvedValue({} as never);
      open(refineCard, { state });
      await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Good · on to Mockup" })));
      expect(good).toHaveBeenCalledTimes(1);
      expect(where()).toBe("/cards/c1");
      expect(forYou).toHaveBeenCalledTimes(1);
      cleanup();
      vi.restoreAllMocks();
    }
  });

  const mockupCard: CardDetail = {
    ...detail,
    lane: "mockup",
    mockup: { folder: "docs/mockups/c1", current: { kind: "pages", page: "docs/mockups/c1/index.html" }, kept: null, files: ["index.html"] },
  };
  const goesBack: { action: string; card: CardDetail; call: keyof typeof api; args: unknown[]; before?: () => void }[] = [
    { action: "Good · skip to Spec", card: refineCard, call: "good", args: ["c1", { skipMockup: true }] },
    { action: "Good · keep in docs/mockups", card: mockupCard, call: "good", args: ["c1", { keep: true }] },
    { action: "Good · don't keep", card: mockupCard, call: "good", args: ["c1", { keep: false }] },
    { action: "Sign off", card: { ...specCard, spec: { ...specCard.spec!, review: "fresh" } }, call: "signoff", args: ["c1"] },
    {
      action: "Send back",
      card: tryItCard,
      call: "feedback",
      args: ["c1", "The label overlaps."],
      before: () =>
        fireEvent.change(screen.getByRole("textbox", { name: "What you found" }), { target: { value: "The label overlaps." } }),
    },
    { action: "Retry", card: { ...tryItCard, chat: [errorLine("retry")] }, call: "retry", args: ["c1"] },
    { action: "Land on main", card: { ...detail, lane: "ship", setup: finishedSetup }, call: "land", args: ["c1"] },
    { action: "Back to Try it", card: { ...detail, lane: "ship" }, call: "backToTryIt", args: ["c1"] },
    { action: "Retry", card: { ...detail, lane: "plan", chat: [errorLine("retry", "back-to-spec")] }, call: "retry", args: ["c1"] },
    { action: "Back to Spec", card: { ...detail, lane: "build", chat: [errorLine("retry", "back-to-spec")] }, call: "backToSpec", args: ["c1"] },
    { action: "Back to Build", card: { ...detail, lane: "check", chat: [errorLine("back-to-build", "move-on")] }, call: "backToBuild", args: ["c1"] },
    { action: "Move on", card: { ...detail, lane: "check", chat: [errorLine("back-to-build", "move-on")] }, call: "moveOn", args: ["c1"] },
    { action: "Review", card: { ...specCard, chat: [errorLine("review")] }, call: "review", args: ["c1"] },
  ];

  it.each(goesBack)("goes back to For you after $action in $card.lane", async ({ action, card, call, args, before }) => {
    const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    const spy = vi.spyOn(api, call as "retry").mockResolvedValue({} as never);
    vi.spyOn(api, "shipPlan").mockResolvedValue(cleanPlan);
    open(card);
    before?.();
    const buttons = await screen.findAllByRole("button", { name: action });
    // Review on a Spec card with an error line shows twice: the bar's and the line's. The line's is the last.
    const button = buttons.at(-1)!;
    await waitFor(() => expect(button).toBeEnabled());
    await act(async () => fireEvent.click(button));
    expect(spy).toHaveBeenCalledWith(...args);
    await waitFor(() => expect(where()).toBe("/"));
    expect(forYou).toHaveBeenCalledTimes(2);
  });

  it("goes back to For you after Discard them and land", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue({ ...cleanPlan, uncommitted: ["?? notes.txt"] });
    const land = vi.spyOn(api, "land").mockResolvedValue({ ok: true });
    open({ ...detail, lane: "ship", setup: finishedSetup });
    const button = await laneBar().findByRole("button", { name: "Discard them and land" });
    await waitFor(() => expect(button).toBeEnabled());
    await act(async () => fireEvent.click(button));
    expect(land).toHaveBeenCalledWith("c1", true);
    await waitFor(() => expect(where()).toBe("/"));
  });

  it("stays on the card after Stop, Send, answering a question and Try it's app Start", async () => {
    const question: PendingItem = {
      id: "q1",
      kind: "question",
      questions: [{ question: "Round up or down?", header: "Size", multiSelect: false, options: [{ label: "Up", description: "" }] }],
    };
    const setupDone: CardDetail["setup"] = {
      status: "done",
      reason: null,
      copied: [],
      leftOut: [],
      installed: "npm ci",
      start: [{ what: "app", command: "npm run dev", dir: ".", port: 5230, url: "http://localhost:5230" }],
      test: "npm test",
      shared: [],
      notes: "",
    };
    const cases: {
      name: string;
      card: CardDetail;
      prepare?: () => void;
      press: () => void;
      spy: () => ReturnType<typeof vi.spyOn>;
    }[] = [
      {
        name: "Stop in a running Plan card's footer",
        card: { ...detail, lane: "plan", state: "working", turnRunning: true },
        press: () => fireEvent.click(laneBar().getByRole("button", { name: "Stop" })),
        spy: () => vi.spyOn(api, "stop").mockResolvedValue({} as never),
      },
      {
        name: "Stop in Refine's bar",
        card: { ...refineCard, state: "working", turnRunning: true },
        press: () => fireEvent.click(laneBar().getByRole("button", { name: "Stop" })),
        spy: () => vi.spyOn(api, "stop").mockResolvedValue({} as never),
      },
      {
        name: "Send in Refine's chat",
        card: refineCard,
        prepare: () =>
          fireEvent.change(screen.getByRole("textbox", { name: "Your reply" }), { target: { value: "Per printer." } }),
        press: () => fireEvent.click(screen.getByRole("button", { name: "Send" })),
        spy: () => vi.spyOn(api, "sendMessage").mockResolvedValue({} as never),
      },
      {
        name: "answering a pending question",
        card: { ...detail, lane: "plan", pending: question },
        prepare: () => fireEvent.click(screen.getByRole("button", { name: "Up" })),
        press: () => fireEvent.click(screen.getByRole("button", { name: "Send" })),
        spy: () => vi.spyOn(api, "answer").mockResolvedValue({} as never),
      },
      {
        name: "Try it's app Start",
        card: { ...tryItCard, setup: setupDone },
        press: () => fireEvent.click(screen.getByRole("button", { name: "Start" })),
        spy: () => vi.spyOn(api, "appStart").mockResolvedValue({} as never),
      },
    ];
    for (const { name, card, prepare, press, spy } of cases) {
      const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
      const called = spy();
      open(card);
      prepare?.();
      await act(async () => press());
      expect(called, name).toHaveBeenCalled();
      await act(async () => {});
      expect(where(), name).toBe("/cards/c1");
      expect(forYou, name).toHaveBeenCalledTimes(1);
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it("doesn't go back when Good's answer arrives after you went to another page or card", async () => {
    for (const elsewhere of ["/board", "/cards/c2"]) {
      const answered = deferred<unknown>();
      const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
      vi.spyOn(api, "good").mockReturnValue(answered.promise as never);
      open(refineCard);
      await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Good · on to Mockup" })));
      act(() => go(elsewhere));
      await act(async () => answered.resolve({}));
      await act(async () => {});
      expect(where(), elsewhere).toBe(elsewhere);
      expect(forYou, elsewhere).toHaveBeenCalledTimes(1);
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it("doesn't go back when the list's reload arrives after you went to another page or card", async () => {
    for (const elsewhere of ["/board", "/cards/c2"]) {
      const reloaded = deferred<{ items: ForYouItem[] }>();
      vi.spyOn(api, "forYou").mockResolvedValueOnce({ items: [] }).mockReturnValueOnce(reloaded.promise);
      vi.spyOn(api, "good").mockResolvedValue({} as never);
      open(refineCard);
      await act(async () => fireEvent.click(laneBar().getByRole("button", { name: "Good · on to Mockup" })));
      expect(where()).toBe("/cards/c1");
      act(() => go(elsewhere));
      await act(async () => reloaded.resolve({ items: [] }));
      expect(where(), elsewhere).toBe(elsewhere);
      cleanup();
      vi.restoreAllMocks();
    }
  });
});

// docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md
describe("the lane bar, once (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Lane actions once)", () => {
  const before = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const clean: ShipPlan = {
    base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
  };
  const err = (...actions: ErrorAction[]) =>
    ({ kind: "error", id: "e1", at: "t", message: "The turn failed.", actions }) as const;
  const refine: CardDetail = { ...detail, lane: "refine", brief: specCard.brief, chat: [chat("product-owner", "Ready.", "p1")] };

  it("Refine: Good sits above the Brief in the bar, once", () => {
    show({ ...refine });
    const group = screen.getByRole("group", { name: "Lane actions" });
    expect(before(group, screen.getByRole("heading", { name: "Brief" }))).toBe(true);
    expect(group.closest("section")).toBeNull();
    expect(laneBar().getByRole("button", { name: "Good · on to Mockup" })).toBeEnabled();
    expect(laneBar().getByRole("button", { name: "Good · skip to Spec" })).toBeEnabled();
    onceOnPage("Good · on to Mockup", "Good · skip to Spec");
  });

  it("Refine with no brief: both Goods are greyed in the bar, once, with the reason shown once", () => {
    show({ ...refine, brief: null });
    expect(laneBar().getByRole("button", { name: "Good · on to Mockup" })).toBeDisabled();
    expect(laneBar().getByRole("button", { name: "Good · skip to Spec" })).toBeDisabled();
    onceOnPage("Good · on to Mockup", "Good · skip to Spec");
    expect(laneBar().getByText(NO_BRIEF)).toBeInTheDocument();
    expect(screen.getAllByText(NO_BRIEF)).toHaveLength(1);
  });

  it("Refine with a brief: both Goods are enabled and no brief reason shows", () => {
    show({ ...refine });
    expect(laneBar().getByRole("button", { name: "Good · on to Mockup" })).toBeEnabled();
    expect(laneBar().getByRole("button", { name: "Good · skip to Spec" })).toBeEnabled();
    expect(screen.queryByText(NO_BRIEF)).toBeNull();
  });

  it("Refine with a turn running: the bar alone shows Stop and the greyed Goods, with the reason once under it", () => {
    show({ ...refine, state: "working", turnRunning: true });
    expect(laneBar().getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(laneBar().getByRole("button", { name: "Good · on to Mockup" })).toBeDisabled();
    expect(laneBar().getByRole("button", { name: "Good · skip to Spec" })).toBeDisabled();
    expect(laneBar().getByText("Wait for the product owner to finish")).toBeInTheDocument();
    expect(screen.getAllByText("Wait for the product owner to finish")).toHaveLength(1);
    onceOnPage("Stop", "Good · on to Mockup", "Good · skip to Spec");
    expect([...replyForm().querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Send"]);
  });

  describe("Spec (How to verify 2)", () => {
    const spec = specCard.spec!;

    it("puts the state line and the three buttons in the bar, outside the Spec panel, once", () => {
      show({ ...specCard });
      const group = screen.getByRole("group", { name: "Lane actions" });
      const panel = screen.getByRole("heading", { name: "Spec" }).closest("section")!;
      expect(panel.contains(group)).toBe(false);
      expect(laneBar().getByRole("status")).toHaveTextContent("No review yet");
      for (const name of ["Review", "Review & sign off", "Sign off"]) {
        expect(laneBar().getByRole("button", { name })).toBeInTheDocument();
      }
      onceOnPage("Review", "Review & sign off", "Sign off");
      // The state line is the bar's alone.
      expect(screen.getAllByRole("status")).toHaveLength(1);
    });

    it("joins the writer's ready and the review's state in one status line", () => {
      show({ ...specCard, turnStatus: { status: "ready", waitingFor: null }, spec: { ...spec, review: "fresh" } });
      expect(screen.getAllByRole("status")).toHaveLength(1);
      expect(laneBar().getByRole("status")).toHaveTextContent("Spec ready·Reviewed: you can sign off");
    });

    it("draws neither the review state nor the three buttons before the spec is written, and no bar without Stop or Retry", () => {
      for (const early of [{ ...spec, text: null }, null]) {
        show({ ...specCard, spec: early });
        // Pause ends the bar in every lane from Refine to Ship (docs/specs/2026-12-04-pause-a-card.md).
        expect(laneBar().getAllByRole("button").map((b) => b.textContent)).toEqual(["Pause"]);
        expect(screen.queryByRole("status")).toBeNull();
        for (const name of ["Review", "Review & sign off", "Sign off"]) {
          expect(screen.queryByRole("button", { name })).toBeNull();
        }
        cleanup();
      }
      show({ ...specCard, spec: { ...spec, text: null }, state: "working", turnRunning: true });
      expect(laneBar().getByRole("button", { name: "Stop" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
      expect(screen.queryByRole("status")).toBeNull();
      cleanup();
      show({ ...specCard, spec: { ...spec, text: null }, chat: [err("retry")] });
      expect(laneBar().getByRole("button", { name: "Retry" })).toBeInTheDocument();
      expect(laneBar().queryByRole("button", { name: "Review" })).toBeNull();
    });

    it("keeps the bar and the Spec panel's title out of the spec's scrolling body", () => {
      show({ ...specCard });
      const panel = screen.getByRole("heading", { name: "Spec" }).closest("section")!;
      const text = screen.getByRole("heading", { name: "The spec" });
      const body = [...panel.children].find((child) => child.contains(text))!;
      expect(body).toBeDefined();
      expect(body.contains(screen.getByRole("group", { name: "Lane actions" }))).toBe(false);
      expect(body.contains(screen.getByRole("heading", { name: "Spec" }))).toBe(false);
    });
  });

  describe("Try it (How to verify 3)", () => {
    const tryit: CardDetail = {
      ...specCard,
      lane: "tryit",
      spec: { ...specCard.spec!, text: "# T\n\n## Outcome\n\n- You get a button\n", review: "fresh" },
      chat: [chat("spec-writer", "Reading your words.", "t1")],
      setup: {
        status: "done", reason: null, copied: [], leftOut: [], installed: "npm ci",
        start: [{ what: "app", command: "npm run dev", dir: ".", port: 5230, url: "http://localhost:5230" }],
        test: "npm test", shared: [], notes: "",
      },
      apps: [{ what: "app", port: 5230, url: "http://localhost:5230", state: "running", reason: null, output: [] }],
      check: { round: 1, summary: "All fine", bugs: [] },
      build: { summary: "Built it", departures: [], files: [] } as CardDetail["build"],
      plan: { summary: "The plan", steps: [], chunks: [], tests: [] } as unknown as CardDetail["plan"],
    };

    it("puts your call on the left with the box and Send back, and the bar, the app, the Test guide and Check, Build and Plan folded on the right", () => {
      show(tryit);
      const left = screen.getByRole("heading", { name: "Your call" }).closest("section")!;
      expect(within(left).getByText("Reading your words.")).toBeInTheDocument();
      expect(within(left).getByRole("textbox", { name: "What you found" })).toBeInTheDocument();
      expect(within(left).getByRole("button", { name: "Send back" })).toBeInTheDocument();
      expect(within(left).queryByRole("button", { name: "Accept" })).toBeNull();
      const group = screen.getByRole("group", { name: "Lane actions" });
      expect(left.contains(group)).toBe(false);
      const link = screen.getByRole("link", { name: "http://localhost:5230" });
      const guide = screen.getByRole("heading", { name: "Test guide" });
      const fold = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
      expect(left.contains(link)).toBe(false);
      expect(left.contains(guide)).toBe(false);
      const order = [group, link, guide, fold("Check"), fold("Build"), fold("Plan")];
      for (let i = 0; i < order.length - 1; i++) expect(before(order[i]!, order[i + 1]!), `step ${i}`).toBe(true);
      for (const name of ["Check", "Build", "Plan"]) expect(fold(name)).toHaveAttribute("aria-expanded", "false");
    });

    // How to verify 2: one button is the bar's lit main one, and Send back shows only under the feedback box, plain.
    // Since docs/changelog/2026-12-10-upstream-through-013e445.md that button is Accept & land on main.
    it("lights Accept & land on main in the bar, and draws Send back once, under the box, not primary", () => {
      show(tryit);
      expect(laneBar().getByRole("button", { name: "Accept & land on main" })).toBeEnabled();
      expect(laneBar().getByRole("button", { name: "Accept & land on main" })).toHaveAttribute("data-variant", "primary");
      expect(laneBar().getByRole("button", { name: "Accept" })).toBeEnabled();
      expect(laneBar().getByRole("button", { name: "Accept" })).not.toHaveAttribute("data-variant", "primary");
      expect(laneBar().queryByRole("button", { name: "Send back" })).toBeNull();
      onceOnPage("Accept & land on main", "Accept", "Send back");
      const box = screen.getByRole("textbox", { name: "What you found" });
      const send = screen.getByRole("button", { name: "Send back" });
      expect(before(box, send)).toBe(true);
      expect(send).not.toHaveAttribute("data-variant", "primary");
    });

    it("enables Send back under the box once you type", async () => {
      show(tryit);
      const left = within(screen.getByRole("heading", { name: "Your call" }).closest("section")!);
      expect(left.getByRole("button", { name: "Send back" })).toBeDisabled();
      await userEvent.type(left.getByRole("textbox", { name: "What you found" }), "It crashes");
      expect(left.getByRole("button", { name: "Send back" })).toBeEnabled();
    });

    // docs/changelog/2026-12-24-pieces-that-met.md
    it("keeps what you write while Send back is on its way", async () => {
      let done = () => {};
      const feedback = vi.spyOn(api, "feedback").mockReturnValue(new Promise((resolve) => (done = () => resolve(undefined as never))));
      show(tryit);
      const box = screen.getByRole("textbox", { name: "What you found" });
      await userEvent.type(box, "It crashes.");
      await userEvent.click(screen.getByRole("button", { name: "Send back" }));
      expect(feedback).toHaveBeenCalledWith("c1", "It crashes.");
      await userEvent.type(box, " And the label overlaps.");
      done();
      await waitFor(() => expect(screen.getByRole("button", { name: "Send back" })).toBeEnabled());
      expect(box).toHaveValue("It crashes. And the label overlaps.");
    });

    it("says the keeper is reading once, in the log, with your words in the box's place", () => {
      show({
        ...tryit,
        turnRunning: true,
        sendBack: { text: "The slider should be a dropdown." },
        chat: [chat("hive", "The spec keeper is reading your feedback.", "n1")],
      });
      const left = within(screen.getByRole("heading", { name: "Your call" }).closest("section")!);
      expect(left.getAllByText(/The spec keeper is reading your feedback/)).toHaveLength(1);
      expect(left.getByText("The slider should be a dropdown.")).toBeInTheDocument();
      expect(left.queryByRole("textbox", { name: "What you found" })).toBeNull();
    });

    it("sends the words from Send back under the box", async () => {
      const feedback = vi.spyOn(api, "feedback").mockResolvedValue({} as never);
      show(tryit);
      await userEvent.type(screen.getByRole("textbox", { name: "What you found" }), "It crashes");
      await userEvent.click(screen.getByRole("button", { name: "Send back" }));
      expect(feedback).toHaveBeenCalledWith("c1", "It crashes");
      await waitFor(() => expect(screen.getByRole("textbox", { name: "What you found" })).toHaveValue(""));
    });

    describe("ticks write into the box", () => {
      const verifying: CardDetail = {
        ...tryit,
        spec: {
          ...tryit.spec!,
          text: "# T\n\n## Outcome\n\n**How to verify:**\n\n- **Starts:** it starts.\n- Second thing. More words.\n- Third.\n",
        },
      };
      const box = () => screen.getByRole("textbox", { name: "What you found" }) as HTMLTextAreaElement;
      const fail = (n: number) => screen.getAllByRole("button", { name: "Fail" })[n - 1]!;

      it("writes a Fail as its own line, focuses the box with the cursor at its end, and unmarking removes it", async () => {
        vi.spyOn(api, "setTick").mockResolvedValue({ ok: true });
        show(verifying);
        await userEvent.click(fail(1));
        expect(box()).toHaveValue("✗ 1. Starts — ");
        expect(box()).toHaveFocus();
        expect(box().selectionStart).toBe(box().value.length);
        await userEvent.click(fail(1));
        expect(box()).toHaveValue("");
      });

      it("keeps an edited line, and removes the line when a Fail turns into a Pass", async () => {
        vi.spyOn(api, "setTick").mockResolvedValue({ ok: true });
        show(verifying);
        await userEvent.click(fail(1));
        await userEvent.type(box(), "it hangs");
        await userEvent.click(fail(1));
        expect(box()).toHaveValue("✗ 1. Starts — it hangs");
        await userEvent.click(fail(2));
        expect(box()).toHaveValue("✗ 1. Starts — it hangs\n✗ 2. Second thing. — ");
        await userEvent.click(screen.getAllByRole("button", { name: "Pass" })[1]!);
        expect(box()).toHaveValue("✗ 1. Starts — it hangs");
      });

      it("turns In your feedback into Not in your feedback when the line is deleted, and Add it again puts it back", async () => {
        vi.spyOn(api, "setTick").mockResolvedValue({ ok: true });
        show(verifying);
        await userEvent.click(fail(1));
        expect(screen.getByText("In your feedback")).toBeInTheDocument();
        await userEvent.clear(box());
        expect(screen.getByText(/Not in your feedback\./)).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Add it again" }));
        expect(box()).toHaveValue("✗ 1. Starts — ");
        expect(box()).toHaveFocus();
        expect(screen.getByText("In your feedback")).toBeInTheDocument();
      });

      it("starts the box with a line for each failed bullet in list order, skipping ticks that match no bullet", () => {
        show({
          ...verifying,
          ticks: { "it starts.": "pass", "Third.": "fail", "**Starts:** it starts.": "fail", "A bullet that is gone": "fail" },
        });
        expect(box()).toHaveValue("✗ 1. Starts — \n✗ 3. Third. — ");
      });

      it("starts the box empty while Send back words are stored", () => {
        show({ ...verifying, ticks: { "Third.": "fail" }, sendBack: { text: "It crashes." } });
        expect(box()).toHaveValue("");
      });
    });
  });

  describe("Ship (How to verify 4)", () => {
    const ship: CardDetail = { ...detail, lane: "ship", chat: [chat("spec-writer", "Landing it.", "l1")] };

    it("puts the framed Landing chat on the left, and Land on main and Back to Try it in the bar above what landing will do", async () => {
      vi.spyOn(api, "shipPlan").mockResolvedValue(clean);
      show(ship);
      const will = await screen.findByRole("heading", { name: "Land on main will:" });
      const left = screen.getByRole("heading", { name: "Landing" }).closest("section")!;
      expect(left.contains(screen.getByRole("log"))).toBe(true);
      expect(screen.getByRole("log").closest("[data-framed]")).not.toBeNull();
      const group = screen.getByRole("group", { name: "Lane actions" });
      expect(left.contains(group)).toBe(false);
      expect(laneBar().getByRole("button", { name: "Land on main" })).toBeInTheDocument();
      expect(laneBar().getByRole("button", { name: "Back to Try it" })).toBeInTheDocument();
      expect(before(group, will)).toBe(true);
      expect(left.contains(will)).toBe(false);
    });

    it("says a queued card's place in the bar", async () => {
      vi.spyOn(api, "shipPlan").mockResolvedValue(clean);
      show({ ...ship, state: "working", queuePlace: 2 });
      await screen.findByRole("heading", { name: "Land on main will:" });
      expect(laneBar().getByText("Queued · 2nd. It lands when its turn comes.")).toBeInTheDocument();
      expect(laneBar().getByRole("button", { name: "Land on main" })).toBeDisabled();
      expect(laneBar().getByRole("button", { name: "Leave the queue" })).toBeEnabled();
      expect(laneBar().getByRole("button", { name: "Leave the queue" })).toHaveAttribute("data-variant", "primary");
    });

    it("greys Land on main with uncommitted work and offers Discard them and land in the bar", async () => {
      vi.spyOn(api, "shipPlan").mockResolvedValue({ ...clean, uncommitted: ["?? notes.txt"] });
      show(ship);
      await screen.findByText("?? notes.txt");
      expect(laneBar().getByRole("button", { name: "Land on main" })).toBeDisabled();
      expect(laneBar().getByRole("button", { name: "Discard them and land" })).toBeEnabled();
      expect(laneBar().getByText("Uncommitted work in the card's worktree won't land.")).toBeInTheDocument();
    });

    it("looks back at Try it with your call on the left and the Test guide and amendments on the right, nothing to press", () => {
      const card: CardDetail = {
        ...specCard,
        lane: "ship",
        pastChats: { tryit: [chat("you", "The label overlaps.", "y1")] },
        history: {
          ...emptyHistory,
          tryit: [
            { kind: "accepted" },
            { kind: "amendment", amendment },
            { kind: "feedback", text: "first" },
          ],
        },
      };
      page(card, "/cards/c1?lane=tryit");
      const left = screen.getByRole("heading", { name: "Your call" }).closest("section")!;
      expect(within(left).getByText("The label overlaps.")).toBeInTheDocument();
      expect(within(left).getByText("Accepted")).toBeInTheDocument();
      expect(within(left).getByRole("heading", { name: "Amendment 1" })).toBeInTheDocument();
      expect(within(left).getByText("Make it per printer")).toBeInTheDocument();
      expect(within(left).getByText("Feedback 1")).toBeInTheDocument();
      const right = screen.getByRole("heading", { level: 2, name: "Try it" }).closest("section")!;
      expect(within(right).getByRole("heading", { name: "Test guide" })).toBeInTheDocument();
      expect(within(right).getByText("Settings are now per printer.")).toBeInTheDocument();
      expect(within(right).getByText("signed off on its own, review skipped")).toBeInTheDocument();
      expect(within(right).queryByText("Make it per printer")).toBeNull();
      expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Card menu"]);
    });
  });

  describe("Ideas", () => {
    const idea = { lane: "ideas" as const, ideaTitle: "Bigger font", ideaText: "Make it bigger.", chat: [] };

    it("has Start in the bar, not inside the Idea panel", () => {
      show(idea);
      const panel = screen.getByRole("heading", { name: "Idea" }).closest("section")!;
      expect(laneBar().getByRole("button", { name: "Start" })).toBeEnabled();
      expect(within(panel).queryByRole("button", { name: "Start" })).toBeNull();
    });

    it("greys Start with its reason when the title or the text is empty", async () => {
      show(idea);
      await userEvent.clear(screen.getByRole("textbox", { name: "Title" }));
      expect(laneBar().getByRole("button", { name: "Start" })).toBeDisabled();
      expect(laneBar().getByText("The idea needs a title and a text.")).toBeInTheDocument();
      await userEvent.type(screen.getByRole("textbox", { name: "Title" }), "New");
      expect(laneBar().getByRole("button", { name: "Start" })).toBeEnabled();
      await userEvent.clear(screen.getByRole("textbox", { name: "Idea" }));
      expect(laneBar().getByRole("button", { name: "Start" })).toBeDisabled();
      expect(laneBar().getByText("The idea needs a title and a text.")).toBeInTheDocument();
    });

    describe("waiting for another card", () => {
      const options = [{ id: "w1", title: "Phase 1", lane: "build" as const, loop: false, project: waitProject("p1", "flux") }];
      const link = (lane: CardDetail["lane"] | null, title: string | null = "Phase 1") => [{ id: "w1", title, lane, project: null }];

      it("greys Start with its reason as soon as a card is picked, before saving, and lifts it for Nothing", async () => {
        vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
        show(idea);
        await userEvent.click(await screen.findByRole("button", { name: "Nothing" }));
        expect(laneBar().getByRole("button", { name: "Start" })).toBeEnabled();
        await userEvent.click(await screen.findByRole("checkbox", { name: "Phase 1" }));
        expect(laneBar().getByRole("button", { name: "Start" })).toBeDisabled();
        expect(laneBar().getByText("Start waits until “Phase 1” is on main.")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("checkbox", { name: "Phase 1" }));
        expect(laneBar().getByRole("button", { name: "Start" })).toBeEnabled();
      });

      it("greys Start with every card still missing, in order, as the picks change before saving", async () => {
        const kit = waitProject("p2", "clau-appkit");
        vi.spyOn(api, "waitOptions").mockResolvedValue({
          options: [
            ...options,
            { id: "k1", title: "Screens paint their own ground", lane: "check", loop: false, project: kit },
            { id: "k2", title: "New kit parts", lane: "done", loop: false, project: kit },
          ],
        });
        show(idea);
        await userEvent.click(await screen.findByRole("button", { name: "Nothing" }));
        await userEvent.click(await screen.findByRole("checkbox", { name: "Screens paint their own ground" }));
        await userEvent.click(screen.getByRole("checkbox", { name: "New kit parts" }));
        await userEvent.click(screen.getByRole("checkbox", { name: "Phase 1" }));
        expect(laneBar().getByText("Start waits until “Phase 1” and “Screens paint their own ground” are on main.")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("checkbox", { name: "Phase 1" }));
        await userEvent.click(screen.getByRole("checkbox", { name: "Screens paint their own ground" }));
        expect(laneBar().getByRole("button", { name: "Start" })).toBeEnabled();
      });

      it("follows the live link: once the card it waits for lands, Start and the picker's note say so without a reload", async () => {
        const waitOptions = vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [{ ...options[0]!, lane: "ship" }] });
        const view = (lane: CardDetail["lane"]) => (
          <MemoryRouter>
            <LaneView live={{ detail: { ...detail, ...idea, waitsFor: link(lane) }, streaming: "", activity: null, activityWait: false }} onMoved={() => {}} />
          </MemoryRouter>
        );
        const { rerender } = render(view("ship"));
        await waitFor(() => expect(waitOptions).toHaveBeenCalledTimes(1));
        expect(laneBar().getByRole("button", { name: "Start" })).toBeDisabled();
        expect(screen.getByText("Start waits until “Phase 1” is on main. It's in Ship now.")).toBeInTheDocument();

        // The card it waits for lands: the idea's card.updated brings the link in Done, as useCardLive merges it.
        waitOptions.mockResolvedValue({ options: [{ ...options[0]!, lane: "done" }] });
        rerender(view("done"));
        expect(laneBar().getByRole("button", { name: "Start" })).toBeEnabled();
        expect(screen.getByText("Phase 1 is on main", { exact: false, selector: "span" })).toBeInTheDocument();
        await waitFor(() => expect(waitOptions).toHaveBeenCalledTimes(2));
      });

      it("Save sends the pick with the title and text", async () => {
        vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
        const save = vi.spyOn(api, "updateIdea").mockResolvedValue({} as never);
        show(idea);
        await userEvent.click(await screen.findByRole("button", { name: "Nothing" }));
        await userEvent.click(await screen.findByRole("checkbox", { name: "Phase 1" }));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith("c1", { title: "Bigger font", text: "Make it bigger.", waitsFor: ["w1"] });
      });

      it("Start saves a changed pick first, then moves the card, once the pick is cleared", async () => {
        vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
        const order: string[] = [];
        vi.spyOn(api, "updateIdea").mockImplementation(async (_id, body) => {
          order.push(`save ${JSON.stringify(body.waitsFor)}`);
          return {} as never;
        });
        vi.spyOn(api, "moveCard").mockImplementation(async () => {
          order.push("move");
          return undefined;
        });
        show({ ...idea, waitsFor: link("done") });
        await userEvent.click(await screen.findByRole("button", { name: "Remove Phase 1" }));
        await userEvent.click(laneBar().getByRole("button", { name: "Start" }));
        expect(order).toEqual(["save []", "move"]);
      });

      describe("the line under the title", () => {
        beforeEach(() => {
          vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
        });
        const onPage = (over: Partial<CardDetail>) => page({ ...specCard, pastChats: {}, ...over }, "/cards/c1");

        it("in Ideas: says nothing under the title, since the form's Waits for picker says it once", () => {
          const band = () => document.querySelector("main > p");
          onPage({ lane: "ideas", waitsFor: link("build") });
          expect(screen.getByRole("group", { name: "Waits for" })).toBeInTheDocument();
          expect(band()).toBeNull();
          cleanup();
          onPage({ lane: "ideas", waitsFor: link("done") });
          expect(band()).toBeNull();
          cleanup();
          onPage({ lane: "ideas", waitsFor: link(null, null) });
          expect(band()).toBeNull();
        });

        it("after Start: Waited for, with the done circle and on main or the lane; nothing when the card is gone", () => {
          onPage({ lane: "refine", waitsFor: link("done") });
          const onMain = screen.getByText(/^Waited for/).closest("div")!;
          expect(onMain).toHaveTextContent(/^Waited for Phase 1\s*on main$/);
          expect(onMain.querySelector('svg[data-icon="badges.waits-for"]')).not.toBeNull();
          expect(onMain.querySelector('svg[data-icon="lanes.done"]')).not.toBeNull();
          cleanup();
          onPage({ lane: "refine", waitsFor: link("build") });
          expect(screen.getByText(/^Waited for/).closest("div")).toHaveTextContent(/^Waited for Phase 1\s*Build$/);
          cleanup();
          onPage({ lane: "refine", waitsFor: link(null, null) });
          expect(screen.queryByText(/Waited for/)).toBeNull();
        });

        it("in Ideas: counts several cards only, and says Waiting for this card under it", () => {
          const flux = waitProject("p1", "flux");
          const kit = waitProject("p2", "clau-appkit");
          onPage({
            lane: "ideas",
            projectId: "p1",
            waitsFor: [
              { id: "w1", title: "Phase 1", lane: "build", project: flux },
              { id: "w2", title: "Screens paint their own ground", lane: "check", project: kit },
              { id: "w3", title: "New kit parts", lane: "done", project: kit },
            ],
            waitedBy: [{ id: "a", title: "Phase 2", through: null, project: flux }],
          });
          const own = screen.getByText("Waits for 3 cards · 1 on main");
          const waiting = screen.getByText("Waiting for this card");
          expect(own.compareDocumentPosition(waiting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
          // The field lists the cards; the line only counts them.
          expect(screen.getByRole("group", { name: "Waits for" })).toBeInTheDocument();
          expect(screen.getByRole("link", { name: "Phase 2" })).toHaveAttribute("href", "/cards/a");
        });

        it("after Start: Waited for lists each card in one run, leaves out deleted ones, and shows another project's", () => {
          const flux = waitProject("p1", "flux");
          const kit = waitProject("p2", "clau-appkit");
          onPage({
            lane: "refine",
            projectId: "p1",
            waitsFor: [
              { id: "w1", title: "Phase 1", lane: "done", project: flux },
              { id: "w2", title: "Screens paint their own ground", lane: "build", project: kit },
              { id: "w3", title: null, lane: null, project: null },
            ],
          });
          const band = screen.getByText(/^Waited for/).closest("div")!;
          expect(band).toHaveTextContent(/^Waited for Phase 1\s*on main\s*clau-appkit · Screens paint their own ground\s*Build$/);
          expect(band).not.toHaveTextContent("A deleted card");
          expect(screen.getByRole("link", { name: "Phase 1" })).toHaveAttribute("href", "/cards/w1");
        });

        it("while ideas wait for it, lists the direct ones with another project's, and counts the rest", () => {
          const flux = waitProject("p1", "flux");
          const kit = waitProject("p2", "clau-appkit");
          onPage({
            lane: "build",
            projectId: "p1",
            waitedBy: [
              { id: "o", title: "Claurity goes live", through: null, project: kit },
              { id: "a", title: "Phase 2", through: null, project: flux },
              { id: "c", title: "Phase 3", through: { id: "a", title: "Phase 2" }, project: flux },
              { id: "d", title: "Phase 4", through: { id: "c", title: "Phase 3" }, project: flux },
            ],
          });
          const band = screen.getByText("Waiting for this card").closest("div")!;
          // Its own project's first, each with its project when that's another one.
          expect(band).toHaveTextContent(/^Waiting for this card\s*Phase 2\s*clau-appkit · Claurity goes live\s*2 more after them$/);
        });

        it("while ideas wait for it: names the direct ones as links and counts the rest", () => {
          const waitedBy = [
            { id: "a", title: "Phase 2", through: null },
            { id: "b", title: "Side idea", through: null },
            { id: "c", title: "Phase 3", through: { id: "a", title: "Phase 2" } },
            { id: "d", title: "Phase 4", through: { id: "c", title: "Phase 3" } },
          ];
          onPage({ lane: "build", waitedBy });
          const line = screen.getByText(/^Waiting for this card/).closest("div")!;
          expect(line).toHaveTextContent(/^Waiting for this card\s*Phase 2\s*Side idea\s*2 more after them$/);
          expect(screen.getByRole("link", { name: "Phase 2" })).toHaveAttribute("href", "/cards/a");
          expect(line.querySelector('svg[data-icon="badges.waits-for"]')).not.toBeNull();
          cleanup();
          onPage({ lane: "build", waitedBy: waitedBy.slice(0, 1) });
          expect(screen.getByText(/^Waiting for this card/).closest("div")).toHaveTextContent(/^Waiting for this card\s*Phase 2$/);
          expect(screen.queryByText(/more after them/)).toBeNull();
        });
      });
    });

    it("starts without saving when nothing changed", async () => {
      const save = vi.spyOn(api, "updateIdea").mockResolvedValue({} as never);
      const move = vi.spyOn(api, "moveCard").mockResolvedValue(undefined);
      show(idea);
      await userEvent.click(laneBar().getByRole("button", { name: "Start" }));
      expect(save).not.toHaveBeenCalled();
      expect(move).toHaveBeenCalledWith("c1", { lane: "refine" });
    });

    it("saves unsaved edits first, then moves the card", async () => {
      const order: string[] = [];
      vi.spyOn(api, "updateIdea").mockImplementation(async () => {
        order.push("save");
        return {} as never;
      });
      vi.spyOn(api, "moveCard").mockImplementation(async () => {
        order.push("move");
        return undefined;
      });
      show(idea);
      await userEvent.type(screen.getByRole("textbox", { name: "Idea" }), " More.");
      await userEvent.click(laneBar().getByRole("button", { name: "Start" }));
      expect(order).toEqual(["save", "move"]);
    });

    it("doesn't move the card when the save fails, and shows the error in the bar", async () => {
      vi.spyOn(api, "updateIdea").mockRejectedValue(new Error("Disk full"));
      const move = vi.spyOn(api, "moveCard").mockResolvedValue(undefined);
      show(idea);
      await userEvent.type(screen.getByRole("textbox", { name: "Idea" }), " More.");
      await userEvent.click(laneBar().getByRole("button", { name: "Start" }));
      expect(await laneBar().findByRole("alert")).toHaveTextContent("Disk full");
      expect(move).not.toHaveBeenCalled();
    });

    it("shows a failed move in the bar", async () => {
      vi.spyOn(api, "moveCard").mockRejectedValue(new Error("Branch exists"));
      show(idea);
      await userEvent.click(laneBar().getByRole("button", { name: "Start" }));
      expect(await laneBar().findByRole("alert")).toHaveTextContent("Branch exists");
    });
  });

  describe("Mockup, Plan, Build and Check", () => {
    const named = { folder: "docs/mockups/c1", current: { kind: "pages" as const, page: "docs/mockups/c1/index.html" }, kept: null, files: ["index.html"] };
    const cases: { lane: CardDetail["lane"]; card: Partial<CardDetail>; panel: string }[] = [
      { lane: "mockup", card: { mockup: named }, panel: "Mockup" },
      { lane: "plan", card: { chat: [err("retry", "back-to-spec")] }, panel: "Plan" },
      { lane: "build", card: { chat: [err("retry", "back-to-spec")] }, panel: "Checklist" },
      { lane: "check", card: { chat: [err("back-to-build", "move-on")], check: { round: 1, summary: "S", bugs: [] } }, panel: "Check" },
    ];

    // The DOM follows the stacked order: the bar, the chat, then the work, which holds the lane's panel.
    it.each(cases)("draws the bar, then the chat, then $lane's work, in the DOM's order", ({ lane, card, panel }) => {
      show({ lane, ...card });
      const group = screen.getByRole("group", { name: "Lane actions" });
      const wrapper = group.parentElement!;
      const columns = wrapper.parentElement!;
      expect(columns).toHaveAttribute("data-layout");
      const chatPanel = screen.getByRole("log").closest("section")!;
      expect(chatPanel.contains(group)).toBe(false);
      const children = [...columns.children];
      expect(children[0]).toBe(wrapper);
      expect(children[1]).toBe(chatPanel);
      expect(children[2]!.contains(screen.getByRole("heading", { level: 2, name: panel }))).toBe(true);
    });

    it("draws no bar for a Build card waiting on a question", () => {
      const pending: PendingItem = {
        id: "q1",
        kind: "question",
        questions: [{ question: "Up or down?", header: "Size", multiSelect: false, options: [{ label: "Up", description: "" }] }],
      };
      show({ lane: "build", turnRunning: false, pending, chat: [] });
      // Only Pause is left on the bar (docs/specs/2026-12-04-pause-a-card.md).
      expect(within(screen.getByRole("group", { name: "Lane actions" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Pause"]);
    });
  });
});

describe("the reply box takes the cursor when you arrive (docs/specs/2026-12-01-cursor-in-the-reply-box-when-a-chat-open.md)", () => {
  const reply = () => screen.getByRole("textbox", { name: "Your reply" });
  const lane = (over: Partial<CardDetail>) => (
    <MemoryRouter>
      <LaneView live={{ detail: { ...detail, ...over }, streaming: "", activity: null, activityWait: false }} onMoved={() => {}} />
    </MemoryRouter>
  );

  it("follows the card to the new lane's reply box when it moves on while you're on its page", () => {
    const { rerender } = render(lane({ lane: "refine" }));
    expect(screen.getByRole("heading", { name: "Product owner" })).toBeInTheDocument();
    expect(reply()).toHaveFocus();
    // Good · on to Mockup: the button you pressed has focus when the card moves.
    act(() => laneBar().getByRole("button", { name: "Good · on to Mockup" }).focus());
    rerender(lane({ lane: "mockup", mockup: { folder: "docs/mockups/c1", current: null, kept: null, files: [] } }));
    expect(screen.getByRole("heading", { name: "Designer" })).toBeInTheDocument();
    expect(reply()).toHaveFocus();
    rerender(lane({ lane: "refine" }));
    act(() => laneBar().getByRole("button", { name: "Good · skip to Spec" }).focus());
    rerender(lane({ ...specCard, chat: [] }));
    expect(screen.getByRole("heading", { name: "Spec writer" })).toBeInTheDocument();
    expect(reply()).toHaveFocus();
  });

  it.each([
    ["Plan", { lane: "plan" }],
    ["Build", { lane: "build" }],
    ["Check", { lane: "check", check: { round: 1, summary: "S", bugs: [] } }],
    ["Ship", { lane: "ship" }],
    ["Done", { lane: "done", landed: { commit: "abcdef1234", subject: "Add it", base: "origin/main", remote: true, checkout: "updated" } }],
  ] as [string, Partial<CardDetail>][])("leaves focus alone in %s, which has no reply box", async (_name, over) => {
    vi.spyOn(api, "shipPlan").mockResolvedValue({
      base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
    });
    render(lane(over));
    if (over.lane === "ship") await screen.findByRole("heading", { name: "Land on main will:" });
    expect(screen.queryByRole("textbox", { name: "Your reply" })).toBeNull();
    expect(document.body).toHaveFocus();
  });

  it("leaves Try it's feedback box alone", () => {
    render(lane({ ...specCard, lane: "tryit", spec: { ...specCard.spec!, review: "fresh" }, chat: [] }));
    expect(screen.getByRole("textbox", { name: "What you found" })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it("gives a look-back no focus, and the lane's reply box the cursor when you go back to it", () => {
    page(specCard, "/cards/c1?lane=refine");
    expect(screen.getByText(/Looking back at Refine/)).toBeInTheDocument();
    expect(document.body).toHaveFocus();
    fireEvent.click(screen.getByRole("link", { name: "Back to Spec" }));
    expect(screen.getByRole("heading", { name: "Spec writer" })).toBeInTheDocument();
    expect(reply()).toHaveFocus();
  });
});

describe("Esc on the card page (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md)", () => {
  const running: CardDetail = { ...detail, lane: "refine", state: "working", turnRunning: true };

  it("lets the open ☰ menu take Esc first (How to verify 3), and stops the reply on the next", async () => {
    const stop = vi.spyOn(api, "stop").mockResolvedValue(undefined as never);
    page(running, "/cards/c1");
    await userEvent.click(screen.getByRole("button", { name: "Card menu" }));
    expect(screen.getByRole("button", { name: "Delete card" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Delete card" })).toBeNull();
    expect(stop).not.toHaveBeenCalled();

    await userEvent.keyboard("{Escape}");
    expect(stop).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledWith("c1");
  });

  it("lets the Delete card question take Esc first, and stops the reply on the next", async () => {
    const stop = vi.spyOn(api, "stop").mockResolvedValue(undefined as never);
    page(running, "/cards/c1");
    await userEvent.click(screen.getByRole("button", { name: "Card menu" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.getByRole("group", { name: "Delete this card" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Delete this card" })).toBeNull();
    expect(stop).not.toHaveBeenCalled();

    await userEvent.keyboard("{Escape}");
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("puts nothing back after the card left the lane and came back (Back to Spec)", async () => {
    vi.spyOn(api, "sendMessage").mockResolvedValue(undefined as never);
    const stop = vi.spyOn(api, "stop").mockResolvedValue(undefined as never);
    const reviewed = { ...specCard.spec!, review: "fresh" as const };
    const lane = (over: Partial<CardDetail>) => (
      <MemoryRouter>
        <LaneView live={{ detail: { ...specCard, spec: reviewed, ...over }, streaming: "", activity: null, activityWait: false }} onMoved={() => {}} />
      </MemoryRouter>
    );
    const { rerender } = render(lane({}));
    const reply = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your reply" });
    await userEvent.type(reply(), "Is the font per printer?{Enter}");
    await waitFor(() => expect(reply()).toHaveValue(""));
    const talked = [...specCard.chat, chat("you", "Is the font per printer?", "y1"), chat("spec-writer", "Yes, it is.", "s2")];
    rerender(lane({ chat: talked }));

    // Signed off, the planner blocked, and Back to Spec started the writer with no Spec line of its own.
    rerender(lane({ lane: "plan", chat: [], state: "needs-you" }));
    rerender(lane({ chat: talked, state: "working", turnRunning: true }));
    act(() => reply().blur());
    await userEvent.keyboard("{Escape}");
    expect(stop).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(reply()).toHaveValue("");
  });

  it("closes a confirm row on Esc and stops nothing", async () => {
    // Good is greyed while a turn runs, so its row only shows between turns; Chat.test.tsx puts a row beside a running
    // reply.
    const stop = vi.spyOn(api, "stop").mockResolvedValue(undefined as never);
    page({ ...detail, lane: "refine", brief: specCard.brief, turnStatus: { status: "waiting", waitingFor: "per printer or all printers" } }, "/cards/c1");
    await userEvent.click(laneBar().getByRole("button", { name: "Good · on to Mockup" }));
    expect(screen.getByRole("group", { name: "Confirm Good · on to Mockup" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
    expect(stop).not.toHaveBeenCalled();
  });
});

// docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, Key decisions: a reopen remounts nothing.
describe("unsent words across a refetch", () => {
  it("keeps the words typed in the reply box when the card's live state is replaced by a refetch of the same card", async () => {
    const tree = () => (
      <MemoryRouter initialEntries={["/cards/c1"]}>
        <Routes>
          <Route path="/cards/:id" element={<Card />} />
        </Routes>
      </MemoryRouter>
    );
    liveCard.current = { detail: { ...specCard, lane: "refine", chat: [] }, streaming: "", activity: null, activityWait: false };
    const { rerender } = render(tree());
    const reply = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your reply" });
    await userEvent.type(reply(), "half a reply");

    // A stream open refetched the card: a new detail object, with the reply that landed while the stream was down.
    liveCard.current = {
      detail: { ...specCard, lane: "refine", chat: [chat("product-owner", "Here's the brief.", "r9")] },
      streaming: "",
      activity: null,
      activityWait: false,
    };
    rerender(tree());
    expect(screen.getByText("Here's the brief.")).toBeInTheDocument();
    expect(reply()).toHaveValue("half a reply");
  });
});

describe("Card size and route", () => {
  const sized = {
    ...detail,
    lane: "refine",
    brief: specCard.brief,
    size: { size: "small", by: "product-owner", reason: "A few files.", at: "2026-12-03T10:00:00Z" },
    sizes: [{ size: "small", by: "product-owner", reason: "A few files.", at: "2026-12-03T10:00:00Z" }],
    route: { route: "spec", reason: "Nothing to show." },
  } as unknown as CardDetail;

  it("shows the size chip by the title and offers the recommended Good first, as the primary", async () => {
    const sizes = vi.spyOn(api, "sizes").mockResolvedValue({ sizes: [] });
    page(sized, "/cards/c1");
    expect(screen.getByText("Small")).toBeInTheDocument();
    await waitFor(() => expect(sizes).toHaveBeenCalledTimes(1));
    const buttons = laneBar().getAllByRole("button");
    expect(buttons[0]).toHaveAccessibleName("Good · skip to Spec");
    expect(laneBar().getByText("Recommended: skip to Spec.")).toBeInTheDocument();
    expect(screen.getAllByText(/Recommended: Skip to Spec\./).length).toBeGreaterThan(0);
  });

  it("reads /api/sizes only for a sized card", async () => {
    const sizes = vi.spyOn(api, "sizes").mockResolvedValue({ sizes: [] });
    page({ ...detail, lane: "refine" }, "/cards/c1");
    await act(async () => {});
    expect(sizes).not.toHaveBeenCalled();
    expect(screen.queryByText("Small")).toBeNull();
  });
});

describe("lanes a route leaves out", () => {
  const route = { route: "spec" as const, reason: "Small.", skip: ["plan" as const, "tryit" as const] };
  const aPlan = { steps: [], chunks: [], tests: [] } as never;

  it("shows the switches under the route line in Refine", () => {
    show({ lane: "refine", route });
    expect(screen.getByRole("switch", { name: "Plan" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Check" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Try it" })).not.toBeChecked();
  });

  it("offers Put back in Spec before the first sign-off, calling setRoute without that lane", async () => {
    const spy = vi.spyOn(api, "setRoute").mockResolvedValue({} as never);
    show({ lane: "spec", route });
    expect(screen.getByText("Leaves out Plan and Try it.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Put back Plan" }));
    expect(spy).toHaveBeenCalledWith("c1", ["tryit"]);
  });

  it("shows no Put back once the card has been signed off", () => {
    show({ lane: "spec", route, signedOffBefore: true });
    expect(screen.queryByRole("button", { name: /Put back/ })).toBeNull();
  });

  it("shows no Plan panel or fold in Try it for a card that left out Plan", () => {
    show({ lane: "tryit", route: { route: "spec", reason: "r", skip: ["plan"] }, plan: aPlan });
    expect(screen.queryByRole("heading", { name: "Plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Plan/ })).toBeNull();
  });

  it("shows the Plan fold when the route leaves out nothing", () => {
    show({ lane: "tryit", plan: aPlan });
    expect(screen.getByRole("button", { name: /^Plan/ })).toBeInTheDocument();
  });
});

describe("Park in the card's ☰", () => {
  const kept = { ...specCard, branch: "hive/bigger-font-1", worktreePath: "/repo/.claude/worktrees/bigger-font-1" };
  const menuButtons = () => {
    fireEvent.click(screen.getByRole("button", { name: "Card menu" }));
    return screen.queryAllByRole("button").map((b) => b.textContent ?? "");
  };

  it.each(["refine", "mockup", "spec", "plan", "build", "check", "tryit"] as const)("lists Park above Delete card in %s", (lane) => {
    vi.spyOn(api, "tokens").mockResolvedValue({ lanes: [] });
    page({ ...kept, lane }, "/cards/c1");
    const buttons = menuButtons();
    const park = buttons.findIndex((t) => t.startsWith("Park"));
    expect(park).toBeGreaterThan(-1);
    expect(park).toBeLessThan(buttons.findIndex((t) => t.startsWith("Delete card")));
  });

  it("lists Park on a paused card too", () => {
    vi.spyOn(api, "tokens").mockResolvedValue({ lanes: [] });
    page({ ...kept, lane: "build", state: "paused", paused: { since: "2026-12-04T14:02:00Z", stopped: null, leftQueue: false } } as CardDetail, "/cards/c1");
    expect(menuButtons().some((t) => t.startsWith("Park"))).toBe(true);
  });

  it.each(["ideas", "ship"] as const)("lists no Park in %s", (lane) => {
    vi.spyOn(api, "shipPlan").mockResolvedValue({
      base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
    });
    page({ ...kept, lane, pastChats: {} }, "/cards/c1");
    expect(menuButtons().some((t) => t.startsWith("Park"))).toBe(false);
  });

  it("asks in the band, naming the branch, and parks on confirm", async () => {
    vi.spyOn(api, "tokens").mockResolvedValue({ lanes: [] });
    const park = vi.spyOn(api, "park").mockResolvedValue(undefined as never);
    page({ ...kept, lane: "build" }, "/cards/c1");
    menuButtons();
    fireEvent.click(screen.getByRole("button", { name: /^Park/ }));
    const row = screen.getByRole("group", { name: "Confirm Park" });
    expect(row).toHaveTextContent("its work is kept on hive/bigger-font-1");
    fireEvent.click(within(row).getByRole("button", { name: "Park" }));
    await waitFor(() => expect(park).toHaveBeenCalledWith("c1"));
  });

  it("shows the parked line above the Idea panel for a parked idea", () => {
    page(
      { ...specCard, lane: "ideas", pastChats: {}, parks: [{ lane: "build", branch: "hive/x", at: "2026-12-03T10:00:00Z" }] },
      "/cards/c1",
    );
    expect(screen.getByText(/^Parked from Build on 3 Dec\. The work is kept on hive\/x\./)).toBeInTheDocument();
  });
});

describe("Check's panel and Try it skipped in Ship", () => {
  const spec = "# T\n\n## Outcome\n\n**How to verify:**\n\n- First thing.\n- Second thing.\n";
  const check = {
    round: 1, summary: "Reviewed.", bugs: [],
    tester: {
      outcome: "checked", reason: "", summary: "", mockup: null, app: [], shared: [], issues: [],
      bullets: [{ n: 1, key: "First thing.", text: "First thing.", result: "pass", evidence: "ok" }],
    },
  } as unknown as CardDetail["check"];
  const shipPlan: ShipPlan = {
    base: "origin/main" as const, uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
  };

  it("leaves the bullets out of Check's panel while Try it skipped lists them", async () => {
    vi.spyOn(api, "shipPlan").mockResolvedValue(shipPlan);
    show({
      lane: "ship", check, spec: { ...specCard.spec!, text: spec },
      route: { route: "spec", reason: "r", skip: ["tryit"], recommended: [], flipped: ["tryit"] },
    });
    expect(await screen.findByRole("heading", { name: "Try it skipped" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Check/ }));
    expect(screen.getByText("Each bullet's result is in Try it skipped above.")).toBeInTheDocument();
    expect(screen.getAllByText("First thing.")).toHaveLength(1);
  });

  it("lists the bullets in Check's fold when the route keeps Try it", async () => {
    vi.spyOn(api, "shipPlan").mockResolvedValue(shipPlan);
    show({ lane: "ship", check, spec: { ...specCard.spec!, text: spec } });
    await screen.findByRole("heading", { name: "Land on main will:" });
    expect(screen.queryByRole("heading", { name: "Try it skipped" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Check/ }));
    expect(screen.getByText("ok")).toBeInTheDocument();
  });

  it("shows the run under way in Check, with the tester checking", () => {
    show({
      lane: "check", state: "working", turnRunning: true,
      checkRun: {
        round: 1, url: "http://localhost:5200",
        reviewer: { summary: "Reviewer done.", bugs: [], smallBugs: [], issues: [] },
        bullets: [{ markdown: "Open it", key: "Open it", lead: null }],
      },
    });
    expect(screen.getByText("Reviewer done.")).toBeInTheDocument();
    expect(screen.getByText("Checking")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Reviewer and tester" })).toBeInTheDocument();
  });

  it("shows the small bugs that ride along in Build", () => {
    show({ lane: "build", smallBugsSent: [{ where: "a.ts:1", problem: "A small thing" }] });
    expect(screen.getByRole("heading", { name: "Small bugs from Check" })).toBeInTheDocument();
    expect(screen.getByText("A small thing")).toBeInTheDocument();
  });
});

// docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Where it shows: the switch wherever Sign off is offered
describe("the pause switch on the card page", () => {
  const pauseName = { name: "Pause before the planner" };
  const view = (card: Partial<CardDetail>) => (
    <MemoryRouter>
      <LaneView live={{ detail: { ...specCard, ...card }, streaming: "", activity: null, activityWait: false }} onMoved={() => {}} />
    </MemoryRouter>
  );
  // The lane bar is the one place lane actions show (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md), so the
  // switch shows there alone: the reply row holds the box and Send only.
  it("shows one, in the lane bar, compact, in Spec with a written spec, and no Sign off & pause", () => {
    render(view({}));
    expect(laneBar().getAllByRole("switch", pauseName)).toHaveLength(1);
    expect(screen.getAllByRole("switch", pauseName)).toHaveLength(1);
    expect(within(screen.getByRole("button", { name: "Send" }).closest("form")!).queryByRole("switch")).toBeNull();
    for (const sw of screen.getAllByRole("switch", pauseName)) expect(sw.closest("label")).toHaveAttribute("data-compact");
    expect(screen.queryByText(/Sign off & pause/)).toBeNull();
  });

  it("names the developer on a route that leaves out Plan", () => {
    render(view({ route: { route: "spec", reason: "r", recommended: [], skip: ["plan"], flipped: [] } }));
    expect(screen.getAllByRole("switch", { name: "Pause before the developer" })).toHaveLength(1);
  });

  it("shows none before the spec is written, or while the card waits for Claude's API", () => {
    const { unmount } = render(view({ spec: { ...specCard.spec!, text: null }, state: "working", turnRunning: true }));
    expect(screen.queryByRole("switch")).toBeNull();
    unmount();
    render(view({ state: "working", waiting: { kind: "limit", name: "5-hour limit", resetsAt: null } }));
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("flips through the api from the lane bar, and both follow a live pauseBeforePlanner", async () => {
    const spy = vi.spyOn(api, "setPauseBeforePlanner").mockResolvedValue({} as never);
    const { rerender } = render(view({}));
    await userEvent.click(laneBar().getByRole("switch", pauseName));
    expect(spy).toHaveBeenCalledWith("c1", true);
    rerender(view({ pauseBeforePlanner: true }));
    for (const sw of screen.getAllByRole("switch", pauseName)) expect(sw).toBeChecked();
    rerender(view({ pauseBeforePlanner: false }));
    for (const sw of screen.getAllByRole("switch", pauseName)) expect(sw).not.toBeChecked();
  });
});

// docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Folds and How to verify 2.
describe("Check, Build and Plan folded in Try it", () => {
  const bullet = (n: number, result: string) => ({ n, key: `B${n}`, text: `Bullet ${n}.`, result, evidence: "seen" });
  const folded: CardDetail = {
    ...specCard,
    lane: "tryit",
    spec: { ...specCard.spec!, review: "fresh" },
    chat: [],
    check: {
      round: 2, summary: "Clean.", bugs: [],
      tester: {
        outcome: "checked", reason: "", summary: "", mockup: null, app: [], shared: [], issues: [],
        bullets: [1, 2, 3, 4, 5].map((n) => bullet(n, "pass")).concat([bullet(6, "cant-verify")]),
      },
    } as unknown as CardDetail["check"],
    build: {
      summary: "Built the folds.",
      departures: [{ step: "2", what: "Moved a helper", why: "Shared" }],
      files: Array.from({ length: 9 }, (_, i) => ({ path: `src/f${i}.ts`, added: 1, removed: 0 })),
    },
    decisions: [
      { id: "d1", lane: "build", what: "One", alternative: "Two", source: "developer" },
      { id: "d2", lane: "build", what: "Three", alternative: "Four", source: "developer" },
    ],
    issues: [{ id: "i1", foundIn: "build", where: "Folds", problem: "Silent", guess: "Guessed", status: "open", judgment: null, answer: null }],
    plan: {
      steps: [1, 2, 3, 4, 5].map((n) => ({ title: `Step ${n}`, detail: "", chunk: n < 3 ? "lead" : "folds", check: "" })),
      chunks: [{ name: "lead", owns: [], model: "opus" }, { name: "folds", owns: [], model: "sonnet" }],
      tests: ["a", "b", "c", "d"],
    },
  };
  const fold = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });

  it("shows each as a closed row with its summary", () => {
    show(folded);
    for (const name of ["Check", "Build", "Plan"]) expect(fold(name)).toHaveAttribute("aria-expanded", "false");
    expect(fold("Check")).toHaveTextContent("Passed in round 2 · the tester passed 5 of 6");
    expect(fold("Build")).toHaveTextContent(
      "9 files changed · 1 departure from the plan · 2 decisions made without you · 1 spec issue",
    );
    expect(fold("Plan")).toHaveTextContent("5 steps in 2 chunks · 4 tests");
    expect(screen.queryByText("Clean.")).toBeNull();
    expect(screen.queryByText("Built the folds.")).toBeNull();
  });

  it("opens a fold to the panel's content in place", async () => {
    show(folded);
    await userEvent.click(fold("Build"));
    expect(fold("Build")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Built the folds.")).toBeInTheDocument();
    await userEvent.click(fold("Plan"));
    expect(screen.getByText("Step 1")).toBeInTheDocument();
  });

  it("keeps an open fold open across a reload, in hive.openFolds", async () => {
    page(folded, "/cards/c1");
    await userEvent.click(fold("Check"));
    expect(screen.getByText("Clean.")).toBeInTheDocument();
    cleanup();
    page(folded, "/cards/c1");
    expect(fold("Check")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Clean.")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(OPEN_FOLDS_KEY)!)).toEqual(["tryit:check"]);
  });

  it("folds Build in Check, under the Check round", () => {
    show({ ...folded, lane: "check" });
    const check = screen.getByRole("heading", { name: "Check" });
    expect(check.compareDocumentPosition(fold("Build")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(fold("Build")).toHaveAttribute("aria-expanded", "false");
  });

  it("folds Check, Build and Plan under Done's spec", () => {
    show({ ...folded, lane: "done", landed: { commit: "abc1234", subject: "Folds", base: "origin/main", remote: true } as unknown as CardDetail["landed"] });
    const spec = screen.getByRole("heading", { name: "Spec" });
    for (const name of ["Check", "Build", "Plan"]) {
      expect(spec.compareDocumentPosition(fold(name)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

// docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, How to verify 3: each lane action shows once.
describe("each lane action shows once on the page, wide and stacked", () => {
  const error = (...actions: ErrorAction[]) =>
    ({ kind: "error", id: "e1", at: "t", message: "The turn failed.", actions }) as const;
  const question: PendingItem = {
    id: "q1", kind: "question",
    questions: [{ question: "Per printer?", header: "Scope", multiSelect: false, options: [{ label: "Yes", description: "" }] }],
  };
  const named = { folder: "docs/mockups/c1", current: { kind: "pages" as const, page: "docs/mockups/c1/index.html" }, kept: null, files: ["index.html"] };
  const paused = { since: "2026-12-04T14:02:00", stopped: "developer", leftQueue: false };
  const cases: [string, CardDetail][] = [
    ["Refine", { ...detail, lane: "refine", chat: [chat("product-owner", "Ready.", "p1")] }],
    ["Refine running", { ...detail, lane: "refine", state: "working", turnRunning: true }],
    ["Mockup", { ...detail, lane: "mockup", mockup: named }],
    ["Spec", specCard],
    ["Spec with a question", { ...specCard, pending: question }],
    ["Plan failed", { ...detail, lane: "plan", chat: [error("retry", "back-to-spec")] }],
    ["Build running", { ...detail, lane: "build", state: "working", turnRunning: true }],
    ["Build paused", { ...detail, lane: "build", state: "paused", paused }],
    ["Check failed", { ...detail, lane: "check", chat: [error("back-to-build", "move-on")], check: { round: 2, summary: "S", bugs: [] } }],
    ["Try it", { ...specCard, lane: "tryit", spec: { ...specCard.spec!, review: "fresh" }, chat: [] }],
    ["Try it failed pick", {
      ...specCard, lane: "tryit", spec: { ...specCard.spec!, review: "fresh" }, sendBack: { text: "No" },
      chat: [{ kind: "error", id: "e1", at: "t", message: "The pick failed", actions: ["retry", "back-to-build", "back-to-spec"] }],
    }],
  ];

  for (const width of ["wide", "stacked"] as const) {
    it.each(cases)(`%s, ${width}`, (_name, card) => {
      if (width === "stacked") stackedWidth(true);
      show(card);
      const bar = screen.getByRole("group", { name: "Lane actions" });
      // A phone hides the greyed buttons while a question waits: Spec's bar can then have none.
      for (const button of within(bar).queryAllByRole("button")) {
        if (button.closest('[role="group"][aria-label^="Confirm"]')) continue;
        expect(screen.getAllByRole("button", { name: button.textContent! }), button.textContent!).toHaveLength(1);
      }
      for (const action of laneActionsFor(card)) {
        expect(screen.queryAllByRole("button", { name: action.label }).length, action.label).toBeLessThanOrEqual(1);
      }
    });
  }
});

// docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Stacked, below 60rem, and How to verify 3.
describe("the stacked page", () => {
  const before = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const question: PendingItem = {
    id: "q1", kind: "question",
    questions: [{ question: "Keep the slider?", header: "Look", multiSelect: false, options: [{ label: "Keep it", description: "" }] }],
  };
  const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
  const log = () => screen.getByRole("log", { hidden: true });

  it("leads with the question, then the bar, then a closed Spec writer row; a tap opens the chat with the question at its end", async () => {
    stackedWidth(true);
    show({ ...specCard, pending: question });
    const asked = screen.getByText("Keep the slider?");
    const group = screen.getByRole("group", { name: "Lane actions" });
    expect(before(asked, group)).toBe(true);
    expect(before(group, row("Spec writer"))).toBe(true);
    expect(row("Spec writer")).toHaveAttribute("aria-expanded", "false");
    expect(log().contains(asked)).toBe(false);

    await userEvent.click(row("Spec writer"));
    expect(row("Spec writer")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("Keep the slider?")).toHaveLength(1);
    const inLog = screen.getByText("Keep the slider?");
    expect(log().contains(inLog)).toBe(true);
    expect(before(screen.getByRole("group", { name: "Lane actions" }), inLog)).toBe(true);
  });

  // docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md
  it("opens the chat on Chat about this over the closed row, with the cursor in the reply box", async () => {
    stackedWidth(true);
    const answer = vi.spyOn(api, "answer").mockResolvedValue(undefined);
    show({ ...specCard, pending: question });
    await userEvent.click(screen.getByRole("button", { name: "Chat about this" }));
    expect(answer).toHaveBeenCalledExactlyOnceWith("q1", { talk: true });
    expect(row("Spec writer")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("textbox", { name: "Your reply" })).toHaveFocus();
    answer.mockRestore();
  });

  it("keeps the row closed and says why when the press is refused", async () => {
    stackedWidth(true);
    const answer = vi.spyOn(api, "answer").mockRejectedValue(new Error("The card is paused. Resume it first."));
    show({ ...specCard, pending: question });
    await userEvent.click(screen.getByRole("button", { name: "Chat about this" }));
    expect(await screen.findByText("The card is paused. Resume it first.")).toBeInTheDocument();
    expect(row("Spec writer")).toHaveAttribute("aria-expanded", "false");
    answer.mockRestore();
  });

  it("leads with the talk box in Build, where no chat has a reply box", () => {
    stackedWidth(true);
    show({ ...detail, lane: "build", state: "needs-you", pending: { ...question, talking: true } as PendingItem });
    const box = screen.getByRole("textbox", { name: "Your message" });
    expect(before(box, screen.getByRole("group", { name: "Lane actions" }))).toBe(true);
    expect(screen.queryByRole("button", { name: "Keep it" })).toBeNull();
  });

  it("opens the chat when Chat about this on Home brought you here", () => {
    stackedWidth(true);
    liveCard.current = { detail: specCard, streaming: "", activity: null, activityWait: false };
    render(
      <MemoryRouter initialEntries={[{ pathname: "/cards/c1", state: { from: "for-you", home: "/", talk: true } }]}>
        <Routes>
          <Route path="/cards/:id" element={<Card />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(row("Spec writer")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("textbox", { name: "Your reply" })).toHaveFocus();
  });

  it("says the chat's count and the session's last words on the closed row", () => {
    stackedWidth();
    show({ ...specCard, chat: [chat("you", "Per printer.", "y1"), chat("spec-writer", "Here's the spec.\nMore.", "s1")] });
    expect(row("Spec writer")).toHaveTextContent("2 messages · Here's the spec.");
  });

  it("starts closed, keeps the chat mounted, and keeps a half-written reply across closing and opening", async () => {
    stackedWidth();
    show({ ...specCard });
    expect(row("Spec writer")).toHaveAttribute("aria-expanded", "false");
    expect(log().closest("[hidden]")).not.toBeNull();
    await userEvent.click(row("Spec writer"));
    await userEvent.type(screen.getByRole("textbox", { name: "Your reply" }), "Half a thought");
    await userEvent.click(row("Spec writer"));
    await userEvent.click(row("Spec writer"));
    expect(screen.getByRole("textbox", { name: "Your reply" })).toHaveValue("Half a thought");
  });

  // Check round 1's bug: a review cut off by a restart left an error line behind the spec writer's question, and the
  // lead drew the error line first.
  it("leads with the question alone when an error line comes before it, and keeps the line at the log's end", async () => {
    stackedWidth(true);
    show({
      ...specCard,
      pending: question,
      chat: [...specCard.chat, { kind: "error", id: "e1", at: "t", message: "The review wasn't finished.", actions: ["retry"] }],
    });
    const asked = screen.getByText("Keep the slider?");
    const group = screen.getByRole("group", { name: "Lane actions" });
    const columns = group.closest("[data-layout]")!;
    expect(columns.firstElementChild!.contains(asked)).toBe(true);
    expect(before(asked, group)).toBe(true);
    expect(before(group, row("Spec writer"))).toBe(true);
    const line = screen.getByText("The review wasn't finished.");
    expect(log().contains(line)).toBe(true);
    expect(before(group, line)).toBe(true);
    expect(screen.getAllByText("The review wasn't finished.")).toHaveLength(1);
  });

  it("leads with a last error line while closed, and keeps it at the log's end once open", async () => {
    stackedWidth();
    show({ ...detail, lane: "plan", chat: [{ kind: "error", id: "e1", at: "t", message: "The planner failed.", actions: ["retry"] }] });
    const line = screen.getByText("The planner failed.");
    expect(log().contains(line)).toBe(false);
    expect(before(line, screen.getByRole("group", { name: "Lane actions" }))).toBe(true);
    await userEvent.click(row("Planner"));
    expect(screen.getAllByText("The planner failed.")).toHaveLength(1);
    expect(log().contains(screen.getByText("The planner failed."))).toBe(true);
  });

  // docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, The way-on line: the lead reads past the aside.
  it("leads with the error line while closed when the hive's aside follows it", async () => {
    stackedWidth();
    show({ ...detail, lane: "plan", chat: [{ kind: "error", id: "e1", at: "t", message: "The planner failed.", actions: ["retry"] }, aside] });
    const line = screen.getByText("The planner failed.");
    expect(log().contains(line)).toBe(false);
    expect(before(line, screen.getByRole("group", { name: "Lane actions" }))).toBe(true);
    // The aside stays in the log; opened, the log holds both, the error once.
    expect(within(log()).getByText("The worktree is set up.")).toBeInTheDocument();
    await userEvent.click(row("Planner"));
    expect(screen.getAllByText("The planner failed.")).toHaveLength(1);
    expect(log().contains(screen.getByText("The planner failed."))).toBe(true);
  });

  it("draws Try it's feedback box after the Try it panel, with no box in the closed chat", () => {
    stackedWidth();
    show({ ...specCard, lane: "tryit", spec: { ...specCard.spec!, review: "fresh" }, chat: [], check: { round: 1, summary: "S", bugs: [] } });
    const box = screen.getByRole("textbox", { name: "What you found" });
    expect(before(screen.getByRole("heading", { name: "Try it" }), box)).toBe(true);
    expect(before(box, row("Check"))).toBe(true);
    expect(screen.getAllByRole("textbox", { name: "What you found" })).toHaveLength(1);
  });

  it("draws no chat row and no lead on a wide window", () => {
    show({ ...specCard, pending: question });
    expect(screen.queryByRole("button", { name: /^Spec writer/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "Spec writer" })).toBeInTheDocument();
    expect(log().contains(screen.getByText("Keep the slider?"))).toBe(true);
  });
});

// The finish review's first fix: a stopped card's way on is the bar's lit main button, as the mockup draws it.
describe("a stopped card's way on, lit in the bar", () => {
  const error = (...actions: ErrorAction[]) =>
    ({ kind: "error", id: "e1", at: "t", message: "The turn failed.", actions }) as const;
  const primaries = () =>
    within(screen.getByRole("group", { name: "Lane actions" }))
      .getAllByRole("button")
      .filter((b) => b.getAttribute("data-variant") === "primary")
      .map((b) => b.textContent);

  it("lights Retry in Build, and nothing else", () => {
    show({ lane: "build", chat: [error("retry", "back-to-spec")] });
    expect(primaries()).toEqual(["Retry"]);
  });

  it("lights Retry over Refine's Good", () => {
    show({ lane: "refine", chat: [error("retry")] });
    expect(primaries()).toEqual(["Retry"]);
  });

  it("lights Retry over Try it's Accept after a failed pick", () => {
    show({
      ...specCard, lane: "tryit", spec: { ...specCard.spec!, review: "fresh" }, sendBack: { text: "No" },
      chat: [error("retry", "back-to-build", "back-to-spec")],
    });
    expect(primaries()).toEqual(["Retry"]);
  });

  it("keeps the lane's own main button when the newest line isn't an error", () => {
    show({ lane: "refine", chat: [error("retry"), chat("product-owner", "Back again.", "p2")] });
    expect(primaries()).toEqual(["Good · on to Mockup"]);
  });

  // docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, How to verify 1
  it("lights Retry alone when the hive's aside follows the error line", () => {
    show({ lane: "build", chat: [error("retry", "back-to-spec"), aside] });
    expect(primaries()).toEqual(["Retry"]);
    expect(laneBar().getByRole("button", { name: "Back to Spec" })).toBeEnabled();
  });

  it("keeps a severe line's recommended way out as the one main button, with its other ways, past an aside", () => {
    const severe = { ...error("back-to-spec", "back-to-refine", "narrow", "drop"), recommended: "back-to-spec" as const };
    show({ lane: "build", chat: [severe, aside] });
    expect(primaries()).toEqual(["Back to Spec (Recommended)"]);
    for (const name of ["Back to Refine", "Narrow the scope", "Drop"]) {
      expect(laneBar().getByRole("button", { name })).toBeEnabled();
    }
  });
});

// The mock-ups picked on 2026-12-11: an idea in one column, and a working Plan or Check with the chat wide.
describe("the layouts that follow what a lane has to show", () => {
  const layout = () => document.querySelector("[data-layout]")!.getAttribute("data-layout");

  it("puts an idea with no chat copy in one column, and one with a chat copy in two", () => {
    show({ lane: "ideas", state: "needs-you", chat: [] });
    expect(layout()).toBe("single");
    cleanup();
    show({
      lane: "ideas", state: "needs-you",
      chat: [{ kind: "message", id: "m1", from: "you", text: "Talk", at: "2026-12-11T10:00:00Z" } as CardDetail["chat"][number]],
    });
    expect(layout()).toBe("even");
  });

  it("gives Plan the wide chat while the planner works on a plan that isn't there yet", () => {
    show({ lane: "plan", state: "working", turnRunning: true, plan: null, pending: null });
    expect(layout()).toBe("working");
    cleanup();
    show({ lane: "plan", state: "working", turnRunning: true, plan: { steps: [], chunks: [], tests: [] } as never });
    expect(layout()).toBe("side");
  });

  it("keeps Plan's and Check's side column while a question waits, or no turn runs, or Check has a round", () => {
    const base = { ...detail, lane: "plan" as const, turnRunning: true, plan: null, pending: null };
    expect(showsWorkingLayout(base)).toBe(true);
    expect(showsWorkingLayout({ ...base, turnRunning: false })).toBe(false);
    expect(showsWorkingLayout({ ...base, pending: { id: "q" } as never })).toBe(false);
    const check = { ...base, lane: "check" as const, check: null, checkRun: null, history: { ...detail.history, checks: [] } };
    expect(showsWorkingLayout(check)).toBe(true);
    expect(showsWorkingLayout({ ...check, history: { ...detail.history, checks: [{} as never] } })).toBe(false);
    expect(showsWorkingLayout({ ...check, check: {} as never })).toBe(false);
    expect(showsWorkingLayout({ ...check, lane: "build" })).toBe(false);
  });
});

describe("a stopped card on the page", () => {
  const error: Extract<ChatItem, { kind: "error" }> = { kind: "error", id: "e1", at: "t", message: "The turn failed.", actions: ["retry"] };
  const stub = () => within(screen.getByRole("list", { name: "Lanes" })).getByText("Build").closest("li")!;
  const buildCard = { ...specCard, lane: "build" as const, spec: { ...specCard.spec!, review: "fresh" as const } };

  it("reads Stopped from the live newest line, and lights the stub as stopped", () => {
    page({ ...buildCard, chat: [error] }, "/cards/c1");
    expect(stub()).toHaveAttribute("data-state", "stopped");
    expect(stub()).toHaveTextContent("Build, Stopped");
  });

  it("reads Needs you while a question is open, whatever the newest line", () => {
    const pending = { id: "q1", kind: "question", questions: [] } as unknown as PendingItem;
    page({ ...buildCard, chat: [error], pending }, "/cards/c1");
    expect(stub()).toHaveAttribute("data-state", "needs-you");
  });

  it("keeps Needs you on a plan's wait line, which is no failure", () => {
    const wait = { ...error, wait: { missing: "the export code", card: null } };
    page({ ...buildCard, lane: "plan", chat: [wait] }, "/cards/c1");
    expect(within(screen.getByRole("list", { name: "Lanes" })).getByText("Plan").closest("li")).toHaveAttribute("data-state", "needs-you");
  });

  it("goes back to Needs you when a note follows the error line", () => {
    page({ ...buildCard, chat: [error, chat("spec-writer", "Carrying on.", "d2")] }, "/cards/c1");
    expect(stub()).toHaveAttribute("data-state", "needs-you");
  });

  // docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, How to verify 1
  it("stays Stopped when the hive's aside follows the error line", () => {
    page({ ...buildCard, chat: [error, aside] }, "/cards/c1");
    expect(stub()).toHaveAttribute("data-state", "stopped");
    expect(stub()).toHaveTextContent("Build, Stopped");
  });
});

describe("Drop on the card page", () => {
  const kept = { ...specCard, branch: "hive/bigger-font-1", worktreePath: "/repo/.claude/worktrees/bigger-font-1" };
  const menuButtons = () => {
    fireEvent.click(screen.getByRole("button", { name: "Card menu" }));
    return screen.queryAllByRole("button").map((b) => b.textContent ?? "");
  };

  it.each(["refine", "mockup", "spec", "plan", "build", "check", "tryit"] as const)("lists Drop between Park and Delete card in %s", (lane) => {
    vi.spyOn(api, "tokens").mockResolvedValue({ lanes: [] });
    page({ ...kept, lane }, "/cards/c1");
    const buttons = menuButtons();
    const drop = buttons.findIndex((t) => t.startsWith("Drop"));
    expect(drop).toBeGreaterThan(buttons.findIndex((t) => t.startsWith("Park")));
    expect(drop).toBeLessThan(buttons.findIndex((t) => t.startsWith("Delete card")));
  });

  it("lists Drop in Ship, but not on a card that landed", () => {
    vi.spyOn(api, "shipPlan").mockResolvedValue({
      base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
    });
    page({ ...kept, lane: "ship", pastChats: {} }, "/cards/c1");
    expect(menuButtons().some((t) => t.startsWith("Drop"))).toBe(true);
    cleanup();
    page({ ...kept, lane: "ship", pastChats: {}, onMain: true }, "/cards/c1");
    expect(menuButtons().some((t) => t.startsWith("Drop"))).toBe(false);
  });

  it.each(["ideas", "done"] as const)("lists no Drop in %s", (lane) => {
    page({ ...kept, lane, pastChats: {} }, "/cards/c1");
    expect(menuButtons().some((t) => t.startsWith("Drop"))).toBe(false);
  });

  it("asks in the band, naming the branch and the idea that goes, and drops on confirm", async () => {
    vi.spyOn(api, "tokens").mockResolvedValue({ lanes: [] });
    const drop = vi.spyOn(api, "drop").mockResolvedValue({} as never);
    page({ ...kept, lane: "build", deletedWith: { goes: [{ id: "i1", title: "Phase two" } as never], stays: [] } }, "/cards/c1");
    menuButtons();
    fireEvent.click(screen.getByRole("button", { name: /^Drop/ }));
    const row = screen.getByRole("group", { name: "Confirm Drop" });
    expect(row).toHaveTextContent("hive/bigger-font-1");
    expect(row).toHaveTextContent("“Phase two”");
    fireEvent.click(within(row).getByRole("button", { name: "Drop" }));
    await waitFor(() => expect(drop).toHaveBeenCalledWith("c1", ["i1"]));
  });
});

describe("a Dropped card in Done", () => {
  const dropped = (over: Partial<NonNullable<CardDetail["dropped"]>> = {}): CardDetail => ({
    ...specCard,
    lane: "done",
    state: "needs-you",
    branch: "hive/bigger-font-1",
    pastChats: {},
    dropped: { at: "2026-12-16T10:00:00.000Z", from: "build", branchesGone: null, ...over },
  });

  it("says where it was dropped from and how long its branch is kept, and shows the spec", () => {
    page(dropped(), "/cards/c1");
    expect(screen.getByText(/^Dropped from Build on 16 Dec$/)).toBeInTheDocument();
    expect(screen.getByText("Its branch hive/bigger-font-1 is kept until 15 Jan, then deleted.")).toBeInTheDocument();
    expect(screen.getByText("The spec")).toBeInTheDocument();
    expect(screen.queryByText(/Landed on main/)).toBeNull();
  });

  it("says when the sweep deleted its branches", () => {
    page(dropped({ branchesGone: "2026-01-15T03:00:00.000Z" }), "/cards/c1");
    expect(screen.getByText("Its branches were deleted on 15 Jan.")).toBeInTheDocument();
    expect(screen.queryByText(/is kept until/)).toBeNull();
  });

  it("shows Drop's note when it couldn't remove the folder, and no session's words", () => {
    const note = "Drop couldn't remove the folder C:/repo/.claude/worktrees/x. Remove it by hand once nothing uses it.";
    page({ ...dropped(), chat: [chat("hive", note, "n1"), chat("spec-writer", "Here's the spec.", "s1")] }, "/cards/c1");
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.queryByText("Here's the spec.")).toBeNull();
  });

  it("shows the brief when the card has no spec text", () => {
    page({ ...dropped(), spec: null }, "/cards/c1");
    expect(screen.getByText("Labels are too small to read.")).toBeInTheDocument();
  });

  it("draws the Done stub as Dropped, and strikes the lanes after the one it left", () => {
    page(dropped(), "/cards/c1");
    const list = screen.getByRole("list", { name: "Lanes" });
    expect(within(list).getByText("Done").closest("li")).toHaveAttribute("data-state", "dropped");
    expect(within(list).getByText("Done").closest("li")).toHaveTextContent("Done, Dropped");
    expect(within(list).getByText("Check").closest("li")).toHaveAttribute("data-status", "skipped");
    expect(within(list).getByText("Ship").closest("li")).toHaveAttribute("data-status", "skipped");
    expect(within(list).getByText("Build").closest("li")).not.toHaveAttribute("data-status", "skipped");
  });
});

// docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md
describe("what you typed", () => {
  const reply = () => screen.getByRole("textbox") as HTMLTextAreaElement;
  const strip = () => screen.getByRole("list", { name: "Lanes" });
  // The boxes keep their words under the address, which MemoryRouter leaves alone.
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "", "/cards/c1");
  });
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("is still in the reply box after a look at a finished lane", async () => {
    page(specCard, "/cards/c1");
    await userEvent.type(reply(), "half a reply");
    await userEvent.click(within(strip()).getByRole("link", { name: "Refine" }));
    expect(screen.getByText(/Looking back at Refine/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Back to Spec" }));
    expect(reply()).toHaveValue("half a reply");
    expect(sessionStorage.length).toBe(0);
  });

  it("isn't put in the next lane's box when the card moved on meanwhile", async () => {
    page({ ...specCard, lane: "mockup" }, "/cards/c1");
    await userEvent.type(reply(), "for the designer");
    await userEvent.click(within(strip()).getByRole("link", { name: "Refine" }));
    liveCard.current = { ...liveCard.current!, detail: specCard };
    await userEvent.click(screen.getByRole("link", { name: /^Back to / }));
    expect(reply()).toHaveValue("");
    expect(sessionStorage.length).toBe(0);
  });

  it("keeps nothing for a card you leave", async () => {
    page(specCard, "/cards/c1");
    await userEvent.type(reply(), "half a reply");
    cleanup();
    expect(sessionStorage.length).toBe(0);
  });
});

// docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md
it("closes the Delete question when the page goes to another card", async () => {
  liveCard.current = { detail: specCard, streaming: "", activity: null, activityWait: false };
  function Go() {
    const navigate = useNavigate();
    return <button onClick={() => { liveCard.current = { ...liveCard.current!, detail: { ...specCard, id: "c2" } }; navigate("/cards/c2"); }}>Other card</button>;
  }
  render(
    <MemoryRouter initialEntries={["/cards/c1"]}>
      <Go />
      <Routes>
        <Route path="/cards/:id" element={<Card />} />
      </Routes>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Card menu" }));
  await userEvent.click(screen.getByRole("button", { name: /^Delete card/ }));
  expect(screen.getByRole("group", { name: "Delete this card" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Other card" }));
  expect(screen.queryByRole("group", { name: "Delete this card" })).toBeNull();
});

// docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md
it("follows an idea edited in another tab until you type, so Start saves no older words", async () => {
  const idea = { ...detail, lane: "ideas" as const, state: "needs-you" as const, ideaTitle: "Font", ideaText: "Old words." };
  liveCard.current = { detail: idea, streaming: "", activity: null, activityWait: false };
  const ui = () => (
    <MemoryRouter initialEntries={["/cards/c1"]}>
      <Routes>
        <Route path="/cards/:id" element={<Card />} />
      </Routes>
    </MemoryRouter>
  );
  const update = vi.spyOn(api, "updateIdea").mockResolvedValue({} as never);
  const move = vi.spyOn(api, "moveCard").mockResolvedValue({} as never);
  const { rerender } = render(ui());
  liveCard.current = { ...liveCard.current, detail: { ...idea, ideaText: "Newer words." } };
  rerender(ui());
  expect(screen.getByRole("textbox", { name: "Idea" })).toHaveValue("Newer words.");
  await userEvent.click(screen.getByRole("button", { name: "Start" }));
  await waitFor(() => expect(move).toHaveBeenCalled());
  expect(update).not.toHaveBeenCalled();
});

// docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md, The block on the card page
describe("what the spec really says, in the Spec lane", () => {
  const withDiffs = [
    "# The spec",
    "",
    "## Differences from the brief",
    "",
    "- **Out of scope**",
    "  - Brief: The preview stays.",
    "  - Spec: The preview changes.",
    "  - Why: The paper differs.",
    "",
  ].join("\n");
  const spec = (over: Partial<NonNullable<CardDetail["spec"]>> = {}) => ({ ...specCard.spec!, text: withDiffs, retelling: { text: "Each printer has a size.", current: true }, ...over });

  it("draws the retelling and the differences above the spec", () => {
    page({ ...specCard, spec: spec() }, "/cards/c1");
    const block = screen.getByRole("heading", { level: 3, name: "The reviewer's retelling" });
    expect(screen.getByText("Each printer has a size.")).toBeInTheDocument();
    const diffs = screen.getByRole("region", { name: "Differences from the brief" });
    expect(within(diffs).getByRole("heading", { level: 3 })).toHaveTextContent("1 · 1 not settled");
    // The spec's own text comes after the block.
    const specTitle = screen.getByRole("heading", { name: "The spec" });
    expect(block.compareDocumentPosition(specTitle) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("draws nothing during an amendment, or before the spec is written", () => {
    page({ ...specCard, spec: spec(), amendment: { ...amendment, summary: null, signedOff: null } }, "/cards/c1");
    expect(screen.queryByRole("heading", { name: "The reviewer's retelling" })).toBeNull();
    cleanup();
    page({ ...specCard, spec: spec({ text: null }) }, "/cards/c1");
    expect(screen.queryByRole("heading", { name: "The reviewer's retelling" })).toBeNull();
  });

  it("looks back at it, quietly, from a later lane", () => {
    page({ ...specCard, lane: "plan", spec: spec(), pastChats: {} }, "/cards/c1?lane=spec");
    expect(screen.getByText("Signed off as it is")).toBeInTheDocument();
    expect(screen.queryByText("Not settled")).toBeNull();
  });
});
