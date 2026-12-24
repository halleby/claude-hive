import { describe, expect, it } from "vitest";
import { joinImages } from "@hive/shared";
import {
  CHECK_ROUNDS, KEEPER_FIX_ROUNDS, afterBlocking, canMove, fateOf, laneAfter, laneAfterBuild, laneAfterCheck, laneAfterJudging, laneAfterAnswers,
  laneAfterSendBack,
  laneAfterEmptyPlan, laneAfterPlan,
} from "./board/moves";
import { loadRole, parseRole } from "./sessions/roles";
import { WORDS_LEAD } from "./sessions/hiveTools";
import { describeTool, InputQueue } from "./sessions/sdkRunner";
import { parseIdeaDraftReport } from "./spec/reports";

describe("the spec keeper's routing (docs/specs/2026-11-28-spec-keeper.md)", () => {
  const j = (verdict: "spec-wrong" | "code-wrong" | "no-change", level: "minor" | "changes-signoff" | "severe" = "minor", repeats: string | null = null) =>
    ({ verdict, level, repeats });

  it("settles minor issues, asks changes-signoff and every repeat, and stops on severe", () => {
    expect(fateOf(j("spec-wrong"), "batch", 0)).toBe("spec-fixed");
    expect(fateOf(j("no-change"), "batch", 0)).toBe("no-change");
    expect(fateOf(j("code-wrong"), "batch", 0)).toBe("fix");
    expect(fateOf(j("spec-wrong", "changes-signoff"), "batch", 0)).toBe("waits");
    expect(fateOf(j("spec-wrong", "minor", "earlier"), "batch", 0)).toBe("waits");
    expect(fateOf(j("code-wrong", "minor", "earlier"), "batch", 0)).toBe("waits");
    expect(fateOf(j("code-wrong", "severe", "earlier"), "batch", 0)).toBe("severe");
  });

  it("asks a code fix judged as built, or past the fix rounds", () => {
    expect(fateOf(j("code-wrong"), "as-built", 0)).toBe("waits");
    expect(fateOf(j("code-wrong"), "batch", KEEPER_FIX_ROUNDS - 1)).toBe("fix");
    expect(fateOf(j("code-wrong"), "batch", KEEPER_FIX_ROUNDS)).toBe("waits");
  });

  it("Check → Check on severe, asks in Check when an issue waits, Build on a code fix, else Try it, or Ship for a card Ship sent back", () => {
    expect(laneAfterJudging(["fix", "severe"], false)).toBe("check");
    expect(laneAfterJudging(["waits", "severe"], false)).toBe("check");
    expect(laneAfterJudging(["fix", "waits"], false)).toBe("ask");
    expect(laneAfterJudging(["waits"], true)).toBe("ask");
    expect(laneAfterJudging(["fix", "spec-fixed"], false)).toBe("build");
    expect(laneAfterJudging(["spec-fixed", "no-change"], false)).toBe("tryit");
    expect(laneAfterJudging(["spec-fixed"], true)).toBe("ship");
  });

  it("your answers: Build when one asks for a code change or the batch had fixes, else Try it, or Ship for a card Ship sent back", () => {
    expect(laneAfterAnswers(true, false, false)).toBe("build");
    expect(laneAfterAnswers(false, true, true)).toBe("build");
    expect(laneAfterAnswers(true, true, true)).toBe("build");
    expect(laneAfterAnswers(false, false, false)).toBe("tryit");
    expect(laneAfterAnswers(false, false, true)).toBe("ship");
  });

  it("a blocked build: severe stops, no-change falls back, changes-signoff or a repeat asks, else the developer carries on", () => {
    expect(afterBlocking(j("no-change", "severe"))).toBe("stop");
    expect(afterBlocking(j("no-change", "changes-signoff"))).toBe("fall-back");
    expect(afterBlocking(j("code-wrong", "changes-signoff"))).toBe("ask");
    expect(afterBlocking(j("code-wrong", "minor", "earlier"))).toBe("ask");
    expect(afterBlocking(j("spec-wrong"))).toBe("spec-fixed");
    expect(afterBlocking(j("code-wrong"))).toBe("carry-on");
  });

  it("Check → Ship for a card Ship sent back", () => {
    expect(laneAfterCheck("done", 0, 1, true)).toBe("ship");
  });

  it("Check stays in Check while open spec issues wait for the keeper, but only on a round without bugs", () => {
    expect(laneAfterCheck("done", 0, 1, false, 2)).toBe("check");
    expect(laneAfterCheck("done", 0, 1, true, 1)).toBe("check");
    expect(laneAfterCheck("done", 1, 1, false, 2)).toBe("build");
  });
});

describe("card moves (docs/architecture/card-moves.md)", () => {
  it("Refine → Mockup on Good, and Mockup → Spec on Good", () => {
    expect(laneAfter("refine", "good")).toBe("mockup");
    expect(laneAfter("mockup", "good")).toBe("spec");
    expect(laneAfter("spec", "good")).toBeNull();
    expect(laneAfter("ideas", "good")).toBeNull();
  });

  it("Refine → Spec on Good · skip to Spec, and nowhere else", () => {
    expect(laneAfter("refine", "skip-mockup")).toBe("spec");
    expect(laneAfter("mockup", "skip-mockup")).toBeNull();
    expect(laneAfter("spec", "skip-mockup")).toBeNull();
  });

  it("Spec → Plan on Sign off", () => {
    expect(laneAfter("spec", "signoff")).toBe("plan");
    expect(laneAfter("refine", "signoff")).toBeNull();
  });

  it("Plan → Build when the planner's report is done, and stays in Plan when it's blocked or missing", () => {
    expect(laneAfterPlan("done")).toBe("build");
    expect(laneAfterPlan("blocked")).toBe("plan");
    expect(laneAfterPlan("missing")).toBe("plan");
  });

  it("Plan → Spec on Back to Spec", () => {
    expect(laneAfter("plan", "back-to-spec")).toBe("spec");
    expect(laneAfter("check", "back-to-spec")).toBe("spec");
    expect(laneAfter("refine", "back-to-spec")).toBeNull();
  });

  it("Build → Check when the developer's report is done, and stays in Build when it's blocked or missing", () => {
    expect(laneAfterBuild("done")).toBe("check");
    expect(laneAfterBuild("blocked")).toBe("build");
    expect(laneAfterBuild("missing")).toBe("build");
  });

  it("stays in Build when the report is done but the merge of main is unfinished", () => {
    expect(laneAfterBuild("done", true)).toBe("build");
  });

  it("Build → Spec on Back to Spec, until the spec keeper exists", () => {
    expect(laneAfter("build", "back-to-spec")).toBe("spec");
  });

  it("Check → Try it when the reviewer's report is done with no bugs", () => {
    expect(laneAfterCheck("done", 0, 1)).toBe("tryit");
    expect(laneAfterCheck("done", 0, 5)).toBe("tryit");
  });

  it("Check → Build when round 1 finds bugs", () => {
    expect(CHECK_ROUNDS).toBe(2);
    expect(laneAfterCheck("done", 3, 1)).toBe("build");
  });

  it("stays in Check when round 2 or later still finds bugs (the round limit)", () => {
    expect(laneAfterCheck("done", 1, 2)).toBe("check");
    expect(laneAfterCheck("done", 1, 3)).toBe("check");
  });

  it("stays in Check when the reviewer's report is blocked or missing", () => {
    expect(laneAfterCheck("blocked", 0, 1)).toBe("check");
    expect(laneAfterCheck("missing", 0, 1)).toBe("check");
  });

  it("Check → Build on Back to Build, and Check → Try it on Move on", () => {
    expect(laneAfter("check", "back-to-build")).toBe("build");
    expect(laneAfter("check", "move-on")).toBe("tryit");
    expect(laneAfter("build", "back-to-build")).toBeNull();
    expect(laneAfter("build", "move-on")).toBeNull();
  });

  it("Send back: Spec if any point changes the spec, otherwise Build (docs/specs/2026-11-28-try-it-send-back.md)", () => {
    expect(laneAfterSendBack([{ kind: "bug" }])).toBe("build");
    expect(laneAfterSendBack([{ kind: "bug" }, { kind: "bug" }])).toBe("build");
    expect(laneAfterSendBack([{ kind: "spec" }])).toBe("spec");
    expect(laneAfterSendBack([{ kind: "bug" }, { kind: "spec" }])).toBe("spec");
  });

  it("Try it → Build or Spec on a failed pick's Back to Build and Back to Spec", () => {
    expect(laneAfter("tryit", "back-to-build")).toBe("build");
    expect(laneAfter("tryit", "back-to-spec")).toBe("spec");
  });

  it("Try it → Build on Send back, Try it → Ship on Accept, and Ship → Try it until Ship is built", () => {
    expect(laneAfter("tryit", "feedback")).toBe("build");
    expect(laneAfter("tryit", "accept")).toBe("ship");
    expect(laneAfter("ship", "back-to-tryit")).toBe("tryit");
    expect(laneAfter("check", "feedback")).toBeNull();
    expect(laneAfter("build", "accept")).toBeNull();
    expect(laneAfter("tryit", "back-to-tryit")).toBeNull();
  });

  it("allows dragging only Ideas → Refine", () => {
    expect(canMove("ideas", "refine")).toBe(true);
    expect(canMove("ideas", "mockup")).toBe(false);
    expect(canMove("refine", "mockup")).toBe(false);
    expect(canMove("refine", "ideas")).toBe(false);
  });
});

describe("roles", () => {
  it("reads settings from the front matter and the instructions below it", () => {
    const role = parseRole("x", "---\nmodel: opus\nkind: conversation\n---\nDo the thing.\n");
    expect(role).toEqual({ name: "x", model: "opus", kind: "conversation", instructions: "Do the thing." });
    expect(() => parseRole("x", "no front matter")).toThrow();
  });

  it("loads the product owner, told to ask with AskUserQuestion and to keep the brief through write_brief", () => {
    const role = loadRole("product-owner");
    expect(role.model).toBe("opus");
    expect(role.instructions).toContain("AskUserQuestion");
    expect(role.instructions).toContain("write_brief");
  });
});

describe("the SDK runner's helpers", () => {
  it("queues messages in order and ends", async () => {
    const q = new InputQueue();
    q.push("one");
    const it = q[Symbol.asyncIterator]();
    expect((await it.next()).value?.message.content).toBe("one");
    const waiting = it.next();
    q.push("two");
    expect((await waiting).value?.message.content).toBe("two");
    q.end();
    expect((await it.next()).done).toBe(true);
  });

  it("puts the lead before a message that starts with /hive:list or /hive:read, so Claude Code reads no command", async () => {
    const q = new InputQueue();
    const texts = ["/hive:read abc123 what did it settle?", "  /Hive:List", "/hive:readme", "/context", "then /hive:read abc"];
    for (const text of texts) q.push(text);
    q.end();
    const sent: unknown[] = [];
    for await (const message of q) sent.push(message.message.content);
    expect(sent).toEqual([`${WORDS_LEAD}\n\n${texts[0]}`, `${WORDS_LEAD}\n\n${texts[1]}`, ...texts.slice(2)]);

    const image = "0b6d7c4e-1f2a-4b3c-8d9e-0a1b2c3d4e5f";
    const withImages = new InputQueue({ size: () => 3, read: () => ({ mediaType: "image/png", bytes: Buffer.from([1, 2, 3]) }) });
    withImages.push(joinImages("/hive:read abc123 like this?", [image]));
    const first = await withImages[Symbol.asyncIterator]().next();
    expect(first.value?.message.content).toEqual([
      { type: "text", text: `${WORDS_LEAD}\n\n/hive:read abc123 like this?` }, expect.objectContaining({ type: "image" }),
    ]);
  });

  it("describes tool calls as passing activity lines", () => {
    expect(describeTool("Read", { file_path: "/w/src/a.ts" }, "/w")).toBe("reading src/a.ts…");
    expect(describeTool("AskUserQuestion", {}, "/w")).toBeNull();
    expect(describeTool("mcp__hive__write_brief", {}, "/w")).toBe("updating the brief…");
    // The project chat's activity line (docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md).
    expect(describeTool("mcp__hive__add_idea", { title: "Bigger text", text: "…" }, "/w")).toBe("adding an idea…");
  });
});

describe("the idea draft's report (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md)", () => {
  it("gives the title and text of a done report, trimmed", () => {
    expect(parseIdeaDraftReport({ status: "done", reason: null, title: " Bigger font ", text: " Make it adjustable. " }))
      .toEqual({ title: "Bigger font", text: "Make it adjustable." });
  });

  it("gives the reason of a blocked report, or says it gave none", () => {
    expect(parseIdeaDraftReport({ status: "blocked", reason: "No idea yet.", title: "", text: "" }))
      .toEqual({ reason: "No idea yet." });
    expect(parseIdeaDraftReport({ status: "blocked", reason: null, title: "", text: "" }))
      .toEqual({ reason: "Claude couldn't draft an idea, and gave no reason." });
  });

  it("treats a done report with an empty title or text as empty", () => {
    expect(parseIdeaDraftReport({ status: "done", reason: null, title: "Font", text: "  " }))
      .toEqual({ reason: "The draft came back empty." });
    expect(parseIdeaDraftReport({ status: "done", reason: null, title: "", text: "Text." }))
      .toEqual({ reason: "The draft came back empty." });
  });

  it("says no draft came back when there's no report, or it has no known status", () => {
    expect(parseIdeaDraftReport(undefined)).toEqual({ reason: "No draft came back." });
    expect(parseIdeaDraftReport({ status: "maybe" })).toEqual({ reason: "No draft came back." });
  });
});

// docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, An amendment with nothing to build
describe("a done plan with no steps", () => {
  it("stays in Plan outside an amendment, goes to Try it for an amendment that builds nothing, else to Build", () => {
    const spec = { what: "A question", kind: "spec" as const, why: "" };
    const bug = { what: "It crashes", kind: "bug" as const, why: "" };
    const nothing = { points: [spec], heldFixes: 0, changed: [] };
    expect(laneAfterEmptyPlan(null)).toBe("plan");
    expect(laneAfterEmptyPlan(nothing)).toBe("tryit");
    expect(laneAfterEmptyPlan({ ...nothing, points: [spec, spec] })).toBe("tryit");
    expect(laneAfterEmptyPlan({ ...nothing, points: [spec, bug] })).toBe("build");
    expect(laneAfterEmptyPlan({ ...nothing, points: [] })).toBe("build");
    expect(laneAfterEmptyPlan({ ...nothing, heldFixes: 1 })).toBe("build");
    expect(laneAfterEmptyPlan({ ...nothing, changed: ["src/app.ts"] })).toBe("build");
    expect(laneAfterEmptyPlan({ ...nothing, changed: null })).toBe("build");
  });
});

// A plan that has to wait stays in Plan, as a blocked one does (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md).
describe("the planner's waiting report's move", () => {
  it("stays in Plan", () => {
    expect(laneAfterPlan("waiting")).toBe("plan");
    expect(laneAfterPlan("done")).toBe("build");
  });
});
