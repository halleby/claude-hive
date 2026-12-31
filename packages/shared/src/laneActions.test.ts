import { describe, expect, it } from "vitest";
import {
  DROP_SPEC_QUESTION, LANE_ACTIONS, LANE_ACTION_LABEL, LAND_UNTESTED_QUESTION, NO_BRIEF, PICK_FIRST, landOwedQuestion, landQuestion, laneActions,
  markDoneQuestion, pickVersionReason, runsAfterLandingReason, setupUnfinished, stoppedBy, turnStatusLine, versionCount, wayOnLine,
  type ChatItem, type ErrorAction, type LaneActionId, type LaneActionInput, type LaneActionState, type MockupInfo,
  type ReviewState, type ShipPlan, type WaitLink,
} from "./index";

/** A mockup the designer has named, with its pages in the folder. */
const named: MockupInfo = {
  folder: "docs/mockups/c1", current: { kind: "pages", page: "docs/mockups/c1/index.html" }, kept: null, files: ["index.html"],
};

const base: LaneActionInput = {
  lane: "refine",
  turnRunning: false,
  pending: false,
  lastChat: null,
  spec: null,
  landing: false,
  shipPlan: null,
  hasFeedback: false,
};

const plan: ShipPlan = {
  base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
};

function error(actions: ErrorAction[]): ChatItem {
  return { kind: "error", id: "e1", at: "2026-11-28T10:00:00Z", message: "It failed.", actions };
}

function actions(input: Partial<LaneActionInput>): LaneActionState[] {
  return laneActions({ ...base, ...input });
}

function one(id: LaneActionId, input: Partial<LaneActionInput>): LaneActionState | undefined {
  return actions(input).find((a) => a.id === id);
}

/** The reason an action is greyed with, or "enabled". */
function why(id: LaneActionId, input: Partial<LaneActionInput>): string | null {
  const action = one(id, input);
  if (!action) throw new Error(`${id} isn't offered`);
  return action.enabled ? "enabled" : action.reason;
}

describe("LANE_ACTIONS", () => {
  it("lists each lane's actions in the spec's order", () => {
    expect(LANE_ACTIONS).toEqual({
      ideas: ["start"],
      refine: ["good", "skip-mockup", "retry", "stop", "pause", "resume"],
      mockup: ["keep", "dont-keep", "back-to-refine", "retry", "stop", "pause", "resume"],
      spec: ["review", "review-signoff", "signoff", "back-to-mockup", "back-to-refine", "retry", "stop", "pause", "resume"],
      plan: ["park", "retry", "back-to-spec", "stop", "pause", "resume"],
      build: ["retry", "back-to-spec", "back-to-refine", "narrow", "drop", "stop", "pause", "resume"],
      check: ["retry", "back-to-build", "move-on", "back-to-spec", "back-to-refine", "narrow", "drop", "stop", "pause", "resume"],
      tryit: ["run-step", "mark-done", "send-back", "accept-land", "accept", "retry", "back-to-build", "back-to-spec", "stop", "pause", "resume"],
      ship: ["land", "discard-and-land", "leave-queue", "run-step", "mark-done", "back-to-tryit", "retry", "prepare-and-land", "back-to-build", "stop", "pause", "resume"],
      done: [],
    });
  });

  it("has every error action among the lane action ids", () => {
    const errorActions: ErrorAction[] = ["retry", "review", "review-signoff", "back-to-spec", "back-to-build", "move-on", "park"];
    for (const id of errorActions) expect(Object.keys(LANE_ACTION_LABEL)).toContain(id);
  });

  it("labels Review once, as Review", () => {
    expect(LANE_ACTION_LABEL.review).toBe("Review");
  });

  it("labels Review & sign off, between Review and Sign off in Spec", () => {
    expect(LANE_ACTION_LABEL["review-signoff"]).toBe("Review & sign off");
    expect(LANE_ACTIONS.spec.slice(0, 3)).toEqual(["review", "review-signoff", "signoff"]);
  });
});

describe("laneActions", () => {
  it("returns the offered actions in the lane's order, with their labels and primary flags", () => {
    const check = actions({
      lane: "check", turnRunning: true, lastChat: error(["move-on", "retry", "back-to-spec", "back-to-build"]),
    });
    expect(check.map((a) => a.id)).toEqual(["retry", "back-to-build", "move-on", "back-to-spec", "stop", "pause"]);
    expect(check.map((a) => a.label)).toEqual(["Retry", "Back to Build", "Move on", "Back to Spec", "Stop", "Pause"]);

    const primary = (input: Partial<LaneActionInput>) => actions(input).filter((a) => a.primary).map((a) => a.label);
    expect(primary({ lane: "refine" })).toEqual(["Good · on to Mockup"]);
    expect(primary({ lane: "mockup", mockup: named })).toEqual(["Good · keep in docs/mockups"]);
    expect(primary({ lane: "spec" })).toEqual(["Sign off"]);
    expect(primary({ lane: "spec", spec: { review: "fresh", hasText: true } })).toEqual(["Sign off"]);
    expect(primary({ lane: "tryit" })).toEqual(["Accept & land on main"]);
    expect(primary({ lane: "tryit", hasFeedback: true })).toEqual(["Send back"]);
    expect(primary({ lane: "ship" })).toEqual(["Land on main"]);
    expect(actions({ lane: "ideas" })).toEqual([
      { id: "start", label: "Start", primary: true, enabled: true, reason: null },
    ]);
    expect(actions({ lane: "refine" }).map((a) => a.label)).toEqual(["Good · on to Mockup", "Good · skip to Spec", "Pause"]);
    expect(actions({ lane: "mockup", mockup: named }).map((a) => a.label)).toEqual([
      "Good · keep in docs/mockups", "Good · don't keep", "Back to Refine", "Pause",
    ]);
    expect(actions({ lane: "done" })).toEqual([]);
  });

  it("greys Start only while the idea's title or text is empty, and reads a missing extra as filled", () => {
    expect(why("start", { lane: "ideas" })).toBe("enabled");
    expect(why("start", { lane: "ideas", ideaFilled: true })).toBe("enabled");
    expect(why("start", { lane: "ideas", ideaFilled: false })).toBe("The idea needs a title and a text.");
    expect(one("start", { lane: "ideas", ideaFilled: false })?.primary).toBe(true);
  });

  it("greys both of Refine's Goods while the product owner works or a question is open", () => {
    for (const id of ["good", "skip-mockup"] as const) {
      expect(why(id, {})).toBe("enabled");
      expect(why(id, { turnRunning: true })).toBe("Wait for the product owner to finish");
      expect(why(id, { pending: true })).toBe("Answer the product owner first");
    }
  });

  it("greys Keep as the server refuses it: while the designer works, before a mockup is named, and with no pages", () => {
    const mockup = (over: Partial<MockupInfo>): Partial<LaneActionInput> => ({ lane: "mockup", mockup: { ...named, ...over } });
    expect(why("keep", mockup({}))).toBe("enabled");
    expect(why("keep", { ...mockup({}), turnRunning: true })).toBe("Wait for the designer to finish");
    expect(why("keep", { ...mockup({}), pending: true })).toBe("Answer the designer first");
    expect(why("keep", mockup({ current: null }))).toBe("Keep needs a mockup: the designer hasn't named one yet.");
    expect(why("keep", { lane: "mockup" })).toBe("Keep needs a mockup: the designer hasn't named one yet.");
    expect(why("keep", mockup({ files: [] }))).toBe("There's nothing to keep: the mockup's folder is empty.");
    // A link needs no files: Keep writes its README.
    expect(why("keep", mockup({ current: { kind: "link", url: "https://claude.ai/design/p/1" }, files: [] }))).toBe("enabled");
  });

  it("greys Don't keep only while the designer works or a question is open", () => {
    expect(why("dont-keep", { lane: "mockup" })).toBe("enabled");
    expect(why("dont-keep", { lane: "mockup", turnRunning: true })).toBe("Wait for the designer to finish");
    expect(why("dont-keep", { lane: "mockup", pending: true })).toBe("Answer the designer first");
  });

  it("greys Keep and Don't keep with Pick a version first while versions wait, after the designer's busy reasons", () => {
    const versions: MockupInfo = {
      ...named,
      current: {
        kind: "versions",
        versions: [
          { name: "A · Slider", folder: "a-slider", page: "docs/mockups/c1/a-slider/index.html" },
          { name: "B · Field", folder: "b-field", page: "docs/mockups/c1/b-field/index.html" },
        ],
      },
      files: ["a-slider/index.html", "b-field/index.html"],
    };
    expect(PICK_FIRST).toBe("Pick a version first.");
    for (const id of ["keep", "dont-keep"] as const) {
      expect(why(id, { lane: "mockup", mockup: versions })).toBe("Pick a version first.");
      expect(why(id, { lane: "mockup", mockup: versions, pending: true, turnRunning: true })).toBe("Answer the designer first");
      expect(why(id, { lane: "mockup", mockup: versions, turnRunning: true })).toBe("Wait for the designer to finish");
      // After the pick the mockup is the picked version's page, and Good goes ahead.
      expect(why(id, { lane: "mockup", mockup: { ...versions, current: { kind: "pages", page: "docs/mockups/c1/b-field/index.html" } } }))
        .toBe("enabled");
    }
    expect(versionCount(versions)).toBe(2);
    expect(versionCount(named)).toBeUndefined();
    expect(versionCount(null)).toBeUndefined();
  });

  it("greys Pick a version with the designer's busy reasons, and enables it while the designer is idle", () => {
    expect(pickVersionReason({ pending: false, turnRunning: false })).toBeNull();
    expect(pickVersionReason({ pending: false, turnRunning: true })).toBe("Wait for the designer to finish");
    expect(pickVersionReason({ pending: true, turnRunning: true })).toBe("Answer the designer first");
  });

  it("greys Review with the first matching reason", () => {
    const spec = (review: ReviewState, hasText = true) => ({
      lane: "spec" as const, spec: { review, hasText },
    });
    expect(why("review", spec("none"))).toBe("enabled");
    expect(why("review", spec("stale"))).toBe("enabled");
    expect(why("review", { ...spec("none"), turnRunning: true })).toBe("Wait for the spec writer to finish");
    expect(why("review", { ...spec("running", false), turnRunning: true })).toBe("Wait for the spec writer to finish");
    expect(why("review", spec("none", false))).toBe("Wait for the spec writer to write the spec");
    expect(why("review", { lane: "spec", spec: null })).toBe("Wait for the spec writer to write the spec");
    expect(why("review", spec("running"))).toBe("Wait for the review");
    expect(why("review", spec("applying"))).toBe("Wait for the review");
    expect(why("review", spec("unfinished"))).toBe("Finish the review first");
    expect(why("review", spec("fresh"))).toBe("Already reviewed");
    // An amendment's spec writer skipped the review: you may still run one (docs/specs/2026-11-28-try-it-send-back.md).
    expect(why("review", spec("skipped"))).toBe("enabled");
  });

  it("greys Review & sign off with exactly Review's reasons, and never makes it primary", () => {
    const states: ReviewState[] = ["none", "running", "applying", "unfinished", "fresh", "stale", "skipped"];
    const inputs: Partial<LaneActionInput>[] = [{ lane: "spec", spec: null }];
    for (const review of states) {
      for (const hasText of [true, false]) {
        for (const turnRunning of [false, true]) inputs.push({ lane: "spec", spec: { review, hasText }, turnRunning });
      }
    }
    for (const input of inputs) {
      expect(why("review-signoff", input)).toBe(why("review", input));
      expect(one("review-signoff", input)?.primary).toBe(false);
    }
    const spec = (review: ReviewState) => ({ lane: "spec" as const, spec: { review, hasText: true } });
    expect(why("review-signoff", spec("none"))).toBe("enabled");
    expect(why("review-signoff", spec("fresh"))).toBe("Already reviewed");
    expect(why("review-signoff", spec("unfinished"))).toBe("Finish the review first");
    expect(why("review-signoff", spec("running"))).toBe("Wait for the review");
    expect(why("review-signoff", { ...spec("none"), turnRunning: true })).toBe("Wait for the spec writer to finish");
    expect(why("review-signoff", { lane: "spec", spec: { review: "none", hasText: false } })).toBe(
      "Wait for the spec writer to write the spec",
    );
  });

  it("greys Sign off with the card page's old sentences", () => {
    const spec = (review: "none" | "stale" | "unfinished" | "running" | "applying" | "fresh" | "skipped", turnRunning = false) => ({
      lane: "spec" as const, turnRunning, spec: { review, hasText: true },
    });
    expect(why("signoff", spec("fresh"))).toBe("enabled");
    expect(why("signoff", spec("skipped"))).toBe("enabled");
    expect(why("signoff", spec("skipped", true))).toBe("Wait for the spec writer to finish");
    expect(why("signoff", spec("fresh", true))).toBe("Wait for the spec writer to finish");
    expect(why("signoff", spec("none"))).toBe("Run the review first");
    expect(why("signoff", { lane: "spec", spec: null })).toBe("Run the review first");
    expect(why("signoff", spec("stale"))).toBe("Review the changed spec again first");
    expect(why("signoff", spec("unfinished"))).toBe("Finish the review first");
    expect(why("signoff", spec("running"))).toBe("Wait for the review");
    expect(why("signoff", spec("applying"))).toBe("Wait for the review");
  });

  it("greys Review, Review & sign off and Sign off to answer the spec writer while a question waits, over every review reason", () => {
    const states: ReviewState[] = ["none", "running", "applying", "unfinished", "fresh", "stale", "skipped"];
    const inputs: Partial<LaneActionInput>[] = [{ lane: "spec", spec: null, pending: true }];
    for (const review of states) {
      for (const hasText of [true, false]) {
        // A question outlives its turn across a restart, so it greys the buttons with no turn running too.
        for (const turnRunning of [false, true]) inputs.push({ lane: "spec", spec: { review, hasText }, turnRunning, pending: true });
      }
    }
    for (const input of inputs) {
      for (const id of ["review", "review-signoff", "signoff"] as const) {
        expect(why(id, input)).toBe("Answer the spec writer first");
      }
    }
    // With nothing waiting, a running turn keeps Sign off's review reason and Review's wait.
    const running = (review: ReviewState) => ({ lane: "spec" as const, spec: { review, hasText: true }, turnRunning: true });
    expect(why("signoff", running("none"))).toBe("Run the review first");
    expect(why("signoff", running("applying"))).toBe("Wait for the review");
    expect(why("review", running("fresh"))).toBe("Wait for the spec writer to finish");
  });

  it("offers Review in Spec with or without an error line", () => {
    const spec = { review: "none" as const, hasText: true };
    expect(one("review", { lane: "spec", spec })).toBeDefined();
    expect(actions({ lane: "spec", spec, lastChat: error(["review"]) }).map((a) => a.id)).toEqual([
      "review", "review-signoff", "signoff", "back-to-refine", "pause",
    ]);
    expect(actions({ lane: "spec", spec, lastChat: error(["review-signoff"]) }).map((a) => a.id)).toEqual([
      "review", "review-signoff", "signoff", "back-to-refine", "pause",
    ]);
    expect(actions({ lane: "spec", spec, lastChat: error(["retry"]) }).map((a) => a.id)).toEqual([
      "review", "review-signoff", "signoff", "back-to-refine", "retry", "pause",
    ]);
  });

  it("offers an error action only when the last chat line is an error that lists it, and its lane lists it", () => {
    expect(one("retry", { lane: "build" })).toBeUndefined();
    const message: ChatItem = { kind: "message", id: "m", at: "", from: "developer", text: "Done." };
    expect(one("retry", { lane: "build", lastChat: message })).toBeUndefined();
    expect(actions({ lane: "build", lastChat: error(["retry", "back-to-spec"]) }).map((a) => a.id)).toEqual(["retry", "back-to-spec", "pause"]);
    expect(actions({ lane: "build", lastChat: error(["retry"]) }).map((a) => a.id)).toEqual(["retry", "pause"]);
    // Refine doesn't list Back to Spec, so a line that carries it offers nothing.
    expect(actions({ lane: "refine", lastChat: error(["back-to-spec"]) }).map((a) => a.id)).toEqual(["good", "skip-mockup", "pause"]);
    expect(actions({ lane: "plan", lastChat: error(["move-on"]) }).map((a) => a.id)).toEqual(["pause"]);
  });

  it("greys error actions while a turn runs", () => {
    const input = { lane: "check" as const, lastChat: error(["retry", "move-on"]) };
    expect(why("retry", input)).toBe("enabled");
    expect(why("move-on", { ...input, turnRunning: true })).toBe("Wait for the running turn to finish");
  });

  it("offers Stop only while a turn runs, in a lane that lists it", () => {
    expect(one("stop", { lane: "plan" })).toBeUndefined();
    expect(one("stop", { lane: "plan", turnRunning: true })).toEqual({
      id: "stop", label: "Stop", primary: false, enabled: true, reason: null,
    });
    expect(one("stop", { lane: "tryit", turnRunning: true })).toBeUndefined();
    expect(one("stop", { lane: "ideas", turnRunning: true })).toBeUndefined();
  });

  // docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md, The rule
  it("offers Stop in Ship while the card lands, until its push starts", () => {
    const landing = { lane: "ship" as const, landing: true, shipPlan: plan };
    expect(one("stop", landing)).toEqual({ id: "stop", label: "Stop", primary: false, enabled: true, reason: null });
    expect(one("stop", { ...landing, pushing: false })).toMatchObject({ enabled: true });
    expect(one("stop", { ...landing, pushing: true })).toBeUndefined();
    // Not landing: a Ship card waiting for Land on main, or queued, has none.
    expect(one("stop", { lane: "ship", shipPlan: plan })).toBeUndefined();
    expect(one("stop", { lane: "ship", shipPlan: plan, queuePlace: 1 })).toBeUndefined();
    // A turn or a wait in Ship keeps its Stop.
    expect(one("stop", { lane: "ship", turnRunning: true, pushing: true })).toMatchObject({ enabled: true });
    expect(one("stop", { lane: "ship", waiting: true })).toMatchObject({ enabled: true });
    // Only Ship reads a landing.
    expect(one("stop", { lane: "build", landing: true })).toBeUndefined();
  });

  it("offers only Stop while the card waits for Claude's API, and nothing in Try it", () => {
    const stuck = { lastChat: error(["retry", "back-to-spec", "move-on", "back-to-build"]), waiting: true };
    const ids = (input: Partial<LaneActionInput>) => actions({ ...stuck, ...input }).map((a) => a.id);
    expect(ids({ lane: "spec", spec: { review: "fresh", hasText: true } })).toEqual(["stop", "pause"]);
    expect(ids({ lane: "plan" })).toEqual(["stop", "pause"]);
    expect(ids({ lane: "build" })).toEqual(["stop", "pause"]);
    expect(ids({ lane: "check" })).toEqual(["stop", "pause"]);
    expect(ids({ lane: "ship", shipPlan: plan })).toEqual(["stop", "pause"]);
    expect(ids({ lane: "tryit", hasFeedback: true })).toEqual(["pause"]);
    expect(one("stop", { lane: "check", waiting: true })).toMatchObject({ enabled: true });
    // Not waiting: the lane's actions as before.
    expect(ids({ lane: "check", waiting: false })).toEqual(["retry", "back-to-build", "move-on", "back-to-spec", "pause"]);
  });

  it("offers only Stop and Pause while a Refine, Mockup or Spec card waits for Claude's API", () => {
    for (const lane of ["refine", "mockup", "spec"] as const) {
      expect(actions({ lane, waiting: true, spec: { review: "fresh", hasText: true }, mockup: named }).map((a) => a.id)).toEqual(["stop", "pause"]);
    }
  });

  it("greys Good and Good skip in Refine until the card has a brief", () => {
    for (const id of ["good", "skip-mockup"] as const) {
      expect(why(id, { hasBrief: false })).toBe(NO_BRIEF);
      expect(why(id, { hasBrief: false, pending: true })).toBe("Answer the product owner first");
      expect(why(id, { hasBrief: false, turnRunning: true })).toBe("Wait for the product owner to finish");
      expect(why(id, {})).toBe("enabled");
      expect(why(id, { hasBrief: true })).toBe("enabled");
    }
  });

  it("greys Send back and Accept with Try it's reasons", () => {
    const tryit = (input: Partial<LaneActionInput>) => ({ lane: "tryit" as const, ...input });
    expect(why("send-back", tryit({ turnRunning: true, hasFeedback: true }))).toBe("The spec keeper is working. Wait for it to finish.");
    // An empty box: greyed like any empty form, with no reason. Send back always carries words.
    expect(one("send-back", tryit({}))).toMatchObject({ enabled: false, reason: null });
    expect(why("send-back", tryit({ hasFeedback: true }))).toBe("enabled");
    // New words after a failed pick start a new one.
    expect(why("send-back", tryit({ hasFeedback: true, sendBack: true }))).toBe("enabled");

    expect(why("accept", tryit({}))).toBe("enabled");
    expect(why("accept", tryit({ hasFeedback: true }))).toBe("enabled");
    expect(why("accept", tryit({ turnRunning: true }))).toBe("The spec keeper is working. Wait for it to finish.");
    expect(why("accept", tryit({ sendBack: true }))).toBe("Send your feedback, or edit it away first.");
  });

  it("offers Try it's Retry from the error line, and a failed pick's Back to Build and Back to Spec", () => {
    expect(actions({ lane: "tryit" }).map((a) => a.id)).toEqual(["send-back", "accept-land", "accept", "pause"]);
    expect(actions({ lane: "tryit", lastChat: error(["retry"]) }).map((a) => a.id)).toEqual([
      "send-back", "accept-land", "accept", "retry", "pause",
    ]);
    const failed = actions({ lane: "tryit", sendBack: true, lastChat: error(["retry", "back-to-build", "back-to-spec"]) });
    expect(failed.map((a) => a.label)).toEqual([
      "Send back", "Accept & land on main", "Accept", "Retry", "Back to Build", "Back to Spec", "Pause",
    ]);
    expect(failed.find((a) => a.id === "back-to-spec")).toMatchObject({ enabled: true, primary: false });
  });

  // docs/changelog/2026-12-10-upstream-through-013e445.md, Accept & land on main
  describe("Accept & land on main", () => {
    const tryit = (input: Partial<LaneActionInput>) => ({ lane: "tryit" as const, ...input });
    const step = (over: Partial<NonNullable<LaneActionInput["step"]>> = {}) =>
      ({ name: "Publish the draft", when: "yes" as const, state: null, landed: false, ...over });

    it("is labelled Accept & land on main, between Send back and Accept", () => {
      expect(LANE_ACTION_LABEL["accept-land"]).toBe("Accept & land on main");
      expect(LANE_ACTIONS.tryit.slice(2, 5)).toEqual(["send-back", "accept-land", "accept"]);
    });

    it("greys with Accept's reasons first, in order, then while the box has text", () => {
      const seeding = "The seeder is preparing the test data. Wait for it, or Stop it to try the app as it is.";
      const keeper = "The spec keeper is working. Wait for it to finish.";
      const stored = "Send your feedback, or edit it away first.";
      const typed = "Send your feedback, or clear it first.";
      expect(why("accept-land", tryit({}))).toBe("enabled");
      expect(why("accept-land", tryit({ seeding: true, turnRunning: true, sendBack: true, hasFeedback: true }))).toBe(seeding);
      expect(why("accept-land", tryit({ turnRunning: true, sendBack: true, hasFeedback: true }))).toBe(keeper);
      expect(why("accept-land", tryit({ sendBack: true, hasFeedback: true }))).toBe(stored);
      expect(why("accept-land", tryit({ sendBack: true }))).toBe(stored);
      expect(why("accept-land", tryit({ hasFeedback: true }))).toBe(typed);
      // Plain Accept keeps its own rule: typed words don't grey it.
      expect(why("accept", tryit({ hasFeedback: true }))).toBe("enabled");
    });

    it("is the main button with an empty box, and Send back is once the box has text", () => {
      expect(one("accept-land", tryit({}))).toMatchObject({ primary: true, enabled: true });
      expect(one("send-back", tryit({}))).toMatchObject({ primary: false });
      expect(one("accept-land", tryit({ hasFeedback: true }))).toMatchObject({ primary: false, enabled: false });
      expect(one("send-back", tryit({ hasFeedback: true }))).toMatchObject({ primary: true, enabled: true });
    });

    it("leaves a Try it card with no step owed exactly one main button, and plain Accept never", () => {
      const cases: Partial<LaneActionInput>[] = [
        {}, { hasFeedback: true }, { sendBack: true }, { turnRunning: true }, { seeding: true },
        { sendBack: true, lastChat: error(["retry", "back-to-build", "back-to-spec"]) },
        { hasFeedback: true, lastChat: error(["retry"]) },
      ];
      for (const input of cases) {
        const all = actions(tryit(input));
        expect(all.filter((a) => a.primary), JSON.stringify(input)).toHaveLength(1);
        expect(all.find((a) => a.id === "accept")?.primary, JSON.stringify(input)).toBe(false);
      }
    });

    it("never asks first with no step owed, even while a session says it waits", () => {
      expect(one("accept-land", tryit({ turnStatus: { status: "waiting", waitingFor: "per printer" } }))?.confirm).toBeUndefined();
      expect(one("accept-land", tryit({ turnStatus: { status: "ready", waitingFor: null } }))?.confirm).toBeUndefined();
    });

    it("gives way to Run the step and asks first while a step waits for your yes, and not for one that runs after the landing", () => {
      const yes = one("accept-land", tryit({ step: step() }));
      expect(yes).toMatchObject({ primary: false, enabled: true });
      expect(yes?.confirm).toMatch(/Land on main with a step still owed\? “Publish the draft” hasn't run\./);
      expect(one("run-step", tryit({ step: step() }))?.primary).toBe(true);
      const after = one("accept-land", tryit({ step: step({ when: "after" }) }));
      expect(after).toMatchObject({ primary: true, enabled: true });
      expect(after?.confirm).toBeUndefined();
    });

    it("asks Land on main's untested question with no finished setup, after the owed step's", () => {
      expect(one("accept-land", tryit({ untested: true }))?.confirm).toBe(LAND_UNTESTED_QUESTION);
      expect(one("accept-land", tryit({ untested: false }))?.confirm).toBeUndefined();
      expect(one("accept-land", tryit({ untested: true, step: step() }))?.confirm).toBe(
        `${landOwedQuestion("Publish the draft")} ${LAND_UNTESTED_QUESTION}`,
      );
      expect(one("accept-land", tryit({ untested: true, step: step({ when: "after" }) }))?.confirm).toBe(LAND_UNTESTED_QUESTION);
    });
  });

  it("greys Land on main with the first matching reason", () => {
    const ship = (input: Partial<LaneActionInput>) => ({ lane: "ship" as const, ...input });
    expect(why("land", ship({ shipPlan: plan }))).toBe("enabled");
    expect(why("land", ship({ landing: true, queuePlace: 1, shipPlan: plan }))).toBe("Landing…");
    expect(why("land", ship({ queuePlace: 2, shipPlan: { ...plan, unpushed: 2 } }))).toBe("Queued to land on main.");
    expect(why("land", ship({ queuePlace: 1 }))).toBe("Queued to land on main.");
    expect(why("land", ship({}))).toBe("Reading what landing will do…");
    expect(why("land", ship({ shipPlan: { ...plan, unpushed: 2, checkoutBlocks: true } }))).toBe(
      "Your local main has 2 commits that aren't on origin. Push them first.",
    );
    expect(why("land", ship({ shipPlan: { ...plan, checkoutBlocks: true, uncommitted: ["?? a"] } }))).toBe(
      "Your checkout has main checked out with uncommitted changes. Commit or stash them first.",
    );
    expect(why("land", ship({ shipPlan: { ...plan, uncommitted: ["?? a"] } }))).toBe(
      "Uncommitted work in the card's worktree won't land.",
    );
  });

  it("offers Discard them and land only with uncommitted work, with Land on main's reasons but the last", () => {
    const ship = (input: Partial<LaneActionInput>) => ({ lane: "ship" as const, ...input });
    expect(one("discard-and-land", ship({}))).toBeUndefined();
    expect(one("discard-and-land", ship({ shipPlan: plan }))).toBeUndefined();
    const dirty = { ...plan, uncommitted: ["?? notes.txt"] };
    expect(why("discard-and-land", ship({ shipPlan: dirty }))).toBe("enabled");
    expect(why("discard-and-land", ship({ shipPlan: dirty, landing: true }))).toBe("Landing…");
    expect(why("discard-and-land", ship({ shipPlan: dirty, queuePlace: 1 }))).toBe("Queued to land on main.");
    expect(why("discard-and-land", ship({ shipPlan: { ...dirty, unpushed: 1 } }))).toBe(
      "Your local main has 1 commits that aren't on origin. Push them first.",
    );
    expect(why("discard-and-land", ship({ shipPlan: { ...dirty, checkoutBlocks: true } }))).toBe(
      "Your checkout has main checked out with uncommitted changes. Commit or stash them first.",
    );
    expect(actions({ lane: "ship", shipPlan: dirty }).map((a) => a.id)).toEqual(["land", "discard-and-land", "back-to-tryit", "pause"]);
  });

  it("greys Back to Try it while the card lands, and keeps it while the card is queued", () => {
    expect(why("back-to-tryit", { lane: "ship" })).toBe("enabled");
    expect(why("back-to-tryit", { lane: "ship", landing: true })).toBe("The card is landing.");
    expect(why("back-to-tryit", { lane: "ship", queuePlace: 2 })).toBe("enabled");
  });

  it("never greys Land on main for a queue it would join", () => {
    const ship = (input: Partial<LaneActionInput>) => ({ lane: "ship" as const, ...input });
    expect(why("land", ship({ shipPlan: { ...plan, wouldQueue: 2 } }))).toBe("enabled");
    expect(why("discard-and-land", ship({ shipPlan: { ...plan, wouldQueue: 1, uncommitted: ["?? a"] } }))).toBe("enabled");
  });

  it("offers Leave the queue only while the card is queued", () => {
    expect(one("leave-queue", { lane: "ship", shipPlan: plan })).toBeUndefined();
    expect(one("leave-queue", { lane: "ship", shipPlan: plan, queuePlace: null })).toBeUndefined();
    expect(one("leave-queue", { lane: "ship", shipPlan: plan, queuePlace: 2 })).toMatchObject({
      label: "Leave the queue", enabled: true, reason: null, primary: false,
    });
    expect(actions({ lane: "ship", shipPlan: { ...plan, uncommitted: ["?? a"] }, queuePlace: 1 }).map((a) => a.id)).toEqual([
      "land", "discard-and-land", "leave-queue", "back-to-tryit", "pause",
    ]);
  });

  it("offers Ship's Retry and Back to Build from the error line", () => {
    expect(actions({ lane: "ship", shipPlan: plan, lastChat: error(["retry", "back-to-build"]) }).map((a) => a.id)).toEqual([
      "land", "back-to-tryit", "retry", "back-to-build", "pause",
    ]);
  });
});

// docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, The confirmation
describe("a talk lane's ready or waiting", () => {
  const waiting = { status: "waiting" as const, waitingFor: "where the guidance lives" };
  const ready = { status: "ready" as const, waitingFor: null };
  const confirms = (input: Partial<LaneActionInput>) =>
    laneActions({ ...base, ...input }).map((a) => [a.id, a.confirm ?? null]);

  it("makes the actions that move on ask first while the session waits, naming the session", () => {
    const asks = "The product owner is waiting for your reply: where the guidance lives";
    expect(confirms({ lane: "refine", turnStatus: waiting })).toEqual([["good", asks], ["skip-mockup", asks], ["pause", null]]);
    expect(confirms({ lane: "mockup", turnStatus: waiting, mockup: named })).toEqual([
      ["keep", "The designer is waiting for your reply: where the guidance lives"],
      ["dont-keep", "The designer is waiting for your reply: where the guidance lives"],
      ["back-to-refine", null],
      ["pause", null],
    ]);
    const spec = { review: "fresh" as ReviewState, hasText: true };
    const writer = "The spec writer is waiting for your reply: where the guidance lives";
    expect(confirms({ lane: "spec", spec, turnStatus: waiting })).toEqual([
      ["review", writer], ["review-signoff", writer], ["signoff", writer], ["back-to-refine", DROP_SPEC_QUESTION], ["pause", null],
    ]);
  });

  it("never asks on Retry or Stop, for a ready session, or with no status", () => {
    const failed = error(["retry"]);
    expect(confirms({ lane: "refine", turnStatus: waiting, lastChat: failed, turnRunning: true }))
      .toEqual([["good", expect.any(String)], ["skip-mockup", expect.any(String)], ["retry", null], ["stop", null], ["pause", null]]);
    expect(confirms({ lane: "refine", turnStatus: ready })).toEqual([["good", null], ["skip-mockup", null], ["pause", null]]);
    expect(confirms({ lane: "refine" })).toEqual([["good", null], ["skip-mockup", null], ["pause", null]]);
    // An action that doesn't ask has no confirm key at all, so a list compared whole is unchanged.
    expect(laneActions({ ...base, turnStatus: ready })[0]).not.toHaveProperty("confirm");
  });

  it("words the status line for each talk lane, and none elsewhere", () => {
    expect(turnStatusLine("refine", ready)).toBe("Brief ready");
    expect(turnStatusLine("mockup", ready)).toBe("Mockup ready");
    // Versions that wait for a pick are counted on a ready turn; a waiting turn keeps its own words.
    expect(turnStatusLine("mockup", ready, 2)).toBe("2 versions ready");
    expect(turnStatusLine("mockup", ready, undefined)).toBe("Mockup ready");
    expect(turnStatusLine("mockup", waiting, 2)).toBe("Waiting for your reply: where the guidance lives");
    expect(turnStatusLine("spec", ready)).toBe("Spec ready");
    expect(turnStatusLine("spec", waiting)).toBe("Waiting for your reply: where the guidance lives");
    expect(turnStatusLine("refine", null)).toBeNull();
    expect(turnStatusLine("plan", ready)).toBeNull();
  });
});

describe("Start on an idea that waits for another card", () => {
  it("is greyed with Start's reason while the card it waits for isn't on main", () => {
    const waitsFor = [{ id: "a", title: "Phase 1", lane: "build" as const, project: null }];
    expect(why("start", { lane: "ideas", waitsFor })).toBe("Start waits until “Phase 1” is on main.");
    // The wait wins over empty fields: it's the reason a saved idea has too.
    expect(why("start", { lane: "ideas", waitsFor, ideaFilled: false })).toBe("Start waits until “Phase 1” is on main.");
  });

  it("is enabled once the card is in Done, or gone", () => {
    expect(why("start", { lane: "ideas", waitsFor: [{ id: "a", title: "Phase 1", lane: "done", project: null }] })).toBe("enabled");
    expect(why("start", { lane: "ideas", waitsFor: [{ id: "a", title: null, lane: null, project: null }] })).toBe("enabled");
    expect(why("start", { lane: "ideas", waitsFor: [] })).toBe("enabled");
  });

  it("names every card that isn't on main, of several, until they all are", () => {
    const card = (id: string, title: string, lane: "build" | "done") => ({ id, title, lane, project: null });
    expect(why("start", { lane: "ideas", waitsFor: [card("a", "A", "build"), card("b", "B", "build"), card("c", "C", "build")] }))
      .toBe("Start waits until “A”, “B” and “C” are on main.");
    expect(why("start", { lane: "ideas", waitsFor: [card("b", "B", "build"), card("a", "A", "done")] }))
      .toBe("Start waits until “B” is on main.");
    expect(why("start", { lane: "ideas", waitsFor: [card("a", "A", "done"), card("b", "B", "done")] })).toBe("enabled");
  });
});

// docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Good offers the recommendation first
describe("Refine's Good with a recommended route", () => {
  const goods = (input: Partial<LaneActionInput>) =>
    actions({ lane: "refine", ...input }).filter((a) => a.id !== "pause").map((a) => [a.id, a.label, a.primary]);
  const notes = (input: Partial<LaneActionInput>) =>
    actions({ lane: "refine", ...input }).flatMap((a) => (a.note ? [[a.id, a.note]] : []));

  // docs/changelog/2026-12-23-shorter-good-buttons.md
  it("says which Good is recommended in a note beside its short label, only while it's enabled", () => {
    expect(notes({ route: "spec" })).toEqual([["skip-mockup", "Recommended: skip to Spec."]]);
    expect(notes({ route: "mockup" })).toEqual([["good", "Recommended: on to Mockup."]]);
    expect(notes({ route: "mockup", turnRunning: true })).toEqual([]);
    expect(notes({})).toEqual([]);
  });

  it("puts Skip to Spec first, as the primary button, for route spec", () => {
    expect(goods({ route: "spec" })).toEqual([
      ["skip-mockup", "Good · skip to Spec", true],
      ["good", "Good · on to Mockup", false],
    ]);
  });

  it("keeps Mockup first and primary, and Skip to Spec second, for route mockup", () => {
    expect(goods({ route: "mockup" })).toEqual([
      ["good", "Good · on to Mockup", true],
      ["skip-mockup", "Good · skip to Spec", false],
    ]);
  });

  it("keeps today's order, labels and primary button with no route", () => {
    const today = [["good", "Good · on to Mockup", true], ["skip-mockup", "Good · skip to Spec", false]];
    expect(goods({})).toEqual(today);
    expect(goods({ route: null })).toEqual(today);
  });

  it("leaves the rest of Refine's actions after the Goods, and Retry and Stop as they are", () => {
    const ids = actions({ lane: "refine", route: "spec", turnRunning: true, lastChat: error(["retry"]) }).map((a) => a.id);
    expect(ids).toEqual(["skip-mockup", "good", "retry", "stop", "pause"]);
  });

  it("reads the route only in Refine", () => {
    expect(actions({ lane: "mockup", mockup: named, route: "spec" }).map((a) => a.label)).toEqual([
      "Good · keep in docs/mockups", "Good · don't keep", "Back to Refine", "Pause",
    ]);
  });

  it("doesn't change the confirm lines", () => {
    const waiting = { status: "waiting" as const, waitingFor: "per printer or all printers" };
    const asks = "The product owner is waiting for your reply: per printer or all printers";
    const confirms = actions({ lane: "refine", route: "spec", turnStatus: waiting }).map((a) => [a.id, a.confirm]);
    expect(confirms).toEqual([["skip-mockup", asks], ["good", asks], ["pause", undefined]]);
  });

  it("offers only Stop on a waiting card, route or not", () => {
    expect(actions({ lane: "refine", route: "spec", waiting: true, turnRunning: true }).map((a) => a.id)).toEqual(["stop", "pause"]);
  });
});

// docs/specs/2026-12-04-pause-a-card.md, The page: Lane actions
describe("Pause and Resume", () => {
  const lanes = ["refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship"] as const;

  it("ends every lane from Refine to Ship with Pause then Resume, and leaves Ideas and Done without them", () => {
    for (const lane of lanes) expect(LANE_ACTIONS[lane].slice(-2)).toEqual(["pause", "resume"]);
    expect(LANE_ACTIONS.ideas).not.toContain("pause");
    expect(LANE_ACTIONS.done).not.toContain("pause");
    expect(LANE_ACTION_LABEL.pause).toBe("Pause");
    expect(LANE_ACTION_LABEL.resume).toBe("Resume");
  });

  it("offers Pause quiet and enabled on a card that isn't paused, and no Resume", () => {
    for (const lane of lanes) {
      expect(one("pause", { lane, shipPlan: plan })).toEqual({ id: "pause", label: "Pause", primary: false, enabled: true, reason: null });
      expect(one("resume", { lane, shipPlan: plan })).toBeUndefined();
    }
  });

  it("offers only Resume, primary and enabled, on a paused card", () => {
    const stuck = { lastChat: error(["retry", "back-to-spec", "move-on", "back-to-build"]), turnRunning: true, pending: true };
    for (const lane of lanes) {
      expect(actions({ lane, paused: true, shipPlan: plan, queuePlace: 1, ...stuck })).toEqual([
        { id: "resume", label: "Resume", primary: true, enabled: true, reason: null },
      ]);
    }
    // A paused card that also waits for Claude's API still offers only Resume.
    expect(actions({ lane: "build", paused: true, waiting: true }).map((a) => a.id)).toEqual(["resume"]);
  });

  it("offers Stop and Pause on a card that waits for Claude's API", () => {
    expect(actions({ lane: "build", waiting: true }).map((a) => a.id)).toEqual(["stop", "pause"]);
    expect(actions({ lane: "tryit", waiting: true }).map((a) => a.id)).toEqual(["pause"]);
  });

  it("greys Pause while the card lands on main, with the server's words", () => {
    expect(why("pause", { lane: "ship", landing: true, shipPlan: plan })).toBe("It can't pause while it lands on main.");
    expect(one("pause", { lane: "ship", landing: true })?.primary).toBe(false);
  });

  it("asks first on a queued card, and not otherwise", () => {
    expect(one("pause", { lane: "ship", shipPlan: plan, queuePlace: 2 })?.confirm).toBe(
      "Pause takes the card out of the Land on main queue. After Resume, press Land on main again.",
    );
    expect(one("pause", { lane: "ship", shipPlan: plan })).not.toHaveProperty("confirm");
    // The talk lane's waiting status never makes Pause ask.
    const waiting = { status: "waiting" as const, waitingFor: "per printer" };
    expect(one("pause", { lane: "refine", turnStatus: waiting })).not.toHaveProperty("confirm");
  });
});

describe("Park on the lane's lines", () => {
  it("lists Park only in Plan, for a plan's wait: elsewhere it's the card's ☰", () => {
    // docs/specs/2026-12-03-park-moves-into-the-card-s-menu.md and 2026-12-03-planner-says-when-a-card-has-to-wait.md
    for (const [lane, ids] of Object.entries(LANE_ACTIONS)) {
      if (lane !== "plan") expect([...ids] as string[], lane).not.toContain("park");
    }
    expect(LANE_ACTIONS.plan[0]).toBe("park");
    // Plan lists it, but offers it only on a line that carries it.
    expect(actions({ lane: "plan", lastChat: error(["retry", "back-to-spec"]) }).map((a) => a.id)).not.toContain("park");
  });
});

// docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The actions. Park is otherwise a card control in the
// card's ☰ (docs/specs/2026-12-03-park-moves-into-the-card-s-menu.md): only the wait line carries it.
describe("a plan that has to wait", () => {
  const building = { id: "c2", title: "Editor: lanes and steps", lane: "build" as const, project: null };
  function waitLine(card: WaitLink | null): ChatItem {
    return {
      kind: "error", id: "w1", at: "2026-12-03T10:00:00Z", message: "The plan has to wait.",
      actions: ["park", "retry", "back-to-spec"], wait: { missing: "The lanes editor.", card },
    };
  }

  it("puts Park first and makes it the main button, then Retry and Back to Spec", () => {
    const list = actions({ lane: "plan", lastChat: waitLine(building) });
    expect(list.map((a) => [a.id, a.label, a.primary])).toEqual([
      ["park", "Park", true], ["retry", "Retry", false], ["back-to-spec", "Back to Spec", false], ["pause", "Pause", false],
    ]);
  });

  it("puts Park first on a wait with no card too", () => {
    expect(actions({ lane: "plan", lastChat: waitLine(null) }).map((a) => a.id)).toEqual(["park", "retry", "back-to-spec", "pause"]);
  });

  it("makes Retry the main button once the named card is on main: every planner turn brings in the latest main", () => {
    // docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md
    const primary = (card: WaitLink | null) =>
      actions({ lane: "plan", lastChat: waitLine(card) }).filter((a) => a.primary).map((a) => a.id);
    expect(primary({ ...building, lane: "done" })).toEqual(["retry"]);
    // Landed with a step still owed counts as on main too.
    expect(primary({ ...building, lane: "ship", landed: true })).toEqual(["retry"]);
    // A card deleted since, or no card, leaves Park the main button.
    expect(primary(null)).toEqual(["park"]);
    expect(primary({ id: "c2", title: null, lane: null, project: null })).toEqual(["park"]);
    // Retry on any other Plan line stays a plain button.
    expect(one("retry", { lane: "plan", lastChat: error(["retry", "back-to-spec"]) })?.primary).toBe(false);
  });

  it("offers Park only on the line that carries it: never on a blocked plan, with no line, or outside Plan", () => {
    expect(actions({ lane: "plan", lastChat: error(["retry", "back-to-spec"]) }).map((a) => a.id)).toEqual(["retry", "back-to-spec", "pause"]);
    expect(actions({ lane: "plan" }).map((a) => a.id)).toEqual(["pause"]);
    expect(one("park", { lane: "build", lastChat: waitLine(building) })).toBeUndefined();
  });

  it("greys Park on the line while a turn runs, and drops it while the card waits for Claude's API or is paused", () => {
    expect(why("park", { lane: "plan", lastChat: waitLine(building), turnRunning: true })).toBe("Wait for the running turn to finish");
    expect(actions({ lane: "plan", lastChat: waitLine(building), waiting: true }).map((a) => a.id)).toEqual(["stop", "pause"]);
    expect(actions({ lane: "plan", lastChat: waitLine(building), paused: true }).map((a) => a.id)).toEqual(["resume"]);
  });

  it("asks that the idea waits for the named card", () => {
    expect(one("park", { lane: "plan", branch: "hive/beer", lastChat: waitLine(building) })?.confirm).toBe(
      "Park this card? It goes back to Ideas and waits for “Editor: lanes and steps”. Its work is kept on hive/beer. Start begins again from the latest main.",
    );
  });

  it("says the idea is ready to Start when the named card is in Done", () => {
    expect(one("park", { lane: "plan", branch: "hive/beer", lastChat: waitLine({ ...building, lane: "done" }) })?.confirm).toBe(
      "Park this card? It goes back to Ideas, ready to Start, since “Editor: lanes and steps” is on main. Its work is kept on hive/beer. Start begins again from the latest main.",
    );
  });

  it("asks today's line with no card, or while a turn runs", () => {
    const today = "Park this card? It goes back to Ideas, and its work is kept on hive/beer. Start begins again from the latest main.";
    expect(one("park", { lane: "plan", branch: "hive/beer", lastChat: waitLine(null) })?.confirm).toBe(today);
    expect(one("park", { lane: "plan", branch: "hive/beer", lastChat: waitLine({ id: "c2", title: null, lane: null, project: null }) })?.confirm).toBe(today);
    expect(one("park", { lane: "plan", branch: "hive/beer", lastChat: waitLine(building), turnRunning: true })?.confirm).toBe(today);
  });
});

// docs/specs/2026-12-03-test-data-for-try-it.md, While it runs
describe("Try it while the seeder runs", () => {
  it("offers Stop in Try it only while the seeder runs, and greys Send back and Accept with its line", () => {
    const line = "The seeder is preparing the test data. Wait for it, or Stop it to try the app as it is.";
    const tryit = { lane: "tryit" as const, hasFeedback: true };
    expect(actions({ ...tryit, turnRunning: true }).map((a) => a.id)).toEqual(["send-back", "accept-land", "accept", "pause"]);
    expect(actions({ ...tryit, seeding: true, turnRunning: true }).map((a) => a.id)).toEqual([
      "send-back", "accept-land", "accept", "stop", "pause",
    ]);
    expect(why("send-back", { ...tryit, seeding: true, turnRunning: true })).toBe(line);
    expect(why("accept-land", { ...tryit, seeding: true, turnRunning: true })).toBe(line);
    expect(why("accept", { ...tryit, seeding: true, turnRunning: true })).toBe(line);
    expect(why("accept", { ...tryit, seeding: true, sendBack: true })).toBe(line);
    expect(why("stop", { ...tryit, seeding: true })).toBe("enabled");
    expect(actions({ ...tryit, seeding: true, waiting: true }).map((a) => a.id)).toEqual(["pause"]);
  });
});

// docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Pause before the planner: the switch replaced Sign off &
// pause, so Spec offers Sign off alone, and a card a sign-off paused still offers Back to Spec beside Resume.
describe("Pause before the planner, and a card a sign-off paused", () => {
  it("offers no Sign off & pause in Spec: Sign off is the main button, with no second sign-off", () => {
    expect(LANE_ACTIONS.spec as readonly string[]).not.toContain("signoff-pause");
    expect(Object.keys(LANE_ACTION_LABEL)).not.toContain("signoff-pause");
    const list = actions({ lane: "spec", spec: { review: "fresh", hasText: true } });
    expect(list.map((a) => [a.id, a.primary])).toEqual([
      ["review", false], ["review-signoff", false], ["signoff", true], ["back-to-refine", false], ["pause", false],
    ]);
  });

  it("asks first with the spec writer's waiting line before Sign off", () => {
    const turnStatus = { status: "waiting" as const, waitingFor: "per printer or all printers" };
    const input = { lane: "spec" as const, spec: { review: "fresh" as ReviewState, hasText: true }, turnStatus };
    expect(one("signoff", input)?.confirm).toBe("The spec writer is waiting for your reply: per printer or all printers");
    expect(one("signoff", { ...input, turnStatus: { status: "ready", waitingFor: null } })).not.toHaveProperty("confirm");
  });

  it("offers a card paused at sign-off Back to Spec, enabled, beside Resume, in Plan and in Build", () => {
    for (const lane of ["plan", "build"] as const) {
      expect(actions({ lane, paused: true, pausedAtSignoff: true })).toEqual([
        { id: "back-to-spec", label: "Back to Spec", primary: false, enabled: true, reason: null },
        { id: "resume", label: "Resume", primary: true, enabled: true, reason: null },
      ]);
    }
  });

  it("offers a card paused any other way only Resume, whatever its error line carries", () => {
    const line = error(["retry", "back-to-spec"]);
    expect(actions({ lane: "plan", paused: true, lastChat: line }).map((a) => a.id)).toEqual(["resume"]);
    expect(actions({ lane: "build", paused: true, pausedAtSignoff: false, lastChat: line }).map((a) => a.id)).toEqual(["resume"]);
  });

  it("keeps Back to Spec on an unpaused card to the error line that carries it", () => {
    expect(one("back-to-spec", { lane: "plan", pausedAtSignoff: true })).toBeUndefined();
    expect(why("back-to-spec", { lane: "plan", lastChat: error(["back-to-spec"]), turnRunning: true })).toBe(
      "Wait for the running turn to finish",
    );
  });
});

// docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md: Run the step and Mark it done.
describe("steps outside the repo", () => {
  const owed = (over: Partial<NonNullable<LaneActionInput["step"]>> = {}) =>
    ({ name: "Publish the draft", when: "yes" as const, state: null, landed: false, ...over });

  it("greys Run the step with the after-the-landing reason when only an after step is left before the landing", () => {
    const input = { lane: "tryit" as const, hasFeedback: true, step: owed({ when: "after" }) };
    expect(why("run-step", input)).toBe(runsAfterLandingReason("Publish the draft"));
    expect(why("mark-done", input)).toBe("enabled");
    expect(why("run-step", { ...input, step: owed({ when: "after", landed: true }) })).toBe("enabled");
    expect(why("run-step", { ...input, step: owed() })).toBe("enabled");
  });

  it("offers neither action when no step is owed", () => {
    expect(one("run-step", { lane: "tryit", hasFeedback: true })).toBeUndefined();
    expect(one("mark-done", { lane: "tryit", hasFeedback: true, step: null })).toBeUndefined();
  });

  it("shows Stop in Try it while a step or its read-back runs, and greys the step actions", () => {
    const tryit = { lane: "tryit" as const, hasFeedback: true };
    expect(one("stop", { ...tryit, step: owed() })).toBeUndefined();
    for (const state of ["running", "reading"] as const) {
      const input = { ...tryit, turnRunning: true, step: owed({ state }) };
      expect(why("stop", input)).toBe("enabled");
      expect(why("run-step", input)).toBe("Wait for “Publish the draft” to finish.");
    }
  });

  // Check round 1's small bug: the card mustn't land or leave Ship while its step runs.
  it("greys Land on main, Discard them and land and Back to Try it in Ship while a step or its read-back runs", () => {
    const ship = { lane: "ship" as const, shipPlan: { ...plan, uncommitted: [" M a.txt"] } };
    for (const state of ["running", "reading"] as const) {
      const input = { ...ship, turnRunning: true, step: owed({ state }) };
      expect(why("land", input)).toBe("Wait for “Publish the draft” to finish.");
      expect(why("discard-and-land", input)).toBe("Wait for “Publish the draft” to finish.");
      expect(why("back-to-tryit", input)).toBe("Wait for “Publish the draft” to finish.");
    }
    expect(why("back-to-tryit", { ...ship, step: owed() })).toBe("enabled");
    expect(why("discard-and-land", { ...ship, step: owed() })).toBe("enabled");
  });

  it("offers a landed Ship card only Run the step, Mark it done and Pause, and an error line's Retry", () => {
    const ship = { lane: "ship" as const, step: owed({ landed: true }) };
    expect(actions(ship).map((a) => a.id)).toEqual(["run-step", "mark-done", "pause"]);
    expect(actions({ ...ship, lastChat: error(["retry"]) }).map((a) => a.id)).toEqual(["run-step", "mark-done", "retry", "pause"]);
  });

  it("offers a landed Ship card with nothing owed, held by a line it couldn't record, only Retry and Pause", () => {
    const held = { lane: "ship" as const, landed: true, step: null, lastChat: error(["retry"]) };
    expect(actions(held).map((a) => a.id)).toEqual(["retry", "pause"]);
    expect(actions(held).some((a) => a.id === "land")).toBe(false);
  });

  it("makes Run the step the main action in Try it and after the landing, and carries Mark it done's question", () => {
    expect(one("run-step", { lane: "tryit", hasFeedback: true, step: owed() })?.primary).toBe(true);
    expect(one("run-step", { lane: "ship", step: owed({ landed: true }) })?.primary).toBe(true);
    expect(one("mark-done", { lane: "tryit", hasFeedback: true, step: owed() })?.confirm).toBe(markDoneQuestion("Publish the draft"));
    expect(markDoneQuestion("Publish the draft")).toBe("Mark “Publish the draft” done? No read-back runs, and History says you marked it.");
    expect(one("run-step", { lane: "tryit", hasFeedback: true, step: owed() })?.confirm ?? null).toBeNull();
  });
});

// docs/specs/2026-12-16-way-out-for-stopped-cards.md, The stopped state
describe("stoppedBy", () => {
  it("is true for an error line, and false for a plan's wait line, a message and no line", () => {
    expect(stoppedBy(error(["retry"]))).toBe(true);
    const wait: ChatItem = {
      kind: "error", id: "w1", at: "2026-12-16T10:00:00Z", message: "The plan has to wait.", actions: ["park", "retry", "back-to-spec"],
      wait: { missing: "The lanes editor.", card: null },
    };
    expect(stoppedBy(wait)).toBe(false);
    expect(stoppedBy({ kind: "message", id: "m1", at: "2026-12-16T10:00:00Z", from: "hive", text: "Retrying." })).toBe(false);
    expect(stoppedBy(null)).toBe(false);
    expect(stoppedBy(undefined)).toBe(false);
  });
});

// docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, The way-on line
describe("wayOnLine", () => {
  const note = (text: string, aside?: true): ChatItem => ({
    kind: "message", id: text, at: "2026-12-18T10:00:00Z", from: "hive", text, ...(aside ? { aside } : {}),
  });
  const setUp = note("The worktree is set up.", true);

  it("is null for an empty chat and for a chat of asides only", () => {
    expect(wayOnLine([])).toBeNull();
    expect(wayOnLine([setUp, note("The worktree's setup runs again.", true)])).toBeNull();
  });

  it("returns the error line behind one or more asides", () => {
    const failed = error(["retry", "back-to-spec"]);
    expect(wayOnLine([failed, setUp])).toBe(failed);
    expect(wayOnLine([note("Building."), failed, setUp, note("The worktree's setup runs again.", true)])).toBe(failed);
    expect(stoppedBy(wayOnLine([failed, setUp]))).toBe(true);
  });

  it("returns a plain hive note that follows an error, so the note still ends the stop", () => {
    const edited = note("Your feedback is back in the box.");
    expect(wayOnLine([error(["retry"]), edited])).toBe(edited);
    expect(wayOnLine([error(["retry"]), edited, setUp])).toBe(edited);
    expect(stoppedBy(wayOnLine([error(["retry"]), edited, setUp]))).toBe(false);
  });
});

// docs/specs/2026-12-16-way-out-for-stopped-cards.md, Lane actions
describe("the ways out of a severe verdict", () => {
  const severe = (ways: ErrorAction[], recommended?: ErrorAction): ChatItem => ({
    kind: "error", id: "s1", at: "2026-12-16T10:00:00Z", message: "The spec keeper found a severe issue.", actions: ways,
    ...(recommended ? { recommended } : {}),
  });
  const checkWays: ErrorAction[] = ["back-to-spec", "back-to-refine", "narrow", "drop", "move-on"];

  it("labels the three new actions", () => {
    expect(LANE_ACTION_LABEL["back-to-refine"]).toBe("Back to Refine");
    expect(LANE_ACTION_LABEL.narrow).toBe("Narrow the scope");
    expect(LANE_ACTION_LABEL.drop).toBe("Drop");
  });

  it("lists them in Build and Check after Back to Spec", () => {
    expect(LANE_ACTIONS.build).toEqual(["retry", "back-to-spec", "back-to-refine", "narrow", "drop", "stop", "pause", "resume"]);
    expect(LANE_ACTIONS.check).toEqual([
      "retry", "back-to-build", "move-on", "back-to-spec", "back-to-refine", "narrow", "drop", "stop", "pause", "resume",
    ]);
  });

  it("puts the recommended way first and makes it the only main button, with (Recommended)", () => {
    const list = actions({ lane: "check", lastChat: severe(checkWays, "back-to-refine") });
    expect(list.map((a) => [a.id, a.label, a.primary])).toEqual([
      ["back-to-refine", "Back to Refine (Recommended)", true],
      ["move-on", "Move on", false],
      ["back-to-spec", "Back to Spec", false],
      ["narrow", "Narrow the scope", false],
      ["drop", "Drop", false],
      ["pause", "Pause", false],
    ]);
  });

  it("keeps the lane's order and draws nothing primary with no recommendation", () => {
    const list = actions({ lane: "build", lastChat: severe(["back-to-spec", "back-to-refine", "narrow", "drop"]) });
    expect(list.map((a) => [a.id, a.primary])).toEqual([
      ["back-to-spec", false], ["back-to-refine", false], ["narrow", false], ["drop", false], ["pause", false],
    ]);
  });

  it("ignores a recommendation the line doesn't list", () => {
    const list = actions({ lane: "build", lastChat: severe(["back-to-spec", "narrow"], "drop") });
    expect(list.map((a) => [a.id, a.label, a.primary])).toEqual([
      ["back-to-spec", "Back to Spec", false], ["narrow", "Narrow the scope", false], ["pause", "Pause", false],
    ]);
  });

  it("offers the three only on the newest line that lists them, greyed while a turn runs", () => {
    for (const id of ["back-to-refine", "narrow", "drop"] as const) {
      expect(one(id, { lane: "check", lastChat: error(["retry", "back-to-spec"]) }), id).toBeUndefined();
      expect(one(id, { lane: "check" }), id).toBeUndefined();
      expect(why(id, { lane: "check", lastChat: severe(checkWays), turnRunning: true })).toBe("Wait for the running turn to finish");
      expect(one(id, { lane: "plan", lastChat: severe([id]) }), id).toBeUndefined();
    }
  });

  it("asks Drop's question, naming the card, its branch and the ideas it takes", () => {
    const deletedWith = {
      goes: [{ id: "i1", title: "Export", through: null }],
      stays: [{ id: "i2", title: "Import", through: null }],
    };
    expect(one("drop", { lane: "build", title: "CSV", branch: "hive/csv", deletedWith, lastChat: severe(["drop"]) })?.confirm).toBe(
      "Drop “CSV”? It moves to Done as Dropped. Its worktree is removed, and its branch hive/csv is kept 30 days, then deleted. " +
        "These ideas wait for it and are deleted with it: “Export”. Their kept branches stay 30 days too, then go. " +
        "These ideas of other projects stay, and stop waiting for it: “Import”.",
    );
    expect(one("back-to-refine", { lane: "build", lastChat: severe(["back-to-refine"]) })?.confirm).toBeUndefined();
    expect(one("narrow", { lane: "build", lastChat: severe(["narrow"]) })?.confirm).toBeUndefined();
  });
});

describe("setupUnfinished", () => {
  const setup = (status: "running" | "done" | "failed") => ({
    status, reason: null, copied: [], leftOut: [], installed: "", start: [], test: "", shared: [], notes: "",
  });

  it("is true with no setup, a running one or a failed one, and false for a done one", () => {
    expect(setupUnfinished(null)).toBe(true);
    expect(setupUnfinished(undefined)).toBe(true);
    expect(setupUnfinished(setup("running"))).toBe(true);
    expect(setupUnfinished(setup("failed"))).toBe(true);
    expect(setupUnfinished(setup("done"))).toBe(false);
  });
});

describe("landQuestion", () => {
  it("asks nothing with neither, one question alone, and both with the owed step's first", () => {
    expect(landQuestion(null, false)).toBeNull();
    expect(landQuestion("Publish the draft", false)).toBe(landOwedQuestion("Publish the draft"));
    expect(landQuestion(null, true)).toBe("Land with no tests? The setup didn't finish.");
    expect(landQuestion(null, true)).toBe(LAND_UNTESTED_QUESTION);
    expect(landQuestion("Publish the draft", true)).toBe(
      `${landOwedQuestion("Publish the draft")} ${LAND_UNTESTED_QUESTION}`,
    );
  });
});
