// The Land on main queue (docs/specs/2026-11-29-queue-land-on-main.md), driven through a fake runner on a throwaway repo
// with a bare repo as its origin. Cards are put straight into Ship, each on a branch of its own with one commit, so a
// test is about the queue and not the lanes before it. A landing is held in flight by leaving its committer turn open.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SetupReport } from "@hive/shared";
import { HiveDb, type CardRow } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, queuePlaces, type GitService } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role } from "./sessions/types";
import {
  addOrigin, FakeProbe, FakeRunner, makeRepo, makeSpecFormat, settle, waitFor, type TempRepo, waitsOnYou,
} from "./testing";

const sh = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();

const setup: SetupReport = {
  status: "done", reason: null, copied: [], leftOut: [], installed: "", start: [], test: "", shared: [], notes: "",
};
const report = (subject: string) => ({ status: "done", blockedReason: null, subject, body: "" });
const PRESSING = "Land on main is still checking this card. Try again in a moment.";

/** A promise the test resolves when it chooses. */
function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

// Several landings in a row, each fetching, squashing and pushing with real git, outrun vitest's default 5 seconds on a
// busy machine.
// Windows: a card queued behind another took up to 70.8 s beside three other full suites, so 2× that, rounded up
// (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
describe("the Land on main queue", { timeout: process.platform === "win32" ? 150_000 : 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let base: string;
  let bare: string;
  let projectId: string;
  let n = 0;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "committer" ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = (gitDep: GitService = git) =>
    new Hive({
      db, hub: new EventHub(), git: gitDep, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-11-29", ports: fakePorts(), apps: fakeApps(),
    });

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    // Each landing fetches, and git's detached auto-maintenance after a fetch would still be writing in the repo while
    // the test removes it.
    repo.git("config", "maintenance.auto", "false");
    repo.git("config", "gc.auto", "0");
    base = mkdtempSync(join(tmpdir(), "hive-queue-"));
    bare = join(base, "origin.git");
    addOrigin(repo.root, bare);
    hive = newHive();
    await hive.addProject(repo.root);
    projectId = hive.board().projects[0]!.id;
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    rmSync(base, { recursive: true, force: true });
    db.close();
  });

  const committers = () => runner.turns.filter((t) => t.request.role.name === "committer");
  const shipChat = (id: string) =>
    db.chatFor(id, "ship").map((c) => (c.kind === "message" ? c.text : `ERROR ${c.message} [${c.actions.join(",")}]`));
  const forYouIds = () => hive.forYou().items.map((i) => i.card.id);
  const originLog = () => sh(bare, "log", "--format=%s", "main").split("\n");

  /** A card in Ship, or in `lane`, whose branch writes `content` to `file`. */
  function inShip(file: string, content: string, lane: "ship" | "tryit" = "ship"): { id: string; worktree: string } {
    const card = hive.createCard(projectId, `Change ${file}`, `Write ${file}.`);
    const branch = `hive/q${++n}`;
    const worktree = join(base, `q${n}`);
    repo.git("worktree", "add", "-q", "-b", branch, worktree, "main");
    writeFileSync(join(worktree, file), content);
    sh(worktree, "add", "-A");
    sh(worktree, "commit", "-q", "-m", `write ${file}`);
    db.updateCard(card.id, { lane, state: "needs-you", worktreePath: worktree, branch, setup });
    return { id: card.id, worktree };
  }

  /** Ends the `index`th committer turn (0-based) once it has started, with `subject` as the message. */
  async function commit(index: number, subject: string) {
    await waitFor(() => committers().length > index);
    await committers()[index]!.end({ kind: "ok", report: report(subject) });
  }

  /** Three cards in Ship; the first lands and is held at its committer, and the other two are queued behind it. */
  async function threeQueued(files: [string, string][] = [["a.txt", "a\n"], ["b.txt", "b\n"], ["c.txt", "c\n"]]) {
    const [a, b, c] = files.map(([file, content]) => inShip(file, content)) as [ReturnType<typeof inShip>, ReturnType<typeof inShip>, ReturnType<typeof inShip>];
    await hive.land(a.id, {});
    await waitFor(() => committers().length === 1);
    await hive.land(b.id, {});
    await hive.land(c.id, {});
    return { a, b, c };
  }

  it("lands three cards in the order you pressed, each on top of the last, with no merge commits", async () => {
    const { a, b, c } = await threeQueued();
    expect(hive.card(a.id)).toMatchObject({ state: "working", landing: true, queuePlace: null });
    expect(hive.card(b.id)).toMatchObject({ state: "working", landing: false, queuePlace: 1 });
    expect(hive.card(c.id)).toMatchObject({ state: "working", landing: false, queuePlace: 2 });
    expect(hive.board().cards.filter((x) => x.queuePlace !== null).map((x) => [x.id, x.queuePlace])).toEqual([[b.id, 1], [c.id, 2]]);
    expect(shipChat(b.id).at(-1)).toBe("Queued to land on main: 1st in line.");
    expect(shipChat(c.id).at(-1)).toBe("Queued to land on main: 2nd in line.");
    expect(forYouIds()).not.toContain(b.id);
    expect(forYouIds()).not.toContain(c.id);

    await commit(0, "Land A");
    await waitFor(() => hive.card(a.id).lane === "done");
    await waitFor(() => committers().length === 2);
    expect(hive.card(b.id)).toMatchObject({ landing: true, queuePlace: null, state: "working" });
    expect(hive.card(c.id).queuePlace).toBe(1);
    expect(shipChat(b.id)).toContain("Its turn came: landing now.");

    await commit(1, "Land B");
    await waitFor(() => hive.card(b.id).lane === "done");
    await commit(2, "Land C");
    await waitFor(() => hive.card(c.id).lane === "done");
    expect(shipChat(c.id)).toContain("Its turn came: landing now.");

    expect(originLog()).toEqual(["Land C", "Land B", "Land A", "init"]);
    expect(sh(bare, "rev-list", "--merges", "main")).toBe("");
    expect(sh(bare, "rev-list", "--count", "main")).toBe("4");
  });

  it("sends every queued card its new place when the queue moves", async () => {
    const hub = new EventHub();
    hive.close();
    hive = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-11-29", ports: fakePorts(), apps: fakeApps(),
    });
    const places: [string, number | null][] = [];
    hub.subscribe((e) => e.type === "card.updated" && places.push([e.card.id, e.card.queuePlace]));
    const { c } = await threeQueued();
    places.length = 0;
    await commit(0, "Land A");
    await waitFor(() => committers().length === 2);
    expect(places).toContainEqual([c.id, 1]);
  });

  it("refuses to prepare the worktree again while the card lands or waits its turn", async () => {
    const [a, b] = [inShip("a.txt", "a\n"), inShip("b.txt", "b\n")];
    await hive.land(a.id, {});
    await hive.land(b.id, {});
    expect(() => hive.setupAgain(a.id)).toThrow(/The card is landing/);
    expect(() => hive.setupAgain(b.id)).toThrow(/queued to land on main/);
    await commit(0, "Write a");
    await commit(1, "Write b");
    await waitFor(() => hive.card(b.id).lane === "done");
  });

  it("takes a card out with Leave the queue, and the card ahead of it still lands next", async () => {
    const { a, b, c } = await threeQueued();
    const left = await hive.leaveQueue(c.id);
    expect(left).toMatchObject({ state: "needs-you", queuePlace: null });
    expect(shipChat(c.id).at(-1)).toBe("Left the queue.");
    expect(db.getCard(c.id)!.queueTicket).toBeNull();
    const entry = hive.forYou().items.find((i) => i.card.id === c.id);
    expect(entry?.actions.map((x) => x.id)).toContain("land");
    expect(hive.card(b.id).queuePlace).toBe(1);

    await expect(hive.leaveQueue(c.id)).rejects.toMatchObject({ status: 409, message: "The card isn't queued." });
    await expect(hive.leaveQueue(a.id)).rejects.toMatchObject({ status: 409, message: "The card is landing." });

    await commit(0, "Land A");
    await waitFor(() => hive.card(a.id).lane === "done");
    await commit(1, "Land B");
    await waitFor(() => hive.card(b.id).lane === "done");
    await settle();
    expect(committers()).toHaveLength(2);
    expect(hive.card(c.id)).toMatchObject({ lane: "ship", state: "needs-you" });
    expect(originLog()).toEqual(["Land B", "Land A", "init"]);
  });

  it("sends a queued card that conflicts to Build, and the card behind it lands", async () => {
    const { a, b, c } = await threeQueued([["app.txt", "from A\n"], ["app.txt", "from B\n"], ["c.txt", "c\n"]]);
    await commit(0, "Land A");
    await waitFor(() => hive.card(a.id).lane === "done");
    await waitFor(() => hive.card(b.id).lane === "build");
    expect(hive.card(b.id)).toMatchObject({ shipAfterCheck: true, queuePlace: null });
    expect(shipChat(b.id).join("\n")).toMatch(/Back to Build: Landing on main stopped on conflicts with origin\/main in app\.txt/);

    await commit(1, "Land C");
    await waitFor(() => hive.card(c.id).lane === "done");
    expect(originLog()).toEqual(["Land C", "Land A", "init"]);
  });

  describe("a check that fails when the card's turn comes", () => {
    it("stops a card with uncommitted work, and the next card starts", async () => {
      const { a, b, c } = await threeQueued();
      writeFileSync(join(b.worktree, "notes.txt"), "scratch\n");
      await commit(0, "Land A");
      await waitFor(() => waitsOnYou(hive.card(b.id)));
      expect(shipChat(b.id).at(-1)).toBe(
        "ERROR Landing didn't start: the card's worktree has uncommitted work that wouldn't land. Discard it, or send the card back. [retry]",
      );
      expect(db.getCard(b.id)!.queueTicket).toBeNull();
      expect(hive.card(b.id).landing).toBe(false);
      expect(forYouIds()).toContain(b.id);
      await commit(1, "Land C");
      await waitFor(() => hive.card(c.id).lane === "done");
      expect(hive.card(a.id).lane).toBe("done");
    });

    it("stops every queued card in turn on unpushed commits on your main", async () => {
      const { b, c } = await threeQueued();
      writeFileSync(join(repo.root, "local.txt"), "mine\n");
      repo.git("add", "-A");
      repo.git("commit", "-q", "-m", "local only");
      await commit(0, "Land A");
      await waitFor(() => waitsOnYou(hive.card(c.id)));
      const line = "ERROR Landing didn't start: your local main has 1 commit that isn't on origin. Push them first, then press Retry. [retry]";
      expect(shipChat(b.id).at(-1)).toBe(line);
      expect(shipChat(c.id).at(-1)).toBe(line);
      expect(committers()).toHaveLength(1);
    });

    it("stops a card when, without a remote, your checkout has main checked out with uncommitted changes", async () => {
      repo.git("remote", "remove", "origin");
      const { b, c } = await threeQueued();
      writeFileSync(join(repo.root, "app.txt"), "your edit\n");
      await commit(0, "Land A");
      await waitFor(() => waitsOnYou(hive.card(b.id)) && !!shipChat(b.id).at(-1)?.startsWith("ERROR"));
      expect(shipChat(b.id).at(-1)).toBe(
        "ERROR Landing didn't start: your checkout has main checked out with uncommitted changes, and without a remote " +
        "main can only move through it. Commit or stash them, then press Retry. [retry]",
      );
      // The queue moves on to C, which stops on the same check. Its git runs in C's worktree under the test's folder, so
      // wait for it before the folder goes (EPERM on Windows, docs/changelog/2026-12-16-tests-pass-under-load-on-windows.md).
      await waitFor(() => waitsOnYou(hive.card(c.id)) && !!shipChat(c.id).at(-1)?.startsWith("ERROR"));
    });

    it("turns a git error at the card's turn into its line, and the queue moves on", async () => {
      let failFor: string | null = null;
      const flaky: GitService = {
        ...git,
        worktreeStatus: async (worktree: string) => {
          if (worktree === failFor) throw new Error("git status broke");
          return git.worktreeStatus(worktree);
        },
      };
      hive.close();
      hive = newHive(flaky);
      const { b, c } = await threeQueued();
      failFor = b.worktree;
      await commit(0, "Land A");
      await waitFor(() => waitsOnYou(hive.card(b.id)));
      expect(shipChat(b.id).at(-1)).toBe("ERROR Landing didn't start: git status broke. [retry]");
      expect(db.getCard(b.id)!.queueTicket).toBeNull();
      await commit(1, "Land C");
      await waitFor(() => hive.card(c.id).lane === "done");
    });
  });

  it("puts a Retry pressed while another card lands at the back of the queue, so its error line offers nothing", async () => {
    const a = inShip("a.txt", "a\n");
    const b = inShip("b.txt", "b\n");
    db.addEvent(b.id, "error", { message: "The push was refused.", actions: ["retry", "back-to-build"], lane: "ship" }, randomUUID());
    await hive.land(a.id, {});
    await waitFor(() => committers().length === 1);
    await hive.retry(b.id);
    expect(hive.card(b.id)).toMatchObject({ state: "working", queuePlace: 1 });
    expect(hive.card(b.id).chat.at(-1)).toMatchObject({ kind: "message", text: "Queued to land on main: 1st in line." });
    await expect(hive.backToBuild(b.id)).rejects.toMatchObject({ status: 409 });
    await commit(0, "Land A");
    await commit(1, "Land B");
    await waitFor(() => hive.card(b.id).lane === "done");
  });

  it("discards at the press with Discard them and land, so the queued card waits in a clean worktree", async () => {
    const a = inShip("a.txt", "a\n");
    const b = inShip("b.txt", "b\n");
    writeFileSync(join(b.worktree, "notes.txt"), "scratch\n");
    await hive.land(a.id, {});
    await waitFor(() => committers().length === 1);
    await expect(hive.land(b.id, {})).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/uncommitted work/) });
    await hive.land(b.id, { discard: true });
    expect(await git.worktreeStatus(b.worktree)).toEqual([]);
    expect(shipChat(b.id).slice(-2)).toEqual([
      "Discarded the uncommitted work in the card's worktree.", "Queued to land on main: 1st in line.",
    ]);
    await commit(0, "Land A");
    await commit(1, "Land B");
    await waitFor(() => hive.card(b.id).lane === "done");
    expect(sh(bare, "ls-tree", "--name-only", "main")).not.toContain("notes.txt");
  });

  it("refuses a second Land on main on a queued card", async () => {
    const { b } = await threeQueued();
    await expect(hive.land(b.id, {})).rejects.toMatchObject({ status: 409, message: "The card is already queued to land." });
  });

  it("takes a card out of the queue with Back to Try it, and renumbers the rest", async () => {
    const { a, b, c } = await threeQueued();
    await hive.backToTryIt(b.id);
    expect(hive.card(b.id)).toMatchObject({ lane: "tryit", state: "needs-you", queuePlace: null });
    expect(db.getCard(b.id)!.queueTicket).toBeNull();
    expect(hive.card(c.id).queuePlace).toBe(1);
    await commit(0, "Land A");
    await waitFor(() => hive.card(a.id).lane === "done");
    await commit(1, "Land C");
    await waitFor(() => hive.card(c.id).lane === "done");
  });

  it("takes a deleted card out of the queue, and renumbers the rest", async () => {
    const { a, b, c } = await threeQueued();
    await hive.deleteCard(b.id);
    expect(hive.card(c.id).queuePlace).toBe(1);
    await commit(0, "Land A");
    await waitFor(() => hive.card(a.id).lane === "done");
    await commit(1, "Land C");
    await waitFor(() => hive.card(c.id).lane === "done");
  });

  it("refuses Land on main, Delete and Back to Try it while a press is still checking the card", async () => {
    const held = gate();
    let holdFor: string | null = null;
    const slow: GitService = {
      ...git,
      worktreeStatus: async (worktree: string) => {
        if (worktree === holdFor) await held.promise;
        return git.worktreeStatus(worktree);
      },
    };
    hive.close();
    hive = newHive(slow);
    const b = inShip("b.txt", "b\n");
    holdFor = b.worktree;
    const press = hive.land(b.id, {});
    await expect(hive.land(b.id, {})).rejects.toMatchObject({ status: 409, message: PRESSING });
    await expect(hive.deleteCard(b.id)).rejects.toMatchObject({ status: 409, message: PRESSING });
    await expect(hive.backToTryIt(b.id)).rejects.toMatchObject({ status: 409, message: PRESSING });
    holdFor = null;
    held.open();
    await press;
    expect(hive.card(b.id)).toMatchObject({ state: "working", landing: true, queuePlace: null });
    await commit(0, "Land B");
    await waitFor(() => hive.card(b.id).lane === "done");
  });

  // docs/changelog/2026-12-10-upstream-through-013e445.md: Accept & land on main ends in Land on main's own step.
  describe("Accept & land on main", () => {
    const ACCEPTED = "Accepted in Try it with Accept & land on main.";

    it("queues a card pressed while another card lands, and lands it after, in press order", async () => {
      const a = inShip("a.txt", "a\n");
      const c = inShip("c.txt", "c\n", "tryit");
      await hive.land(a.id, {});
      await waitFor(() => committers().length === 1);
      const summary = await hive.accept(c.id, { land: true });
      expect(summary).toMatchObject({ lane: "ship", state: "working", queuePlace: 1 });
      expect(hive.card(c.id)).toMatchObject({ landing: false, queuePlace: 1 });
      expect(shipChat(c.id)).toEqual([ACCEPTED, "Queued to land on main: 1st in line."]);
      expect(forYouIds()).not.toContain(c.id);

      await commit(0, "Land A");
      await waitFor(() => hive.card(a.id).lane === "done");
      await commit(1, "Land C");
      await waitFor(() => hive.card(c.id).lane === "done");
      expect(originLog()).toEqual(["Land C", "Land A", "init"]);
    });

    it("takes the 2nd place behind a card already queued", async () => {
      const a = inShip("a.txt", "a\n");
      const b = inShip("b.txt", "b\n");
      const c = inShip("c.txt", "c\n", "tryit");
      await hive.land(a.id, {});
      await waitFor(() => committers().length === 1);
      await hive.land(b.id, {});
      expect((await hive.shipPlan(c.id)).wouldQueue).toBe(2);
      await hive.accept(c.id, { land: true });
      expect(hive.card(c.id)).toMatchObject({ lane: "ship", state: "working", queuePlace: 2 });
      expect(shipChat(c.id).at(-1)).toBe("Queued to land on main: 2nd in line.");

      await commit(0, "Land A");
      await commit(1, "Land B");
      await commit(2, "Land C");
      await waitFor(() => hive.card(c.id).lane === "done");
      expect(originLog()).toEqual(["Land C", "Land B", "Land A", "init"]);
    });

    it("keeps Delete, Send back, Prepare test data again, Retry, Park and a second press out while its check runs", async () => {
      const held = gate();
      let holdFor: string | null = null;
      const slow: GitService = {
        ...git,
        worktreeStatus: async (worktree: string) => {
          if (worktree === holdFor) await held.promise;
          return git.worktreeStatus(worktree);
        },
      };
      hive.close();
      hive = newHive(slow);
      const c = inShip("c.txt", "c\n", "tryit");
      holdFor = c.worktree;
      const press = hive.accept(c.id, { land: true });
      const moving = { status: 409, message: "This card is moving. Try again in a moment." };
      await expect(hive.deleteCard(c.id)).rejects.toMatchObject(moving);
      await expect(hive.feedback(c.id, { text: "It crashes." })).rejects.toMatchObject(moving);
      await expect(hive.prepareTestData(c.id)).rejects.toMatchObject(moving);
      await expect(Promise.resolve().then(() => hive.retry(c.id))).rejects.toMatchObject(moving);
      await expect(hive.park(c.id)).rejects.toMatchObject({ status: 409, message: "This card is already moving." });
      await expect(hive.accept(c.id, { land: true })).rejects.toMatchObject({ status: 409, message: "This card is already moving." });
      await expect(hive.accept(c.id)).rejects.toMatchObject({ status: 409, message: "This card is already moving." });
      expect(hive.card(c.id).lane).toBe("tryit");
      holdFor = null;
      held.open();
      await press;
      expect(hive.card(c.id)).toMatchObject({ lane: "ship", state: "working", landing: true, queuePlace: null });
      await commit(0, "Land C");
      await waitFor(() => hive.card(c.id).lane === "done");
      expect(originLog()).toEqual(["Land C", "init"]);
    });
  });

  it("says in the Ship plan where Land on main would queue the card", async () => {
    const a = inShip("a.txt", "a\n");
    const b = inShip("b.txt", "b\n");
    const c = inShip("c.txt", "c\n");
    expect((await hive.shipPlan(b.id)).wouldQueue).toBeNull();
    await hive.land(a.id, {});
    await waitFor(() => committers().length === 1);
    expect((await hive.shipPlan(a.id)).wouldQueue).toBeNull();
    expect((await hive.shipPlan(b.id)).wouldQueue).toBe(1);
    await hive.land(b.id, {});
    expect((await hive.shipPlan(c.id)).wouldQueue).toBe(2);
    expect((await hive.shipPlan(b.id)).wouldQueue).toBeNull();
  });

  // docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md: Stop ends a landing up to its push, as a failed landing
  // ends: one line, the worktree back on its branch, the lock released and the next queued card started.
  describe("Stop while a card lands", () => {
    const STOPPED = "ERROR Landing was stopped. Nothing reached main. [retry,back-to-build]";
    const branchOf = (id: string) => db.getCard(id)!.branch!;
    const onBranch = (worktree: string) => sh(worktree, "branch", "--show-current");
    const testing = (id: string) => shipChat(id).filter((l) => l.startsWith("Running the tests on it:")).length;
    /** A test command that runs `first` the first time and `then` every time after, by a mark beside the worktrees. */
    const firstThen = (first: string, then: string) => {
      const mark = join(base, `tests-ran-${n}`).replace(/\\/g, "/");
      return `if [ -f '${mark}' ]; then ${then}; else touch '${mark}'; ${first}; fi`;
    };
    const withTest = (id: string, test: string) => db.updateCard(id, { setup: { ...setup, test } });
    // The hung tests sleep 120 s, not 600: beside other full suites on Windows the tree ender has missed a sleep that
    // bash forked inside an `if`, and a missed one then ends by itself soon. Stop ends each run far sooner.

    it("ends a landing in its check, and the queued card's turn comes", async () => {
      const held = gate();
      const calls = new Map<string, number>();
      let holdFor: string | null = null;
      const slow: GitService = {
        ...git,
        worktreeStatus: async (worktree: string) => {
          const call = (calls.get(worktree) ?? 0) + 1;
          calls.set(worktree, call);
          // The press's check passes; the landing's own check, at the card's turn, waits.
          if (worktree === holdFor && call === 2) await held.promise;
          return git.worktreeStatus(worktree);
        },
      };
      hive.close();
      hive = newHive(slow);
      const a = inShip("a.txt", "a\n");
      const b = inShip("b.txt", "b\n");
      holdFor = a.worktree;
      await hive.land(a.id, {});
      await hive.land(b.id, {});
      expect(hive.card(a.id)).toMatchObject({ state: "working", landing: true, pushing: false });
      const stopping = hive.stop(a.id);
      held.open();
      await stopping;
      expect(shipChat(a.id).at(-1)).toBe(STOPPED);
      expect(hive.card(a.id)).toMatchObject({ lane: "ship", state: "stopped", landing: false, pushing: false });
      expect(shipChat(b.id)).toContain("Its turn came: landing now.");
      await commit(0, "Land B");
      await waitFor(() => hive.card(b.id).lane === "done");
      expect(db.getSession(committers()[0]!.request.sessionId)!.cardId).toBe(b.id);
      expect(originLog()).toEqual(["Land B", "init"]);
      // Delete card works once the Stop has ended the landing.
      await hive.deleteCard(a.id);
      expect(db.getCard(a.id)).toBeFalsy();
    });

    it("ends a landing once its git step ends, before the committer starts, and Retry lands it", async () => {
      const held = gate();
      let entered = false;
      const slow: GitService = {
        ...git,
        squashTree: async (...args: Parameters<typeof git.squashTree>) => {
          entered = true;
          await held.promise;
          return git.squashTree(...args);
        },
      };
      hive.close();
      hive = newHive(slow);
      const a = inShip("a.txt", "a\n");
      await hive.land(a.id, {});
      await waitFor(() => entered);
      const stopping = hive.stop(a.id);
      // A second press waits for the same end.
      const again = hive.stop(a.id);
      held.open();
      await Promise.all([stopping, again]);
      expect(shipChat(a.id).at(-1)).toBe(STOPPED);
      expect(committers()).toHaveLength(0);
      expect(onBranch(a.worktree)).toBe(branchOf(a.id));
      expect(db.getCard(a.id)!.landing).toBeNull();

      await hive.retry(a.id);
      await commit(0, "Land A");
      await waitFor(() => hive.card(a.id).lane === "done");
      expect(originLog()).toEqual(["Land A", "init"]);
    });

    it("interrupts the committer, writes no message from the card, and Pause works after", async () => {
      const a = inShip("a.txt", "a\n");
      await hive.land(a.id, {});
      await waitFor(() => committers().length === 1);
      await hive.stop(a.id);
      expect(committers()[0]!.interrupted).toBe(true);
      expect(shipChat(a.id).at(-1)).toBe(STOPPED);
      expect(shipChat(a.id).some((l) => l.startsWith("The commit message was written from the card"))).toBe(false);
      const row = db.sessionsFor(a.id).find((s) => s.role === "committer")!;
      expect(db.getSession(row.id)!.turnRunning).toBe(false);
      expect(originLog()).toEqual(["init"]);
      await hive.pause(a.id);
      expect(hive.card(a.id).paused).not.toBeNull();
    });

    it("ends the first test run at once, and runs no second one", async () => {
      const a = inShip("a.txt", "a\n");
      withTest(a.id, "sleep 120");
      await hive.land(a.id, {});
      await commit(0, "Land A");
      await waitFor(() => testing(a.id) === 1);
      await hive.stop(a.id);
      const chat = shipChat(a.id);
      expect(chat.at(-1)).toBe(STOPPED);
      expect(chat.some((l) => l.startsWith("The tests failed."))).toBe(false);
      expect(onBranch(a.worktree)).toBe(branchOf(a.id));
      expect(originLog()).toEqual(["init"]);
    });

    it("ends the second test run before its judgment", async () => {
      const a = inShip("a.txt", "a\n");
      withTest(a.id, firstThen("exit 1", "sleep 120"));
      await hive.land(a.id, {});
      await commit(0, "Land A");
      await waitFor(() => shipChat(a.id).includes("The tests failed. It exited with 1. Running them once more on the same squash."));
      await hive.stop(a.id);
      expect(shipChat(a.id).at(-1)).toBe(STOPPED);
      expect(shipChat(a.id).filter((l) => l.startsWith("ERROR"))).toEqual([STOPPED]);
      expect(onBranch(a.worktree)).toBe(branchOf(a.id));
      expect(originLog()).toEqual(["init"]);
    });

    it("refuses Stop once the push has started, and the card lands", async () => {
      const held = gate();
      let entered = false;
      const slow: GitService = {
        ...git,
        pushMain: async (...args: Parameters<typeof git.pushMain>) => {
          entered = true;
          await held.promise;
          return git.pushMain(...args);
        },
      };
      hive.close();
      hive = newHive(slow);
      const a = inShip("a.txt", "a\n");
      await hive.land(a.id, {});
      await commit(0, "Land A");
      await waitFor(() => entered);
      expect(hive.card(a.id)).toMatchObject({ landing: true, pushing: true });
      await expect(hive.stop(a.id)).rejects.toMatchObject({ status: 409, message: "The push has started, so the landing finishes." });
      held.open();
      await waitFor(() => hive.card(a.id).lane === "done");
      expect(hive.card(a.id)).toMatchObject({ landing: false, pushing: false });
      expect(originLog()).toEqual(["Land A", "init"]);
    });

    it("offers Stop again once the push finds that main moved, and ends the next squash's test run", async () => {
      const hub = new EventHub();
      let pushes = 0;
      const moving: GitService = {
        ...git,
        pushMain: async (...args: Parameters<typeof git.pushMain>) => {
          pushes++;
          return pushes === 1 ? { kind: "moved" } : git.pushMain(...args);
        },
      };
      hive.close();
      hive = new Hive({
        db, hub, git: moving, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
        today: () => "2026-11-29", ports: fakePorts(), apps: fakeApps(),
      });
      const a = inShip("a.txt", "a\n");
      withTest(a.id, firstThen("echo ok", "sleep 120"));
      const pushing: boolean[] = [];
      hub.subscribe((e) => {
        if (e.type === "card.updated" && e.card.id === a.id) pushing.push(!!e.card.pushing);
      });
      await hive.land(a.id, {});
      await commit(0, "Land A");
      await waitFor(() => testing(a.id) === 2);
      expect(shipChat(a.id)).toContain("Main moved on meanwhile. Squashing again.");
      // The push marked it, and the moved push cleared it, each with a card.updated.
      expect(pushing.indexOf(true)).toBeGreaterThan(-1);
      expect(pushing.lastIndexOf(false)).toBeGreaterThan(pushing.indexOf(true));
      expect(hive.card(a.id)).toMatchObject({ landing: true, pushing: false });
      await hive.stop(a.id);
      expect(shipChat(a.id).at(-1)).toBe(STOPPED);
      expect(pushes).toBe(1);
      expect(onBranch(a.worktree)).toBe(branchOf(a.id));
      expect(originLog()).toEqual(["init"]);
    });
  });

  describe("after a restart", () => {
    /** A git service whose `isOn` (recovery's look at main) waits for the test. */
    function heldRecovery() {
      const held = gate();
      const gitDep: GitService = {
        ...git,
        isOn: async (...args: Parameters<typeof git.isOn>) => {
          await held.promise;
          return git.isOn(...args);
        },
      };
      return { held, gitDep };
    }

    it("finishes the cut-off landing first, keeping the queued card waiting, then lands it", async () => {
      const a = inShip("a.txt", "a\n");
      const b = inShip("b.txt", "b\n");
      db.updateCard(a.id, { state: "working", landing: { base: "origin/main", commit: repo.git("rev-parse", "main"), pushed: false } });
      db.updateCard(b.id, { state: "working", queueTicket: 1 });
      const { held, gitDep } = heldRecovery();
      hive.close();
      hive = newHive(gitDep);
      hive.recoverAfterRestart();
      await settle();
      expect(hive.card(a.id).landing).toBe(true);
      expect(hive.card(b.id)).toMatchObject({ state: "working", queuePlace: 1, landing: false });
      expect(committers()).toHaveLength(0);
      held.open();
      await waitFor(() => hive.card(a.id).lane === "done");
      await commit(0, "Land B");
      await waitFor(() => hive.card(b.id).lane === "done");
      expect(originLog()[0]).toBe("Land B");
    });

    // docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md, The server's Stop
    it("refuses Stop while it finishes a landing a restart cut off", async () => {
      const a = inShip("a.txt", "a\n");
      db.updateCard(a.id, { state: "working", landing: { base: "origin/main", commit: repo.git("rev-parse", "main"), pushed: false } });
      const { held, gitDep } = heldRecovery();
      hive.close();
      hive = newHive(gitDep);
      hive.recoverAfterRestart();
      await settle();
      expect(hive.card(a.id)).toMatchObject({ landing: true, pushing: false });
      await expect(hive.stop(a.id)).rejects.toMatchObject({
        status: 409, message: "The hive is finishing a landing a restart cut off. Wait for it.",
      });
      held.open();
      await waitFor(() => hive.card(a.id).lane === "done");
    });

    it("undoes a cut-off landing that never reached main, then lands the queued card", async () => {
      const a = inShip("a.txt", "a\n");
      const b = inShip("b.txt", "b\n");
      const stray = sh(a.worktree, "commit-tree", sh(a.worktree, "rev-parse", "HEAD^{tree}"), "-p", "HEAD", "-m", "stray");
      db.updateCard(a.id, { state: "working", landing: { base: "origin/main", commit: stray, pushed: false } });
      db.updateCard(b.id, { state: "working", queueTicket: 1 });
      const { held, gitDep } = heldRecovery();
      hive.close();
      hive = newHive(gitDep);
      hive.recoverAfterRestart();
      await settle();
      expect(hive.card(b.id)).toMatchObject({ state: "working", queuePlace: 1 });
      held.open();
      await waitFor(() => !!shipChat(a.id).at(-1)?.startsWith("ERROR"));
      expect(shipChat(a.id).at(-1)).toBe("ERROR Landing was cut off. Nothing reached main. [retry]");
      expect(hive.card(a.id)).toMatchObject({ state: "stopped", landing: false });
      await commit(0, "Land B");
      await waitFor(() => hive.card(b.id).lane === "done");
    });

    it("tells a card cut off before its squash was stored that nothing reached main", async () => {
      const a = inShip("a.txt", "a\n");
      db.updateCard(a.id, { state: "working" });
      hive.close();
      hive = newHive();
      hive.recoverAfterRestart();
      expect(hive.card(a.id).state).toBe("stopped");
      expect(shipChat(a.id).at(-1)).toBe("ERROR Landing was cut off. Nothing reached main. [retry]");
    });

    it("starts a queue whose project has no cut-off landing", async () => {
      const b = inShip("b.txt", "b\n");
      db.updateCard(b.id, { state: "working", queueTicket: 4 });
      hive.close();
      hive = newHive();
      hive.recoverAfterRestart();
      expect(hive.card(b.id)).toMatchObject({ state: "working", landing: true, queuePlace: null });
      await commit(0, "Land B");
      await waitFor(() => hive.card(b.id).lane === "done");
    });
  });
});

describe("queue places", () => {
  const row = (id: string, projectId: string, queueTicket: number | null) => ({ id, projectId, queueTicket }) as CardRow;

  it("numbers each project's queued cards in ticket order, ignoring gaps and unqueued cards", () => {
    const places = queuePlaces([
      row("a", "p1", 7), row("b", "p2", 3), row("c", "p1", 2), row("d", "p1", null), row("e", "p1", 12), row("f", "p2", 9),
    ]);
    expect(Object.fromEntries(places)).toEqual({ c: 1, a: 2, e: 3, b: 1, f: 2 });
  });
});

describe("the queue ticket column", () => {
  it("is added to an older database, round-trips, and the next ticket is one more than the highest held", () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-queue-db-"));
    const path = join(dir, "hive.db");
    try {
      const first = new HiveDb(path);
      first.insertProject({ id: "p1", name: "repo", path: dir, trustWarning: false, color: "blue", icon: "anchor", notify: true });
      first.insertCard({
        id: "c1", projectId: "p1", title: "A", ideaTitle: "A", ideaText: "x", lane: "ship", state: "needs-you",
        branch: null, worktreePath: null, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
        reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null,
        appStopped: false, landing: null, landed: null, shipAfterCheck: false,
      });
      first.close();
      const raw = new Database(path);
      raw.exec("ALTER TABLE cards DROP COLUMN queue_ticket");
      raw.close();

      const reopened = new HiveDb(path);
      expect(reopened.getCard("c1")!.queueTicket).toBeNull();
      expect(reopened.nextQueueTicket()).toBe(1);
      reopened.updateCard("c1", { queueTicket: 5 });
      expect(reopened.getCard("c1")!.queueTicket).toBe(5);
      expect(reopened.nextQueueTicket()).toBe(6);
      reopened.updateCard("c1", { queueTicket: null });
      expect(reopened.getCard("c1")!.queueTicket).toBeNull();
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
