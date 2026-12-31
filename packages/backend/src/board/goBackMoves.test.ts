// The moves behind Back to Refine and Back to Mockup (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
import { describe, expect, it } from "vitest";
import { LANES } from "@hive/shared";
import { laneAfter } from "./moves";

describe("laneAfter, back a lane", () => {
  it("sends Back to Mockup to Mockup from Spec alone", () => {
    for (const { id: lane } of LANES) expect(laneAfter(lane, "back-to-mockup"), lane).toBe(lane === "spec" ? "mockup" : null);
  });

  it("sends Back to Refine to Refine from Mockup, Spec, Build and Check", () => {
    const from = ["mockup", "spec", "build", "check"];
    for (const { id: lane } of LANES) expect(laneAfter(lane, "back-to-refine"), lane).toBe(from.includes(lane) ? "refine" : null);
  });
});
