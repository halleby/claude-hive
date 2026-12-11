// Ideas that wait for another card (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md): the pick check
// on add and edit, the picker's options, Start refused while an idea waits, ready ideas on Home, and the product owner's
// first message about the card the idea waited for. Driven through a fake runner on a throwaway repo; cards the tests
// need in a later lane are placed there straight in the database.
import { realpathSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import express from "express";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { waitProject, type HiveEvent, type Lane } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, HttpError } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import { apiRouter, type ApiParts } from "./routes/api";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, type TempRepo } from "./testing";
import { parkWaitTarget } from "./board/waits";
import type { CardRow } from "./db";

describe("ideas that wait for another card", () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let other: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let events: HiveEvent[];
  let projectId: string;
  let otherProjectId: string;

  const role = (name: string): Role => ({ name, model: "opus", kind: "conversation", instructions: `Be the ${name}.` });

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    other = makeRepo();
    events = [];
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    hive = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-01", ports: fakePorts(), apps: fakeApps(),
    });
    await hive.addProject(repo.root);
    await hive.addProject(other.root);
    const projects = hive.board().projects;
    projectId = projects.find((p) => p.path === realpathSync(repo.root))!.id;
    otherProjectId = projects.find((p) => p.path === realpathSync(other.root))!.id;
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    other.cleanup();
    format.cleanup();
    db.close();
  });

  /** A card placed in `lane`, as if it had got there. */
  function cardIn(lane: Lane, title: string, project = projectId) {
    const card = hive.createCard(project, title, `${title}, as an idea.`);
    if (lane !== "ideas") db.updateCard(card.id, { lane, state: lane === "done" ? "needs-you" : "working" });
    return card.id;
  }

  const idea = (title: string, ...waitsFor: string[]) => hive.createCard(projectId, title, `${title}, as an idea.`, null, undefined, waitsFor).id;

  /** The project as a summary's wait carries it. */
  const shown = (id = projectId) => waitProject(hive.board().projects.find((p) => p.id === id)!);

  /** The status and words a call is refused with. */
  async function refusal(call: () => unknown): Promise<[number, string]> {
    try {
      await call();
    } catch (error) {
      if (error instanceof HttpError) return [error.status, error.message];
      throw error;
    }
    throw new Error("It wasn't refused.");
  }

  describe("the pick check", () => {
    it("adds an idea that waits for a card of its project, and the summary carries the link", () => {
      const a = cardIn("build", "Phase 1");
      const b = idea("Phase 2", a);
      expect(db.getCard(b)!.waitsFor).toEqual([a]);
      expect(hive.board().cards.find((c) => c.id === b)!.waitsFor)
        .toEqual([{ id: a, title: "Phase 1", lane: "build", project: shown() }]);
      // The card it waits for is told too, so its page can list the idea.
      expect(events).toContainEqual({ type: "card.updated", card: expect.objectContaining({ id: a }) });
    });

    it("refuses a gone card, a card being deleted, and one on main, in the spec's words, and takes another project's", async () => {
      const add = (waitsFor: string) => () => hive.createCard(projectId, "B", "An idea.", null, undefined, [waitsFor]);
      expect(await refusal(add("no-such-card"))).toEqual([409, "That card is gone."]);
      const landed = cardIn("done", "Landed");
      expect(await refusal(add(landed))).toEqual([409, "That card is on main already."]);
      const going = cardIn("build", "Going");
      (hive as unknown as { deleting: Set<string> }).deleting.add(going);
      expect(await refusal(add(going))).toEqual([409, "That card is gone."]);
      // Nothing was added by any of them.
      expect(hive.board().cards.filter((c) => c.title === "B")).toEqual([]);
      // A card of another project is a fair pick (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md).
      const elsewhere = cardIn("build", "Elsewhere", otherProjectId);
      expect(add(elsewhere)().waitsFor).toEqual([{ id: elsewhere, title: "Elsewhere", lane: "build", project: shown(otherProjectId) }]);
    });

    it("checks in the spec's order: a gone card wins over everything, then Done, in another project too", async () => {
      const landedElsewhere = cardIn("done", "Landed elsewhere", otherProjectId);
      const add = () => hive.createCard(projectId, "B", "An idea.", null, undefined, [landedElsewhere]);
      expect(await refusal(add)).toEqual([409, "That card is on main already."]);
    });

    it("refuses an edit that makes A wait for B while B waits for A, and A waiting for itself", async () => {
      const a = idea("A");
      const b = idea("B", a);
      const c = idea("C", b);
      expect(await refusal(() => hive.updateIdea(a, { title: "A", text: "A, as an idea.", waitsFor: [b] })))
        .toEqual([409, "That would make the ideas wait for each other."]);
      // Through another idea, too.
      expect(await refusal(() => hive.updateIdea(a, { title: "A", text: "A, as an idea.", waitsFor: [c] })))
        .toEqual([409, "That would make the ideas wait for each other."]);
      expect(await refusal(() => hive.updateIdea(a, { title: "A", text: "A, as an idea.", waitsFor: [a] })))
        .toEqual([409, "That would make the ideas wait for each other."]);
      expect(db.getCard(a)!.waitsFor).toEqual([]);
    });

    it("keeps the list when an edit leaves it out, clears it with an empty one, and sets a new one", () => {
      const x = cardIn("build", "X");
      const y = cardIn("check", "Y");
      const a = idea("A", x);
      hive.updateIdea(a, { title: "A again", text: "Still A." });
      expect(db.getCard(a)!.waitsFor).toEqual([x]);
      events.length = 0;
      hive.updateIdea(a, { title: "A again", text: "Still A.", waitsFor: [y] });
      expect(db.getCard(a)!.waitsFor).toEqual([y]);
      // Both ends of the changed link are told.
      const updated = events.flatMap((e) => (e.type === "card.updated" ? [e.card.id] : []));
      expect(updated).toEqual(expect.arrayContaining([a, x, y]));
      hive.updateIdea(a, { title: "A again", text: "Still A.", waitsFor: [] });
      expect(db.getCard(a)!.waitsFor).toEqual([]);
    });

    it("saves a ready idea as it is: its current card, now on main, is never refused", () => {
      const a = cardIn("build", "Phase 1");
      const b = idea("Phase 2", a);
      db.updateCard(a, { lane: "done" });
      expect(hive.updateIdea(b, { title: "Phase 2, reworded", text: "Better words.", waitsFor: [a] }).title).toBe("Phase 2, reworded");
      expect(db.getCard(b)!.waitsFor).toEqual([a]);
    });

    it("refuses a waitsFor that isn't a list of ids", async () => {
      const a = idea("A");
      for (const waitsFor of [3, "a-card", null, [3], {}]) {
        expect(await refusal(() => hive.updateIdea(a, { title: "A", text: "A.", waitsFor: waitsFor as unknown as string[] })))
          .toEqual([400, "waitsFor must be a list of card ids."]);
      }
    });
  });

  // docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md
  describe("a list of cards, of any project", () => {
    let third: TempRepo;
    let thirdProjectId: string;
    beforeEach(async () => {
      third = makeRepo();
      await hive.addProject(third.root);
      thirdProjectId = hive.board().projects.find((p) => p.path === realpathSync(third.root))!.id;
    });
    afterEach(() => third.cleanup());

    const edit = (id: string, ...waitsFor: string[]) => hive.updateIdea(id, { title: "A", text: "A, as an idea.", waitsFor });
    const OLD = "2026-01-01T00:00:00.000Z";
    const old = (id: string) => db.db.prepare("UPDATE cards SET waiting_since = ? WHERE id = ?").run(OLD, id);
    const isReady = (id: string) => hive.forYou().items.some((i) => i.card.id === id && i.kind === "ready");

    it("saves three cards of three projects, and lists them with their projects: not on main first, its own project first", () => {
      const own = cardIn("build", "Own");
      const landed = cardIn("build", "Landed");
      const far = cardIn("check", "Far", thirdProjectId);
      const near = cardIn("ideas", "Near", otherProjectId);
      const a = idea("A", landed);
      events.length = 0;
      const saved = edit(a, far, landed, near, own);
      db.updateCard(landed, { lane: "done" });
      expect(db.getCard(a)!.waitsFor).toEqual([far, landed, near, own]);
      expect(saved.waitsFor.map((l) => l.id)).toHaveLength(4);
      expect(hive.card(a).waitsFor).toEqual([
        { id: own, title: "Own", lane: "build", project: shown() },
        { id: near, title: "Near", lane: "ideas", project: shown(otherProjectId) },
        { id: far, title: "Far", lane: "check", project: shown(thirdProjectId) },
        { id: landed, title: "Landed", lane: "done", project: shown() },
      ]);
      expect(hive.board().cards.find((c) => c.id === a)!.waitsFor).toEqual(hive.card(a).waitsFor);
      // Every added card is told, and the one that stayed isn't an end that changed.
      const told = events.flatMap((e) => (e.type === "card.updated" ? [e.card.id] : []));
      expect(told).toEqual(expect.arrayContaining([a, own, near, far]));
      // Each card lists the idea with its project, in another project too.
      expect(hive.card(far).waitedBy).toEqual([{ id: a, title: "A", through: null, project: shown() }]);
    });

    it("refuses Start, and Add & start, naming every card that isn't on main, in the summary's order", async () => {
      const far = cardIn("build", "Far", thirdProjectId);
      const near = cardIn("build", "Near", otherProjectId);
      const own = cardIn("build", "Own");
      const landed = cardIn("build", "Landed");
      const a = idea("A", far, landed, near, own);
      db.updateCard(landed, { lane: "done" });
      const words = "Start waits until “Own”, “Near” and “Far” are on main.";
      expect(await refusal(() => hive.moveCard(a, "refine"))).toEqual([409, words]);
      expect(await refusal(() => hive.createAndStart(projectId, "B", "Next.", null, undefined, [far, own, near]))).toEqual([409, words]);
      expect(hive.board().cards.some((c) => c.title === "B")).toBe(false);
    });

    it("starts a refusal with the card's title when the request lists two or more, and a gone card keeps the plain words", async () => {
      const own = cardIn("build", "Own");
      const landed = cardIn("done", "Landed", otherProjectId);
      const add = (...waitsFor: string[]) => () => hive.createCard(projectId, "B", "An idea.", null, undefined, waitsFor);
      expect(await refusal(add(landed))).toEqual([409, "That card is on main already."]);
      expect(await refusal(add(own, landed))).toEqual([409, "“Landed”: That card is on main already."]);
      expect(await refusal(add(own, "no-such-card"))).toEqual([409, "That card is gone."]);
      // An edit counts every card it lists, the saved ones too, which are never refused.
      const a = idea("A", own);
      db.updateCard(own, { lane: "done" });
      expect(await refusal(() => edit(a, own, landed))).toEqual([409, "“Landed”: That card is on main already."]);
      expect(edit(a, own).waitsFor.map((l) => l.id)).toEqual([own]);
    });

    it("makes the idea ready, as a new wait, when an edit takes out the last card not on main", () => {
      const landed = cardIn("build", "Landed");
      const building = cardIn("build", "Building", otherProjectId);
      const a = idea("A", landed, building);
      db.updateCard(landed, { lane: "done" });
      old(a);
      expect(isReady(a)).toBe(false);
      edit(a, landed);
      expect(db.getCard(a)!.waitingSince > OLD).toBe(true);
      expect(isReady(a)).toBe(true);
      // Another edit of a ready idea is no new wait.
      old(a);
      edit(a, landed);
      expect(db.getCard(a)!.waitingSince).toBe(OLD);
    });

    it("starts no wait when an edit leaves a card that isn't on main, or takes out every card", () => {
      const landed = cardIn("build", "Landed");
      const building = cardIn("build", "Building");
      const other = cardIn("build", "Other", otherProjectId);
      const a = idea("A", landed, building, other);
      db.updateCard(landed, { lane: "done" });
      old(a);
      edit(a, landed, other);
      expect(db.getCard(a)!.waitingSince).toBe(OLD);
      edit(a);
      expect(db.getCard(a)!.waitingSince).toBe(OLD);
      expect(db.getCard(a)!.waitsFor).toEqual([]);
      expect(isReady(a)).toBe(false);
    });

    it("lists every project's cards to pick from, the idea's own first and the rest in Home's order, flagging a loop across projects", async () => {
      const far = cardIn("build", "Far", thirdProjectId);
      const build = cardIn("build", "Own build");
      const own = cardIn("ideas", "Own idea");
      const b = hive.createCard(otherProjectId, "B", "Another project's idea.").id;
      const a = idea("A", b);
      cardIn("done", "Landed elsewhere", thirdProjectId);
      // B's list: A waits for B, so picking A for B would make a loop.
      expect(hive.waitOptions(otherProjectId, b).options).toEqual([
        { id: own, title: "Own idea", lane: "ideas", project: shown(), loop: false },
        { id: a, title: "A", lane: "ideas", project: shown(), loop: true },
        { id: build, title: "Own build", lane: "build", project: shown(), loop: false },
        { id: far, title: "Far", lane: "build", project: shown(thirdProjectId), loop: false },
      ]);
      expect(await refusal(() => hive.updateIdea(b, { title: "B", text: "B.", waitsFor: [a] })))
        .toEqual([409, "That would make the ideas wait for each other."]);
      expect(await refusal(() => hive.updateIdea(b, { title: "B", text: "B.", waitsFor: [build, a] })))
        .toEqual([409, "“A”: That would make the ideas wait for each other."]);
      // A's own list starts with its own project's cards.
      expect(hive.waitOptions(projectId, a).options.map((o) => o.title)).toEqual(["Own idea", "Own build", "B", "Far"]);
    });

    it("keeps every saved card in the list once it's on main, a landed one that owes a step too", () => {
      const done = cardIn("build", "Done", otherProjectId);
      const owed = cardIn("build", "Owed");
      const a = idea("A", done, owed);
      db.updateCard(done, { lane: "done" });
      db.updateCard(owed, { lane: "ship", landed: { commit: "abc", subject: "Owed", base: "main", remote: false, checkout: "updated" } });
      expect(hive.waitOptions(projectId, a).options).toEqual([
        { id: owed, title: "Owed", lane: "ship", project: shown(), loop: false, landed: true },
        { id: done, title: "Done", lane: "done", project: shown(otherProjectId), loop: false },
      ]);
      expect(hive.waitOptions(projectId).options.map((o) => o.title)).toEqual(["A"]);
    });

    it("takes only a list of ids in the three bodies, dropping a second naming of one", async () => {
      const server = await new Promise<Server>((resolve) => {
        const app = express();
        app.use(express.json());
        app.use("/api", apiRouter(hive, new EventHub(), {} as ApiParts));
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
      });
      try {
        const send = async (method: string, path: string, body: unknown) => {
          const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api${path}`, {
            method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          return { status: res.status, body: (await res.json()) as any };
        };
        const x = cardIn("build", "X");
        const a = idea("A");
        db.insertChat({ id: "chat", projectId, title: "Hi", sessionId: "s" });
        const phases = [{ title: "One", text: "The first." }];
        for (const waitsFor of [x, null, 3, {}, [3], [x, null]]) {
          for (const [method, path, body] of [
            ["POST", "/cards", { projectId, title: "B", text: "B." }], ["PATCH", `/cards/${a}`, { title: "A", text: "A." }],
            ["POST", "/chats/chat/phases", { phases }],
          ] as const) {
            expect(await send(method, path, { ...body, waitsFor })).toEqual({ status: 400, body: { error: "waitsFor must be a list of card ids." } });
          }
        }
        const added = await send("POST", "/cards", { projectId, title: "B", text: "B.", waitsFor: [x, x] });
        expect(added.body.waitsFor.map((l: { id: string }) => l.id)).toEqual([x]);
        expect(db.getCard(added.body.id)!.waitsFor).toEqual([x]);
        expect((await send("PATCH", `/cards/${a}`, { title: "A", text: "A.", waitsFor: [x, x] })).status).toBe(200);
        expect(db.getCard(a)!.waitsFor).toEqual([x]);
        const made = await send("POST", "/chats/chat/phases", { phases, waitsFor: [x, a, x] });
        expect(db.getCard(made.body.cards[0].id)!.waitsFor).toEqual([x, a]);
        // An empty list is no wait: it starts, where a list with a card in it is refused.
        expect((await send("POST", "/cards", { projectId, title: "C", text: "C.", start: true, waitsFor: [x] })).status).toBe(409);
        const started = await send("POST", "/cards", { projectId, title: "C", text: "C.", start: true, waitsFor: [] });
        expect(started.body).toMatchObject({ lane: "refine", waitsFor: [] });
        await waitFor(() => hive.card(started.body.id).setup?.status === "done");
      } finally {
        server.close();
      }
    });
  });

  describe("the picker's options", () => {
    it("lists the project's cards in lane order and oldest first, without the idea and without Done, then other projects'", () => {
      const build1 = cardIn("build", "Build one");
      const refine = cardIn("refine", "Refining");
      const build2 = cardIn("build", "Build two");
      cardIn("done", "Landed");
      const elsewhere = cardIn("build", "Elsewhere", otherProjectId);
      const a = idea("A");
      const b = idea("B", a);
      expect(hive.waitOptions(projectId, a).options).toEqual([
        { id: b, title: "B", lane: "ideas", loop: true, project: shown() },
        { id: refine, title: "Refining", lane: "refine", loop: false, project: shown() },
        { id: build1, title: "Build one", lane: "build", loop: false, project: shown() },
        { id: build2, title: "Build two", lane: "build", loop: false, project: shown() },
        { id: elsewhere, title: "Elsewhere", lane: "build", loop: false, project: shown(otherProjectId) },
      ]);
      // A new idea, with nothing waiting for it: every card is a fair pick.
      expect(hive.waitOptions(projectId).options.map((o) => [o.title, o.loop])).toEqual([
        ["A", false], ["B", false], ["Refining", false], ["Build one", false], ["Build two", false], ["Elsewhere", false],
      ]);
    });

    it("keeps the idea's current card once it's in Done, and leaves out cards being deleted", () => {
      const a = cardIn("build", "Phase 1");
      const going = cardIn("build", "Going");
      const b = idea("Phase 2", a);
      db.updateCard(a, { lane: "done" });
      (hive as unknown as { deleting: Set<string> }).deleting.add(going);
      expect(hive.waitOptions(projectId, b).options).toEqual([{ id: a, title: "Phase 1", lane: "done", loop: false, project: shown() }]);
    });

    it("answers 404 for a project or idea that isn't there", async () => {
      expect((await refusal(() => hive.waitOptions("nope")))[0]).toBe(404);
      expect((await refusal(() => hive.waitOptions(projectId, "nope")))[0]).toBe(404);
    });
  });

  describe("Start while the idea waits", () => {
    it("is refused with Start's words, leaving the idea in Ideas with no branch and no moveError", async () => {
      const a = cardIn("build", "Phase 1");
      const b = idea("Phase 2", a);
      expect(await refusal(() => hive.moveCard(b, "refine"))).toEqual([409, "Start waits until “Phase 1” is on main."]);
      const card = db.getCard(b)!;
      expect(card).toMatchObject({ lane: "ideas", branch: null, worktreePath: null, moveError: null });
      expect(repo.git("branch", "--list")).not.toContain("hive/");
    });

    it("refuses Add & start with a Waits for before anything is added", async () => {
      const a = cardIn("build", "Phase 1");
      const before = db.listCards().length;
      expect(await refusal(() => hive.createAndStart(projectId, "Phase 2", "Next.", null, undefined, [a])))
        .toEqual([409, "Start waits until “Phase 1” is on main."]);
      expect(db.listCards()).toHaveLength(before);
    });

    it("moves to Refine once the card it waits for is on main, and once it's gone", async () => {
      const a = cardIn("build", "Phase 1");
      const b = idea("Phase 2", a);
      db.updateCard(a, { lane: "done" });
      await hive.moveCard(b, "refine");
      expect(db.getCard(b)!.lane).toBe("refine");

      const c = cardIn("build", "Phase 3");
      const d = idea("Phase 4", c);
      db.updateCard(c, { lane: "done" });
      db.deleteCard(c);
      await hive.moveCard(d, "refine");
      expect(db.getCard(d)!.lane).toBe("refine");
    });

    it("sends a waiting idea's card.updated with the card it waits for, so its chip follows", () => {
      const a = cardIn("build", "Phase 1");
      const b = idea("Phase 2", a);
      events.length = 0;
      (hive as unknown as { emitCard(id: string): void }).emitCard(a);
      expect(events.map((e) => (e.type === "card.updated" ? e.card.id : e.type))).toEqual([a, b]);
    });
  });

  describe("ready, on Home", () => {
    it("lists an idea whose card is on main as ready, with Start and its text", () => {
      const a = cardIn("build", "Phase 1");
      const b = idea("Phase 2", a);
      expect(hive.forYou().items.map((i) => i.card.id)).not.toContain(b);
      db.updateCard(a, { lane: "done" });
      const entry = hive.forYou().items.find((i) => i.card.id === b)!;
      expect(entry).toMatchObject({
        kind: "ready", text: "“Phase 1” is on main. Start it when you're ready.", idea: "Phase 2, as an idea.",
      });
      expect(entry.actions.map((action) => [action.id, action.enabled])).toEqual([["start", true]]);
    });

    it("says the card is on main when it's gone", () => {
      const a = cardIn("done", "Phase 1");
      const b = idea("Phase 3");
      db.updateCard(b, { waitsFor: [a] });
      db.deleteCard(a);
      expect(hive.forYou().items.find((i) => i.card.id === b)?.text)
        .toBe("The card it waited for is on main. Start it when you're ready.");
    });

    it("leaves out an idea that still waits, one whose link was cleared, and one with no link", () => {
      const a = cardIn("build", "Phase 1");
      const waiting = idea("Waiting", a);
      const cleared = cardIn("build", "Landed");
      const c = idea("Cleared", cleared);
      db.updateCard(cleared, { lane: "done" });
      hive.updateIdea(c, { title: "Cleared", text: "No link now.", waitsFor: [] });
      idea("Plain");
      expect(hive.forYou().items.filter((i) => i.card.lane === "ideas").map((i) => i.card.id)).toEqual([]);
      expect(waiting).toBeTruthy();
    });

    it("gives every other entry no idea text", () => {
      const a = cardIn("tryit", "Trying");
      db.updateCard(a, { state: "needs-you" });
      expect(hive.forYou().items.find((i) => i.card.id === a)!.idea).toBeNull();
    });
  });

  describe("the product owner reads the earlier card", () => {
    async function startAfter(a: string) {
      const b = idea("Phase 2", a);
      db.updateCard(a, { lane: "done", specPath: "docs/specs/2026-12-01-phase-1.md" });
      await hive.moveCard(b, "refine");
      return runner.last.request.message;
    }

    it("names the spec's path and your Try it feedback, oldest first", async () => {
      const a = cardIn("build", "Phase 1");
      db.addEvent(a, "feedback", { text: "The list is too long." }, "f1", "2026-12-01T10:00:00.000Z");
      db.addEvent(a, "feedback", { text: "Sort it by name." }, "f2", "2026-12-01T11:00:00.000Z");
      const message = await startAfter(a);
      expect(message).toContain("This idea waited for “Phase 1”, which is now on main.");
      expect(message).toContain("Its spec is at docs/specs/2026-12-01-phase-1.md in your worktree, which was branched from that main.");
      expect(message).toContain("- The list is too long.\n- Sort it by name.");
      expect(message).toContain("Read them before you write the brief: what the person learned trying it may change this idea.");
    });

    it("says you accepted it without feedback when there was none", async () => {
      const message = await startAfter(cardIn("build", "Phase 1"));
      expect(message).toContain("(You accepted it without feedback.)");
    });

    // docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, The product owner's first message
    it("has one paragraph for each card, and the command that reads another project's spec", async () => {
      const own = cardIn("build", "Own");
      const far = cardIn("build", "Far", otherProjectId);
      const unstored = cardIn("build", "Unstored", otherProjectId);
      const specless = cardIn("build", "Specless", otherProjectId);
      const deleted = cardIn("done", "Deleted");
      db.addEvent(far, "feedback", { text: "Too slow." }, "f1");
      const b = idea("Phase 2");
      db.updateCard(b, { waitsFor: [deleted, specless, unstored, far, own] });
      db.deleteCard(deleted);
      const landed = { subject: "s", base: "main", remote: false, checkout: "updated" };
      db.updateCard(own, { lane: "done", specPath: "docs/specs/own.md", landed: { ...landed, commit: "0wn" } });
      db.updateCard(far, { lane: "done", specPath: "docs/specs/far.md", landed: { ...landed, commit: "abc1234" } });
      db.updateCard(unstored, { lane: "done", specPath: "docs/specs/unstored.md" });
      db.updateCard(specless, { lane: "done", landed: { ...landed, commit: "def5678" } });
      await hive.moveCard(b, "refine");
      const message = runner.last.request.message;
      const { name, path } = hive.board().projects.find((p) => p.id === otherProjectId)!;
      const said = "What the person said trying it in Try it, oldest first:";
      const read = "Read them before you write the brief: what the person learned trying it may change this idea.";
      const repoLine = "That's another repo: don't change anything in it.";
      expect(message).toContain([
        // Its own project's reads as it always has, and comes first.
        `This idea waited for “Own”, which is now on main. Its spec is at docs/specs/own.md in your worktree, which was branched from that main. ${said}`,
        "(You accepted it without feedback.)", read, "",
        `This idea waited for “Specless”, a card of the project ${name}, which is now on main there. ${repoLine} ${said}`,
        "(You accepted it without feedback.)", read, "",
        `This idea waited for “Unstored”, a card of the project ${name}, which is now on main there. Its spec is at ${join(path, "docs/specs/unstored.md")}. ${repoLine} ${said}`,
        "(You accepted it without feedback.)", read, "",
        `This idea waited for “Far”, a card of the project ${name}, which is now on main there. Read its spec with \`git -C "${path}" show abc1234:docs/specs/far.md\`. ${repoLine} ${said}`,
        "- Too slow.", read, "",
      ].join("\n"));
      expect(message.match(/This idea waited for/g)).toHaveLength(4);
      await waitFor(() => hive.card(b).setup?.status === "done");
    });

    it("has no paragraph when the card it waited for is gone", async () => {
      const a = cardIn("done", "Phase 1");
      const b = idea("Phase 2");
      db.updateCard(b, { waitsFor: [a] });
      db.deleteCard(a);
      await hive.moveCard(b, "refine");
      expect(runner.last.request.message).not.toContain("This idea waited for");
      await waitFor(() => hive.card(b).setup?.status === "done");
    });
  });
});

// docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, Park: the one check behind the wait line's link,
// Park's question, its note and what Park sets as the idea's Waits for.
describe("parkWaitTarget", () => {
  let db: HiveDb;
  const row = (id: string, lane: Lane, projectId = "p", waitsFor: string[] = []): Parameters<HiveDb["insertCard"]>[0] => ({
    id, projectId, title: id, ideaTitle: id, ideaText: "An idea.", lane, state: "needs-you", branch: null, worktreePath: null,
    brief: null, moveError: null, specPath: null, reviewedSpecHash: null, reviewApplying: false, plan: null, build: null,
    check: null, setup: null, port: null, feedback: null, appStopped: false, landing: null, landed: null,
    shipAfterCheck: false, waitsFor,
  });
  const target = (pick: string, ideaId: string, deleting: ReadonlySet<string> = new Set()) =>
    parkWaitTarget(pick, { ideaId, projectId: "p", cards: db.listCards() as CardRow[], deleting })?.id ?? null;

  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertProject({ id: "q", name: "other", path: "/other", trustWarning: false, color: "green", icon: "anchor", notify: true });
    db.insertCard(row("parked", "plan"));
    db.insertCard(row("building", "build"));
    db.insertCard(row("landed", "done"));
    db.insertCard(row("elsewhere", "build", "q"));
    db.insertCard(row("after", "ideas", "p", ["parked"]));
  });
  afterEach(() => db.close());

  it("gives a card still under way, and one that landed meanwhile", () => {
    expect(target("building", "parked")).toBe("building");
    expect(target("landed", "parked")).toBe("landed");
  });

  it("gives nothing for a gone card, one being deleted, another project's card, itself, or a loop", () => {
    expect(target("no-such-card", "parked")).toBeNull();
    expect(target("building", "parked", new Set(["building"]))).toBeNull();
    expect(target("elsewhere", "parked")).toBeNull();
    expect(target("parked", "parked")).toBeNull();
    expect(target("after", "parked")).toBeNull();
  });
});
