// A command typed in a card's chat (docs/changelog/2026-12-23-command-list-with-slash.md): refused
// before anything is written, never pushed into a running turn, run as a turn of its own, leaving an open question open
// and the lane's ready or waiting as it was. Driven through a fake runner on a throwaway repo.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMMAND_WITHOUT_IMAGES } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import type { Role } from "./sessions/types";
import { RestartGate } from "./restart/gate";
import { LimitHold } from "./usage/limitHold";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, settle, tempImageStore, TINY_PNG, waitFor, withResult, type TempRepo } from "./testing";
import type { ImageStore } from "./images/store";

const brief = {
  title: "Printer font size", problem: "Labels are too small.", whoItsFor: "People with low vision",
  whatDoneLooksLike: ["Each printer has a size"], outOfScope: [], openPoints: [],
};
const noFindings = { status: "done", blockedReason: null, summary: "", findings: [] };
const questions = [
  { question: "Per printer or all?", header: "Scope", multiSelect: false,
    options: [{ label: "Per printer", description: "" }, { label: "All", description: "" }] },
];

describe("a command in a card's chat", () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hub: EventHub;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let limit: LimitHold;
  let images: ImageStore;
  let gate: RestartGate;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = () =>
    new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-14", limit, images, gate,
    });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    hub = new EventHub();
    format = makeSpecFormat();
    repo = makeRepo();
    limit = new LimitHold({ db });
    images = tempImageStore(db);
    gate = new RestartGate();
    hive = newHive();
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;
  const messages = (id: string) =>
    hive.card(id).chat.flatMap((c) => (c.kind === "message" ? [[c.from, c.text] as const] : []));
  const refusal = (f: () => unknown) => {
    try {
      f();
    } catch (error) {
      return { status: (error as { status?: number }).status, message: (error as Error).message };
    }
    throw new Error("Not refused");
  };

  /** A card in Refine, its product owner's first turn running. */
  async function inRefine() {
    await hive.addProject(repo.root);
    const card = hive.createCard(hive.board().projects[0]!.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    po.handlers.onSessionCreated();
    // A brief says ready only once the card has a size.
    await po.request.hiveTools!.sizeCard!({ size: "medium", sizeReason: "One setting.", route: "spec", routeReason: "Nothing new to see." });
    return { id: card.id, po };
  }

  /** A card in Spec with a spec on disk, its spec writer's first turn ended. */
  async function inSpec() {
    const { id, po } = await inRefine();
    await po.request.hiveTools!.writeBrief!(brief);
    await po.end();
    await hive.good(id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    return { id, writerId: writer.request.sessionId };
  }

  /** A spec writer turn started by the hive, as an amendment's or a review's own turn is. */
  const hiveTurn = (id: string, sessionId: string) =>
    (hive as unknown as { startTurn(c: string, s: string, m: string): void }).startTurn(id, sessionId, "The hive's message.");

  const image = () => images.add(TINY_PNG).id;

  describe("a turn of its own", () => {
    it("isn't pushed into the running turn, starts one of its own when it ends, and words after it run next", async () => {
      const { id, po } = await inRefine();
      hive.sendMessage(id, "/context");
      hive.sendMessage(id, "And the margins?");
      hive.sendMessage(id, "Both sides.");
      expect(po.pushed).toEqual([]);
      expect(messages(id).slice(-3)).toEqual([["you", "/context"], ["you", "And the margins?"], ["you", "Both sides."]]);
      await po.end();
      expect(runner.turns).toHaveLength(2);
      expect(runner.last.request.message).toBe("/context");
      expect(runner.last.request.sessionId).toBe(po.request.sessionId);
      await runner.last.end();
      expect(runner.turns).toHaveLength(3);
      expect(runner.last.request.message).toBe("And the margins?\n\nBoth sides.");
    });

    it("still pushes words into a running turn when no command waits", async () => {
      const { id, po } = await inRefine();
      hive.sendMessage(id, "And the margins?");
      expect(po.pushed).toEqual(["And the margins?"]);
    });

    it("runs words queued before a command first, then the command alone", async () => {
      const { id, po } = await inRefine();
      po.inputEnded = true; // the turn is ending: words wait for it too
      hive.sendMessage(id, "One more thing.");
      hive.sendMessage(id, "/compact");
      await po.end();
      expect(runner.last.request.message).toBe("One more thing.");
      await runner.last.end();
      expect(runner.last.request.message).toBe("/compact");
    });

    it("starts a turn at once when nothing runs", async () => {
      const { id, po } = await inRefine();
      await po.end();
      hive.sendMessage(id, "  /context");
      expect(runner.turns).toHaveLength(2);
      expect(runner.last.request.message).toBe("/context");
    });
  });

  describe("a command partway through is words", () => {
    it("is stored and sent as typed, joins the running turn as a push, and clears ready", async () => {
      const { id, po } = await inRefine();
      hive.sendMessage(id, "please run /context");
      expect(messages(id).at(-1)).toEqual(["you", "please run /context"]);
      expect(po.pushed).toEqual(["please run /context"]);
      expect(runner.turns).toHaveLength(1);
      await po.request.hiveTools!.setStatus!({ status: "ready" });
      await po.end();
      hive.sendMessage(id, "again, with /context");
      expect(hive.card(id).turnStatus).toBeNull();
    });

    it("doesn't refuse a /hive: action typed out partway through", async () => {
      const { id, po } = await inRefine();
      hive.sendMessage(id, "Looks good /hive:good");
      expect(messages(id).at(-1)).toEqual(["you", "Looks good /hive:good"]);
      expect(po.pushed).toEqual(["Looks good /hive:good"]);
    });
  });

  describe("refusals, before anything is written", () => {
    it("refuses /hive:, a refused command and its alias, and a command with images", async () => {
      const { id, po } = await inRefine();
      await po.end();
      const before = messages(id).length;
      expect(refusal(() => hive.sendMessage(id, "/hive:good"))).toEqual({
        status: 400, message: "/hive:good is one of the hive's actions: pick it from the list / opens.",
      });
      expect(refusal(() => hive.sendMessage(id, "/clear"))).toEqual({
        status: 400, message: "/clear would end the product owner's session, which the card keeps for the whole lane.",
      });
      expect(refusal(() => hive.sendMessage(id, "/reset now"))).toEqual({
        status: 400, message: "/reset would end the product owner's session, which the card keeps for the whole lane.",
      });
      const imageId = image();
      expect(refusal(() => hive.sendMessage(id, `/context\n\n[[image:${imageId}]]`))).toEqual({
        status: 400, message: COMMAND_WITHOUT_IMAGES,
      });
      expect(messages(id)).toHaveLength(before);
      expect(runner.turns).toHaveLength(1);
      // The image is still unclaimed: the refused message took nothing.
      expect(db.getImage(imageId)?.owner).toBeNull();
    });

    it("refuses a command while the amendment's own turn runs, and leaves the amendment yours to take over", async () => {
      const { id, writerId } = await inSpec();
      const amendment = db.insertAmendment({ id: "a1", cardId: id, words: "Make it 32.", points: [], base: "HEAD" });
      db.updateCard(id, { amendment: amendment.id });
      hiveTurn(id, writerId);
      const before = messages(id).length;
      expect(refusal(() => hive.sendMessage(id, "/compact"))).toEqual({
        status: 409, message: "Wait for the spec writer to finish the amendment, then run /compact.",
      });
      expect(db.getAmendment(amendment.id)!.takenOver).toBe(false);
      expect(messages(id)).toHaveLength(before);
    });

    it("refuses a command while a review is applied", async () => {
      const { id, writerId } = await inSpec();
      db.updateCard(id, { reviewApplying: true });
      hiveTurn(id, writerId);
      const before = messages(id).length;
      expect(refusal(() => hive.sendMessage(id, "/compact"))).toEqual({
        status: 409, message: "Wait for the spec writer to finish applying the review, then run /compact.",
      });
      expect(messages(id)).toHaveLength(before);
    });

    it("refuses a command while a retry waits for the plan's limit", async () => {
      const { id, po } = await inRefine();
      await po.end();
      limit.hit({ type: "five_hour", resetsAt: new Date(Date.now() + 3_600_000).toISOString(), cardId: id, notice: "told" });
      db.updateSession(po.request.sessionId, { retryOnLift: new Date().toISOString() });
      const before = messages(id).length;
      expect(refusal(() => hive.sendMessage(id, "/usage"))).toEqual({
        status: 409, message: "The 5-hour limit holds, and the product owner carries on when it lifts. Run /usage after that.",
      });
      expect(messages(id)).toHaveLength(before);
      // Words still join the held message, as before.
      hive.sendMessage(id, "Also this.");
      expect(db.getSession(po.request.sessionId)!.lastMessage).toContain("Also this.");
    });

    // docs/changelog/2026-12-24-pieces-that-met.md
    const limitHit = () => ({
      kind: "error" as const, message: "You've hit your 5-hour limit",
      apiError: { kind: "limit" as const, error: "rate_limit" as const, text: "You've hit your 5-hour limit", limit: { type: "five_hour" as const, resetsAt: new Date(Date.now() + 3_600_000).toISOString() } },
    });

    it("keeps words typed after a command that waits for the limit out of the command, and sends them after it", async () => {
      const { id, po } = await inRefine();
      await po.end();
      hive.sendMessage(id, "/review-x");
      await runner.last.end(limitHit());
      hive.sendMessage(id, "Also check Y.");
      hive.sendMessage(id, "And Z.");
      expect(runner.turns).toHaveLength(2);
      limit.retryAll();
      expect(runner.turns).toHaveLength(3);
      expect(runner.last.request.message).toBe("/review-x");
      expect(db.getSession(po.request.sessionId)).toMatchObject({ retryOnLift: null, afterRetry: [] });
      await runner.last.end();
      expect(runner.last.request.message).toBe("Also check Y.\n\nAnd Z.");
    });

    it("keeps a command queued behind a turn that hits the limit from taking that turn's retry", async () => {
      const { id, po } = await inRefine();
      await po.end();
      hive.sendMessage(id, "Per printer, please.");
      const reply = runner.last;
      hive.sendMessage(id, "/usage");
      await reply.end(limitHit());
      expect(runner.turns).toHaveLength(2);
      // Stored, so a stop of the hive while the limit holds doesn't lose it.
      expect(db.getSession(po.request.sessionId)).toMatchObject({ afterRetry: ["/usage"], retryOnLift: expect.any(String) });
      limit.retryAll();
      expect(runner.last.request.message).toBe(reply.request.message);
      await runner.last.end();
      expect(runner.turns).toHaveLength(4);
      expect(runner.last.request.message).toBe("/usage");
    });

    it("drops what waits behind the retry when the card moves on", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.writeBrief!(brief);
      await po.end();
      hive.sendMessage(id, "/review-x");
      await runner.last.end(limitHit());
      hive.sendMessage(id, "Also check Y.");
      db.updateCard(id, { lane: "spec" });
      expect(db.getSession(po.request.sessionId)).toMatchObject({ retryOnLift: null, afterRetry: [] });
    });

    it("lets words that merely start with a path through", async () => {
      const { id, po } = await inRefine();
      await po.end();
      hive.sendMessage(id, "/Users/me/notes.md has the list");
      expect(runner.last.request.message).toBe("/Users/me/notes.md has the list");
    });
  });

  describe("with a question open", () => {
    async function asked() {
      const r = await inRefine();
      const decision = r.po.handlers.canUseTool("AskUserQuestion", { questions }, new AbortController().signal);
      await settle();
      return { ...r, decision, pendingId: hive.card(r.id).pending!.id };
    }

    for (const via of ["the reply box", "Chat about this"] as const) {
      it(`keeps the question open for a command from ${via}, and runs it once the answered turn ends`, async () => {
        const { id, po, decision, pendingId } = await asked();
        if (via === "the reply box") hive.sendMessage(id, "/context");
        else hive.answer(pendingId, { chat: "/context" });
        const card = hive.card(id);
        expect(card.pending?.id).toBe(pendingId);
        expect(card.state).toBe("needs-you");
        expect(messages(id).at(-1)).toEqual(["you", "/context"]);
        expect(messages(id).some(([, text]) => text.startsWith("Not answered"))).toBe(false);
        expect(po.pushed).toEqual([]);
        expect(db.getPending(pendingId)!.answered).toBe(false);

        hive.answer(pendingId, { answers: { "Per printer or all?": "Per printer" } });
        await expect(decision).resolves.toMatchObject({ behavior: "allow" });
        expect(runner.turns).toHaveLength(1);
        await po.end();
        expect(runner.turns).toHaveLength(2);
        expect(runner.last.request.message).toBe("/context");
      });
    }

    it("refuses a command through Chat about this on a planner's question", async () => {
      const { id, writerId } = await inSpec();
      void writerId;
      hive.review(id);
      await lastOf("spec-reviewer").end({ kind: "ok", report: noFindings });
      await hive.signoff(id);
      const planner = lastOf("planner");
      void planner.handlers.canUseTool("AskUserQuestion", { questions }, new AbortController().signal);
      await settle();
      const pendingId = hive.card(id).pending!.id;
      expect(refusal(() => hive.answer(pendingId, { chat: "/context" }))).toEqual({
        status: 409, message: "The planner has to finish its turn with a report: chat in words, or answer.",
      });
      expect(hive.card(id).pending?.id).toBe(pendingId);
      expect(planner.pushed).toEqual([]);
    });

    it("starts a turn at once when the turn that asked is gone, and the question still waits", async () => {
      const { id, po, pendingId } = await asked();
      const restarted = newHive();
      restarted.recoverAfterRestart();
      restarted.answer(pendingId, { chat: "/context" });
      expect(runner.turns).toHaveLength(2);
      expect(runner.last.request).toMatchObject({ sessionId: po.request.sessionId, message: "/context" });
      await runner.last.end();
      expect(restarted.card(id).pending?.id).toBe(pendingId);
      expect(restarted.card(id).state).toBe("needs-you");
      restarted.close();
    });
  });

  describe("ready or waiting", () => {
    it("keeps the lane's ready through a command turn that ends cleanly", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.setStatus!({ status: "ready" });
      await po.end();
      expect(hive.card(id).turnStatus).toMatchObject({ status: "ready" });
      hive.sendMessage(id, "/context");
      expect(runner.turns).toHaveLength(2);
      expect(hive.card(id).turnStatus).toMatchObject({ status: "ready" });
      runner.last.handlers.onTextBlock("Context usage: 12%");
      await runner.last.end();
      expect(hive.card(id).turnStatus).toMatchObject({ status: "ready" });
      expect(messages(id).at(-1)).toEqual(["product-owner", "Context usage: 12%"]);
    });

    it("lets a set_status during the command turn replace it", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.setStatus!({ status: "ready" });
      await po.end();
      hive.sendMessage(id, "/review-brief");
      await runner.last.request.hiveTools!.setStatus!({ status: "waiting", waitingFor: "Per printer or all" });
      await runner.last.end();
      expect(hive.card(id).turnStatus).toMatchObject({ status: "waiting", waitingFor: "Per printer or all" });
    });

    it("clears it when the command turn fails or is stopped", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.setStatus!({ status: "ready" });
      await po.end();
      hive.sendMessage(id, "/context");
      await runner.last.end({ kind: "error", message: "boom" });
      expect(hive.card(id).turnStatus).toBeNull();

      hive.sendMessage(id, "Say it again.");
      await runner.last.request.hiveTools!.setStatus!({ status: "ready" });
      await runner.last.end();
      hive.sendMessage(id, "/context");
      await hive.stop(id);
      await settle();
      expect(hive.card(id).turnStatus).toBeNull();
    });

    it("clears it for words, as before", async () => {
      const { id, po } = await inRefine();
      await po.request.hiveTools!.setStatus!({ status: "ready" });
      await po.end();
      hive.sendMessage(id, "One more thing.");
      expect(hive.card(id).turnStatus).toBeNull();
    });
  });

  describe("where it would be joined to a held message", () => {
    it("refuses a command while the hive is about to restart, and words wait as before", async () => {
      const { id, po } = await inRefine();
      await po.end();
      gate.raise();
      const before = messages(id).length;
      expect(refusal(() => hive.sendMessage(id, "/context"))).toEqual({
        status: 409, message: "The hive is about to restart. Run /context after that.",
      });
      expect(messages(id)).toHaveLength(before);
      hive.sendMessage(id, "And the margins?");
      expect(db.heldForCard(id).map((row) => row.message)).toEqual(["And the margins?"]);
    });

    it("holds a command queued before the gate, and the words round it, each in a row of its own", async () => {
      const { id, po } = await inRefine();
      po.inputEnded = true;
      hive.sendMessage(id, "One more thing.");
      hive.sendMessage(id, "/compact");
      hive.sendMessage(id, "Then the margins.");
      gate.raise();
      await po.end();
      expect(db.heldForCard(id).map((row) => row.message)).toEqual(["One more thing.", "/compact", "Then the margins."]);
      expect(hive.heldList()).toHaveLength(1);
      gate.lower();
      hive.carryOnHeld("cancel");
      expect(runner.last.request.message).toBe("One more thing.");
      expect(runner.last.pushed).toEqual([]);
      await runner.last.end();
      expect(runner.last.request.message).toBe("/compact");
      await runner.last.end();
      expect(runner.last.request.message).toBe("Then the margins.");
    });

    it("holds each group in its own row as the hive exits with the turn still running", async () => {
      const { id } = await inRefine();
      hive.sendMessage(id, "/compact");
      hive.sendMessage(id, "Then the margins.");
      hive.sendMessage(id, "Both sides.");
      expect(hive.holdFollowUps()).toBe(2);
      expect(db.heldForCard(id).map((row) => row.message)).toEqual(["/compact", "Then the margins.\n\nBoth sides."]);
    });

    it("refuses a command before the session's opening turn has run", async () => {
      const { id, po } = await inRefine();
      await po.end();
      // As a first turn Stop ended while it waited for the limit leaves it: a message stored, and no turn behind it.
      vi.spyOn(db, "lastTurnFor").mockReturnValue(undefined);
      expect(refusal(() => hive.sendMessage(id, "/context"))).toEqual({
        status: 409, message: "The product owner's first turn hasn't run yet. Press Retry, then run /context.",
      });
    });
  });

  it("keeps a picked version untold through a command, and tells it with the next words", async () => {
    const { id, po } = await inRefine();
    await po.request.hiveTools!.writeBrief!(brief);
    await po.end();
    await hive.good(id, { skipMockup: false });
    const designer = runner.last;
    designer.handlers.onSessionCreated();
    await designer.end();
    const folder = "docs/mockups/font";
    db.updateCard(id, {
      mockup: {
        folder, current: { kind: "pages", page: `${folder}/a/index.html` }, kept: null, picked: { name: "Slider", told: false },
      } as never,
    });
    hive.sendMessage(id, "/context");
    expect(runner.last.request.message).toBe("/context");
    await runner.last.end();
    hive.sendMessage(id, "Make it wider.");
    expect(runner.last.request.message).toMatch(/^The person picked “Slider” with Pick a version\.[^]*\n\nMake it wider\.$/);
  });

  describe("otherwise a message", () => {
    it("takes an idle amendment over in Spec", async () => {
      const { id } = await inSpec();
      const amendment = db.insertAmendment({ id: "a1", cardId: id, words: "Make it 32.", points: [], base: "HEAD" });
      db.updateCard(id, { amendment: amendment.id });
      hive.sendMessage(id, "/context");
      expect(db.getAmendment(amendment.id)).toMatchObject({ takenOver: true, step: "spec" });
      expect(messages(id).slice(-2)).toEqual([
        ["hive", "You're in the chat, so Sign off is yours for Amendment 1."], ["you", "/context"],
      ]);
      expect(runner.last.request.message).toBe("/context");
    });

    it("is sent again by Retry after its turn failed", async () => {
      const { id, po } = await inRefine();
      await po.end();
      hive.sendMessage(id, "/context");
      await runner.last.end({ kind: "error", message: "boom" });
      hive.retry(id);
      expect(runner.last.request.message).toBe("/context");
    });

    it("refuses Send back whose text starts with /hive:", async () => {
      const { id, po } = await inRefine();
      await po.end();
      db.updateCard(id, { lane: "tryit" });
      await expect(hive.feedback(id, { text: "/hive:accept" })).rejects.toMatchObject({
        status: 400, message: "/hive:accept is one of the hive's actions: pick it from the list / opens.",
      });
    });
  });
});
