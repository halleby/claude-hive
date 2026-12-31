import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { joinImages, resetWords, type CardDetail, type ReviewState } from "@hive/shared";
import { api } from "../api/client";
import type { MockupInfo } from "@hive/shared";
import { imageId, paste, picture, stubImages } from "./imageTestUtils";
import { LaneActionDoneProvider, laneActionsFor } from "./laneActions";
import { LaneBar, REVIEW_TEXT, SpecStateLine, TurnStatusLine } from "./LaneBar";

function detail(review: ReviewState, over: Partial<CardDetail> = {}, text: string | null = "# Spec"): CardDetail {
  return {
    id: "c1",
    projectId: "p1",
    projectName: "m",
    projectColor: "blue",
    projectIcon: "anchor",
    title: "T",
    ideaTitle: "i",
    ideaText: "i",
    lane: "spec",
    state: "needs-you",
    moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
    branch: null,
    worktreePath: null,
    brief: null,
    mockup: null,
    spec: { path: "docs/specs/x.md", text, review, signoffAfterReview: false, signoffAfterAnswers: false },
    specPath: "docs/specs/x.md",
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
    ...over,
  };
}

afterEach(() => vi.restoreAllMocks());

/** The bar as the Spec view draws it: its one state line and every action on offer. */
function SpecBar({ d, onMoved = () => {} }: { d: CardDetail; onMoved?: () => void }) {
  return <LaneBar cardId={d.id} actions={laneActionsFor(d)} onMoved={onMoved} state={<SpecStateLine detail={d} />} />;
}
function PlainBar({ d, onMoved = () => {} }: { d: CardDetail; onMoved?: () => void }) {
  return <LaneBar cardId={d.id} actions={laneActionsFor(d)} onMoved={onMoved} />;
}
const bar = () => within(screen.getByRole("group", { name: "Lane actions" }));

const cases: Array<[ReviewState, string, boolean, boolean]> = [
  // state, text, Review enabled, Sign off enabled
  ["none", "No review yet", true, false],
  ["running", "Review running…", false, false],
  ["applying", "Applying the review…", false, false],
  ["unfinished", "Review not finished: retry", false, false],
  ["fresh", "Reviewed: you can sign off", false, true],
  ["stale", "Changed since the review", true, false],
  ["skipped", "Review skipped by the spec writer: you can sign off", true, true],
];

describe("LaneBar, Spec's review state", () => {
  it.each(cases)("%s: says %s", (state, text, review, signoff) => {
    render(<SpecBar d={detail(state)} />);
    expect(bar().getByRole("status")).toHaveTextContent(text);
    expect(REVIEW_TEXT[state]).toBe(text);
    expect(bar().getByRole("button", { name: "Review" })).toHaveProperty("disabled", !review);
    expect(bar().getByRole("button", { name: "Sign off" })).toHaveProperty("disabled", !signoff);
  });

  it("gives Sign off's reason on its own line while it is greyed, and none when it is enabled", () => {
    const { rerender } = render(<SpecBar d={detail("stale")} />);
    // The primary, Sign off, is greyed: its reason is the bar's one line, not a tooltip alone.
    expect(bar().getByText("Review the changed spec again first")).toBeInTheDocument();
    expect(bar().getByRole("button", { name: "Sign off" })).toHaveAttribute("title", "Review the changed spec again first");
    rerender(<SpecBar d={detail("fresh")} />);
    expect(screen.queryByText(/first$/)).not.toBeInTheDocument();
  });

  it("gives a greyed Review its reason as its title", () => {
    render(<SpecBar d={detail("fresh")} />);
    expect(bar().getByRole("button", { name: "Review" })).toHaveAttribute("title", "Already reviewed");
  });

  it("greys both buttons while a turn runs, and Review while the spec isn't written", () => {
    const { rerender } = render(<SpecBar d={detail("fresh", { turnRunning: true })} />);
    expect(bar().getByRole("button", { name: "Sign off" })).toBeDisabled();
    rerender(<SpecBar d={detail("none", { turnRunning: true })} />);
    expect(bar().getByRole("button", { name: "Review" })).toBeDisabled();
    rerender(<SpecBar d={detail("none", {}, null)} />);
    expect(bar().getByRole("button", { name: "Review" })).toBeDisabled();
  });

  it("calls review and signoff, calls onMoved after sign-off and shows a refusal", async () => {
    const review = vi.spyOn(api, "review").mockResolvedValue({ ok: true });
    const signoff = vi.spyOn(api, "signoff").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    const { rerender } = render(<SpecBar d={detail("none")} onMoved={onMoved} />);
    await userEvent.click(bar().getByRole("button", { name: "Review" }));
    expect(review).toHaveBeenCalledWith("c1");
    rerender(<SpecBar d={detail("fresh")} onMoved={onMoved} />);
    await userEvent.click(bar().getByRole("button", { name: "Sign off" }));
    expect(signoff).toHaveBeenCalledWith("c1");
    expect(onMoved).toHaveBeenCalled();

    signoff.mockRejectedValue(new Error("The spec changed since the review"));
    await userEvent.click(bar().getByRole("button", { name: "Sign off" }));
    expect(await bar().findByRole("alert")).toHaveTextContent("The spec changed since the review");
  });

  it.each(cases)("%s: Sign off leads, then Review and Review & sign off, which follows Review, then Back to Refine, with Pause last", (state) => {
    render(<SpecBar d={detail(state)} />);
    const buttons = bar().getAllByRole("button") as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent)).toEqual(["Sign off", "Review", "Review & sign off", "Back to Refine", "Pause"]);
    expect(buttons[2]!).toHaveProperty("disabled", buttons[1]!.disabled);
    expect(buttons[2]!.getAttribute("title")).toBe(buttons[1]!.getAttribute("title"));
  });

  it("calls review with a sign-off request and reports the lane action", async () => {
    const review = vi.spyOn(api, "review").mockResolvedValue({ ok: true });
    const done = vi.fn();
    render(
      <LaneActionDoneProvider value={done}>
        <SpecBar d={detail("none")} />
      </LaneActionDoneProvider>,
    );
    await userEvent.click(bar().getByRole("button", { name: "Review & sign off" }));
    expect(review).toHaveBeenCalledWith("c1", { signoff: true });
    expect(done).toHaveBeenCalledWith("review-signoff");
  });

  it.each<[ReviewState, boolean, boolean]>([
    ["running", true, true],
    ["applying", true, true],
    ["running", false, false],
    ["fresh", true, false],
    ["none", true, false],
  ])("%s with signoffAfterReview %s: status note shown %s", (state, flag, shown) => {
    const d = detail(state);
    render(<SpecBar d={{ ...d, spec: { ...d.spec!, signoffAfterReview: flag } }} />);
    const note = "signs off by itself if it asks you nothing";
    if (shown) expect(screen.getByRole("status")).toHaveTextContent(`${REVIEW_TEXT[state]} · ${note}`);
    else expect(screen.getByRole("status").textContent).not.toContain(note);
  });

  it.each<[string, ReviewState, boolean, boolean, boolean, string | null]>([
    ["applying, answered with Send & sign off", "applying", true, true, false, "signs off by itself once it's applied"],
    ["running, plain request", "running", true, false, false, "signs off by itself if it asks you nothing"],
    ["a question pending", "running", true, true, true, null],
    ["request not set", "applying", false, true, false, null],
  ])("answers note: %s", (_n, state, request, answers, pending, note) => {
    const d = detail(state);
    const spec = { ...d.spec!, signoffAfterReview: request, signoffAfterAnswers: answers };
    const withPending = pending ? { pending: { id: "q", kind: "question" as const, questions: [] } } : {};
    render(<SpecBar d={{ ...d, ...withPending, spec }} />);
    const text = screen.getByRole("status").textContent ?? "";
    if (note) expect(text).toBe(`${REVIEW_TEXT[state]} · ${note}`);
    else expect(text).toBe(REVIEW_TEXT[state]);
  });

  // docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Where it shows: the review line's endings with the switch on
  it.each<[string, ReviewState, boolean, Partial<CardDetail>, string]>([
    ["Review & sign off", "running", false, {}, "signs off by itself if it asks you nothing, then pauses before the planner"],
    ["Send & sign off", "applying", true, {}, "signs off by itself once it's applied, then pauses before the planner"],
    [
      "a route without Plan", "running", false,
      { route: { route: "spec", reason: "r", recommended: [], skip: ["plan"], flipped: [] } },
      "signs off by itself if it asks you nothing, then pauses before the developer",
    ],
  ])("switch on, %s: the line says it then pauses", (_n, state, answers, over, note) => {
    const d = detail(state, { pauseBeforePlanner: true, ...over });
    render(<SpecBar d={{ ...d, spec: { ...d.spec!, signoffAfterReview: true, signoffAfterAnswers: answers } }} />);
    expect(screen.getByRole("status").textContent).toBe(`${REVIEW_TEXT[state]} · ${note}`);
  });

  it("switch on, during an open amendment not taken over: the line says the amendment's sign-off pauses", () => {
    const amendment = { n: 1, words: "w", points: [], summary: null, signedOff: null, reviewed: false, takenOver: false };
    const d = detail("none", { pauseBeforePlanner: true, amendment });
    const { unmount } = render(<SpecBar d={d} />);
    expect(screen.getByRole("status").textContent).toBe(
      `${REVIEW_TEXT.none} · pauses before the planner when the amendment signs off`,
    );
    unmount();
    render(<SpecBar d={{ ...d, amendment: { ...amendment, takenOver: true } }} />);
    expect(screen.getByRole("status").textContent).toBe(REVIEW_TEXT.none);
  });

  it("switch off: no pause ending", () => {
    const d = detail("running", { pauseBeforePlanner: false });
    render(<SpecBar d={{ ...d, spec: { ...d.spec!, signoffAfterReview: true } }} />);
    expect(screen.getByRole("status").textContent).toBe(`${REVIEW_TEXT.running} · signs off by itself if it asks you nothing`);
  });

  it("draws no state line without a spec", () => {
    expect(render(<SpecStateLine detail={{ ...detail("none"), spec: null }} />).container).toBeEmptyDOMElement();
  });
});

const BRIEF: CardDetail["brief"] = {
    title: "Adjustable printer font",
    problem: "Labels are too small to read.",
    whoItsFor: "Operators",
    whatDoneLooksLike: ["Font size per printer"],
    outOfScope: [],
    openPoints: [],
  };
const refine = (over: Partial<CardDetail> = {}): CardDetail => detail("none", { lane: "refine", spec: null, brief: BRIEF, ...over });
const goodOnToMockup = () => bar().getByRole("button", { name: "Good · on to Mockup" });
const goodSkip = () => bar().getByRole("button", { name: "Good · skip to Spec" });

describe("LaneBar, Refine's Good", () => {
  it("sends skipMockup: false from 'on to Mockup', then reports the move", async () => {
    const good = vi.spyOn(api, "good").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    render(<PlainBar d={refine()} onMoved={onMoved} />);
    await userEvent.click(goodOnToMockup());
    expect(good).toHaveBeenCalledWith("c1", { skipMockup: false });
    expect(onMoved).toHaveBeenCalledOnce();
  });

  it("sends skipMockup: true from 'skip to Spec'", async () => {
    const good = vi.spyOn(api, "good").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    render(<PlainBar d={refine()} onMoved={onMoved} />);
    await userEvent.click(goodSkip());
    expect(good).toHaveBeenCalledWith("c1", { skipMockup: true });
    expect(onMoved).toHaveBeenCalledOnce();
  });

  it("greys both while a turn runs or a question waits, with the reason", () => {
    const { rerender } = render(<PlainBar d={refine({ turnRunning: true })} />);
    expect(goodOnToMockup()).toBeDisabled();
    expect(goodSkip()).toBeDisabled();
    expect(bar().getByText("Wait for the product owner to finish")).toBeInTheDocument();
    rerender(<PlainBar d={refine({ pending: {} as never })} />);
    expect(goodOnToMockup()).toBeDisabled();
    expect(goodSkip()).toBeDisabled();
    expect(bar().getByText("Answer the product owner first")).toBeInTheDocument();
  });

  it("shows the error and doesn't report a move or the lane action", async () => {
    vi.spyOn(api, "good").mockRejectedValue(new Error("Nope"));
    const onMoved = vi.fn();
    const done = vi.fn();
    render(
      <LaneActionDoneProvider value={done}>
        <PlainBar d={refine()} onMoved={onMoved} />
      </LaneActionDoneProvider>,
    );
    await userEvent.click(goodSkip());
    expect(await bar().findByRole("alert")).toHaveTextContent("Nope");
    expect(onMoved).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
  });
});

const pages: MockupInfo = {
  folder: "docs/mockups/c1",
  current: { kind: "pages", page: "docs/mockups/c1/index.html" },
  kept: null,
  files: ["index.html"],
};
const mockupCard = (over: Partial<CardDetail> = {}): CardDetail =>
  detail("none", { lane: "mockup", spec: null, mockup: pages, ...over });
const keep = () => bar().getByRole("button", { name: "Good · keep in docs/mockups" });
const dontKeep = () => bar().getByRole("button", { name: "Good · don't keep" });

describe("LaneBar, Mockup's Good", () => {
  it("greys Keep until the designer has named a mockup, and says why", () => {
    render(<PlainBar d={mockupCard({ mockup: { ...pages, current: null, files: [] } })} />);
    expect(keep()).toBeDisabled();
    expect(dontKeep()).toBeEnabled();
    expect(bar().getByText("Keep needs a mockup: the designer hasn't named one yet.")).toBeInTheDocument();
    expect(keep()).toHaveAttribute("title", "Keep needs a mockup: the designer hasn't named one yet.");
  });

  it("greys both while the designer works or a question waits", () => {
    const { rerender } = render(<PlainBar d={mockupCard({ turnRunning: true })} />);
    expect(keep()).toBeDisabled();
    expect(dontKeep()).toBeDisabled();
    expect(bar().getByText("Wait for the designer to finish")).toBeInTheDocument();
    rerender(<PlainBar d={mockupCard({ pending: {} as never })} />);
    expect(keep()).toBeDisabled();
    expect(dontKeep()).toBeDisabled();
  });

  it("says how many versions are ready and greys both Goods until one is picked", () => {
    const versions: MockupInfo = {
      ...pages,
      current: {
        kind: "versions",
        versions: [
          { name: "A · Slider", folder: "a-slider", page: "docs/mockups/c1/a-slider/index.html" },
          { name: "B · Field", folder: "b-field", page: "docs/mockups/c1/b-field/index.html" },
        ],
      },
    };
    const d = mockupCard({ mockup: versions, turnStatus: { status: "ready", waitingFor: null } });
    render(<LaneBar cardId={d.id} actions={laneActionsFor(d)} onMoved={() => {}} state={<TurnStatusLine detail={d} />} />);
    expect(bar().getByText("2 versions ready")).toBeInTheDocument();
    expect(keep()).toBeDisabled();
    expect(dontKeep()).toBeDisabled();
    expect(bar().getByText("Pick a version first.")).toBeInTheDocument();
  });

  it("sends keep: true and keep: false, each then reporting the move", async () => {
    const good = vi.spyOn(api, "good").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    render(<PlainBar d={mockupCard()} onMoved={onMoved} />);
    await userEvent.click(keep());
    expect(good).toHaveBeenLastCalledWith("c1", { keep: true });
    await userEvent.click(dontKeep());
    expect(good).toHaveBeenLastCalledWith("c1", { keep: false });
    expect(onMoved).toHaveBeenCalledTimes(2);
  });

  it("shows the error and reports nothing when the move is refused", async () => {
    vi.spyOn(api, "good").mockRejectedValue(new Error("The folder is empty"));
    const onMoved = vi.fn();
    const done = vi.fn();
    render(
      <LaneActionDoneProvider value={done}>
        <PlainBar d={mockupCard()} onMoved={onMoved} />
      </LaneActionDoneProvider>,
    );
    await userEvent.click(keep());
    expect(await bar().findByRole("alert")).toHaveTextContent("The folder is empty");
    expect(onMoved).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
  });
});

describe("LaneBar", () => {
  it("shows Stop while a turn runs and calls api.stop", async () => {
    const stop = vi.spyOn(api, "stop").mockResolvedValue({} as never);
    const done = vi.fn();
    render(
      <LaneActionDoneProvider value={done}>
        <PlainBar d={refine({ turnRunning: true })} />
      </LaneActionDoneProvider>,
    );
    await userEvent.click(bar().getByRole("button", { name: "Stop" }));
    expect(stop).toHaveBeenCalledWith("c1");
    expect(done).toHaveBeenCalledWith("stop");
  });

  it("shows no Stop while nothing runs", () => {
    render(<PlainBar d={refine()} />);
    expect(bar().queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("renders nothing with no actions and no state", () => {
    const { container } = render(<LaneBar cardId="c1" actions={[]} onMoved={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is drawn for a state line alone", () => {
    render(<LaneBar cardId="c1" actions={[]} onMoved={() => {}} state={<p>Some state</p>} />);
    expect(bar().getByText("Some state")).toBeInTheDocument();
  });

  it("disables its buttons while its own call runs", async () => {
    let finish: () => void = () => {};
    vi.spyOn(api, "good").mockImplementation(() => new Promise((resolve) => { finish = () => resolve({} as never); }));
    render(<PlainBar d={refine()} />);
    await userEvent.click(goodOnToMockup());
    await waitFor(() => expect(goodOnToMockup()).toBeDisabled());
    expect(goodSkip()).toBeDisabled();
    finish();
    await waitFor(() => expect(goodOnToMockup()).toBeEnabled());
    expect(goodSkip()).toBeEnabled();
  });

  it("never shows a prompt line", () => {
    const { rerender } = render(<PlainBar d={refine()} />);
    expect(screen.queryByText(/Happy with the/)).toBeNull();
    rerender(<PlainBar d={mockupCard()} />);
    expect(screen.queryByText(/Happy with the/)).toBeNull();
  });
});

describe("LaneBar, the talk lanes' turn status", () => {
  const waitingFor = { status: "waiting", waitingFor: "where the guidance lives" } as const;
  const refine = (over: Partial<CardDetail> = {}) =>
    detail("none", { lane: "refine", spec: null, brief: BRIEF, ...over });
  const TalkBar = ({ d }: { d: CardDetail }) => (
    <LaneBar cardId={d.id} actions={laneActionsFor(d)} onMoved={() => {}} state={<TurnStatusLine detail={d} />} />
  );

  it("asks before Good while the session waits, naming what it waits for, and calls nothing until you confirm", async () => {
    const good = vi.spyOn(api, "good").mockResolvedValue(undefined as never);
    const onMoved = vi.fn();
    render(<LaneBar cardId="c1" actions={laneActionsFor(refine({ turnStatus: waitingFor }))} onMoved={onMoved} />);
    await userEvent.click(bar().getByRole("button", { name: "Good · on to Mockup" }));
    expect(good).not.toHaveBeenCalled();
    const row = screen.getByRole("group", { name: "Confirm Good · on to Mockup" });
    expect(within(row).getByText(/waiting for your reply: where the guidance lives/)).toBeInTheDocument();
    // The hand in front of the wording, the action's own label and icon as the primary button, and Cancel.
    expect(row.querySelector('p svg[data-icon="badges.needs-you"]')).not.toBeNull();
    const primary = within(row).getByRole("button", { name: "Good · on to Mockup" });
    expect(primary).toHaveAttribute("data-variant", "primary");
    expect(primary.querySelector('svg[data-icon="laneActions.good"]')).not.toBeNull();
    expect(within(row).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    await userEvent.click(within(row).getByRole("button", { name: "Good · on to Mockup" }));
    await waitFor(() => expect(good).toHaveBeenCalledWith("c1", { skipMockup: false }));
    expect(onMoved).toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
  });

  it("Cancel and Escape close the row without calling", async () => {
    const good = vi.spyOn(api, "good").mockResolvedValue(undefined as never);
    render(<LaneBar cardId="c1" actions={laneActionsFor(refine({ turnStatus: waitingFor }))} onMoved={() => {}} />);
    await userEvent.click(bar().getByRole("button", { name: "Good · on to Mockup" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
    await userEvent.click(bar().getByRole("button", { name: "Good · on to Mockup" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
    expect(good).not.toHaveBeenCalled();
  });

  it("drops a row a live update took down, so it doesn't come back when the session waits again", async () => {
    const { rerender } = render(
      <LaneBar cardId="c1" actions={laneActionsFor(refine({ turnStatus: waitingFor }))} onMoved={() => {}} />,
    );
    await userEvent.click(bar().getByRole("button", { name: "Good · on to Mockup" }));
    expect(screen.getByRole("group", { name: "Confirm Good · on to Mockup" })).toBeInTheDocument();
    rerender(<LaneBar cardId="c1" actions={laneActionsFor(refine({ turnStatus: null, waitsFor: [] }))} onMoved={() => {}} />);
    expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
    rerender(<LaneBar cardId="c1" actions={laneActionsFor(refine({ turnStatus: waitingFor }))} onMoved={() => {}} />);
    expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
  });

  it("moves on at once when the session says ready", async () => {
    const good = vi.spyOn(api, "good").mockResolvedValue(undefined as never);
    render(<LaneBar cardId="c1" actions={laneActionsFor(refine({ turnStatus: { status: "ready", waitingFor: null } }))} onMoved={() => {}} />);
    await userEvent.click(bar().getByRole("button", { name: "Good · on to Mockup" }));
    await waitFor(() => expect(good).toHaveBeenCalled());
    expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
  });

  it.each([
    ["refine", "Brief ready"],
    ["mockup", "Mockup ready"],
    ["spec", "Spec ready"],
  ] as const)("says %s's ready line while the card waits", (lane, text) => {
    render(<TalkBar d={detail("none", { lane, turnStatus: { status: "ready", waitingFor: null } })} />);
    expect(bar().getByRole("status")).toHaveTextContent(text);
    expect(bar().getByRole("status").querySelector('svg[data-icon="lanes.done"]')).not.toBeNull();
  });

  it("says what it waits for, and shows nothing while a turn runs, a question is pending, or it said neither", () => {
    const { rerender } = render(<TalkBar d={refine({ turnStatus: waitingFor })} />);
    expect(bar().getByRole("status")).toHaveTextContent("Waiting for your reply: where the guidance lives");
    expect(bar().getByRole("status").querySelector('svg[data-icon="badges.needs-you"]')).not.toBeNull();
    expect(bar().getByRole("status").querySelector('svg[data-icon="lanes.done"]')).toBeNull();
    rerender(<TalkBar d={refine({ turnStatus: waitingFor, turnRunning: true, state: "working" })} />);
    expect(screen.queryByText(/Waiting for your reply/)).toBeNull();
    rerender(<TalkBar d={refine({ turnStatus: null, waitsFor: [] })} />);
    expect(screen.queryByText(/ready|Waiting for your reply/)).toBeNull();
  });
});

describe("LaneBar, paused", () => {
  const since = "2026-12-04T14:02:00";
  const pausedDetail = (over: Partial<CardDetail> = {}) =>
    detail("none", { lane: "build", state: "paused", paused: { since, stopped: "developer", leftQueue: false }, ...over }, null);
  const bar = (d: CardDetail) =>
    render(
      <LaneBar cardId="c1" actions={laneActionsFor(d)} onMoved={() => {}} paused={d} />,
    );

  it("says since when, then the first reason that holds, with Resume beside it", () => {
    bar(pausedDetail());
    const line = screen.getByRole("status");
    expect(line).toHaveTextContent(`Paused since ${resetWords(since)} · Nothing runs until you resume.`);
    expect(screen.getByRole("button", { name: "Resume" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("names an open question first", () => {
    const pending = { id: "q", kind: "permission", toolName: "Bash", detail: "ls" } as const;
    bar(pausedDetail({ pending }));
    expect(screen.getByRole("status")).toHaveTextContent("Its question asks you again when you resume.");
  });

  it("names Try it's stopped app, then a queue it left", () => {
    const { unmount } = bar(pausedDetail({ lane: "tryit" }));
    expect(screen.getByRole("status")).toHaveTextContent("Its app is stopped. Resume starts it again.");
    unmount();
    bar(pausedDetail({ lane: "ship", paused: { since, stopped: null, leftQueue: true } }));
    expect(screen.getByRole("status")).toHaveTextContent("It left the Land on main queue.");
  });

  // docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md: a sign-off with Pause before the planner on
  it("shows Back to Spec beside Resume on a card a sign-off paused, and presses back-to-spec", async () => {
    const back = vi.spyOn(api, "backToSpec").mockResolvedValue({} as never);
    bar(pausedDetail({ lane: "plan", paused: { since, stopped: null, leftQueue: false, signoff: true } }));
    expect(screen.getByRole("status")).toHaveTextContent("Nothing runs until you resume.");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Resume", "Back to Spec"]);
    await userEvent.click(screen.getByRole("button", { name: "Back to Spec" }));
    expect(back).toHaveBeenCalledWith("c1");
  });

  it("offers no Sign off & pause in Spec, and draws its control under the buttons, on the reason's line", () => {
    const spec = detail("none", { lane: "spec" }, "# Spec");
    const { container } = render(
      <LaneBar cardId="c1" actions={laneActionsFor(spec)} onMoved={() => {}} paused={spec} control={<span>the switch</span>} />,
    );
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).not.toContain("Sign off & pause");
    const group = container.querySelector('[role="group"]')!;
    const children = [...group.children];
    const control = children.findIndex((el) => el.contains(screen.getByText("the switch")));
    const row = children.findIndex((el) => el.contains(screen.getByRole("button", { name: "Sign off" })));
    const reason = children.findIndex((el) => el.contains(screen.getByText("Run the review first")));
    expect(row).toBeGreaterThanOrEqual(0);
    expect(control).toBe(row + 1);
    expect(reason).toBe(control);
  });

  it("ends an unpaused bar with Pause, and Resume presses the resume call", async () => {
    const live = detail("none", { lane: "build", state: "working" }, null);
    const { unmount } = render(<LaneBar cardId="c1" actions={laneActionsFor(live)} onMoved={() => {}} paused={live} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names.at(-1)).toBe("Pause");
    expect(screen.queryByText(/Paused since/)).toBeNull();
    unmount();
    const resume = vi.spyOn(api, "resume").mockResolvedValue({} as never);
    bar(pausedDetail());
    await userEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(resume).toHaveBeenCalledWith("c1");
  });
});

describe("LaneBar on a phone", () => {
  afterEach(() => vi.unstubAllGlobals());
  const phone = () =>
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const names = () => screen.getAllByRole("button").map((b) => b.textContent);

  it("pins the main button with the rest behind More, and leaves Pause to the card's ☰", async () => {
    phone();
    render(<SpecBar d={detail("fresh")} />);
    expect(names()).toEqual(["Sign off", "More"]);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(names()).toEqual(["Sign off", "Review", "Review & sign off", "Back to Refine", "Less"]);
    expect(screen.getByRole("button", { name: "Less" })).toHaveAttribute("aria-expanded", "true");
  });

  it("puts the pause switch behind More, and says what it does while it's on", async () => {
    phone();
    const d = detail("fresh");
    const sw = <label>Pause before the planner<input type="checkbox" /></label>;
    const actions = laneActionsFor(d).filter((action) => action.id === "signoff");
    render(<LaneBar cardId="c1" actions={actions} onMoved={() => {}} control={sw} controlNote="Pauses before the planner" />);
    expect(names()).toEqual(["Sign off", "More"]);
    expect(screen.queryByLabelText("Pause before the planner")).toBeNull();
    expect(screen.getByText("Pauses before the planner")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByLabelText("Pause before the planner")).toBeInTheDocument();
  });

  it("pins Stop while a turn runs, since the others wait for it", () => {
    phone();
    render(<SpecBar d={detail("fresh", { turnRunning: true })} />);
    expect(names()).toEqual(["Stop", "More"]);
  });

  it("shows two buttons with no More", () => {
    phone();
    const d = detail("none", { lane: "tryit", spec: null });
    const accepts = laneActionsFor(d).filter((action) => action.id !== "send-back");
    render(<LaneBar cardId="c1" actions={accepts} onMoved={() => {}} />);
    expect(names()).toEqual(["Accept & land on main", "Accept"]);
  });

  it("pins only what can be pressed while a question waits", () => {
    phone();
    const d = detail("none", {
      lane: "refine",
      turnRunning: true,
      pending: { id: "q", kind: "permission", toolName: "Bash", detail: "ls" },
    });
    expect(laneActionsFor(d).some((action) => !action.enabled)).toBe(true);
    render(<LaneBar cardId="c1" actions={laneActionsFor(d)} onMoved={() => {}} quiet />);
    expect(names()).toEqual(["Stop"]);
  });

  it("ignores a press for a moment after Stop gives way to Accept & land on main", async () => {
    phone();
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    const now = vi.spyOn(Date, "now").mockReturnValue(10_000);
    // A finished setup, so Accept & land on main asks nothing first (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
    const setup: CardDetail["setup"] = {
      status: "done", reason: null, copied: [], leftOut: [], installed: "", start: [], test: "npm test", shared: [], notes: "",
    };
    const accepts = laneActionsFor(detail("none", { lane: "tryit", spec: null, setup })).filter((action) => action.id !== "send-back");
    const stop = laneActionsFor(detail("fresh", { turnRunning: true })).filter((action) => action.id === "stop");
    const { rerender } = render(<LaneBar cardId="c1" actions={stop} onMoved={() => {}} />);
    expect(names()).toEqual(["Stop"]);
    rerender(<LaneBar cardId="c1" actions={accepts} onMoved={() => {}} />);
    now.mockReturnValue(10_300);
    await userEvent.click(screen.getByRole("button", { name: "Accept & land on main" }));
    expect(accept).not.toHaveBeenCalled();
    now.mockReturnValue(11_000);
    await userEvent.click(screen.getByRole("button", { name: "Accept & land on main" }));
    expect(accept).toHaveBeenCalledExactlyOnceWith("c1", { land: true });
  });
});

describe("SpecStateLine", () => {
  const ready = { status: "ready" as const, waitingFor: null };
  it("joins the turn status and the review in one status region", () => {
    const d = detail("fresh", { turnStatus: ready });
    render(<SpecStateLine detail={d} />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(`Spec ready·${REVIEW_TEXT.fresh}`);
  });
  it("says only the review without a turn status", () => {
    render(<SpecStateLine detail={detail("stale")} />);
    expect(screen.getByRole("status")).toHaveTextContent(REVIEW_TEXT.stale);
    expect(screen.getByRole("status").textContent).not.toContain("·");
  });
  it("says only the turn when the spec isn't written", () => {
    render(<SpecStateLine detail={detail("none", { turnStatus: ready }, null)} />);
    expect(screen.getByRole("status")).toHaveTextContent("Spec ready");
    expect(screen.getByRole("status").textContent).not.toContain("·");
    expect(screen.getByRole("status").textContent).not.toContain("No review");
  });
  it("draws nothing with neither", () => {
    expect(render(<SpecStateLine detail={detail("none", {}, null)} />).container).toBeEmptyDOMElement();
  });
});

describe("LaneBar, a severe verdict's ways out", () => {
  const severe = (over: Partial<CardDetail> = {}): CardDetail =>
    detail(
      "fresh",
      {
        lane: "check",
        state: "stopped",
        title: "Printer font",
        branch: "hive/printer-font",
        chat: [
          {
            kind: "error", id: "e1", at: "t", message: "A severe issue was found.",
            actions: ["back-to-spec", "back-to-refine", "narrow", "drop"], recommended: "narrow",
          },
        ],
        ...over,
      },
      null,
    );
  const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

  it("puts the recommended way first, as the only main button, with (Recommended)", () => {
    render(<PlainBar d={severe()} />);
    const buttons = bar().getAllByRole("button");
    expect(buttons[0]).toHaveTextContent("Narrow the scope (Recommended)");
    expect(bar().getByRole("button", { name: "Back to Spec" })).toBeEnabled();
    expect(bar().getByRole("button", { name: "Back to Refine" })).toBeEnabled();
    expect(bar().getByRole("button", { name: "Drop" })).toBeEnabled();
  });

  it("calls Back to Refine with the card's id", async () => {
    const back = vi.spyOn(api, "backToRefine").mockResolvedValue({} as never);
    render(<PlainBar d={severe()} />);
    await press("Back to Refine");
    expect(back).toHaveBeenCalledExactlyOnceWith("c1");
  });

  it("opens Narrow's box with its send greyed while it is empty or only whitespace, then sends the text", async () => {
    const narrow = vi.spyOn(api, "narrow").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    render(<PlainBar d={severe()} onMoved={onMoved} />);
    await press(/Narrow the scope/);
    const send = screen.getAllByRole("button", { name: "Narrow the scope" }).at(-1)!;
    expect(send).toBeDisabled();
    const box = screen.getByRole("textbox", { name: "What to cut" });
    await userEvent.type(box, "   ");
    expect(send).toBeDisabled();
    await userEvent.type(box, "the export part");
    expect(send).toBeEnabled();
    await userEvent.click(send);
    expect(narrow).toHaveBeenCalledExactlyOnceWith("c1", "the export part");
    expect(onMoved).toHaveBeenCalled();
  });

  it("sends an image with what to cut, or alone", async () => {
    stubImages();
    const narrow = vi.spyOn(api, "narrow").mockResolvedValue({} as never);
    render(<PlainBar d={severe()} />);
    await press(/Narrow the scope/);
    paste(screen.getByRole("textbox", { name: "What to cut" }), [picture()]);
    const send = screen.getAllByRole("button", { name: "Narrow the scope" }).at(-1)!;
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(send);
    expect(narrow).toHaveBeenCalledExactlyOnceWith("c1", joinImages("", [imageId(1)]));
  });

  it("lists the card's files after @ in Narrow's box, and the list's Esc leaves the box open", async () => {
    const files = vi.spyOn(api, "files").mockResolvedValue({
      entries: [{ path: "docs/CONCEPT.md", folder: false, hit: [0, 4] }], more: 0, from: "worktree", projectName: "m",
    });
    render(<PlainBar d={severe()} />);
    await press(/Narrow the scope/);
    await userEvent.type(screen.getByRole("textbox", { name: "What to cut" }), "@conc");
    expect(files).toHaveBeenLastCalledWith({ cardId: "c1" }, "conc");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("textbox", { name: "What to cut" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "What to cut" })).toBeNull();
  });

  it("closes Narrow's box on Cancel and sends nothing", async () => {
    const narrow = vi.spyOn(api, "narrow").mockResolvedValue({} as never);
    render(<PlainBar d={severe()} />);
    await press(/Narrow the scope/);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "What to cut" })).toBeNull();
    expect(narrow).not.toHaveBeenCalled();
  });

  it("asks Drop's question first, naming the ideas that go, and calls drop only on the confirm", async () => {
    const drop = vi.fn().mockResolvedValue(undefined);
    const d = severe({
      deletedWith: { goes: [{ id: "i1", title: "Phase two" } as never], stays: [] },
    });
    render(<LaneBar cardId="c1" actions={laneActionsFor(d)} calls={{ drop }} onMoved={() => {}} />);
    await press("Drop");
    expect(drop).not.toHaveBeenCalled();
    const row = screen.getByRole("group", { name: "Confirm Drop" });
    expect(row).toHaveTextContent("Drop “Printer font”? It moves to Done as Dropped.");
    expect(row).toHaveTextContent("hive/printer-font");
    expect(row).toHaveTextContent("“Phase two”");
    await userEvent.click(within(row).getByRole("button", { name: "Drop" }));
    await waitFor(() => expect(drop).toHaveBeenCalledOnce());
  });
});
