// The ways out of a severe verdict that keep the card going: Back to Refine and Narrow the scope
// (docs/specs/2026-12-16-way-out-for-stopped-cards.md), driven through a fake runner on a throwaway repo.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { joinImages, wayOnLine } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import type { Role } from "./sessions/types";
import {
  FakeProbe, FakeRunner, type FakeTurn, keeperReport, makeRepo, makeSpecFormat, TINY_PNG, waitFor, waitsOnYou, type TempRepo, withResult,
} from "./testing";

const brief = {
  title: "Printer font size", problem: "Labels are too small.", whoItsFor: "People with low vision",
  whatDoneLooksLike: ["Each printer has a size"], outOfScope: [], openPoints: [],
};
const plan = {
  status: "done", blockedReason: null,
  steps: [{ title: "Add the setting", detail: "A size per printer.", chunk: "core", check: "unit test" }],
  chunks: [{ name: "core", owns: ["src/fonts.ts"], model: "opus" }],
  tests: ["clamps to 8–48"],
};
const storage = { where: "Design, Storage", problem: "The spec names a settings table that doesn't exist.", guess: "prefs.json" };
const built = { status: "done", blockedReason: null, summary: "Added a font size.", departures: [], issues: [storage], decisions: [] };
const passing = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const noFindings = { status: "done", blockedReason: null, summary: "", findings: [] };

describe("the ways out of a severe verdict", { timeout: 60_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    hive = new Hive({
      db, hub: new EventHub(), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-16",
    });
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;

  /**
   * A card whose developer runs, with the product owner's and the spec writer's first turns behind it, and with
   * `mockup` the designer's too: Good on to Mockup, then Good · don't keep.
   */
  async function inBuild({ mockup = false }: { mockup?: boolean } = {}) {
    await hive.addProject(repo.root);
    const card = hive.createCard(hive.board().projects[0]!.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    let designer: FakeTurn | null = null;
    if (mockup) {
      await hive.good(card.id);
      designer = runner.last;
      designer.handlers.onSessionCreated();
      await designer.end();
      await hive.good(card.id, { keep: false });
    } else {
      await hive.good(card.id, { skipMockup: true });
    }
    const writer = runner.last;
    const detail = hive.card(card.id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: noFindings });
    await hive.signoff(card.id);
    const planner = runner.last;
    planner.handlers.onSessionCreated();
    await planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    return { id: card.id, po, designer, writer, developer, detail };
  }

  /** A card the spec keeper stopped in Check on a severe issue, recommending `wayOut`. */
  async function stoppedInCheck(wayOut = "refine", opts: { mockup?: boolean } = {}) {
    const s = await inBuild(opts);
    await s.developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer").length === 1);
    const keepers = turnsOf("spec-writer").length;
    await lastOf("reviewer").end({ kind: "ok", report: passing });
    await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
    const keeper = lastOf("spec-writer");
    await keeper.end({
      kind: "ok",
      report: keeperReport(keeper.request.message, () => ({ verdict: "code-wrong", level: "severe", reason: "Prefs are per user.", wayOut })),
    });
    await waitFor(() => hive.card(s.id).state === "stopped");
    return s;
  }

  /**
   * A card the spec keeper stopped in Build on a severe block, recommending `wayOut`: the developer ends blocked, and
   * the keeper judges the block at once.
   */
  async function stoppedInBuild(wayOut = "spec") {
    const s = await inBuild();
    const keepers = turnsOf("spec-writer").length;
    await s.developer.end({ kind: "ok", report: { ...built, status: "blocked", blockedReason: "No settings table." } });
    await waitFor(() => turnsOf("spec-writer").length === keepers + 1);
    const keeper = lastOf("spec-writer");
    await keeper.end({
      kind: "ok",
      report: keeperReport(keeper.request.message, () => ({ level: "severe", reason: "Far bigger than assumed.", wayOut })),
    });
    await waitFor(() => hive.card(s.id).state === "stopped");
    return s;
  }

  // docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md
  describe("with the hive's aside after a severe line", () => {
    const tile = (id: string) => hive.board().cards.find((c) => c.id === id)!;
    const setUp = (text: unknown) => typeof text === "string" && text.startsWith("The worktree is set up.");

    /** A severe Build block, then setup's end lands its aside after the line. */
    async function severeWithAside() {
      const s = await stoppedInBuild();
      const severe = hive.card(s.id).chat.at(-1);
      expect(severe).toMatchObject({ kind: "error", recommended: "back-to-spec" });
      hive.setupAgain(s.id);
      await waitFor(() => {
        const last = hive.card(s.id).chat.at(-1);
        return last?.kind === "message" && setUp(last.text);
      });
      expect(hive.card(s.id).chat.at(-1)).toMatchObject({ kind: "message", from: "hive", aside: true });
      return { ...s, severe: severe as Extract<typeof severe, { kind: "error" }> };
    }

    it("still reads Stopped, and Home offers the severe line's ways out with Back to Spec recommended", async () => {
      const { id, severe } = await severeWithAside();
      expect(hive.card(id).state).toBe("stopped");
      expect(tile(id).state).toBe("stopped");
      const entry = hive.forYou().items.find((i) => i.card.id === id)!;
      expect(entry).toMatchObject({ kind: "stuck", text: severe.message });
      expect(entry.actions[0]).toMatchObject({ id: "back-to-spec", label: "Back to Spec (Recommended)", primary: true, enabled: true });
      // Home offers Back to Spec and Back to Refine, and leaves out Narrow the scope and Drop (docs/CONCEPT.md, Lane Actions).
      expect(entry.actions.map((a) => a.id)).toEqual(["back-to-spec", "back-to-refine", "pause"]);
      // The card page reads the same line from the card's chat, with all four ways out.
      expect(wayOnLine(hive.card(id).chat)).toEqual(severe);
      expect(severe.actions).toEqual(["back-to-spec", "back-to-refine", "narrow", "drop"]);
    });

    it("keeps the four ways out through Pause and Resume, with no cut-off line", async () => {
      const { id, severe } = await severeWithAside();
      const lines = hive.card(id).chat.length;
      await hive.pause(id);
      await hive.resume(id);
      const chat = hive.card(id).chat;
      expect(chat.some((i) => i.kind === "error" && i.message.startsWith("Build was cut off"))).toBe(false);
      expect(chat).toHaveLength(lines);
      expect(db.lastChatItem(id, "build")).toEqual(severe);
      expect(db.lastChatItem(id, "build")).toMatchObject({
        actions: ["back-to-spec", "back-to-refine", "narrow", "drop"], recommended: "back-to-spec",
      });
      expect(hive.card(id).state).toBe("stopped");
    });
  });

  describe("Back to Refine", () => {
    it("reopens the brief with the same product owner, settles the issues, and keeps worktree, branch and spec", async () => {
      const s = await stoppedInCheck();
      expect(hive.card(s.id).chat.at(-1)).toMatchObject({ kind: "error", recommended: "back-to-refine" });
      const before = hive.card(s.id);
      const owners = turnsOf("product-owner").length;

      await hive.backToRefine(s.id);
      await waitFor(() => turnsOf("product-owner").length === owners + 1);
      const owner = lastOf("product-owner");
      const card = hive.card(s.id);
      expect(card).toMatchObject({ lane: "refine", state: "working", specPath: before.specPath, branch: before.branch });
      expect(existsSync(before.worktreePath!)).toBe(true);
      expect(owner.request.sessionId).toBe(s.po.request.sessionId);
      expect(owner.request.resume).toBe(true);
      expect(owner.request.message).toContain("Prefs are per user.");
      expect(owner.request.message).toContain(`The spec stays at ${before.specPath}`);
      expect(card.issues.map((i) => i.status)).toEqual(["settled"]);
      expect(card.chat.some((i) => i.kind === "message" && i.text.startsWith("Back to Refine on a severe issue."))).toBe(true);
    });

    it("resumes the same spec writer on the same spec after Good · skip to Spec, and Sign off waits for a new review", async () => {
      const s = await stoppedInCheck();
      const { specPath } = hive.card(s.id);
      const owners = turnsOf("product-owner").length;
      await hive.backToRefine(s.id);
      await waitFor(() => turnsOf("product-owner").length === owners + 1);
      await lastOf("product-owner").end();
      await waitFor(() => !hive.card(s.id).turnRunning);
      const writers = turnsOf("spec-writer").length;

      await hive.good(s.id, { skipMockup: true });
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      const writer = lastOf("spec-writer");
      expect(writer.request.sessionId).toBe(s.writer.request.sessionId);
      expect(writer.request.resume).toBe(true);
      expect(writer.request.message).toContain(`Revise the spec at ${specPath}`);
      expect(writer.request.message).toContain("Prefs are per user.");
      expect(hive.card(s.id)).toMatchObject({ lane: "spec", specPath });
      await writer.end();
      await waitFor(() => !hive.card(s.id).turnRunning);
      await expect(hive.signoff(s.id)).rejects.toThrow("Run the review first.");
    });

    it("resumes the same designer on the kept mockup row after Good · on to Mockup, with the finding", async () => {
      const s = await stoppedInCheck("refine", { mockup: true });
      const before = hive.card(s.id).mockup!;
      const owners = turnsOf("product-owner").length;
      await hive.backToRefine(s.id);
      await waitFor(() => turnsOf("product-owner").length === owners + 1);
      await lastOf("product-owner").end();
      await waitFor(() => !hive.card(s.id).turnRunning);
      const designers = turnsOf("designer").length;

      await hive.good(s.id);
      await waitFor(() => turnsOf("designer").length === designers + 1);
      const designer = lastOf("designer");
      expect(designer.request.sessionId).toBe(s.designer!.request.sessionId);
      expect(designer.request.resume).toBe(true);
      expect(designer.request.message).toContain("Prefs are per user.");
      expect(designer.request.message).toContain(`The mockup's folder is ${before.folder}/`);
      expect(designer.request.message).toContain("Revise the mockup to the new brief");
      const card = hive.card(s.id);
      expect(card.lane).toBe("mockup");
      expect(card.mockup?.folder).toBe(before.folder);
      // Sign-off deleted the mockup you didn't keep; the designer gets its folder back to work in.
      expect(existsSync(join(card.worktreePath!, before.folder))).toBe(true);
    });

    it("keeps the route fixed in Refine: the switches are refused after the first sign-off", async () => {
      const s = await stoppedInCheck();
      db.updateCard(s.id, { route: { route: "spec", reason: "Small.", skip: [] } });
      await hive.backToRefine(s.id);
      expect(() => hive.setRoute(s.id, { skip: ["plan"] })).toThrow("The spec has been signed off, so the route can't change now.");
    });

    it("says in History that the Refine visit came from a severe issue in Check", async () => {
      const s = await stoppedInCheck();
      await hive.backToRefine(s.id);
      const { visits } = await hive.cardVisits(s.id);
      expect(visits.at(-1)).toMatchObject({ lane: "refine", cause: { from: "check", short: "From Check: a severe issue" } });
    });

    it("answers 409 when the line doesn't offer it, or the card isn't in Build or Check", async () => {
      const s = await inBuild();
      await hive.stop(s.id);
      await waitFor(() => waitsOnYou(hive.card(s.id)));
      await expect(hive.backToRefine(s.id)).rejects.toMatchObject({ status: 409, message: "That isn't on offer for this card any more." });
      db.updateCard(s.id, { lane: "spec" });
      await expect(hive.backToRefine(s.id)).rejects.toMatchObject({ status: 409, message: "Only a card in Build or Check can go back to Refine." });
    });
  });

  describe("Narrow the scope", () => {
    it("answers 400 for empty words, and 409 when the line doesn't offer it", async () => {
      const s = await inBuild();
      await expect(hive.narrow(s.id, { text: "  " })).rejects.toMatchObject({ status: 400, message: "Say what to cut." });
      await expect(hive.narrow(s.id, {})).rejects.toMatchObject({ status: 400, message: "Say what to cut." });
      await hive.stop(s.id);
      await waitFor(() => waitsOnYou(hive.card(s.id)));
      await expect(hive.narrow(s.id, { text: "Leave out the CSV export" }))
        .rejects.toMatchObject({ status: 409, message: "That isn't on offer for this card any more." });
    });

    it("takes the card to Spec with your words as your message, and the spec writer cuts the spec to them", async () => {
      const s = await stoppedInCheck("narrow");
      expect(hive.card(s.id).chat.at(-1)).toMatchObject({ kind: "error", recommended: "narrow" });
      const writers = turnsOf("spec-writer").length;

      await hive.narrow(s.id, { text: "Leave out the CSV export" });
      await waitFor(() => turnsOf("spec-writer").length === writers + 1);
      const writer: FakeTurn = lastOf("spec-writer");
      const card = hive.card(s.id);
      expect(card.lane).toBe("spec");
      expect(card.chat.filter((i) => i.kind === "message" && i.from === "you").at(-1)).toMatchObject({ text: "Leave out the CSV export" });
      expect(writer.request.sessionId).toBe(s.writer.request.sessionId);
      expect(writer.request.message).toContain("The person chose to narrow the scope. What to cut, in their words:");
      expect(writer.request.message).toContain("Leave out the CSV export");
      expect(writer.request.message).toContain("Prefs are per user.");
      expect(card.spec?.review).toBe("none");
      expect(card.issues.map((i) => i.status)).toEqual(["settled"]);
    });

    it("claims the images in your words for the card, and refuses words whose image is gone", async () => {
      const s = await stoppedInCheck("narrow");
      const gone = joinImages("Not this", ["00000000-0000-4000-8000-000000000001"]);
      await expect(hive.narrow(s.id, { text: gone })).rejects.toMatchObject({ status: 400 });
      expect(hive.card(s.id).lane).toBe("check");
      const { id } = hive.images.add(TINY_PNG);
      await hive.narrow(s.id, { text: joinImages("", [id]) });
      expect(db.getImage(id)?.owner).toEqual({ kind: "card", id: s.id });
    });

    it("says in History that the Spec visit came from narrowing the scope in Check", async () => {
      const s = await stoppedInCheck("narrow");
      await hive.narrow(s.id, { text: "Leave out the CSV export" });
      const { visits } = await hive.cardVisits(s.id);
      expect(visits.at(-1)).toMatchObject({ lane: "spec", cause: { from: "check", short: "From Check: narrow the scope" } });
    });
  });
});
