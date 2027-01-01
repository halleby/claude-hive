// While a question or permission waits, the lane bar draws only what you can press, with Stop and Pause, at every
// width: the greyed buttons beside the question say nothing the question doesn't.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CardDetail } from "@hive/shared";
import { laneActionsFor } from "./laneActions";
import { LaneBar } from "./LaneBar";

function detail(over: Partial<CardDetail> = {}): CardDetail {
  return {
    id: "c1", projectId: "p1", projectName: "m", projectColor: "blue", projectIcon: "anchor", title: "T", ideaTitle: "i",
    ideaText: "i", lane: "refine", state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null,
    waitsFor: [], branch: null, worktreePath: null, brief: null, mockup: null, spec: null, specPath: null, plan: null,
    build: null, check: null, setup: null, setupPlace: null, port: null, feedback: null, shipAfterCheck: false,
    checklist: null, apps: [], appStopped: false, once: null, ticks: {}, issues: [], decisions: [], chat: [],
    pastChats: {}, history: { plans: [], builds: [], checks: [], tryit: [] }, pending: null, turnRunning: false,
    landed: null, landing: false, sendBack: null, amendment: null, fromChat: null, sessionCount: 0, waitedBy: [],
    ...over,
  } as CardDetail;
}

const names = () => screen.getAllByRole("button").map((button) => button.textContent);

describe("LaneBar while a question waits, on a wide window", () => {
  const asking = detail({ turnRunning: true, pending: { id: "q", kind: "permission", toolName: "Bash", detail: "ls" } });

  it("draws Stop and Pause, and none of the buttons that can't be pressed", () => {
    const actions = laneActionsFor(asking);
    expect(actions.some((action) => !action.enabled && action.id !== "stop" && action.id !== "pause")).toBe(true);
    render(<LaneBar cardId="c1" actions={actions} onMoved={() => {}} quiet />);
    expect(names()).toEqual(["Stop", "Pause"]);
  });

  it("gives no reason for a button it doesn't draw", () => {
    const actions = laneActionsFor(asking);
    const hidden = actions.filter((action) => !action.enabled && action.reason).map((action) => action.reason!);
    expect(hidden.length).toBeGreaterThan(0);
    render(<LaneBar cardId="c1" actions={actions} onMoved={() => {}} quiet />);
    for (const reason of hidden) expect(screen.queryByText(reason)).toBeNull();
  });

  it("draws every button, greyed ones too, when nothing waits", () => {
    const actions = laneActionsFor(detail({ turnRunning: true }));
    render(<LaneBar cardId="c1" actions={actions} onMoved={() => {}} />);
    expect(names()).toHaveLength(actions.length);
  });
});
