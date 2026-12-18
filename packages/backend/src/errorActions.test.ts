// Every action an error line carries must be in its lane's LANE_ACTIONS, or the page drops it from the line
// (docs/specs/2026-11-28-for-you-actions.md, The definition). An addError with a literal lane is checked by its type;
// the calls whose lane is a variable are checked here at runtime.
import { describe, expect, it } from "vitest";
import { LANE_ACTIONS, type Lane, type LaneActionId } from "@hive/shared";
import type { Hive } from "./hive";

// Never called: these lines are checked by `npm run typecheck`. Indexed access reaches the private method's own type.
export function addErrorTypes(addError: Hive["addError"]): void {
  addError("c", "build", "m", ["retry", "back-to-spec"]);
  addError("c", "check", "m", ["back-to-build", "move-on"]);
  addError("c", "spec", "m", ["review"]);
  addError("c", "spec", "m", ["review-signoff"]);
  addError("c", "ship", "m", ["retry", "back-to-build"]);
  // @ts-expect-error Refine doesn't list Back to Spec.
  addError("c", "refine", "m", ["back-to-spec"]);
  // @ts-expect-error Ship doesn't list Move on.
  addError("c", "ship", "m", ["move-on"]);
  // @ts-expect-error Plan doesn't list Move on.
  addError("c", "plan", "m", ["retry", "move-on"]);
  // @ts-expect-error Build doesn't list Review.
  addError("c", "build", "m", ["review"]);
  // @ts-expect-error Build doesn't list Review & sign off.
  addError("c", "build", "m", ["review-signoff"]);
}

const lists = (lane: Lane, ...ids: LaneActionId[]) => {
  const listed: readonly LaneActionId[] = LANE_ACTIONS[lane];
  for (const id of ids) expect(listed, `${lane} lists ${id}`).toContain(id);
};

describe("the error actions written to a variable lane", () => {
  it("lists Retry in every lane a session or keeper turn writes an error to", () => {
    // A failed turn and a failed restart: addError(cardId, session.lane, …, ["retry"]).
    for (const lane of ["refine", "spec", "plan", "build", "check", "tryit", "ship"] as const) lists(lane, "retry");
  });

  it("lists keeperFailed's actions in Check and Build", () => {
    lists("check", "retry", "move-on");
    lists("build", "retry", "back-to-spec");
  });
});

// A plan that has to wait offers Park first (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md); Park is a
// lane action of Plan alone. Never called: these lines are checked by `npm run typecheck`.
export function parkErrorTypes(addError: Hive["addError"]): void {
  addError("c", "plan", "m", ["park", "retry", "back-to-spec"]);
  // @ts-expect-error Ship doesn't list Park.
  addError("c", "ship", "m", ["park"]);
  // @ts-expect-error Build doesn't list Park: Park is a card control there, in ☰.
  addError("c", "build", "m", ["park"]);
}

describe("Park as an error action", () => {
  it("is listed first in Plan's lane actions, and in no other lane's", () => {
    expect(LANE_ACTIONS.plan[0]).toBe("park");
    for (const lane of ["ideas", "refine", "mockup", "spec", "build", "check", "tryit", "ship", "done"] as const) {
      expect(LANE_ACTIONS[lane] as readonly LaneActionId[], lane).not.toContain("park");
    }
  });
});

// The ways out of a severe verdict (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Lane actions): Build and Check
// list them, with the keeper's recommended one. Never called: these lines are checked by `npm run typecheck`.
export function wayOutErrorTypes(addError: Hive["addError"]): void {
  addError("c", "check", "m", ["back-to-spec", "back-to-refine", "narrow", "drop", "move-on"], "back-to-refine");
  addError("c", "build", "m", ["back-to-spec", "back-to-refine", "narrow", "drop"], "drop");
  // @ts-expect-error Plan doesn't list Back to Refine.
  addError("c", "plan", "m", ["back-to-refine"]);
  // @ts-expect-error Try it doesn't list Narrow the scope.
  addError("c", "tryit", "m", ["narrow"]);
  // @ts-expect-error Ship doesn't list Drop as an error action: Drop is a card control there, in ⋯.
  addError("c", "ship", "m", ["drop"]);
  // @ts-expect-error A recommended way out must be an action of its lane.
  addError("c", "build", "m", ["back-to-spec"], "move-on");
}
