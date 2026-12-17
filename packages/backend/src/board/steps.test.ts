// A `build` step that fails in a second Check round asks you, not the developer
// (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The fail count).
import { describe, expect, it } from "vitest";
import type { CardResult, ResultStep, StepRun } from "@hive/shared";
import { buildStepLine, failingBuildSteps, stepBugs } from "./steps";

const step = (name: string, when: ResultStep["when"]): ResultStep => ({ key: name, name, when, readBack: `Find ${name}.` });
const run = (over: Partial<StepRun>): StepRun => ({
  state: null, prepared: null, ran: null, link: null, found: [], readBy: null, reason: null, at: "2026-12-17T10:00:00Z",
  base: null, ...over,
});

const exported = step("Export the data", "build");
const posted = step("Post the note", "build");
const unread = step("Upload the file", "build");
const notRun = step("Tag the release", "build");
const early = step("Send the mail", "yes");
const result: CardResult = { what: "A report", goesTo: "The app", steps: [exported, posted, unread, notRun, early] };
const runs: Record<string, StepRun> = {
  [exported.key]: run({ state: "failed", ran: "I exported it.", found: ["No export in the folder.", "Only an old one."] }),
  [posted.key]: run({ state: "done", readBy: "reviewer" }),
  [unread.key]: run({ state: "ran", ran: "I uploaded it." }),
  [early.key]: run({ state: "ran", ran: "I sent it." }),
};
const failed = [
  { step: exported, found: ["No export in the folder.", "Only an old one."] },
  { step: unread, found: ["the reviewer didn't read it back."] },
];

describe("failingBuildSteps", () => {
  it("lists failed, unread and not run build steps, each with what the reviewer found", () => {
    expect(failingBuildSteps(result, runs, failed)).toEqual([
      { step: exported, found: "No export in the folder.; Only an old one." },
      { step: unread, found: "the reviewer didn't read it back." },
      { step: notRun, found: "It didn't run in Build." },
    ]);
  });

  it("leaves out a done step and a step that waits for your yes", () => {
    const keys = failingBuildSteps(result, runs, failed).map((f) => f.step.key);
    expect(keys).not.toContain(posted.key);
    expect(keys).not.toContain(early.key);
  });

  it("says the reviewer didn't find it for a failed read-back with no lines", () => {
    expect(failingBuildSteps(result, runs, [{ step: exported, found: [] }])[0]).toEqual({
      step: exported, found: "the reviewer didn't find it.",
    });
  });
});

describe("stepBugs", () => {
  it("leaves out a step that asks you, and keeps a step that ran early", () => {
    const all = stepBugs(result, runs, failed, [early]);
    expect(all.map((b) => b.where)).toEqual([
      "Step: Export the data", "Step: Upload the file", "Step: Tag the release", "Step: Send the mail",
    ]);
    const asked = stepBugs(result, runs, failed, [early], new Set([exported.key, notRun.key, early.key]));
    expect(asked.map((b) => b.where)).toEqual(["Step: Upload the file", "Step: Send the mail"]);
  });
});

describe("buildStepLine", () => {
  it("tells the developer not to run a step you marked done", () => {
    expect(buildStepLine(exported, run({ state: "done", readBy: "you" }))).toBe("You marked it done. Don't run it.");
  });

  it("keeps the other lines as they were", () => {
    expect(buildStepLine(exported, run({ state: "done", readBy: "reviewer", link: "https://x.test/1" })))
      .toBe("Done at https://x.test/1. Run it again only if this visit changes its output, and report it.");
    expect(buildStepLine(exported, run({ state: "failed", readBy: "you" }))).toBe("Run it, and report what you did and its link.");
    expect(buildStepLine(early, run({ state: "done", readBy: "you" })))
      .toBe("Prepare it on the branch, report where, and don't run it.");
  });
});
