// The move rules read the card's route (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route
// leaves out): every function takes the lanes the route leaves out, and leaves today's moves as they are without them.
import { describe, expect, it } from "vitest";
import {
  laneAfter, laneAfterAnswers, laneAfterBuild, laneAfterCheck, laneAfterCheckPasses, laneAfterJudging, type IssueFate,
} from "./moves";
import type { BulletResult, CheckRound, SetupReport, TesterRound, VerifyBullet } from "@hive/shared";
import { LANES, canDrop } from "@hive/shared";
import { laneAfterLanding, laneAfterOwed, roundBugs, seederPlan, testerPlan } from "./moves";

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

// docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The round that asks and The trip to Build
describe("a round that asks you about a step", () => {
  it("stays in Check with other bugs, in any round", () => {
    expect(laneAfterCheck("done", 2, 1, false, 0, [], 1, true)).toBe("check");
    expect(laneAfterCheck("done", 2, 2, false, 0, [], 1, true)).toBe("check");
    expect(laneAfterCheck("done", 2, 3, false, 0, [], 1, true)).toBe("check");
  });

  it("goes to Build in round 1 without a step's question, as before", () => {
    expect(laneAfterCheck("done", 2, 1, false, 0, [], 0, false)).toBe("build");
    expect(laneAfterCheck("done", 2, 1)).toBe("build");
  });

  it("stays in Check with no other bugs while the step's issue waits", () => {
    expect(laneAfterCheck("done", 0, 2, false, 0, [], 1, true)).toBe("check");
  });

  it("takes held bugs to Build with your answers", () => {
    expect(laneAfterAnswers(false, false, false, [], true)).toBe("build");
    expect(laneAfterAnswers(false, false, false, ["tryit"], true)).toBe("build");
    expect(laneAfterAnswers(false, false, false, [], false)).toBe("tryit");
  });
});

// Check's tester as plain code (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, A round and Check's way on), as
// the fork reads the bullets: howToVerify()'s VerifyBullet objects.
const bullet = (markdown: string): VerifyBullet => ({ markdown, key: markdown, lead: null });

describe("the tester's plan", () => {
  const setup = (over: Partial<SetupReport> = {}): SetupReport => ({
    status: "done", reason: null, copied: [], leftOut: [], installed: "", test: "", shared: [], notes: "", data: null,
    start: [{ what: "the app", command: "npm run dev", dir: ".", port: 5213, url: "http://localhost:5213/", open: true }],
    ...over,
  });
  const one = [bullet("One")];

  it("gives setup-failed for a failed or missing setup, with its reason", () => {
    expect(testerPlan({ setup: null, bullets: one, mockupPages: [] }))
      .toEqual({ kind: "setup-failed", reason: "The worktree was never set up." });
    expect(testerPlan({ setup: setup({ status: "failed", reason: "npm install failed.", start: [] }), bullets: one, mockupPages: [] }))
      .toEqual({ kind: "setup-failed", reason: "The worktree's setup failed: npm install failed." });
    expect(testerPlan({ setup: setup({ status: "failed", reason: null, start: [] }), bullets: one, mockupPages: [] }))
      .toEqual({ kind: "setup-failed", reason: "The worktree's setup failed." });
  });

  it("gives no-page when no start entry has an address", () => {
    const plan = testerPlan({
      setup: setup({ start: [{ what: "the worker", command: "node w.js", dir: ".", port: 5213, url: null }] }),
      bullets: one, mockupPages: [],
    });
    expect(plan.kind).toBe("no-page");
    expect(testerPlan({ setup: setup({ start: [] }), bullets: one, mockupPages: [] }).kind).toBe("no-page");
  });

  it("gives nothing-to-check with no bullets and no kept mockup pages", () => {
    expect(testerPlan({ setup: setup(), bullets: [], mockupPages: [] }).kind).toBe("nothing-to-check");
  });

  it("runs otherwise, with the entry to open", () => {
    expect(testerPlan({ setup: setup(), bullets: [], mockupPages: ["index.html"] })).toEqual({ kind: "run", open: setup().start[0] });
    expect(testerPlan({ setup: setup(), bullets: one, mockupPages: [] }).kind).toBe("run");
  });

  it("checks the setup before the page, and the page before what there is to check", () => {
    expect(testerPlan({ setup: setup({ status: "failed", start: [] }), bullets: [], mockupPages: [] }).kind).toBe("setup-failed");
    expect(testerPlan({ setup: setup({ start: [] }), bullets: [], mockupPages: [] }).kind).toBe("no-page");
  });
});

// The seeder as plain code (docs/specs/2026-12-03-test-data-for-try-it.md, When the seeder runs).
describe("the seeder's plan", () => {
  const app = { what: "the app", command: "npm run dev", dir: ".", port: 5213, url: "http://localhost:5213/", open: true };
  const setup = (over: Partial<SetupReport> = {}): SetupReport => ({
    status: "done", reason: null, copied: [], leftOut: [], installed: "", test: "", shared: [], notes: "",
    data: { kind: "worktree", where: ".hive-data/" }, start: [app], ...over,
  });
  const plan = (s: SetupReport | null) => seederPlan({ setup: s, projectName: "flux" });

  it("gives setup-failed for a failed, running or missing setup", () => {
    const failed = {
      kind: "setup-failed", reason: "the worktree's setup didn't finish.", note: "No test data: the worktree's setup didn't finish.",
    };
    expect(plan(null)).toEqual(failed);
    expect(plan(setup({ status: "failed", reason: "npm install failed." }))).toEqual(failed);
    expect(plan(setup({ status: "running" }))).toEqual(failed);
  });

  it("gives no-page, with no note, when no entry has a page to open", () => {
    expect(plan(setup({ start: [] }))).toEqual({ kind: "no-page", reason: "the app has no page to open.", note: null });
    expect(plan(setup({ start: [{ ...app, url: null }] })).kind).toBe("no-page");
  });

  it("gives outside, naming the project and where", () => {
    expect(plan(setup({ data: { kind: "outside", where: "a Postgres server on localhost:5432" } }))).toEqual({
      kind: "outside",
      reason: "flux keeps its data in a Postgres server on localhost:5432, outside the worktree, so the seeder didn't run.",
      note: "No test data: flux keeps its data in a Postgres server on localhost:5432, outside the worktree, so the seeder " +
        "didn't run.",
    });
  });

  it("gives no-data when the app keeps none, and data-unknown for a setup from before the field", () => {
    expect(plan(setup({ data: { kind: "none", where: "" } })))
      .toEqual({ kind: "no-data", reason: "the app keeps no data.", note: "No test data: the app keeps no data." });
    const unknown = plan(setup({ data: null }));
    expect(unknown.kind).toBe("data-unknown");
    expect(unknown.kind !== "run" && unknown.note).toBe("No test data: this worktree was set up before the hive tracked where " +
      "the app keeps its data. Prepare it again, then Prepare test data again.");
    expect(plan(setup({ data: undefined })).kind).toBe("data-unknown");
  });

  it("runs otherwise, with the entry to open; the setup first, then the page, then where the data is", () => {
    expect(plan(setup())).toEqual({ kind: "run", open: app });
    expect(plan(setup({ status: "failed", start: [], data: { kind: "outside", where: "x" } })).kind).toBe("setup-failed");
    expect(plan(setup({ start: [], data: { kind: "outside", where: "x" } })).kind).toBe("no-page");
    expect(plan(setup({ start: [], data: null })).kind).toBe("no-page");
  });
});

describe("a round's bugs", () => {
  const result = (n: number, text: string, r: BulletResult["result"], evidence: string): BulletResult =>
    ({ n, key: text, text, result: r, evidence });
  const tester = (over: Partial<TesterRound> = {}): TesterRound => ({
    outcome: "checked", reason: "", summary: "", mockup: null, shared: [], app: [], issues: [],
    bullets: [
      result(1, "It opens.", "pass", "Opened."),
      result(2, "It can't verify.", "cant-verify", "Needs a printer."),
      result(3, "Saving keeps the name.", "fail", "The name was gone after reload."),
    ],
    ...over,
  });
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
  const round = (over: Partial<CheckRound> = {}): CheckRound => ({
    round: 1, summary: "", bugs: [{ where: "src/a.ts:3", problem: "Off by one." }], smallBugs: [],
    tester: tester({ app: [{ what: "the worker", reason: "Stopped (exit 1).", output: lines }] }),
    ...over,
  });

  it("lists the reviewer's bugs, then each failed bullet, then each process that didn't come up", () => {
    const bugs = roundBugs(round());
    expect(bugs.map((b) => b.where)).toEqual(["src/a.ts:3", "How to verify 3", "The app: the worker"]);
    expect(bugs[1]!.problem).toContain("Saving keeps the name.");
    expect(bugs[1]!.problem).toContain("The name was gone after reload.");
    expect(bugs[2]!.problem).toContain("Stopped (exit 1).");
    expect(bugs[2]!.problem).toContain("line 30");
    expect(bugs[2]!.problem).toContain("line 11");
    expect(bugs[2]!.problem).not.toContain("line 10\n");
  });

  it("is the reviewer's bugs alone for a round without a tester", () => {
    expect(roundBugs(round({ tester: null }))).toEqual([{ where: "src/a.ts:3", problem: "Off by one." }]);
    expect(roundBugs({ round: 1, summary: "", bugs: [] } as unknown as CheckRound)).toEqual([]);
  });

  it("never counts small bugs: a round with only small bugs has none, and passes", () => {
    const small = round({ bugs: [], smallBugs: [{ where: "README.md:2", problem: "A typo." }], tester: tester({ bullets: [] }) });
    expect(roundBugs(small)).toEqual([]);
    expect(laneAfterCheck("done", roundBugs(small).length, 1)).toBe("tryit");
    expect(laneAfterCheck("done", roundBugs(small).length, 1, false, 0, ["tryit"])).toBe("ship");
  });

  it("is counted by laneAfterCheck with the reviewer's", () => {
    const only = roundBugs(round({ bugs: [], tester: tester() }));
    expect(only).toHaveLength(1);
    expect(laneAfterCheck("done", only.length, 1)).toBe("build");
    expect(laneAfterCheck("done", roundBugs(round({ bugs: [], tester: tester({ bullets: [] }) })).length, 1)).toBe("tryit");
  });
});

// Park (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md): back to Ideas from Refine through Try it only.
describe("Park's move", () => {
  it("goes to Ideas from Refine through Try it, whatever the route leaves out", () => {
    for (const lane of ["refine", "mockup", "spec", "plan", "build", "check", "tryit"] as const) {
      expect(laneAfter(lane, "park")).toBe("ideas");
      expect(laneAfter(lane, "park", ["plan", "check", "tryit"])).toBe("ideas");
    }
  });

  it("doesn't move a card in Ideas, Ship or Done", () => {
    for (const lane of ["ideas", "ship", "done"] as const) expect(laneAfter(lane, "park")).toBeNull();
  });
});

// The ways out of a severe verdict (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
describe("the ways out's moves", () => {
  it("sends Back to Refine to Refine from Mockup, Spec, Build and Check, and Narrow the scope to Spec from Build and Check only", () => {
    for (const lane of LANES.map((l) => l.id)) {
      const severe = lane === "build" || lane === "check";
      const unsigned = lane === "mockup" || lane === "spec";
      expect(laneAfter(lane, "back-to-refine"), lane).toBe(severe || unsigned ? "refine" : null);
      expect(laneAfter(lane, "narrow"), lane).toBe(severe ? "spec" : null);
    }
  });

  it("drops a card to Done from Refine through Ship, and agrees with shared canDrop in every lane", () => {
    for (const lane of LANES.map((l) => l.id)) {
      expect(laneAfter(lane, "drop"), lane).toBe(canDrop(lane) ? "done" : null);
      expect(laneAfter(lane, "drop", ["plan", "check", "tryit"]), lane).toBe(canDrop(lane) ? "done" : null);
    }
    expect(laneAfter("ship", "drop")).toBe("done");
    expect(laneAfter("ideas", "drop")).toBeNull();
    expect(laneAfter("done", "drop")).toBeNull();
  });
});

// Check holds the card while an issue waits for your answer, on every way out
// (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Check holds the card while an issue waits).
describe("an issue that waits for you", () => {
  it("keeps a judged batch of spec fixes in Check to ask, while an earlier batch's issue waits", () => {
    expect(laneAfterJudging(["spec-fixed"], false, [], true)).toBe("ask");
    expect(laneAfterJudging(["spec-fixed", "no-change"], true, ["tryit"], true)).toBe("ask");
    expect(laneAfterJudging([], false, [], true)).toBe("ask");
    expect(laneAfterJudging(["fix"], false, [], true)).toBe("ask");
    expect(laneAfterJudging(["spec-fixed"], false, [], false)).toBe("tryit");
  });

  it("lets a severe verdict still win over an earlier waiting issue", () => {
    expect(laneAfterJudging(["severe"], false, [], true)).toBe("check");
    expect(laneAfterJudging(["spec-fixed", "severe"], false, ["tryit"], true)).toBe("check");
  });

  it("keeps a passing round in Check with only waiting issues", () => {
    expect(laneAfterCheck("done", 0, 1, false, 0, [], 1)).toBe("check");
    expect(laneAfterCheck("done", 0, 1, true, 0, ["tryit"], 2)).toBe("check");
    expect(laneAfterCheck("done", 0, 1, false, 0, [], 0)).toBe("tryit");
    // Bugs still go to Build: the waiting issue is asked on the round that passes.
    expect(laneAfterCheck("done", 1, 1, false, 0, [], 1)).toBe("build");
  });

  it("sends a left-out Check's done report to Check with only waiting issues", () => {
    expect(laneAfterBuild("done", false, { skip: ["check"], waitingIssues: 1 })).toBe("check");
    expect(laneAfterBuild("done", false, { skip: ["check", "tryit"], waitingIssues: 1 })).toBe("check");
    expect(laneAfterBuild("done", false, { skip: ["check"], waitingIssues: 0 })).toBe("tryit");
    expect(laneAfterBuild("done", true, { skip: ["check"], waitingIssues: 1 })).toBe("build");
  });
});

// docs/architecture/card-moves.md, Ship: a landed card whose step is still owed stays in Ship.
describe("a landing with a step still owed", () => {
  it("keeps a landed card in Ship while a step is owed, and sends it to Done otherwise", () => {
    expect(laneAfterLanding("landed", true)).toBe("ship");
    expect(laneAfterLanding("landed", false)).toBe("done");
    expect(laneAfterLanding("landed")).toBe("done");
    expect(laneAfterLanding("conflict", true)).toBe("build");
    expect(laneAfterLanding("stopped", true)).toBe("ship");
  });

  it("sends a landed card to Done once its last owed step is done or marked done", () => {
    expect(laneAfterOwed(0)).toBe("done");
    expect(laneAfterOwed(1)).toBe("ship");
    expect(laneAfterOwed(2)).toBe("ship");
  });

  it("keeps a landed card in Ship while a done step's line isn't recorded", () => {
    expect(laneAfterOwed(0, 1)).toBe("ship");
    expect(laneAfterOwed(1, 1)).toBe("ship");
    expect(laneAfterOwed(0, 0)).toBe("done");
  });

  it("counts a step bug in the round's bugs", () => {
    const bugs = roundBugs({ round: 1, summary: "", bugs: [], smallBugs: [], stepBugs: [{ where: "Step: X", problem: "“X” didn't run in Build." }] } as unknown as CheckRound);
    expect(bugs).toEqual([{ where: "Step: X", problem: "“X” didn't run in Build." }]);
  });
});
