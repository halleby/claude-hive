import { createRef, useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { joinImages, type CardDetail } from "@hive/shared";
import { api } from "../api/client";
import { LaneActionDoneProvider, laneActionsFor, type LaneActionCalls } from "./laneActions";
import { TryItFeedback } from "./TryItFeedback";
import { useImageTray } from "./useImageTray";

function detail(over: Partial<CardDetail> = {}): CardDetail {
  return {
    id: "c1",
    projectId: "p1",
    projectName: "m",
    projectColor: "blue",
    projectIcon: "anchor",
    title: "T",
    ideaTitle: "i",
    ideaText: "i",
    lane: "tryit",
    state: "needs-you",
    moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
    branch: "hive/c1",
    worktreePath: "/r/.claude/worktrees/c1",
    brief: null,
    mockup: null,
    spec: null,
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

/**
 * Holds the box's words and builds the list and the calls as Card.tsx's TryItView does: Accept primary, Send back plain
 * (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Accept is Try it's main button).
 */
function Harness({ detail: d, onMoved, boxRef }: { detail: CardDetail; onMoved: () => void; boxRef?: React.RefObject<HTMLTextAreaElement | null> }) {
  const [text, setText] = useState("");
  const tray = useImageTray();
  const actions = laneActionsFor(d, { hasFeedback: text.trim() !== "" || tray.count > 0, imagesBusy: tray.busy }).map((action) =>
    action.id === "accept" ? { ...action, primary: true } : action.id === "send-back" ? { ...action, primary: false } : action,
  );
  const calls: LaneActionCalls = {
    "send-back": async () => {
      await api.feedback(d.id, joinImages(text, tray.ids));
      setText("");
      tray.clear();
    },
  };
  return <TryItFeedback detail={d} text={text} setText={setText} tray={tray} boxRef={boxRef} actions={actions} calls={calls} onMoved={onMoved} />;
}

const send = () => screen.getByRole("button", { name: "Send back" });
const box = () => screen.getByLabelText("What you found");

describe("TryItFeedback your call", () => {
  it("hands its textarea to the view through boxRef", () => {
    const boxRef = createRef<HTMLTextAreaElement>();
    render(<Harness detail={detail()} onMoved={() => {}} boxRef={boxRef} />);
    expect(boxRef.current).toBe(box());
  });

  it("greys Send back while empty, sends the words without a lane, then clears the box", async () => {
    const feedback = vi.spyOn(api, "feedback").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    const done = vi.fn();
    render(
      <LaneActionDoneProvider value={done}>
        <Harness detail={detail()} onMoved={onMoved} />
      </LaneActionDoneProvider>,
    );
    expect(send()).toBeDisabled();
    await userEvent.type(box(), "  It crashes ");
    expect(send()).toBeEnabled();
    await userEvent.click(send());
    expect(feedback).toHaveBeenCalledTimes(1);
    expect(feedback.mock.calls[0]).toEqual(["c1", "It crashes"]);
    await waitFor(() => expect(box()).toHaveValue(""));
    expect(onMoved).toHaveBeenCalled();
    expect(done).toHaveBeenCalledWith("send-back");
  });

  it("shows a refusal under the box and keeps the text", async () => {
    vi.spyOn(api, "feedback").mockRejectedValue(new Error("Nothing may run"));
    const onMoved = vi.fn();
    render(<Harness detail={detail()} onMoved={onMoved} />);
    await userEvent.type(box(), "bug");
    await userEvent.click(send());
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing may run");
    expect(box()).toHaveValue("bug");
    expect(onMoved).not.toHaveBeenCalled();
  });

  // Accept and the rest are the lane bar's; the box draws Send back alone, plain.
  it("draws only Send back, not primary, though Accept is on offer and primary", async () => {
    render(<Harness detail={detail()} onMoved={() => {}} />);
    await userEvent.type(box(), "bug");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Send back"]);
    expect(send()).not.toHaveAttribute("data-variant", "primary");
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("asks no keeper question: those are asked in Check", async () => {
    const pending: CardDetail["pending"] = {
      id: "q1", kind: "question", issueIds: ["i1"],
      questions: [{ question: "Outcome: silent.", header: "Issue", multiSelect: false, options: [{ label: "Keep it as built", description: "" }] }],
    };
    render(<Harness detail={detail({ pending })} onMoved={() => {}} />);
    expect(screen.queryByText("Outcome: silent.")).not.toBeInTheDocument();
    await userEvent.type(box(), "bug");
    expect(send()).toBeEnabled();
  });
});

describe("TryItFeedback while the spec keeper works", () => {
  it("greys Send back with its own reason, the keeper's", () => {
    render(<Harness detail={detail({ turnRunning: true })} onMoved={() => {}} />);
    expect(send()).toBeDisabled();
    expect(screen.getByText("The spec keeper is working. Wait for it to finish.")).toBeInTheDocument();
  });

  it("shows only your words in the box's place: the log above already says the keeper is reading them", () => {
    render(<Harness detail={detail({ turnRunning: true, sendBack: { text: "Not per printer" } })} onMoved={() => {}} />);
    expect(screen.queryByLabelText("What you found")).toBeNull();
    expect(screen.getByText("Not per printer")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/reading your feedback/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(send()).toBeDisabled();
  });
});

describe("TryItFeedback after a failed pick", () => {
  const failedPick = () =>
    detail({
      sendBack: { text: "Not per printer" },
      chat: [{ kind: "error", id: "e1", at: "t", message: "The pick failed", actions: ["retry", "back-to-build", "back-to-spec"] }],
    });

  it("shows the stored words with Edit, and leaves Retry, Back to Build and Back to Spec to the bar", () => {
    render(<Harness detail={failedPick()} onMoved={() => {}} />);
    expect(screen.getByText("Not per printer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeEnabled();
    for (const name of ["Retry", "Back to Build", "Back to Spec", "Accept"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("draws no reason that isn't Send back's: Accept's is the bar's", () => {
    render(<Harness detail={failedPick()} onMoved={() => {}} />);
    expect(screen.queryByText("Send your feedback, or edit it away first.")).toBeNull();
  });

  // docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md
  it("greys Edit while the card waits for Claude's API or is paused", () => {
    const sendBack = { text: "It crashes", judged: null } as never;
    const view = render(<Harness detail={detail({ sendBack, waiting: { kind: "limit" } as never })} onMoved={() => {}} />);
    expect(screen.getByRole("button", { name: "Edit" })).toBeDisabled();
    view.rerender(<Harness detail={detail({ sendBack, paused: { since: "t" } as never })} onMoved={() => {}} />);
    expect(screen.getByRole("button", { name: "Edit" })).toBeDisabled();
  });

  it("Edit calls the client and puts your words back in the box", async () => {
    const edit = vi.spyOn(api, "editSendBack").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    render(<Harness detail={failedPick()} onMoved={onMoved} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(edit).toHaveBeenCalledWith("c1");
    await waitFor(() => expect(box()).toHaveValue("Not per printer"));
    expect(onMoved).toHaveBeenCalled();
  });

  it("Edit keeps words typed since the failed pick", async () => {
    vi.spyOn(api, "editSendBack").mockResolvedValue({} as never);
    render(<Harness detail={failedPick()} onMoved={() => {}} />);
    await userEvent.type(box(), "My new words");
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit" })).toBeEnabled());
    expect(box()).toHaveValue("My new words");
  });

  it("shows a refused Edit", async () => {
    vi.spyOn(api, "editSendBack").mockRejectedValue(new Error("Too late"));
    render(<Harness detail={failedPick()} onMoved={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too late");
  });
});

describe("TryItFeedback's keys", () => {
  it("sends back the two-line words on Enter after Shift+Enter, as a click would", async () => {
    const feedback = vi.spyOn(api, "feedback").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    const done = vi.fn();
    render(
      <LaneActionDoneProvider value={done}>
        <Harness detail={detail()} onMoved={onMoved} />
      </LaneActionDoneProvider>,
    );
    await userEvent.type(box(), "one{Shift>}{Enter}{/Shift}two{Enter}");
    expect(feedback).toHaveBeenCalledTimes(1);
    expect(feedback).toHaveBeenCalledWith("c1", "one\ntwo");
    await waitFor(() => expect(box()).toHaveValue(""));
    expect(onMoved).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith("send-back");
  });

  it("does nothing on Enter while the box is empty: no send and no new line", async () => {
    const feedback = vi.spyOn(api, "feedback").mockResolvedValue({} as never);
    const onMoved = vi.fn();
    render(<Harness detail={detail()} onMoved={onMoved} />);
    await userEvent.type(box(), "{Enter}");
    expect(send()).toBeDisabled();
    expect(feedback).not.toHaveBeenCalled();
    expect(onMoved).not.toHaveBeenCalled();
    expect(box()).toHaveValue("");
  });
});

describe("TryItFeedback earlier feedback", () => {
  it("folds your earlier feedback shut, newest on top, as written", () => {
    const history = {
      plans: [],
      builds: [],
      checks: [],
      tryit: [
        { kind: "feedback" as const, text: "second\nline" },
        { kind: "feedback" as const, text: "first" },
      ],
    };
    render(<Harness detail={detail({ history })} onMoved={() => {}} />);
    const summary = screen.getByText("Your earlier feedback");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    expect(screen.getAllByText(/^Feedback \d$/).map((h) => h.textContent)).toEqual(["Feedback 2", "Feedback 1"]);
    expect(screen.getByText(/second/).textContent).toBe("second\nline");
  });

  it("has no fold without feedback entries", () => {
    const history = { plans: [], builds: [], checks: [], tryit: [{ kind: "accepted" as const }] };
    render(<Harness detail={detail({ history })} onMoved={() => {}} />);
    expect(screen.queryByText("Your earlier feedback")).toBeNull();
  });
});

// docs/changelog/2026-12-23-file-list-with-at.md: Try it's feedback lists the card's files.
describe("TryItFeedback's @ list", () => {
  it("lists the card's files over the box, and Enter picks without sending back", async () => {
    const files = vi.spyOn(api, "files").mockResolvedValue({
      entries: [{ path: "docs/CONCEPT.md", folder: false, hit: [0, 4] }],
      more: 0,
      from: "worktree",
      projectName: "m",
    });
    const feedback = vi.spyOn(api, "feedback").mockResolvedValue(undefined as never);
    render(<Harness detail={detail()} onMoved={() => {}} />);
    await userEvent.type(screen.getByLabelText("What you found"), "Broken in @conc");
    expect(files).toHaveBeenLastCalledWith({ cardId: "c1" }, "conc");
    const list = await screen.findByRole("listbox");
    expect(list.closest("[data-place]")).toHaveAttribute("data-place", "above");
    await userEvent.keyboard("{Enter}");
    expect(screen.getByLabelText("What you found")).toHaveValue("Broken in `docs/CONCEPT.md` ");
    expect(feedback).not.toHaveBeenCalled();
  });
});
