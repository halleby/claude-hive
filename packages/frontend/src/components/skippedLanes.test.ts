import { describe, expect, it } from "vitest";
import type { CardDetail } from "@hive/shared";
import { skippedLanes } from "./skippedLanes";

const mockup: CardDetail["mockup"] = { folder: "docs/mockups/x", current: null, kept: false, files: [] };

describe("skippedLanes", () => {
  it("is Mockup for a card past it with no mockup", () => {
    for (const lane of ["spec", "plan", "build", "check", "tryit", "ship", "done"] as const) {
      expect(skippedLanes({ lane, mockup: null })).toEqual(["mockup"]);
    }
  });

  it("is empty for a card that entered Mockup", () => {
    expect(skippedLanes({ lane: "spec", mockup })).toEqual([]);
  });

  it("is empty before and in Mockup, where the lane isn't past", () => {
    for (const lane of ["ideas", "refine", "mockup"] as const) {
      expect(skippedLanes({ lane, mockup: null })).toEqual([]);
    }
  });
});

describe("skippedLanes, a route's left-out lanes", () => {
  const route = { route: "spec" as const, reason: "r", skip: ["plan" as const, "check" as const, "tryit" as const] };

  it("includes them, coming ones too, once the card is past Refine", () => {
    expect(skippedLanes({ lane: "spec", mockup, route })).toEqual(["plan", "check", "tryit"]);
    expect(skippedLanes({ lane: "build", mockup: null, route })).toEqual(["mockup", "plan", "check", "tryit"]);
  });

  it("leaves out a lane the card has a visit to", () => {
    expect(skippedLanes({ lane: "build", mockup, route, visited: ["check"] })).toEqual(["plan", "tryit"]);
  });

  it("adds nothing from the route in Refine or Ideas", () => {
    expect(skippedLanes({ lane: "refine", mockup: null, route })).toEqual([]);
    expect(skippedLanes({ lane: "ideas", mockup: null, route })).toEqual([]);
  });

  it("adds nothing for a route stored without a skip", () => {
    expect(skippedLanes({ lane: "build", mockup, route: { route: "spec", reason: "r" } })).toEqual([]);
  });
});
