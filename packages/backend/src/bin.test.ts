// The bin for deleted cards (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md), driven through a fake runner on a
// throwaway repo. Deleting for good is delete.test.ts's.
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent, Question } from "@hive/shared";
import { createApp } from "./app";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { Notifier, Presence } from "./notifications";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, FakeSender, FakeSounds, FakeUsageSource, makeRepo, makeSpecFormat, waitFor, type TempRepo } from "./testing";
import { UsageService } from "./usage";
import { SubscriptionStore } from "./usage/subscriptions";

const questions: Question[] = [{
  question: "Per printer or all?", header: "Scope", multiSelect: false,
  options: [{ label: "Per printer", description: "" }, { label: "All printers", description: "" }],
}];

describe("the bin", { timeout: 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let other: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let events: HiveEvent[];
  let logs: string[];
  let projectId: string;
  let otherId: string;

  const role = (name: string): Role => ({ name, model: "opus", kind: "work", instructions: `Be the ${name}.` });
  const newHive = (opts: { binMs?: number } = {}) => {
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    return new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: (line) => logs.push(line), specFormatDir: format.dir,
      today: () => "2026-12-24", apps: fakeApps(), ports: fakePorts(), ...opts,
    });
  };

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    runner.holdSetup = true;
    format = makeSpecFormat();
    repo = makeRepo();
    other = makeRepo();
    events = [];
    logs = [];
    hive = newHive();
    await hive.addProject(repo.root);
    projectId = hive.board().projects[0]!.id;
    await hive.addProject(other.root);
    otherId = hive.board().projects.find((p) => p.id !== projectId)!.id;
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    other.cleanup();
    format.cleanup();
    db.close();
  });

  const idea = (title: string, waitsFor: string[] = [], project = projectId) =>
    hive.createCard(project, title, "An idea.", null, undefined, waitsFor).id;
  const onBoard = (id: string) => hive.board().cards.some((c) => c.id === id);
  const counts = () => events.flatMap((e) => (e.type === "bin.updated" ? [e.count] : []));
  async function refusal(call: () => unknown): Promise<[number, string]> {
    try {
      await call();
    } catch (error) {
      const e = error as { status: number; message: string };
      return [e.status, e.message];
    }
    throw new Error("It wasn't refused.");
  }
  /** A card in Refine whose product owner's first turn runs, its setup done or still running. */
  async function inRefine(title = "Font", opts: { setup?: "running" } = {}) {
    const setups = runner.setupTurns.length;
    const id = idea(title);
    await hive.moveCard(id, "refine");
    const po = () => runner.turns.find((t) => t.request.role.name === "product-owner" && db.getSession(t.request.sessionId)?.cardId === id);
    await waitFor(() => runner.setupTurns.length > setups && !!po());
    if (opts.setup !== "running") {
      await runner.setupTurns.at(-1)!.end({ kind: "ok", report: {
        status: "done", blockedReason: null, installed: "npm install", start: [], test: "npm test", shared: [], notes: "",
      } });
      await waitFor(() => hive.card(id).setup?.status === "done");
    }
    po()!.handlers.onSessionCreated();
    return { id, po: po()! };
  }

  it("takes a card off every page for an hour, and keeps its worktree, branch and history", async () => {
    const { id, po } = await inRefine();
    const before = hive.card(id);
    const { entry } = await hive.binCard(id);
    expect(entry).toMatchObject({
      card: { id, title: "Font", lane: "refine", onMain: false }, stopped: "product owner", paused: true, branches: [before.branch], ideas: [],
    });
    expect(Date.parse(entry.goesAt) - Date.parse(entry.binnedAt)).toBe(3_600_000);
    expect(onBoard(id)).toBe(false);
    expect(hive.forYou().items.some((i) => i.card.id === id)).toBe(false);
    expect(hive.inBin(id)).toBe(true);
    expect(hive.bin()).toEqual([entry]);
    expect(events.some((e) => e.type === "card.deleted" && e.cardId === id)).toBe(true);
    expect(counts()).toEqual([1]);
    // Nothing of it runs, and nothing of it is gone.
    expect(hive.card.bind(hive, id)).toThrow("No such card.");
    expect(po.interrupted).toBe(true);
    expect(existsSync(before.worktreePath!)).toBe(true);
    expect(repo.git("branch", "--list", before.branch!)).toContain(before.branch!);
    expect(await refusal(() => hive.binCard(id))).toEqual([404, "No such card."]);
  });

  it("restores a card whose turn it stopped as paused, and Resume carries on in the same session", async () => {
    const { id, po } = await inRefine();
    await hive.binCard(id);
    const { card } = hive.restore(id);
    expect(card).toMatchObject({ id, lane: "refine", state: "paused", paused: { stopped: "product owner" } });
    expect(onBoard(id)).toBe(true);
    expect(hive.bin()).toEqual([]);
    expect(counts()).toEqual([1, 0]);
    const turns = runner.turns.length;
    await hive.resume(id);
    await waitFor(() => runner.turns.length === turns + 1);
    expect(runner.last.request.sessionId).toBe(po.request.sessionId);
    expect(await refusal(() => hive.restore(id))).toEqual([404, "It isn't in the bin any more."]);
  });

  it("restores a card that waited for you as it was, its question still open", async () => {
    const { id, po } = await inRefine();
    void po.handlers.canUseTool("AskUserQuestion", { questions }, new AbortController().signal).catch(() => undefined);
    await waitFor(() => hive.card(id).pending !== null);
    await hive.binCard(id);
    expect(hive.forYou().items).toEqual([]);
    expect(hive.restore(id).card).toMatchObject({ state: "needs-you", paused: null });
    expect(hive.card(id).pending).toMatchObject({ kind: "question" });
    expect(hive.forYou().items.map((i) => i.card.id)).toEqual([id]);
  });

  it("keeps a card you had paused paused", async () => {
    const { id, po } = await inRefine();
    await po.end();
    await hive.pause(id);
    expect((await hive.binCard(id)).entry.paused).toBe(true);
    expect(hive.restore(id).card.state).toBe("paused");
  });

  it("ends a setup that runs, and gives the next one its turn", async () => {
    const first = await inRefine("First", { setup: "running" });
    const second = idea("Second");
    await hive.moveCard(second, "refine");
    const setups = runner.setupTurns.length;
    await hive.binCard(first.id);
    await waitFor(() => runner.setupTurns.length === setups + 1);
    hive.restore(first.id);
    expect(hive.card(first.id).setup).toMatchObject({ status: "failed" });
  });

  it("takes its project's waiting ideas along, frees another project's, and Restore undoes both", async () => {
    const base = idea("Base");
    const next = idea("Next", [base]);
    const last = idea("Last", [next]);
    const far = idea("Far", [base], otherId);
    expect(await refusal(() => hive.binCard(base, [next]))).toEqual([409, "The ideas that wait for this card changed. Look again before you delete."]);
    const { entry } = await hive.binCard(base, [next, last]);
    expect(entry.ideas.map((i) => i.title)).toEqual(["Next", "Last"]);
    expect(hive.board().cards.map((c) => c.id)).toEqual([far]);
    expect(hive.card(far).waitsFor).toEqual([]);
    // One card in the bin, whatever went with it.
    expect(counts()).toEqual([1]);
    expect(await refusal(() => hive.restore(next))).toEqual([404, "It isn't in the bin any more."]);
    hive.restore(base);
    expect(hive.board().cards.map((c) => c.id).sort()).toEqual([base, next, last, far].sort());
    expect(hive.card(next).waitsFor.map((w) => w.id)).toEqual([base]);
    expect(hive.card(far).waitsFor.map((w) => w.id)).toEqual([base]);
  });

  it("doesn't give a wait back to an idea that has started meanwhile", async () => {
    const base = idea("Base");
    const far = idea("Far", [base], otherId);
    await hive.binCard(base);
    await hive.moveCard(far, "refine");
    hive.restore(base);
    expect(hive.card(far).waitsFor).toEqual([]);
  });

  // docs/changelog/2026-12-24-pieces-that-met.md
  it("doesn't bring an idea back ready because the card it waited for was dropped meanwhile", async () => {
    const base = idea("Base");
    const next = idea("Next", [base]);
    await hive.moveCard(base, "refine");
    await hive.binCard(next);
    await hive.drop(base);
    hive.restore(next);
    expect(hive.card(next).waitsFor).toEqual([]);
    expect(hive.forYou().items.some((item) => item.card.id === next)).toBe(false);
  });

  it("gives the wait back to an idea that is in the bin itself", async () => {
    const base = idea("Base");
    const far = idea("Far", [base], otherId);
    await hive.binCard(base);
    await hive.binCard(far);
    hive.restore(base);
    hive.restore(far);
    expect(hive.card(far).waitsFor.map((w) => w.id)).toEqual([base]);
  });

  it("restores an idea only after the card it waits for", async () => {
    const base = idea("Base");
    const next = idea("Next", [base]);
    await hive.binCard(next);
    await hive.binCard(base);
    expect(await refusal(() => hive.restore(next))).toEqual([409, "Restore “Base” first: this idea waits for it."]);
    hive.restore(base);
    hive.restore(next);
    expect(hive.card(next).waitsFor.map((w) => w.id)).toEqual([base]);
  });

  it("deletes for good: the worktree, the branch and every row, with the ideas that went along", async () => {
    const { id } = await inRefine();
    const { branch, worktreePath } = hive.card(id);
    const next = idea("Next", [id]);
    await hive.binCard(id, [next]);
    expect(await hive.deleteForGood(id)).toEqual({ left: [] });
    expect(db.listCards({ binned: true })).toEqual([]);
    expect(existsSync(worktreePath!)).toBe(false);
    expect(repo.git("branch", "--list", branch!).trim()).toBe("");
    expect(counts()).toEqual([1, 0]);
    expect(await refusal(() => hive.restore(id))).toEqual([404, "It isn't in the bin any more."]);
  });

  it("empties the bin, and leaves every card outside it", async () => {
    const kept = idea("Kept");
    const gone = [idea("A"), idea("B")];
    for (const id of gone) await hive.binCard(id);
    await hive.emptyBin();
    expect(db.listCards({ binned: true }).map((c) => c.id)).toEqual([kept]);
  });

  it("deletes for good when the hour is up, also when it ran out while the hive was down", async () => {
    hive.close();
    hive = newHive({ binMs: 40 });
    const soon = idea("Soon");
    await hive.binCard(soon);
    await waitFor(() => !db.getCard(soon, { binned: true }));

    const later = idea("Later");
    await hive.binCard(later);
    hive.close();
    db.setBinned(later, [], { at: new Date(Date.now() - 7_200_000).toISOString(), staysPaused: false, freed: [] });
    hive = newHive();
    hive.recoverAfterRestart();
    await waitFor(() => !db.getCard(later, { binned: true }));
  });

  it("starts nothing of a binned card after a restart, and keeps its hour", async () => {
    const { id } = await inRefine();
    await hive.binCard(id);
    hive.close();
    runner = new FakeRunner();
    hive = newHive();
    hive.recoverAfterRestart();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(runner.turns).toHaveLength(0);
    expect(hive.bin().map((e) => e.card.id)).toEqual([id]);
    expect(hive.restore(id).card.state).toBe("paused");
  });

  it("goes with its project, for good", async () => {
    const id = idea("Gone");
    await hive.binCard(id);
    await hive.removeProject(projectId);
    expect(db.listCards({ binned: true })).toEqual([]);
    expect(hive.bin()).toEqual([]);
  });

  it("answers over the API, and says a binned card is in the bin", async () => {
    const id = idea("Font");
    const hub = new EventHub();
    const chats = new ProjectChats({ db, hub, runner, role });
    const usage = new UsageService({ source: new FakeUsageSource(), hub, subscriptions: new SubscriptionStore(db) });
    const presence = new Presence();
    const notifier = new Notifier({
      hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [5173], hivePort: 4317, log: () => {},
    });
    // The guard needs the real port, which is only known once listening.
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    server.on("request", createApp(hive, hub, { ports: [port], chats, usage, notifier, presence }));
    try {
      const at = `http://127.0.0.1:${port}/api`;
      const send = async (method: string, path: string) => {
        const res = await fetch(at + path, { method, headers: { "content-type": "application/json" } });
        return [res.status, await res.json()] as [number, any];
      };
      expect(await send("DELETE", `/cards/${id}`)).toMatchObject([200, { entry: { card: { id } } }]);
      expect(await send("GET", `/cards/${id}`)).toEqual([404, { error: "This card is in the bin." }]);
      expect(await send("GET", "/bin")).toMatchObject([200, [{ card: { id } }]]);
      expect(await send("POST", `/bin/${id}/restore`)).toMatchObject([200, { card: { id, lane: "ideas" } }]);
      expect(await send("DELETE", `/bin/${id}`)).toEqual([404, { error: "It isn't in the bin any more." }]);
      await send("DELETE", `/cards/${id}`);
      expect(await send("DELETE", "/bin")).toEqual([200, { left: [] }]);
      expect(await send("GET", `/cards/${id}`)).toEqual([404, { error: "No such card." }]);
    } finally {
      notifier.close();
      server.close();
    }
  });
});
