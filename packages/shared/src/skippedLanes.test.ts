import { describe, expect, it } from "vitest";
import { LANES, skippedLanes } from "./index";

const mockup = { folder: "docs/mockups/x", current: null, kept: false, files: [] };

describe("skippedLanes, shared by the card page and the tiles", () => {
  it("is Mockup for a card past it with no mockup, in every later lane", () => {
    const later = LANES.slice(LANES.findIndex((lane) => lane.id === "mockup") + 1).map((lane) => lane.id);
    expect(later).toEqual(["spec", "plan", "build", "check", "tryit", "ship", "done"]);
    for (const lane of later) expect(skippedLanes({ lane, mockup: null })).toEqual(["mockup"]);
  });

  it("is empty for a card that entered Mockup, and before or in Mockup", () => {
    expect(skippedLanes({ lane: "build", mockup })).toEqual([]);
    for (const lane of ["ideas", "refine", "mockup"] as const) expect(skippedLanes({ lane, mockup: null })).toEqual([]);
  });
});

describe("skippedLanes, a route's left-out lanes (the one rule for the card page and the tiles)", () => {
  const route = { route: "spec" as const, reason: "Small.", skip: ["plan" as const, "tryit" as const] };

  it("adds the route's lanes in board order once the card is past Refine, coming ones included", () => {
    expect(skippedLanes({ lane: "spec", mockup: null, route })).toEqual(["mockup", "plan", "tryit"]);
    expect(skippedLanes({ lane: "done", mockup, route })).toEqual(["plan", "tryit"]);
  });

  it("leaves out a lane the card has a visit to, and adds nothing from the route before Spec", () => {
    const check = { ...route, skip: ["check" as const] };
    expect(skippedLanes({ lane: "tryit", mockup, route: check, visited: ["check"] })).toEqual([]);
    expect(skippedLanes({ lane: "refine", mockup: null, route })).toEqual([]);
  });
});

// docs/specs/2026-12-16-way-out-for-stopped-cards.md, How a Dropped card shows
describe("skippedLanes, a Dropped card", () => {
  it("strikes through every lane after the one it was dropped from, up to Done", () => {
    expect(skippedLanes({ lane: "done", mockup, dropped: { from: "build" } })).toEqual(["check", "tryit", "ship"]);
    expect(skippedLanes({ lane: "done", mockup, dropped: { from: "ship" } })).toEqual([]);
  });

  it("merges with Mockup and the route's lanes, in board order, once each", () => {
    const route = { route: "spec" as const, reason: "Small.", skip: ["plan" as const, "tryit" as const] };
    expect(skippedLanes({ lane: "done", mockup: null, route, dropped: { from: "spec" } })).toEqual(
      ["mockup", "plan", "build", "check", "tryit", "ship"],
    );
    expect(skippedLanes({ lane: "done", mockup: null, dropped: { from: "refine" } })).toEqual(
      ["mockup", "spec", "plan", "build", "check", "tryit", "ship"],
    );
  });
});
