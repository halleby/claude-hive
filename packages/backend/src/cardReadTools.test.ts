// list_cards and read_card for a card's own sessions, the readable-cards list a box offers, and an idea's /hive words
// (docs/changelog/2026-12-24-hive-list-and-hive-read.md). Driven through a fake runner on a throwaway repo.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { imageMarker, joinImages } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, withResult, type FakeTurn, type TempRepo } from "./testing";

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
const built = { status: "done", blockedReason: null, summary: "Added it.", departures: [], issues: [], decisions: [] };
const noFindings = { status: "done", blockedReason: null, summary: "", findings: [] };

describe("list_cards and read_card in a card's sessions", () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let other: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    other = makeRepo();
    hive = new Hive({
      db, hub: new EventHub(), git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-15",
    });
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    other.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;
  const READS = ["listCards", "readCard"];
  /** Which of the two a turn has. */
  const has = (turn: FakeTurn) => Object.keys(turn.request.hiveTools ?? {}).filter((k) => READS.includes(k));

  /** A card in Refine, its product owner's first turn running. */
  async function inRefine() {
    await hive.addProject(repo.root);
    const projectId = hive.board().projects[0]!.id;
    const card = hive.createCard(projectId, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    po.handlers.onSessionCreated();
    return { id: card.id, projectId, po };
  }

  /** A card in Spec with a spec on disk, its spec writer's first turn ended. */
  async function inSpec() {
    const r = await inRefine();
    await r.po.request.hiveTools!.writeBrief!(brief);
    await r.po.end();
    await hive.good(r.id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(r.id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    return { ...r, writer };
  }

  it("gives the product owner, spec writer, planner, developer and reviewer both, and the spec reviewer neither", async () => {
    const { id, po } = await inSpec();
    expect(has(po)).toEqual(READS);
    expect(has(lastOf("spec-writer"))).toEqual(READS);

    hive.review(id);
    expect(has(lastOf("spec-reviewer"))).toEqual([]);
    await lastOf("spec-reviewer").end({ kind: "ok", report: noFindings });
    await hive.signoff(id);
    const planner = lastOf("planner");
    planner.handlers.onSessionCreated();
    expect(has(planner)).toEqual(READS);

    await planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    expect(has(developer)).toEqual(READS);
    expect(developer.request.taskTools).toBe(true);

    await developer.end({ kind: "ok", report: built });
    await waitFor(() => turnsOf("reviewer").length === 1);
    expect(has(lastOf("reviewer"))).toEqual(READS);
  });

  it("gives a keeper turn both through the spec writer's session", async () => {
    // Send back's pick is a keeper turn in the spec writer's session, with the feedback reader's instructions on top.
    const { id, writer } = await inSpec();
    db.updateCard(id, { lane: "tryit" });
    await hive.feedback(id, { text: "It crashes when there are no printers." });
    const keeper = lastOf("spec-writer");
    expect(keeper).not.toBe(writer);
    expect(keeper.request.sessionId).toBe(writer.request.sessionId);
    expect(keeper.request.message).toContain("Be the feedback-reader.");
    expect(has(keeper)).toEqual(READS);
  });

  it("gives the designer both", async () => {
    const { id, po } = await inRefine();
    await po.request.hiveTools!.writeBrief!(brief);
    await po.end();
    await hive.good(id);
    expect(lastOf("designer").request.role.name).toBe("designer");
    expect(has(lastOf("designer"))).toEqual(READS);
  });

  /** A card of the project that landed at `at`. */
  function landedCard(projectId: string, title: string, at: string) {
    const card = hive.createCard(projectId, title, `${title} it.`);
    const landed = { commit: "abc1234", subject: title, base: "main", remote: false, checkout: "updated" as const };
    db.updateCard(card.id, { lane: "done", landed });
    db.addEvent(card.id, "landed", landed, `ev-${card.id}`, at);
    return card;
  }

  it("lists the project's cards with its own marked this card, no idea's text, and none from the bin", async () => {
    const { id, projectId, po } = await inRefine();
    const idea = hive.createCard(projectId, "Other", "Another idea.\nTwo lines.");
    const landed = landedCard(projectId, "Landed", "2026-12-10T09:00:00.000Z");
    const binned = hive.createCard(projectId, "Binned", "In the bin.");
    await hive.deleteCard(binned.id);

    const list = await po.request.hiveTools!.listCards!();
    expect(list.split("\n")).toEqual([
      "The project's cards, in board order, Done last: id · title · lane · this card · what it waits for · the day it " +
        "landed or was dropped. No idea can wait for a card in Done. read_card reads any of them.",
      `- ${idea.id} · “Other” · Ideas`,
      `- ${id} · “${hive.card(id).title}” · Refine · this card`,
      `- ${landed.id} · “Landed” · Done · landed 2026-12-10`,
    ]);
  });

  it("reads another card of its project, Done included, and refuses another project's card or one in the bin", async () => {
    const { projectId, po } = await inRefine();
    const landed = landedCard(projectId, "Landed", "2026-12-10T09:00:00.000Z");
    const binned = hive.createCard(projectId, "Binned", "In the bin.");
    await hive.deleteCard(binned.id);
    await hive.addProject(other.root);
    const elsewhere = hive.createCard(hive.board().projects.find((p) => p.id !== projectId)!.id, "Elsewhere", "Other project.");
    const { readCard } = po.request.hiveTools!;

    expect(await readCard!({ card: landed.id })).toContain("Landed it.");
    for (const id of [elsewhere.id, binned.id, "nope"]) {
      expect(await readCard!({ card: id })).toBe(`Not read: There's no card ${id} in this project.`);
    }
  });

  it("still answers after Park, and says the card is gone once it's deleted", async () => {
    const { id, projectId, po } = await inRefine();
    const idea = hive.createCard(projectId, "Other", "Another idea.");
    const tools = po.request.hiveTools!;
    await hive.park(id);
    expect(await tools.listCards!()).toContain(`- ${id} · “Font” · Ideas · this card`);
    expect(await tools.readCard!({ card: idea.id })).toContain("Another idea.");

    await hive.deleteCard(id);
    expect(await tools.listCards!()).toBe("Not listed: this card is gone.");
    expect(await tools.readCard!({ card: idea.id })).toBe("Not read: this card is gone.");
  });

  describe("the cards a box offers after /hive:read", () => {
    it("leaves out the card that asks and the bin, newest first: a landing's or a drop's time, else when it was made", async () => {
      const { id, projectId } = await inRefine();
      const idea = hive.createCard(projectId, "Idea", "Later.");
      const binned = hive.createCard(projectId, "Binned", "In the bin.");
      const old = landedCard(projectId, "Old", "2020-01-01T09:00:00.000Z");
      const late = landedCard(projectId, "Late", "2999-01-01T09:00:00.000Z");
      const dropped = hive.createCard(projectId, "Dropped", "Not to be.");
      db.updateCard(dropped.id, { lane: "done", dropped: { at: "2998-01-01T09:00:00.000Z", from: "check", branchesGone: null } });
      await hive.deleteCard(binned.id);

      const { cards } = hive.readableCards({ cardId: id });
      expect(cards.map((c) => c.id)).toEqual([late.id, dropped.id, idea.id, old.id]);
      expect(cards[0]).toEqual({ id: late.id, title: "Late", lane: "done", at: "2999-01-01T09:00:00.000Z" });
      expect(cards[2]!.at).toBe(db.getCard(idea.id)!.createdAt);
      expect(hive.readableCards({ projectId }).cards.map((c) => c.id)).toContain(id);
    });

    it("dates a card by its last landing", async () => {
      await hive.addProject(repo.root);
      const projectId = hive.board().projects[0]!.id;
      const card = landedCard(projectId, "Twice", "2026-12-01T09:00:00.000Z");
      db.addEvent(card.id, "landed", { commit: "b" }, "ev-again", "2026-12-07T08:00:00.000Z");
      expect(hive.readableCards({ projectId }).cards[0]!.at).toBe("2026-12-07T08:00:00.000Z");
    });

    it("answers 404 for a card that isn't there or is in the bin, and for an unknown project", async () => {
      await hive.addProject(repo.root);
      const card = hive.createCard(hive.board().projects[0]!.id, "Binned", "In the bin.");
      await hive.deleteCard(card.id);
      for (const cardId of ["nope", card.id]) {
        expect(() => hive.readableCards({ cardId })).toThrow(expect.objectContaining({ status: 404 }));
      }
      expect(() => hive.readableCards({ projectId: "nope" })).toThrow(expect.objectContaining({ status: 404, message: "No such project." }));
    });
  });

  describe("an idea with /hive:read or /hive:list anywhere in its text", () => {
    const READ = /The idea's text has \/hive:read in it: the person asks you to read each card named after a \/hive:read with read_card, by its id or, when it's named in words, after finding it with list_cards\. Do that before you write the brief\./;
    const LIST = /The idea's text has \/hive:list in it: the person asks you to list the project's cards with list_cards\. Do that before you write the brief\./;

    async function firstMessage(text: string) {
      await hive.addProject(repo.root);
      const projectId = hive.board().projects[0]!.id;
      const card = hive.createCard(projectId, "Font", text);
      await hive.moveCard(card.id, "refine");
      const message = runner.last.request.message;
      await waitFor(() => hive.card(card.id).setup?.status === "done");
      return message;
    }

    it("tells it to read the card, right after the idea's line", async () => {
      const text = "Builds on /hive:read abcd1234 ";
      const message = await firstMessage(text);
      expect(message).toMatch(READ);
      const lines = message.split("\n");
      const at = lines.indexOf(`The idea: ${text.trim()}`);
      expect(at).toBeGreaterThan(0);
      expect(lines[at + 1]).toBe("");
      expect(lines[at + 2]).toMatch(/^The idea's text has \/hive:read in it:/);
      expect(message).not.toMatch(LIST);
    });

    it("does so partway through a sentence too", async () => {
      expect(await firstMessage("please /hive:read x")).toMatch(READ);
    });

    it("tells it to list the cards for /Hive:List in any case", async () => {
      const message = await firstMessage("/Hive:List what's there");
      expect(message).toMatch(LIST);
      expect(message).not.toMatch(READ);
    });

    it("puts the list paragraph first, then the read paragraph", async () => {
      const message = await firstMessage("/hive:list and then /hive:read abcd1234");
      expect(message).toMatch(LIST);
      expect(message).toMatch(READ);
      expect(message.search(LIST)).toBeLessThan(message.search(READ));
    });

    it("still does when an image follows the word", async () => {
      const message = await firstMessage(joinImages("/hive:read", ["img1"]));
      expect(message).toContain(imageMarker("img1"));
      expect(message).toMatch(READ);
    });

    for (const text of ["/hive:readme", "Quote `/hive:read` here", "Make the font adjustable."]) {
      it(`says nothing for ${JSON.stringify(text)}`, async () => {
        const message = await firstMessage(text);
        expect(message).not.toMatch(READ);
        expect(message).not.toMatch(LIST);
      });
    }
  });
});
