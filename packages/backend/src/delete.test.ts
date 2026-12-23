// Deleting a card (docs/specs/2026-11-27-delete-a-card.md), driven through a fake runner on a throwaway repo.
import { existsSync, rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { waitProject, type HiveEvent } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, type GitService } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, type TempRepo } from "./testing";

describe("deleting a card", () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let apps: ReturnType<typeof fakeApps>;
  let ports: ReturnType<typeof fakePorts>;
  let events: HiveEvent[];
  let logged: string[];

  const role = (name: string): Role => ({ name, model: "opus", kind: "work", instructions: `Be the ${name}.` });
  const newHive = (gitService: GitService = git) => {
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    return new Hive({
      db, hub, git: gitService, runner, probe: new FakeProbe(), role, log: (m) => logged.push(m),
      specFormatDir: format.dir, today: () => "2026-11-27", ports, apps,
    });
  };

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    apps = fakeApps();
    ports = fakePorts();
    events = [];
    logged = [];
    hive = newHive();
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  const count = (table: string, id: string) =>
    (db.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${table === "cards" ? "id" : "card_id"} = ?`).get(id) as { n: number }).n;

  /** A card in Refine, its product owner's turn running. */
  async function inRefine() {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const detail = hive.card(card.id);
    return { id: card.id, po: runner.last, worktree: detail.worktreePath!, branch: detail.branch! };
  }

  it("stops a running turn, removes the worktree and branch, and deletes every row", async () => {
    const { id, po, worktree, branch } = await inRefine();
    po.handlers.onTextBlock("Reading the repo.");
    expect(count("events", id)).toBeGreaterThan(0);

    expect(await hive.deleteCard(id)).toEqual({ left: [] });
    expect(po.interrupted).toBe(true);
    expect(existsSync(worktree)).toBe(false);
    expect(repo.git("branch", "--list", branch)).toBe("");
    for (const table of ["cards", "sessions", "events", "pending_items", "issues", "decisions"]) expect(count(table, id)).toBe(0);
    expect(events.at(-1)).toEqual({ type: "card.deleted", cardId: id });
    expect(hive.board().cards).toEqual([]);
    expect(() => hive.card(id)).toThrow();
    expect(repo.git("status", "--porcelain")).toBe("");

    // The interrupted turn's late end stands down: nothing is written, nothing fails, and the mark lifts.
    await po.done;
    await waitFor(() => !hive.isDeleting(id));
    expect(logged).toEqual([]);
    expect(count("events", id)).toBe(0);
  });

  // docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md
  it("shows the card and its ideas again when the deletion fails", async () => {
    const { id } = await inRefine();
    const idea = hive.createCard(hive.board().projects[0]!.id, "Export", "Waits.", null, undefined, [id]).id;
    const real = db.deleteCards.bind(db);
    db.deleteCards = () => { throw new Error("database is locked"); };
    await expect(hive.deleteCard(id, [idea])).rejects.toThrow(/locked/);
    db.deleteCards = real;
    expect([hive.isDeleting(id), hive.isDeleting(idea)]).toEqual([false, false]);
    expect(await hive.deleteCard(id, [idea])).toEqual({ left: [] });
  });

  it("counts as gone at once to requests, until its last interrupted turn has ended", async () => {
    const { id } = await inRefine();
    const pending = hive.deleteCard(id);
    expect(hive.isDeleting(id)).toBe(true);
    await pending;
  });

  it("stops the app the hive runs for it and sweeps its ports", async () => {
    const { id, worktree } = await inRefine();
    await runner.last.end();
    db.updateCard(id, { lane: "tryit" });
    await hive.appStart(id);
    expect(apps.status(id)).toHaveLength(0); // the empty setup has no start command; still, the app is cleared
    await hive.deleteCard(id);
    expect(apps.stopped).toContain(id);
    expect(ports.stopped.some((s) => s.worktree === worktree)).toBe(true);
  });

  it("deletes an idea with no git involved", async () => {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Just an idea.");
    const branches = repo.git("branch", "--list");
    expect(await hive.deleteCard(card.id)).toEqual({ left: [] });
    expect(count("cards", card.id)).toBe(0);
    expect(repo.git("branch", "--list")).toBe(branches);
  });

  it("refuses while the card is landing on main, or moving", async () => {
    const { id } = await inRefine();
    const projectId = hive.card(id).projectId;
    (hive as unknown as { landingProjects: Map<string, string> }).landingProjects.set(projectId, id);
    await expect(hive.deleteCard(id)).rejects.toMatchObject({ status: 409, message: "Wait for the landing to finish." });
    (hive as unknown as { landingProjects: Map<string, string> }).landingProjects.delete(projectId);
    (hive as unknown as { moving: Set<string> }).moving.add(id);
    await expect(hive.deleteCard(id)).rejects.toMatchObject({ status: 409, message: "This card is moving. Try again in a moment." });
    expect(count("cards", id)).toBe(1);
  });

  it("deletes the card anyway when a git step fails, and says what was left behind", async () => {
    const { id, worktree, branch } = await inRefine();
    hive.close();
    hive = newHive({ ...git, removeWorktree: async () => { throw new Error("the worktree is locked"); } });
    const { left } = await hive.deleteCard(id);
    expect(left[0]).toBe(`The worktree ${worktree}: the worktree is locked.`);
    expect(left[1]).toMatch(new RegExp(`^The branch ${branch}: `));
    expect(count("cards", id)).toBe(0);
  });

  it("prunes a worktree whose folder is already gone, then deletes the branch", async () => {
    const { id, worktree, branch } = await inRefine();
    rmSync(worktree, { recursive: true, force: true });
    expect(await hive.deleteCard(id)).toEqual({ left: [] });
    expect(repo.git("branch", "--list", branch)).toBe("");
    expect(repo.git("worktree", "list")).not.toContain(worktree);
  });

  // docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Delete.
  describe("the ideas that wait for it", () => {
    /** A card in Build with two ideas waiting, one through the other. */
    async function buildWithChain() {
      await hive.addProject(repo.root);
      const project = hive.board().projects[0]!;
      const a = hive.createCard(project.id, "Phase 1", "The first phase.").id;
      db.updateCard(a, { lane: "build", state: "working" });
      const b = hive.createCard(project.id, "Phase 2", "The second phase.", null, undefined, [a]).id;
      const c = hive.createCard(project.id, "Phase 3", "The third phase.", null, undefined, [b]).id;
      return { a, b, c };
    }

    it("lists them on the card, and deletes them with it when the request names them all", async () => {
      const { a, b, c } = await buildWithChain();
      const project = waitProject(hive.board().projects[0]!);
      expect(hive.card(a).waitedBy).toEqual([
        { id: b, title: "Phase 2", through: null, project },
        { id: c, title: "Phase 3", through: { id: b, title: "Phase 2" }, project },
      ]);
      events.length = 0;
      expect(await hive.deleteCard(a, [c, b])).toEqual({ left: [] });
      for (const id of [a, b, c]) {
        expect(count("cards", id)).toBe(0);
        expect(count("lane_visits", id)).toBe(0);
      }
      expect(events.filter((e) => e.type === "card.deleted")).toEqual([
        { type: "card.deleted", cardId: a }, { type: "card.deleted", cardId: b }, { type: "card.deleted", cardId: c },
      ]);
      for (const id of [a, b, c]) expect(hive.isDeleting(id)).toBe(false);
    });

    it("refuses a request that misses an idea, or names one that doesn't wait, and deletes nothing", async () => {
      const { a, b, c } = await buildWithChain();
      const words = "The ideas that wait for this card changed. Look again before you delete.";
      await expect(hive.deleteCard(a, [b])).rejects.toMatchObject({ status: 409, message: words });
      await expect(hive.deleteCard(a)).rejects.toMatchObject({ status: 409, message: words });
      const stray = hive.createCard(hive.board().projects[0]!.id, "Stray", "Waits for nothing.").id;
      await expect(hive.deleteCard(a, [b, c, stray])).rejects.toMatchObject({ status: 409, message: words });
      for (const id of [a, b, c, stray]) expect(count("cards", id)).toBe(1);
      for (const id of [a, b, c]) expect(hive.isDeleting(id)).toBe(false);
    });

    it("deletes an idea in the middle with the one after it, and tells the card before it", async () => {
      const { a, b, c } = await buildWithChain();
      events.length = 0;
      await hive.deleteCard(b, [c]);
      expect(count("cards", a)).toBe(1);
      expect(hive.card(a).waitedBy).toEqual([]);
      expect(events).toContainEqual({ type: "card.updated", card: expect.objectContaining({ id: a }) });
    });

    it("leaves the idea of a card on main, which then reads ready with the card gone", async () => {
      const { a, b, c } = await buildWithChain();
      db.updateCard(a, { lane: "done", state: "needs-you" });
      expect(hive.card(a).waitedBy).toEqual([]);
      expect(await hive.deleteCard(a)).toEqual({ left: [] });
      expect(count("cards", b)).toBe(1);
      expect(count("cards", c)).toBe(1);
      expect(hive.board().cards.find((card) => card.id === b)!.waitsFor).toEqual([{ id: a, title: null, lane: null, project: null }]);
      expect(hive.forYou().items.find((i) => i.card.id === b)?.text)
        .toBe("The card it waited for is on main. Start it when you're ready.");
    });

    // docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Delete and Remove project
    describe("in another project too", () => {
      let other: TempRepo;
      beforeEach(() => {
        other = makeRepo();
      });
      afterEach(() => other.cleanup());

      /** A card in Build that an idea of its project waits for, and ideas of another project. */
      async function across() {
        await hive.addProject(repo.root);
        await hive.addProject(other.root);
        const [mine, theirs] = hive.board().projects as [ReturnType<Hive["board"]>["projects"][0], ReturnType<Hive["board"]>["projects"][0]];
        const add = (project: typeof mine, title: string, ...waitsFor: string[]) =>
          hive.createCard(project.id, title, "An idea.", null, undefined, waitsFor).id;
        const before = add(theirs, "Before");
        const a = add(mine, "A");
        db.updateCard(a, { lane: "build", state: "working" });
        const landed = add(theirs, "Landed");
        const goes = add(mine, "Goes", a, before, landed);
        const ready = add(theirs, "Ready after", landed, a);
        const plain = add(theirs, "Plain after", goes);
        const behind = add(mine, "Behind", plain);
        const both = add(theirs, "Both", a, plain);
        db.updateCard(landed, { lane: "done", state: "needs-you" });
        return { a, before, landed, goes, ready, plain, behind, both, mine: waitProject(mine), theirs: waitProject(theirs) };
      }

      it("names the own project's ideas as deleted and the others' as staying, on the card and the Ideas page", async () => {
        const { a, goes, ready, plain, both, mine, theirs } = await across();
        const answer = {
          goes: [{ id: goes, title: "Goes", through: null, project: mine }],
          stays: [
            { id: ready, title: "Ready after", through: null, project: theirs },
            { id: both, title: "Both", through: null, project: theirs },
            { id: plain, title: "Plain after", through: { id: goes, title: "Goes" }, project: theirs },
          ],
        };
        expect(hive.card(a).deletedWith).toEqual(answer);
        expect(hive.projectIdeas(mine.id).ideas.find((i) => i.card.id === goes)!.deletedWith)
          .toEqual({ goes: [], stays: [{ id: plain, title: "Plain after", through: null, project: theirs }] });
      });

      it("takes the own project's idea, keeps the others, which lose the wait, and tells the page", async () => {
        const { a, before, landed, goes, ready, plain, behind, both } = await across();
        const old = "2026-01-01T00:00:00.000Z";
        db.db.prepare("UPDATE cards SET waiting_since = ?").run(old);
        events.length = 0;
        expect(await hive.deleteCard(a, [goes])).toEqual({ left: [] });
        for (const id of [a, goes]) expect(count("cards", id)).toBe(0);
        // The other project's lose only what was deleted, and an idea behind one of them keeps its whole list.
        expect(db.getCard(ready)!.waitsFor).toEqual([landed]);
        expect(db.getCard(plain)!.waitsFor).toEqual([]);
        expect(db.getCard(both)!.waitsFor).toEqual([plain]);
        expect(db.getCard(behind)!.waitsFor).toEqual([plain]);
        // The one with nothing but a landed card left is ready, as a new wait; the one with nothing left is a plain idea.
        expect(hive.forYou().items.filter((i) => i.kind === "ready").map((i) => i.card.id)).toEqual([ready]);
        expect([ready, plain, both].map((id) => db.getCard(id)!.waitingSince > old)).toEqual([true, false, false]);
        // The page hears of each idea that lost a wait, after the deletes, and of the cards the deleted ones waited for.
        const last = events.map((e) => e.type).lastIndexOf("card.deleted");
        const told = events.slice(last + 1).flatMap((e) => (e.type === "card.updated" ? [e.card] : []));
        expect(told.map((c) => c.id)).toEqual(expect.arrayContaining([ready, plain, both, before, landed]));
        expect(told.find((c) => c.id === ready)!.waitsFor.map((l) => l.id)).toEqual([landed]);
      });

      it("refuses a request that names an idea that stays, and one that misses the idea that goes", async () => {
        const { a, goes, ready } = await across();
        const words = "The ideas that wait for this card changed. Look again before you delete.";
        await expect(hive.deleteCard(a, [goes, ready])).rejects.toMatchObject({ status: 409, message: words });
        await expect(hive.deleteCard(a, [])).rejects.toMatchObject({ status: 409, message: words });
        for (const id of [a, goes, ready]) expect(count("cards", id)).toBe(1);
      });
    });

    it("still removes a whole project, waiting ideas and all", async () => {
      const { a, b, c } = await buildWithChain();
      const project = hive.board().projects[0]!;
      await hive.removeProject(project.id);
      for (const id of [a, b, c]) expect(count("cards", id)).toBe(0);
    });
  });
});
