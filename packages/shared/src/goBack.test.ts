// Back to Refine and Back to Mockup before sign-off (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
import { describe, expect, it } from "vitest";
import {
  DROP_SPEC_QUESTION, HIVE_COMMAND_NAME, LANE_ACTIONS, laneActions, type LaneActionId, type LaneActionInput, type MockupInfo,
  type ReviewState,
} from "./index";

const mockup: MockupInfo = {
  folder: "docs/mockups/c1", current: { kind: "pages", page: "docs/mockups/c1/index.html" }, kept: null, files: ["index.html"],
};
const base: LaneActionInput = {
  lane: "spec", turnRunning: false, pending: false, lastChat: null, spec: null, landing: false, shipPlan: null, hasFeedback: false,
};
const written = (review: ReviewState) => ({ hasText: true, review });
const one = (id: LaneActionId, input: Partial<LaneActionInput>) => laneActions({ ...base, ...input }).find((a) => a.id === id);

describe("going back a lane before sign-off", () => {
  it("offers Back to Refine in Mockup, and both in Spec for a card with a mockup, never as the main button", () => {
    expect(one("back-to-refine", { lane: "mockup", mockup })).toMatchObject({ label: "Back to Refine", enabled: true, primary: false });
    expect(one("back-to-mockup", { lane: "mockup", mockup })).toBeUndefined();
    expect(one("back-to-mockup", { mockup })).toMatchObject({ label: "Back to Mockup", enabled: true, primary: false });
    expect(one("back-to-refine", { mockup })).toMatchObject({ enabled: true, primary: false });
    expect(one("back-to-mockup", { mockup: null })).toBeUndefined();
    expect(one("back-to-refine", { lane: "refine" })).toBeUndefined();
  });

  it("offers neither once the card was signed off, nor while it is paused or waits for Claude's API", () => {
    for (const input of [{ signedOff: true }, { paused: true }, { waiting: true }] as Partial<LaneActionInput>[]) {
      expect(one("back-to-refine", { mockup, ...input })).toBeUndefined();
      expect(one("back-to-mockup", { mockup, ...input })).toBeUndefined();
      expect(one("back-to-refine", { lane: "mockup", mockup, ...input })).toBeUndefined();
    }
  });

  it("asks first from Spec, which drops the draft, and not from Mockup", () => {
    expect(one("back-to-refine", { mockup })?.confirm).toBe(DROP_SPEC_QUESTION);
    expect(one("back-to-mockup", { mockup })?.confirm).toBe(DROP_SPEC_QUESTION);
    expect(one("back-to-refine", { lane: "mockup", mockup })?.confirm ?? null).toBeNull();
  });

  it("is greyed by a waiting question first, then the review, then the working session", () => {
    const why = (input: Partial<LaneActionInput>) => one("back-to-refine", { mockup, ...input })?.reason;
    expect(why({ pending: true, turnRunning: true, spec: written("applying") })).toBe("Answer the spec writer first");
    expect(why({ turnRunning: true, spec: written("running") })).toBe("Wait for the review");
    expect(why({ turnRunning: true, spec: written("applying") })).toBe("Wait for the review");
    // A review that stopped half applied: the server refuses it too, so the button doesn't offer what would fail.
    expect(why({ spec: written("unfinished") })).toBe("Finish the review first");
    expect(why({ turnRunning: true })).toBe("Wait for the spec writer to finish");
    expect(why({ lane: "mockup", turnRunning: true })).toBe("Wait for the designer to finish");
    expect(why({ spec: written("stale") })).toBeNull();
  });

  it("stays a stopped card's way out in Build and Check, only on a line that offers it", () => {
    expect(one("back-to-refine", { lane: "build" })).toBeUndefined();
    const line = { kind: "error" as const, id: "e", at: "2026-12-31T10:00:00Z", message: "Blocked.", actions: ["back-to-refine" as const] };
    expect(one("back-to-refine", { lane: "check", lastChat: line, signedOff: true })).toMatchObject({ enabled: true });
    expect(LANE_ACTIONS.build).not.toContain("back-to-mockup");
  });

  it("has a / name for each", () => {
    expect(HIVE_COMMAND_NAME["back-to-refine"]).toBe("hive:back-to-refine");
    expect(HIVE_COMMAND_NAME["back-to-mockup"]).toBe("hive:back-to-mockup");
  });
});
