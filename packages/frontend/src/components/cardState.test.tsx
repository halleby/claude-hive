import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { describe, expect, it } from "vitest";
import type { CardDetail, ErrorAction } from "@hive/shared";
import { applyCardEvent, type CardLive } from "./cardState";
import { api } from "../api/client";
import { Chat } from "./Chat";
import { LaneBar } from "./LaneBar";
import { laneActionsFor } from "./laneActions";

const detail: CardDetail = {
  id: "c1",
  projectId: "p1",
  projectName: "magic-grow",
  projectColor: "blue",
  projectIcon: "anchor",
  title: "Seed price history",
  ideaTitle: "idea",
  ideaText: "idea",
  lane: "refine",
  state: "working",
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
  branch: "hive/x",
  worktreePath: "/r/.claude/worktrees/x",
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
  turnRunning: true,
  landed: null,
  landing: false,
  sendBack: null,
  amendment: null,
  fromChat: null,
  sessionCount: 0,
  waitedBy: [],
};
const start: CardLive = { detail, streaming: "", activity: null, activityWait: false };

describe("applyCardEvent", () => {
  it("applies mockup.updated to the card's mockup, and ignores other cards", () => {
    const mockup = {
      folder: "docs/mockups/x",
      current: { kind: "pages" as const, page: "docs/mockups/x/index.html" },
      kept: null,
      files: ["index.html"],
    };
    const s = applyCardEvent(start, { type: "mockup.updated", cardId: "c1", mockup });
    expect(s.detail.mockup).toEqual(mockup);
    expect(applyCardEvent(start, { type: "mockup.updated", cardId: "other", mockup })).toBe(start);
  });

  it("applies setup.updated to the card's setup and port, and ignores other cards", () => {
    const setup = {
      status: "done" as const,
      reason: null,
      copied: [],
      leftOut: [],
      installed: "npm ci",
      start: [],
      test: "npm test",
      shared: [],
      notes: "",
    };
    const s = applyCardEvent(start, { type: "setup.updated", cardId: "c1", setup, port: 5300 });
    expect(s.detail.setup).toEqual(setup);
    expect(s.detail.port).toBe(5300);
    expect(applyCardEvent(start, { type: "setup.updated", cardId: "other", setup, port: 1 })).toBe(start);
  });

  it("applies setup.place to the card's place in the setup queue, and ignores other cards", () => {
    const s = applyCardEvent(start, { type: "setup.place", cardId: "c1", place: 3 });
    expect(s.detail.setupPlace).toBe(3);
    expect(applyCardEvent(s, { type: "setup.place", cardId: "c1", place: null }).detail.setupPlace).toBeNull();
    expect(applyCardEvent(start, { type: "setup.place", cardId: "other", place: 1 })).toBe(start);
  });

  it("applies app.updated to the card's apps and appStopped, and ignores other cards", () => {
    const apps = [{ what: "the app", port: 5300, url: "http://localhost:5300", state: "running" as const, reason: null, output: ["hi"] }];
    const s = applyCardEvent(start, { type: "app.updated", cardId: "c1", apps, appStopped: true, once: null });
    expect(s.detail.apps).toEqual(apps);
    expect(s.detail.appStopped).toBe(true);
    expect(applyCardEvent(start, { type: "app.updated", cardId: "other", apps, appStopped: true, once: null })).toBe(start);
  });

  it("appends deltas, then a message replaces the streaming text", () => {
    let s = applyCardEvent(start, { type: "chat.delta", cardId: "c1", text: "Hel" });
    s = applyCardEvent(s, { type: "chat.delta", cardId: "c1", text: "lo" });
    expect(s.streaming).toBe("Hello");

    s = applyCardEvent(s, {
      type: "chat.message",
      cardId: "c1",
      item: { kind: "message", id: "m1", at: "t", from: "product-owner", text: "Hello" },
    });
    expect(s.streaming).toBe("");
    expect(s.detail.chat).toHaveLength(1);
  });

  it("keeps the text being written when your own message arrives mid-turn", () => {
    const start: CardLive = { detail, streaming: "Draft br", activity: null, activityWait: false };
    const s = applyCardEvent(start, {
      type: "chat.message",
      cardId: "c1",
      item: { kind: "message", id: "y1", at: "2026-11-26T10:00:00Z", from: "you", text: "Per printer" },
    });
    expect(s.streaming).toBe("Draft br");
    expect(s.detail.chat.at(-1)).toMatchObject({ from: "you" });
  });

  it("does not add the same message twice", () => {
    const item = { kind: "message", id: "m1", at: "t", from: "you", text: "hi" } as const;
    let s = applyCardEvent(start, { type: "chat.message", cardId: "c1", item });
    s = applyCardEvent(s, { type: "chat.message", cardId: "c1", item });
    expect(s.detail.chat).toHaveLength(1);
  });

  it("ignores events for other cards", () => {
    expect(applyCardEvent(start, { type: "chat.delta", cardId: "other", text: "x" })).toBe(start);
  });

  it("stores the spec and the plan from their events", () => {
    const spec = { path: "docs/specs/x.md", text: "# X", review: "fresh" as const, signoffAfterReview: false, signoffAfterAnswers: false };
    let s = applyCardEvent(start, { type: "spec.updated", cardId: "c1", spec });
    expect(s.detail.spec).toEqual(spec);
    const plan = { steps: [], chunks: [], tests: ["t"] };
    s = applyCardEvent(s, { type: "plan.updated", cardId: "c1", plan });
    expect(s.detail.plan).toEqual(plan);
    expect(applyCardEvent(start, { type: "spec.updated", cardId: "other", spec })).toBe(start);
    expect(applyCardEvent(start, { type: "plan.updated", cardId: "other", plan })).toBe(start);
  });

  it("takes the developer's checklist from checklist.updated, for its own card only", () => {
    const checklist = [{ id: "1", text: "Write it", status: "in_progress" as const }];
    const s = applyCardEvent(start, { type: "checklist.updated", cardId: "c1", checklist });
    expect(s.detail.checklist).toEqual(checklist);
    expect(applyCardEvent(start, { type: "checklist.updated", cardId: "other", checklist })).toBe(start);
  });

  it("takes a finished Check round and its issues from check.updated", () => {
    const check = { round: 2, summary: "Still off by one", bugs: [{ where: "a.ts:3", problem: "floor, not round" }] };
    const issues = [{ id: "i1", foundIn: "check" as const, where: "Outcome", problem: "silent", guess: "kept it", status: "open" as const, judgment: null, answer: null }];
    const s = applyCardEvent(start, { type: "check.updated", cardId: "c1", check, checkRun: null, issues });
    expect(s.detail.check).toEqual(check);
    expect(s.detail.issues).toEqual(issues);
    expect(applyCardEvent(start, { type: "check.updated", cardId: "other", check, checkRun: null, issues })).toBe(start);
  });

  it("takes the round under way from check.updated, a null check with it", () => {
    const checkRun = { round: 1, reviewer: null, bullets: null, url: null };
    const s = applyCardEvent(start, { type: "check.updated", cardId: "c1", check: null, checkRun, issues: [] });
    expect(s.detail.check).toBeNull();
    expect(s.detail.checkRun).toEqual(checkRun);
    const landed = applyCardEvent(s, { type: "check.updated", cardId: "c1", check: { round: 1, summary: "s", bugs: [] }, checkRun: null, issues: [] });
    expect(landed.detail.checkRun).toBeNull();
  });

  it("replaces the seeder's run whole from seed.updated, and ignores other cards", () => {
    const seed = {
      state: "running" as const, lane: "check" as const, reason: null, summary: null, made: [], where: null, rules: [],
      startedAt: "t", endedAt: null, changed: [], laterVisit: false,
    };
    const s = applyCardEvent(start, { type: "seed.updated", cardId: "c1", seed });
    expect(s.detail.seed).toEqual(seed);
    expect(applyCardEvent(s, { type: "seed.updated", cardId: "c1", seed: null }).detail.seed).toBeNull();
    expect(applyCardEvent(start, { type: "seed.updated", cardId: "other", seed })).toBe(start);
  });

  it("takes a lane change from card.updated", () => {
    const s = applyCardEvent(start, {
      type: "card.updated",
      card: { id: "c1", projectId: "p1", title: "Seed price history", lane: "spec", state: "working", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] },
    });
    expect(s.detail.lane).toBe("spec");
  });

  it("carries waiting from card.updated, and clears it again", () => {
    const card = { id: "c1", projectId: "p1", title: "Seed price history", lane: "check" as const, state: "working" as const, moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] };
    const waiting = { kind: "limit", name: "5-hour limit", resetsAt: "2026-11-30T15:50:00Z" } as const;
    let s = applyCardEvent(start, { type: "card.updated", card: { ...card, waiting } });
    expect(s.detail.waiting).toEqual(waiting);
    s = applyCardEvent(s, { type: "card.updated", card: { ...card, waiting: null } });
    expect(s.detail.waiting).toBeNull();
  });

  it("keeps a wait's flag with its activity: a later activity clears it, and so does the turn's end", () => {
    let s = applyCardEvent(start, { type: "chat.activity", cardId: "c1", text: "Trying the committer again in 30 s", wait: true });
    expect(s).toMatchObject({ activity: "Trying the committer again in 30 s", activityWait: true });
    s = applyCardEvent(s, { type: "chat.activity", cardId: "c1", text: null });
    expect(s).toMatchObject({ activity: null, activityWait: false });
    s = applyCardEvent(s, { type: "chat.activity", cardId: "c1", text: "x", wait: true });
    s = applyCardEvent(s, { type: "chat.activity", cardId: "c1", text: "reading a.ts…" });
    expect(s.activityWait).toBe(false);
    s = applyCardEvent(s, { type: "chat.activity", cardId: "c1", text: "y", wait: true });
    s = applyCardEvent(s, { type: "turn.ended", cardId: "c1" });
    expect(s).toMatchObject({ activity: null, activityWait: false });
  });

  it("sets and clears the activity, and toggles the turn", () => {
    let s = applyCardEvent(start, { type: "chat.activity", cardId: "c1", text: "reading src/a.ts…" });
    expect(s.activity).toBe("reading src/a.ts…");
    s = applyCardEvent(s, { type: "chat.activity", cardId: "c1", text: null });
    expect(s.activity).toBeNull();
    s = applyCardEvent(s, { type: "turn.ended", cardId: "c1" });
    expect(s.detail.turnRunning).toBe(false);
    s = applyCardEvent(s, { type: "turn.started", cardId: "c1" });
    expect(s.detail.turnRunning).toBe(true);
  });
});

/**
 * The lane bar the card page draws for this card: an error line's actions, and Stop, show there once
 * (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Lane actions once).
 */
function barFor(d: CardDetail) {
  return render(<LaneBar cardId={d.id} actions={laneActionsFor(d)} onMoved={() => {}} />);
}

describe("Chat", () => {
  it("shows streaming text and the error line's words, and leaves Stop and Retry to the lane bar", () => {
    const withError: CardDetail = {
      ...detail,
      chat: [
        { kind: "message", id: "m1", at: "t", from: "you", text: "hello there" },
        { kind: "error", id: "e1", at: "t", message: "Not logged in", actions: ["retry"] },
      ],
    };
    const { unmount } = render(<Chat detail={withError} streaming="Partial rep" activity="reading a.ts…" />);
    expect(screen.getByText("hello there")).toBeInTheDocument();
    expect(screen.getByText("Partial rep")).toBeInTheDocument();
    expect(screen.getByText("reading a.ts…")).toBeInTheDocument();
    expect(screen.getByText("Not logged in")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    unmount();
    barFor(withError);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows a question with its options", () => {
    const withQuestion: CardDetail = {
      ...detail,
      turnRunning: false,
      pending: {
        id: "p1",
        kind: "question",
        questions: [
          {
            question: "How far back?",
            header: "Window",
            multiSelect: false,
            options: [{ label: "30 days", description: "" }],
          },
        ],
      },
    };
    render(<Chat detail={withQuestion} streaming="" activity={null} />);
    expect(screen.getByText("How far back?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "30 days" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
  });

  const errorLine = (id: string, actions: ErrorAction[]) =>
    ({ kind: "error", id, at: "t", message: `Failed ${id}`, actions }) as const;
  // The bar ends with Pause in every lane from Refine to Ship (docs/specs/2026-12-04-pause-a-card.md).
  const buttons = () => screen.getAllByRole("button").map((b) => b.textContent).filter((label) => label !== "Pause");

  it("Check: an error line's actions show in the bar in the lane's order, and call each endpoint", async () => {
    const calls = {
      retry: vi.spyOn(api, "retry").mockResolvedValue(undefined),
      backToBuild: vi.spyOn(api, "backToBuild").mockResolvedValue({} as never),
      moveOn: vi.spyOn(api, "moveOn").mockResolvedValue({} as never),
      backToSpec: vi.spyOn(api, "backToSpec").mockResolvedValue({} as never),
    };
    const d: CardDetail = {
      ...detail,
      lane: "check",
      turnRunning: false,
      chat: [errorLine("e1", ["move-on", "back-to-spec", "retry", "back-to-build"])],
    };
    barFor(d);
    expect(buttons()).toEqual(["Retry", "Back to Build", "Move on", "Back to Spec"]);
    for (const name of ["Retry", "Back to Build", "Move on", "Back to Spec"]) {
      await userEvent.click(screen.getByRole("button", { name }));
    }
    for (const spy of Object.values(calls)) expect(spy).toHaveBeenCalledWith("c1");
  });

  it("Spec: an error line with review offers Review in the bar, labelled by the definition", async () => {
    const review = vi.spyOn(api, "review").mockResolvedValue({ ok: true });
    const spec = { path: "docs/specs/x.md", text: "# X", review: "stale" as const, signoffAfterReview: false, signoffAfterAnswers: false };
    const d: CardDetail = { ...detail, lane: "spec", turnRunning: false, spec, chat: [errorLine("e1", ["retry", "review"])] };
    barFor(d);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /again/i })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(review).toHaveBeenCalledWith("c1");
  });

  it("Refine: a retry-only line offers Retry only", () => {
    const d: CardDetail = { ...detail, lane: "refine", turnRunning: false, chat: [errorLine("e1", ["retry"])] };
    barFor(d);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Back to|Move on|Review/ })).toBeNull();
  });

  it("an older error line offers nothing", () => {
    const d: CardDetail = {
      ...detail,
      lane: "check",
      turnRunning: false,
      chat: [errorLine("e1", ["retry", "move-on"]), errorLine("e2", ["retry"])],
    };
    barFor(d);
    expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Move on" })).toBeNull();
  });

  it("greys an error line's actions with a reason while a turn runs, and offers Stop only then", () => {
    const d: CardDetail = { ...detail, lane: "check", turnRunning: true, chat: [errorLine("e1", ["retry"])] };
    const { rerender } = render(<LaneBar cardId={d.id} actions={laneActionsFor(d)} onMoved={() => {}} />);
    const retry = screen.getByRole("button", { name: "Retry" });
    expect(retry).toBeDisabled();
    expect(retry).toHaveAttribute("title", "Wait for the running turn to finish");
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    const idle = { ...d, turnRunning: false };
    rerender(<LaneBar cardId={idle.id} actions={laneActionsFor(idle)} onMoved={() => {}} />);
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("has no reply box in Check, and labels the reviewer", () => {
    const chat: CardDetail["chat"] = [{ kind: "message", id: "1", at: "t", from: "reviewer", text: "Found one bug" }];
    render(<Chat detail={{ ...detail, lane: "check", turnRunning: false, chat }} streaming="" activity={null} />);
    expect(screen.queryByLabelText("Your reply")).toBeNull();
    expect(screen.getByText("Reviewer")).toBeInTheDocument();
  });

  it("labels each author and shows hive notes as a quiet line", () => {
    const chat: CardDetail["chat"] = [
      { kind: "message", id: "1", at: "t", from: "you", text: "a" },
      { kind: "message", id: "2", at: "t", from: "product-owner", text: "b" },
      { kind: "message", id: "3", at: "t", from: "spec-writer", text: "c" },
      { kind: "message", id: "4", at: "t", from: "planner", text: "d" },
      { kind: "message", id: "6", at: "t", from: "spec-keeper", text: "e" },
      { kind: "message", id: "5", at: "t", from: "hive", text: "The review found two fixes" },
    ];
    render(<Chat detail={{ ...detail, turnRunning: false, chat }} streaming="" activity={null} />);
    for (const label of ["You", "Product owner", "Spec writer", "Spec keeper", "Planner"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText("Hive:")).toBeInTheDocument();
    expect(screen.getByText(/The review found two fixes/)).toBeInTheDocument();
  });

  it("sends on Enter and adds a new line on Shift+Enter", async () => {
    const send = vi.spyOn(api, "sendMessage").mockResolvedValue(undefined);
    render(<Chat detail={{ ...detail, turnRunning: false }} streaming="" activity={null} />);
    const box = screen.getByLabelText("Your reply");
    await userEvent.type(box, "line one{Shift>}{Enter}{/Shift}line two");
    expect(send).not.toHaveBeenCalled();
    expect(box).toHaveValue("line one\nline two");
    await userEvent.type(box, "{Enter}");
    expect(send).toHaveBeenCalledWith("c1", { text: "line one\nline two" });
    vi.restoreAllMocks();
  });

  it("sends on Cmd+Enter, and nothing on Enter while the box is empty", async () => {
    const send = vi.spyOn(api, "sendMessage").mockResolvedValue(undefined);
    render(<Chat detail={{ ...detail, turnRunning: false }} streaming="" activity={null} />);
    const box = screen.getByLabelText("Your reply");
    await userEvent.type(box, "{Enter}");
    expect(send).not.toHaveBeenCalled();
    expect(box).toHaveValue("");
    await userEvent.type(box, "hello{Meta>}{Enter}{/Meta}");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("c1", { text: "hello" });
    vi.restoreAllMocks();
  });

  it("closes the reply box during a review, except to answer a question", () => {
    const spec = { path: "docs/specs/x.md", text: "# X", review: "running" as const, signoffAfterReview: false, signoffAfterAnswers: false };
    const base: CardDetail = { ...detail, lane: "spec", turnRunning: false, spec };
    const { rerender } = render(<Chat detail={base} streaming="" activity={null} />);
    expect(screen.getByLabelText("Your reply")).toBeDisabled();
    expect(screen.getByText("Wait for the review")).toBeInTheDocument();

    const applying = { ...base, spec: { ...spec, review: "applying" as const } };
    rerender(<Chat detail={applying} streaming="" activity={null} />);
    expect(screen.getByLabelText("Your reply")).toBeDisabled();
    expect(screen.getByText("The spec writer is applying the review")).toBeInTheDocument();

    const asking: CardDetail = {
      ...applying,
      pending: { id: "q", kind: "question", questions: [{ question: "Which?", header: "H", multiSelect: false, options: [] }] },
    };
    rerender(<Chat detail={asking} streaming="" activity={null} />);
    expect(screen.getByLabelText("Your reply")).toBeEnabled();
  });

  it("has no reply box in Plan, and leaves Stop to the lane bar", () => {
    const plan: CardDetail = { ...detail, lane: "plan", turnRunning: true };
    render(<Chat detail={plan} streaming="" activity={null} />);
    expect(screen.queryByLabelText("Your reply")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(laneActionsFor(plan).some((action) => action.id === "stop")).toBe(true);
  });
});

describe("Chat in Build", () => {
  it("has no reply box and labels the developer's messages", () => {
    const build: CardDetail = {
      ...detail,
      lane: "build",
      turnRunning: false,
      chat: [{ kind: "message", id: "m1", at: "t", from: "developer", text: "Built the column" }],
    };
    render(<Chat detail={build} streaming="" activity={null} />);
    expect(screen.queryByLabelText("Your reply")).toBeNull();
    expect(screen.getByText("Developer")).toBeInTheDocument();
    expect(screen.getByText("Built the column")).toBeInTheDocument();
  });
});

describe("applyCardEvent, project.updated", () => {
  const project = { id: "p1", name: "renamed", path: "/p", trustWarning: false, notify: true, color: "pink" as const, icon: "bee" as const };

  it("patches the color, icon and name for the card's own project", () => {
    const s = applyCardEvent(start, { type: "project.updated", project });
    expect(s.detail.projectColor).toBe("pink");
    expect(s.detail.projectIcon).toBe("bee");
    expect(s.detail.projectName).toBe("renamed");
  });

  it("ignores another project's event", () => {
    expect(applyCardEvent(start, { type: "project.updated", project: { ...project, id: "p2" } })).toBe(start);
  });
});

describe("applyCardEvent, held after a gap", () => {
  const held: CardLive = { ...start, held: true };
  const delta = { type: "chat.delta" as const, cardId: "c1", text: "mid-sentence" };
  const message = (from: "you" | "product-owner") => ({
    type: "chat.message" as const,
    cardId: "c1",
    item: { kind: "message" as const, id: `m-${from}`, at: "t", from, text: "x" },
  });

  it("drops a delta while held", () => {
    expect(applyCardEvent(held, delta)).toBe(held);
  });

  it("ends the hold with a message that is not yours, and the next delta shows", () => {
    const landed = applyCardEvent(held, message("product-owner"));
    expect("held" in landed).toBe(false);
    expect(applyCardEvent(landed, delta).streaming).toBe("mid-sentence");
  });

  it("ends the hold when the turn ends", () => {
    const ended = applyCardEvent(held, { type: "turn.ended", cardId: "c1" });
    expect("held" in ended).toBe(false);
    expect(applyCardEvent(ended, delta).streaming).toBe("mid-sentence");
  });

  it("keeps the hold through your own message", () => {
    const next = applyCardEvent(held, message("you"));
    expect(next.held).toBe(true);
    expect(applyCardEvent(next, delta)).toBe(next);
  });

  it("leaves a state that never held as it was, with no held key", () => {
    expect(applyCardEvent(start, delta).streaming).toBe("mid-sentence");
    expect("held" in applyCardEvent(start, message("product-owner"))).toBe(false);
    expect("held" in applyCardEvent(start, { type: "turn.ended", cardId: "c1" })).toBe(false);
  });
});
