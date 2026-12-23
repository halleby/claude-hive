// Drop: a card goes to Done as Dropped from Refine through Ship, its worktree removed and its branches kept
// (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop), driven through a fake runner on throwaway repos.
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult } from "./testing";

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
const SPEC = withResult("# Printer font size\n\nThe spec.\n");

describe("Drop", { timeout: 60_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let other: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let events: HiveEvent[];

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    other = makeRepo();
    events = [];
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-12-16" });
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    other.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const count = (id: string) => (db.db.prepare("SELECT COUNT(*) AS n FROM cards WHERE id = ?").get(id) as { n: number }).n;
  const projects = () => hive.board().projects;

  /** A card in Refine, its product owner's turn running. */
  async function inRefine() {
    await hive.addProject(repo.root);
    const card = hive.createCard(projects()[0]!.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const detail = hive.card(card.id);
    return { id: card.id, po: runner.last, worktree: detail.worktreePath!, branch: detail.branch! };
  }

  /** A card whose developer runs, its spec signed off. */
  async function inBuild() {
    const s = await inRefine();
    await s.po.request.hiveTools!.writeBrief!(brief);
    s.po.handlers.onSessionCreated();
    await s.po.end();
    await hive.good(s.id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(s.id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), SPEC);
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(s.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(s.id);
    await runner.last.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = turnsOf("developer").at(-1)!;
    developer.handlers.onSessionCreated();
    return { ...s, developer, specPath: detail.spec!.path };
  }

  it("moves a card in Build to Done as Dropped: the folder goes, the branch stays, and its idea goes with it", async () => {
    const s = await inBuild();
    await hive.addProject(other.root);
    const [mine, theirs] = projects();
    const landed = hive.createCard(theirs!.id, "Landed", "An idea.").id;
    const goes = hive.createCard(mine!.id, "Export", "Waits for Font.", null, undefined, [s.id]).id;
    const stays = hive.createCard(theirs!.id, "Import", "Waits for Font and Landed.", null, undefined, [s.id, landed]).id;
    db.updateCard(landed, { lane: "done", state: "needs-you" });
    expect(hive.card(s.id).deletedWith).toMatchObject({ goes: [{ id: goes }], stays: [{ id: stays }] });

    await expect(hive.drop(s.id)).rejects.toMatchObject({
      status: 409, message: "The ideas that wait for this card changed. Look again before you drop.",
    });
    // The developer's partial work, which the checkpoint keeps on the branch.
    writeFileSync(join(s.worktree, "partial.txt"), "work\n");
    events.length = 0;
    await hive.drop(s.id, [goes]);

    const card = hive.card(s.id);
    expect(card).toMatchObject({ lane: "done", worktreePath: null, dropped: { from: "build", branchesGone: null } });
    expect(card.skipped).toEqual(["mockup", "check", "tryit", "ship"]);
    expect(s.developer.interrupted).toBe(true);
    expect(existsSync(s.worktree)).toBe(false);
    expect(repo.git("branch", "--list", s.branch)).toContain(s.branch);
    expect(repo.git("log", "-1", "--format=%s", s.branch)).toBe("Dropped (unfinished): Printer font size");
    expect(count(goes)).toBe(0);
    expect(db.getCard(stays)!.waitsFor).toEqual([landed]);
    expect(hive.forYou().items.some((i) => i.card.id === stays)).toBe(true);
    expect(events).toContainEqual({ type: "card.deleted", cardId: goes });
    // The Done view reads the spec from the copy Drop stored, with the worktree gone.
    expect(card.spec).toMatchObject({ path: s.specPath, text: SPEC });
    expect(db.chatFor(s.id, "build").at(-1)).toMatchObject({
      kind: "message", text: `Dropped. The work is kept on ${s.branch} for 30 days, then deleted.`,
    });
  });

  // docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md
  it("changes no idea that goes with it while its work stops, and leaves the idea when the Drop fails", async () => {
    const s = await inBuild();
    const idea = hive.createCard(projects()[0]!.id, "Export", "Waits for Font.", null, undefined, [s.id]).id;
    const lock = join(repo.git("-C", s.worktree, "rev-parse", "--absolute-git-dir"), "index.lock");
    writeFileSync(join(s.worktree, "partial.txt"), "work\n");
    writeFileSync(lock, ""); // the checkpoint fails
    const dropping = hive.drop(s.id, [idea]);
    expect(() => hive.updateIdea(idea, { title: "Export", text: "On its own now.", waitsFor: [] }))
      .toThrow(expect.objectContaining({ status: 409, message: "This card is being removed." }));
    await dropping.catch(() => undefined);
    expect(hive.card(s.id).lane).toBe("build");
    rmSync(lock);
    hive.updateIdea(idea, { title: "Export", text: "On its own now.", waitsFor: [] });
    await hive.drop(s.id, []);
    expect(count(idea)).toBe(1);
  });

  it("drops a card in Refine with no spec: the Done view has no spec", async () => {
    const s = await inRefine();
    await hive.drop(s.id);
    expect(hive.card(s.id)).toMatchObject({ lane: "done", spec: null, dropped: { from: "refine" } });
    expect(hive.card(s.id).skipped).toEqual(["mockup", "spec", "plan", "build", "check", "tryit", "ship"]);
  });

  it("answers 409 in the spec's words in Ideas and Done, and for a card on main", async () => {
    await hive.addProject(repo.root);
    const idea = hive.createCard(projects()[0]!.id, "Idea", "An idea.").id;
    const words = "Drop ends a card from Refine through Ship. Delete an idea or a Done card.";
    await expect(hive.drop(idea)).rejects.toMatchObject({ status: 409, message: words });
    db.updateCard(idea, { lane: "done" });
    await expect(hive.drop(idea)).rejects.toMatchObject({ status: 409, message: words });
    db.updateCard(idea, { lane: "ship", landed: { commit: "abc", at: "2026-12-16T10:00:00Z" } as never });
    await expect(hive.drop(idea)).rejects.toMatchObject({ status: 409, message: "The card is on main. Delete it instead." });
  });

  it("prunes a folder a cut-off Drop already removed, and finishes", async () => {
    const s = await inRefine();
    await s.po.end();
    await waitFor(() => !hive.card(s.id).turnRunning);
    rmSync(s.worktree, { recursive: true, force: true });
    await hive.drop(s.id);
    expect(hive.card(s.id).lane).toBe("done");
    expect(repo.git("worktree", "list")).not.toContain(s.worktree.replace(/\\/g, "/").split("/").at(-1));
  });

  // docs/architecture/card-moves.md, the Drop row: a paused card, a card that waits for Claude's API and a queued card
  // can be dropped; a queued card leaves the Land on main queue first.
  describe("a card that isn't simply running", () => {
    it("drops a paused card: the pause goes with it", async () => {
      const s = await inBuild();
      await hive.pause(s.id);
      expect(hive.card(s.id).state).toBe("paused");
      await hive.drop(s.id);
      const card = hive.card(s.id);
      expect(card).toMatchObject({ lane: "done", paused: null, dropped: { from: "build" } });
      expect(db.getCard(s.id)!.paused).toBeNull();
      expect(existsSync(s.worktree)).toBe(false);
    });

    it("drops a card that waits for the plan's limit: the wait goes with it", async () => {
      const s = await inBuild();
      const limit = "You've hit your 5-hour limit · resets 3:50pm (Europe/Copenhagen)";
      await s.developer.end({
        kind: "error", message: limit,
        apiError: { kind: "limit", error: "rate_limit", text: limit, limit: { type: "five_hour", resetsAt: null } },
      });
      await waitFor(() => db.getCard(s.id)!.waiting?.kind === "limit");
      await hive.drop(s.id);
      expect(hive.card(s.id)).toMatchObject({ lane: "done", waiting: null, dropped: { from: "build" } });
      expect(db.getCard(s.id)!.waiting).toBeNull();
    });

    it("takes a queued Ship card out of the Land on main queue first, and the card behind it moves up", async () => {
      const s = await inRefine();
      const behind = hive.createCard(projects()[0]!.id, "Behind", "Another card.").id;
      db.updateCard(s.id, { lane: "ship", queueTicket: 1 });
      db.updateCard(behind, { lane: "ship", queueTicket: 2 });
      expect(hive.card(behind).queuePlace).toBe(2);
      events.length = 0;
      await hive.drop(s.id);
      expect(hive.card(s.id)).toMatchObject({ lane: "done", queuePlace: null, dropped: { from: "ship" } });
      expect(db.getCard(s.id)!.queueTicket).toBeNull();
      expect(hive.card(behind).queuePlace).toBe(1);
      expect(events).toContainEqual({ type: "card.updated", card: expect.objectContaining({ id: behind, queuePlace: 1 }) });
    });
  });

  describe("a Dropped card in Done", () => {
    it("is refused as a Waits for pick, and adds no size figures", async () => {
      const s = await inRefine();
      const sizes = hive.sizeStats();
      await hive.drop(s.id);
      db.updateCard(s.id, { size: { size: "small", by: "product-owner", reason: "Small.", at: "2026-12-16T10:00:00Z" } });
      const idea = hive.createCard(projects()[0]!.id, "Next", "An idea.").id;
      expect(() => hive.updateIdea(idea, { title: "Next", text: "An idea.", waitsFor: [s.id] })).toThrow("“Font” was dropped.");
      expect(hive.sizeStats()).toEqual(sizes);
    });

    it("counts as work that isn't on main until the sweep deletes its branches", async () => {
      const s = await inRefine();
      await hive.drop(s.id);
      const projectId = projects()[0]!.id;
      expect((await hive.projectRemoval(projectId)).unlanded).toBe(1);
      db.updateCard(s.id, { dropped: { ...db.getCard(s.id)!.dropped!, branchesGone: "2026-12-16T10:00:00Z" } });
      expect((await hive.projectRemoval(projectId)).unlanded).toBe(0);
    });

    it("loses its branch and its ideas' kept branches with Delete", async () => {
      const s = await inRefine();
      const goes = hive.createCard(projects()[0]!.id, "Export", "Waits for Font.", null, undefined, [s.id]).id;
      // The idea was parked once: its unfinished work is on a branch of its own.
      repo.git("branch", "hive/export");
      db.addEvent(goes, "park", { lane: "build", branch: "hive/export", specPath: null, mockup: null }, "park-1", "2026-12-15T10:00:00.000Z");
      await hive.drop(s.id, [goes]);
      expect(db.eventsOf(s.id, ["drop"]).at(-1)?.data).toMatchObject({ lane: "refine", branch: s.branch, ideaBranches: ["hive/export"] });
      expect(repo.git("branch", "--list", "hive/export")).toContain("hive/export");

      await hive.deleteCard(s.id);
      expect(repo.git("branch", "--list", s.branch)).toBe("");
      expect(repo.git("branch", "--list", "hive/export")).toBe("");
    });
  });
});
