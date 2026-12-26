// Prepare again & land (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md): when a Ship card offers it.
import { describe, expect, it } from "vitest";
import { laneActions, type ChatItem, type ErrorAction, type LaneActionInput, type ShipPlan } from "./index";

const plan: ShipPlan = {
  base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
};
const input: LaneActionInput = {
  lane: "ship", turnRunning: false, pending: false, lastChat: null, spec: null, landing: false, shipPlan: plan, hasFeedback: false,
};
const line = (actions: ErrorAction[]): ChatItem =>
  ({ kind: "error", id: "e1", at: "2026-12-25T10:00:00Z", message: "The tests failed.", actions });
const ids = (over: Partial<LaneActionInput>) => laneActions({ ...input, ...over }).map((a) => a.id);

describe("Prepare again & land", () => {
  it("comes with the line that carries it, after Retry", () => {
    const offered = ids({ lastChat: line(["retry", "prepare-and-land", "back-to-build"]) });
    expect(offered.indexOf("prepare-and-land")).toBe(offered.indexOf("retry") + 1);
    expect(ids({ lastChat: line(["retry"]) })).not.toContain("prepare-and-land");
    expect(ids({})).not.toContain("prepare-and-land");
  });

  it("comes with the plan where there is no line, as in Home's confirm row, and the line wins where there is one", () => {
    expect(ids({ shipPlan: { ...plan, prepare: true } })).toContain("prepare-and-land");
    expect(ids({ shipPlan: { ...plan, prepare: true }, lastChat: line(["retry"]) })).not.toContain("prepare-and-land");
  });

  it("is greyed for Land on main's reasons", () => {
    const shipPlan = { ...plan, prepare: true, uncommitted: ["M a.ts"] };
    const actions = laneActions({ ...input, shipPlan });
    const land = actions.find((a) => a.id === "land")!;
    expect(actions.find((a) => a.id === "prepare-and-land")).toMatchObject({ enabled: land.enabled, reason: land.reason });
    expect(land.enabled).toBe(false);
  });
});
