// The move rules read the card's route (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route
// leaves out): every function takes the lanes the route leaves out, and leaves today's moves as they are without them.
import { describe, expect, it } from "vitest";
import {
  laneAfter, laneAfterAnswers, laneAfterBuild, laneAfterCheck, laneAfterCheckPasses, laneAfterJudging, type IssueFate,
} from "./moves";

describe("a route that leaves out lanes", () => {
  it("signs off to Build when Plan is left out, and to Plan otherwise", () => {
    expect(laneAfter("spec", "signoff", ["plan"])).toBe("build");
    expect(laneAfter("spec", "signoff", ["plan", "tryit"])).toBe("build");
    expect(laneAfter("spec", "signoff", ["check"])).toBe("plan");
    expect(laneAfter("spec", "signoff")).toBe("plan");
    expect(laneAfter("plan", "signoff", ["plan"])).toBeNull();
  });

  it("keeps Move on and Back to Try it going to Try it, whatever the route leaves out", () => {
    expect(laneAfter("check", "move-on", ["tryit"])).toBe("tryit");
    expect(laneAfter("ship", "back-to-tryit", ["tryit"])).toBe("tryit");
  });

  it("sends Build's done report to Check while Check is taken, as before", () => {
    expect(laneAfterBuild("done")).toBe("check");
    expect(laneAfterBuild("done", false, { skip: ["plan", "tryit"] })).toBe("check");
    expect(laneAfterBuild("done", true, { skip: ["check"] })).toBe("build");
    expect(laneAfterBuild("blocked", false, { skip: ["check"] })).toBe("build");
    expect(laneAfterBuild("missing", false, { skip: ["check"] })).toBe("build");
  });

  it("with Check left out, sends a done report to Try it, to Ship, or to Check for open spec issues", () => {
    expect(laneAfterBuild("done", false, { skip: ["check"] })).toBe("tryit");
    expect(laneAfterBuild("done", false, { skip: ["check", "tryit"] })).toBe("ship");
    expect(laneAfterBuild("done", false, { skip: ["check"], shipAfterCheck: true })).toBe("ship");
    expect(laneAfterBuild("done", false, { skip: ["check"], openIssues: 1 })).toBe("check");
    expect(laneAfterBuild("done", false, { skip: ["check", "tryit"], openIssues: 2 })).toBe("check");
  });

  it("goes on to Ship after a Check that passes when Try it is left out", () => {
    expect(laneAfterCheckPasses(false)).toBe("tryit");
    expect(laneAfterCheckPasses(true)).toBe("ship");
    expect(laneAfterCheckPasses(false, ["tryit"])).toBe("ship");
    expect(laneAfterCheckPasses(false, ["plan", "check"])).toBe("tryit");

    expect(laneAfterCheck("done", 0, 1, false, 0, ["tryit"])).toBe("ship");
    expect(laneAfterCheck("done", 0, 1, false, 0)).toBe("tryit");
    expect(laneAfterCheck("done", 0, 1, false, 1, ["tryit"])).toBe("check");
    expect(laneAfterCheck("done", 1, 1, false, 0, ["tryit"])).toBe("build");

    const none: IssueFate[] = ["spec-fixed", "no-change"];
    expect(laneAfterJudging(none, false, ["tryit"])).toBe("ship");
    expect(laneAfterJudging(none, false)).toBe("tryit");
    expect(laneAfterJudging(["fix"], false, ["tryit"])).toBe("build");
    expect(laneAfterJudging(["waits"], false, ["tryit"])).toBe("ask");

    expect(laneAfterAnswers(false, false, false, ["tryit"])).toBe("ship");
    expect(laneAfterAnswers(false, false, false)).toBe("tryit");
    expect(laneAfterAnswers(true, false, false, ["tryit"])).toBe("build");
  });
});
