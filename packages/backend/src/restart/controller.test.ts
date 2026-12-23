// The restart controller (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md): the press, the checks, the
// wait, Restart now, Cancel, a failed check and the hand-over, driven with a fake git, a fake command runner and a fake
// hive. Every file it writes goes into a temp folder that stands for HIVE_DB's; the hive's own checkout is never read.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { restartTimeLimit, type HiveEvent, type RestartCommit, type RestartRecord, type RestartRunning } from "@hive/shared";
import { HiveDb } from "../db";
import { EventHub } from "../events";
import { removeTemp } from "../testing";
import {
  DEV_REASON, LANDING_ONLY, LAST_RESTART, NOT_NPM_START, NO_CHECKOUT, RestartController, type RestartChats, type RestartDeps,
  type RestartGit, type RestartHive,
} from "./controller";
import { RestartGate } from "./gate";
import type { CommandResult } from "./run";

const RUNNING = "1".repeat(40);
const NEXT = "2".repeat(40);
const LATER = "3".repeat(40);
const commit = (sha: string, subject: string): RestartCommit => ({ sha, subject, at: "2026-12-02T10:00:00.000Z" });

/** A git that knows HEAD, origin/main and the commits between, and records what the controller asked of it. */
function fakeGit() {
  const state = {
    head: RUNNING, origin: NEXT, hasOrigin: true, branch: "main" as string | null, refusal: null as string | null,
    lock: false, lockError: "", stamp: "ABCDEF" as string | null, helper: "// the helper\n" as string | null, fetchOk: true,
    /** While set, showFile waits for it: the hand-over's git reads are under way. */
    showHold: null as Promise<void> | null,
  };
  const calls: string[] = [];
  const git: RestartGit = {
    commitOf: async (_root, ref) => (ref === "HEAD" ? state.head : ref.includes("origin") ? state.origin : null),
    hasOrigin: async () => state.hasOrigin,
    currentBranch: async () => state.branch,
    fetchMain: async () => {
      calls.push("fetch");
      return state.fetchOk ? { ok: true } : { ok: false, reason: "Could not resolve host: github.com" };
    },
    commitsBetween: async (_root, from, to) => {
      if (from === to) return { commits: [], count: 0 };
      if (to === NEXT) return { commits: [commit(NEXT, "Next")], count: 1 };
      return { commits: [commit(LATER, "Later"), commit(NEXT, "Next")], count: 2 };
    },
    refusal: async () => state.refusal,
    fastForward: async () => {
      calls.push("forward");
      const moved = state.head !== state.origin;
      state.head = state.origin;
      return { ok: true, moved };
    },
    resetKeep: async (_root, to) => {
      calls.push(`reset ${to.slice(0, 1)}`);
      state.head = to;
      return { ok: true };
    },
    lockChanged: async () => {
      if (state.lockError) throw new Error(state.lockError);
      return state.lock;
    },
    readStamp: () => state.stamp,
    showFile: async (_root, at, path) => {
      calls.push(`show ${at.slice(0, 1)}:${path}`);
      if (state.showHold) await state.showHold;
      return state.helper;
    },
  };
  return { git, state, calls };
}

/** A command runner whose commands pass unless a test says otherwise; one can be held until it's aborted. */
function fakeRun() {
  const ran: string[] = [];
  const fail = new Map<string, CommandResult>();
  let hold: string | null = null;
  let release: (() => void) | null = null;
  const run = async (command: string[], _cwd: string, _limit: number, signal: AbortSignal): Promise<CommandResult> => {
    const line = command.join(" ");
    ran.push(line);
    if (hold && line.includes(hold)) {
      const aborted = await new Promise<boolean>((resolve) => {
        release = () => resolve(false);
        signal.addEventListener("abort", () => resolve(true), { once: true });
      });
      if (aborted) return { ok: false, output: ["stopped"], reason: "it was stopped" };
    }
    for (const [part, result] of fail) if (line.includes(part)) return result;
    return { ok: true, output: [], reason: null };
  };
  return { run, ran, fail, holdOn: (part: string | null) => (hold = part), release: () => release?.() };
}

function fakeHive() {
  const state = {
    live: [] as RestartRunning[], landing: null as { cardId: string; title: string } | null, landingIn: false,
    afterGateDown: [] as string[], standDowns: 0, followUps: 0, landingListener: null as ((root: string) => void) | null,
  };
  const hive: RestartHive = {
    liveWork: () => state.live,
    landingNow: () => state.landing,
    landingIn: () => state.landingIn,
    heldList: () => [],
    holdFollowUps: () => (state.followUps++, 0),
    standDownAll: () => (state.standDowns++, state.live.length),
    afterGateDown: (why) => (state.afterGateDown.push(why), 2),
    onLandingEnded: (listener) => (state.landingListener = listener),
  };
  return { hive, state };
}

function fakeChats() {
  const state = { carried: [] as string[], standDowns: 0, live: [] as RestartRunning[] };
  const chats: RestartChats = {
    liveWork: () => state.live, heldList: () => [], holdFollowUps: () => 0,
    standDownAll: () => (state.standDowns++, 0), carryOnHeld: (why) => (state.carried.push(why), 0),
  };
  return { chats, state };
}

const turn = (over: Partial<RestartRunning> = {}): RestartRunning => ({
  kind: "card", id: "c1", projectId: "p", lane: "build", who: "developer", title: "Font", startedAt: "2026-12-02T10:00:00.000Z",
  asks: false, resumes: true, ...over,
});

describe("the restart controller", () => {
  let base: string;
  let checkout: string;
  let dbPath: string;
  let db: HiveDb;
  let hub: EventHub;
  let events: HiveEvent[];
  let gate: RestartGate;
  let g: ReturnType<typeof fakeGit>;
  let r: ReturnType<typeof fakeRun>;
  let h: ReturnType<typeof fakeHive>;
  let c: ReturnType<typeof fakeChats>;
  let spawned: { file: string; args: string[]; options: any }[];
  let exits: number[];
  let controller: RestartController;

  const make = (over: Partial<RestartDeps> = {}) => {
    const made = new RestartController({
      hive: h.hive, chats: c.chats, gate, hub, db, checkout, runningCommit: RUNNING, version: "v0.1.0-131-g1111111",
      dbPath, port: 5201, lifecycle: "start", git: g.git, run: r.run, pid: 4242, pollMs: 10, flushMs: 1, log: () => {},
      platform: "win32",
      spawn: (file, args, options) => {
        spawned.push({ file, args, options });
        return { unref: () => {} };
      },
      exit: (code) => exits.push(code),
      ...over,
    });
    return made;
  };

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "hive-restart-"));
    checkout = join(base, "checkout");
    mkdirSync(join(checkout, "packages", "frontend"), { recursive: true });
    dbPath = join(base, "data", "hive.db");
    db = new HiveDb(dbPath);
    hub = new EventHub();
    events = [];
    hub.subscribe((e) => events.push(e));
    gate = new RestartGate();
    g = fakeGit();
    r = fakeRun();
    h = fakeHive();
    c = fakeChats();
    spawned = [];
    exits = [];
    controller = make();
  });
  afterEach(() => {
    controller.stop();
    db.close();
    removeTemp(base);
  });

  describe("on and off (test 12)", () => {
    it("is off under npm run dev, and when not started with npm start, with the reason", async () => {
      const dev = make({ lifecycle: "dev" });
      expect(dev.info()).toMatchObject({ on: false, offReason: DEV_REASON });
      await expect(dev.press()).rejects.toThrow(DEV_REASON);
      expect(make({ lifecycle: undefined }).info()).toMatchObject({ on: false, offReason: NOT_NPM_START });
      expect(make({ checkout: null }).info()).toMatchObject({ on: false, offReason: NO_CHECKOUT });
      expect(controller.info()).toMatchObject({ on: true, offReason: null });
    });
  });

  describe("what's new (bullets 1 and 4)", () => {
    it("fetches, then reads origin/main's commits against the running one, the refusal and the lockfile", async () => {
      g.state.lock = true;
      await controller.refresh(true);
      expect(g.calls).toEqual(["fetch"]);
      const info = controller.info();
      expect(info).toMatchObject({
        phase: "idle", running: { commit: RUNNING, version: "v0.1.0-131-g1111111" },
        origin: { commit: NEXT, count: 1, newCommits: [{ sha: NEXT, subject: "Next" }] },
        refusal: null, plainRestart: false, lockChanged: true,
        restartNow: { enabled: false },
      });
      expect(info.steps.map((s) => s.state)).toEqual(["todo", "todo", "todo", "todo", "todo", "todo"]);
      expect(events.at(-1)).toEqual({ type: "restart.updated" });
    });

    it("never fetches while the checkout isn't on main, nor while a landing in the same repo runs; a failed fetch keeps the count", async () => {
      g.state.branch = "side";
      await controller.refresh(true);
      h.state.landingIn = true;
      g.state.branch = "main";
      await controller.refresh(true);
      expect(g.calls).toEqual([]);
      h.state.landingIn = false;
      g.state.fetchOk = false;
      await controller.refresh(true);
      expect(g.calls).toEqual(["fetch"]);
      expect(controller.info().origin.count).toBe(1);
    });

    it("reads the count again after a landing in its own repo", async () => {
      controller.start();
      await vi.waitFor(() => expect(controller.info().origin.count).toBe(1));
      g.state.origin = LATER;
      h.state.landingListener!(join(checkout, ".."));
      await new Promise((done) => setTimeout(done, 20));
      expect(controller.info().origin.count).toBe(1);
      h.state.landingListener!(checkout);
      await vi.waitFor(() => expect(controller.info().origin.count).toBe(2));
    });

    it("is a plain restart without an origin", async () => {
      g.state.hasOrigin = false;
      await controller.refresh(true);
      expect(g.calls).toEqual([]);
      expect(controller.info()).toMatchObject({ plainRestart: true, origin: { commit: null, count: 0 } });
    });

    it("refuses the press with the refusal, and the gate stays down", async () => {
      g.state.refusal = "Can't update: app.txt is changed in the hive's checkout.";
      await expect(controller.press()).rejects.toThrow("Can't update: app.txt is changed in the hive's checkout.");
      expect(gate.up).toBe(false);
      expect(controller.info()).toMatchObject({ phase: "idle", refusal: "Can't update: app.txt is changed in the hive's checkout." });
    });
  });

  describe("the press, the checks and the hand-over (bullet 1, test 10)", () => {
    it("raises the gate, checks the new code, and with nothing running hands over and exits", async () => {
      const pressed = await controller.press();
      expect(pressed.phase).toBe("checking");
      expect(gate.up).toBe(true);
      await vi.waitFor(() => expect(exits).toEqual([0]));
      expect(g.calls).toEqual(["fetch", "forward", `show 1:scripts/restart-hive.mjs`]);
      expect(r.ran).toEqual([
        "npm run typecheck",
        `${process.execPath} scripts/gen-version.mjs`,
        "npx vite build --outDir dist-next --emptyOutDir",
      ]);
      const steps = controller.info().steps;
      expect(steps.map((s) => [s.id, s.state])).toEqual([
        ["fetch", "done"], ["forward", "done"], ["typecheck", "done"], ["build", "done"], ["wait", "done"], ["restart", "running"],
      ]);
      expect(steps[1]!.note).toBe("Main moved to 2222222.");

      // restart.json beside HIVE_DB, with every field of the record.
      const dataDir = join(base, "data");
      const record = JSON.parse(readFileSync(join(dataDir, "restart.json"), "utf8")) as RestartRecord;
      expect(record).toMatchObject({
        v: 1, oldCommit: RUNNING, newCommit: NEXT, oldVersion: "v0.1.0-131-g1111111", checkout, db: dbPath, port: 5201,
        pid: 4242, lockChanged: false, oldLockHash: "ABCDEF", newCommits: [{ sha: NEXT }], count: 1, cutOff: 0, resumes: 0,
        held: 0,
      });
      expect(record.log).toMatch(/[\\/]data[\\/]logs[\\/]restart-\d{8}-\d{6}\.log$/);
      expect(Number.isNaN(Date.parse(record.at))).toBe(false);
      expect(record.outcome).toBeUndefined();
      // The running commit's helper, copied beside it, and started detached and hidden with the record's path.
      const helperPath = join(dataDir, "restart", "helper.mjs");
      expect(readFileSync(helperPath, "utf8")).toBe("// the helper\n");
      expect(spawned).toHaveLength(1);
      expect(spawned[0]).toMatchObject({
        file: process.execPath, args: [helperPath, join(dataDir, "restart.json")],
        options: { detached: true, windowsHide: true, stdio: "ignore", env: process.env },
      });
      // The pages get the restarting screen; follow-ups are held, and every turn stands down, before the exit.
      const restarting = events.find((e) => e.type === "restart.updated" && e.restarting);
      expect(restarting).toEqual({
        type: "restart.updated",
        restarting: {
          toCommit: NEXT, count: 1, install: false, limitMs: restartTimeLimit(false), logPath: record.log,
          commands: [`cd "${checkout}"`, "npm start"],
        },
      });
      expect(h.state.followUps).toBe(1);
      expect(h.state.standDowns).toBe(1);
      expect(c.state.standDowns).toBe(1);
      expect(gate.up).toBe(true);
    });

    it("moves the typecheck and build into the helper when the lockfile changed, and says the install in the screen", async () => {
      g.state.lock = true;
      await controller.press();
      await vi.waitFor(() => expect(exits).toEqual([0]));
      expect(r.ran).toEqual([]);
      const steps = controller.info().steps;
      expect(steps.find((s) => s.id === "typecheck")).toMatchObject({ state: "moved" });
      expect(steps.find((s) => s.id === "build")).toMatchObject({ state: "moved" });
      const record = JSON.parse(readFileSync(join(base, "data", "restart.json"), "utf8")) as RestartRecord;
      expect(record.lockChanged).toBe(true);
      const restarting = events.find((e) => e.type === "restart.updated" && e.restarting) as Extract<HiveEvent, { type: "restart.updated" }>;
      expect(restarting.restarting).toMatchObject({
        install: true, limitMs: restartTimeLimit(true),
        commands: [`cd "${checkout}"`, "npm ci --ignore-scripts", "node node_modules/esbuild/install.js", "npm start"],
      });
    });

    it("says Nothing new and moves nothing on a plain restart of the latest main", async () => {
      g.state.head = NEXT;
      await controller.press();
      await vi.waitFor(() => expect(exits).toEqual([0]));
      expect(g.calls).not.toContain("forward");
      expect(controller.info().steps[1]).toMatchObject({ state: "skipped", note: "Nothing new: main is on origin/main" });
    });

    it("refuses a second press while one is under way", async () => {
      r.holdOn("typecheck");
      await controller.press();
      await expect(controller.press()).rejects.toThrow("The restart is already under way.");
      await controller.cancel();
    });

    // docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md
    it("ends it as a failed check when a check throws, so the gate never stays up", async () => {
      await controller.refresh(false);
      g.state.lockError = "EBUSY: package-lock.json is locked";
      await controller.press();
      await vi.waitFor(() => expect(controller.info().failure).not.toBeNull());
      expect(controller.info().phase).toBe("idle");
      expect(controller.info().failure!.message)
        .toMatch(/^The check stopped: EBUSY: package-lock\.json is locked\. The hive keeps running 1111111, main is back on 1111111/);
      expect(gate.up).toBe(false);
      expect(exits).toEqual([]);
      g.state.lockError = "";
      await controller.press();
      expect(controller.info().phase).not.toBe("idle");
      await controller.cancel();
    });

    it("ends it as a failed check when the helper can't start", async () => {
      await controller.refresh(false);
      const failing = make({
        spawn: () => {
          throw new Error("spawn EACCES");
        },
      });
      await failing.press();
      await vi.waitFor(() => expect(failing.info().failure).not.toBeNull());
      expect(failing.info()).toMatchObject({ phase: "idle", failure: { step: "restart" } });
      expect(failing.info().failure!.message).toMatch(/^The restart helper couldn't start: spawn EACCES\. The hive keeps running 1111111, main is back on 1111111/);
      expect(existsSync(join(base, "data", "restart.json"))).toBe(false);
      expect(gate.up).toBe(false);
      expect(exits).toEqual([]);
      failing.stop();
    });
  });

  describe("waiting for what's running, and Restart now (bullet 3, test 7)", () => {
    it("waits while a turn runs, while work is in flight and while a landing runs", async () => {
      h.state.live = [turn({ asks: true })];
      await controller.press();
      await vi.waitFor(() => expect(controller.info().phase).toBe("waiting"));
      expect(controller.info().runningNow).toEqual([turn({ asks: true })]);
      expect(gate.liveCount()).toBe(1);
      // The turn ends, but its end handler is in flight.
      const endWork = gate.begin();
      h.state.live = [];
      await new Promise((done) => setTimeout(done, 40));
      expect(controller.info().phase).toBe("waiting");
      // A landing runs.
      h.state.landing = { cardId: "c9", title: "Ship it" };
      endWork();
      await new Promise((done) => setTimeout(done, 40));
      expect(controller.info().phase).toBe("waiting");
      expect(exits).toEqual([]);
      h.state.landing = null;
      await vi.waitFor(() => expect(exits).toEqual([0]));
    });

    it("Restart now cuts the running turns off, counting what resumes and what waits for you", async () => {
      h.state.live = [turn({ id: "c1", resumes: true }), turn({ id: "c2", who: "product owner", lane: "refine", resumes: false })];
      c.state.live = [turn({ kind: "chat", id: "chat1", lane: null, who: "project chat", resumes: false })];
      await controller.press();
      await vi.waitFor(() => expect(controller.info().phase).toBe("waiting"));
      expect(controller.info().restartNow).toEqual({ enabled: true, reason: null, cuts: 3, resumes: 1, waitsForYou: 2 });
      // Work in flight still settles first.
      const endWork = gate.begin();
      controller.restartNow();
      expect(controller.info().nowPressed).toBe(true);
      await new Promise((done) => setTimeout(done, 40));
      expect(exits).toEqual([]);
      endWork();
      await vi.waitFor(() => expect(exits).toEqual([0]));
      const record = JSON.parse(readFileSync(join(base, "data", "restart.json"), "utf8")) as RestartRecord;
      expect(record).toMatchObject({ cutOff: 3, resumes: 1 });
    });

    it("is greyed while a landing is all that runs, and a landing always finishes first", async () => {
      h.state.landing = { cardId: "c9", title: "Ship it" };
      await controller.press();
      await vi.waitFor(() => expect(controller.info().phase).toBe("waiting"));
      expect(controller.info().restartNow).toEqual({ enabled: false, reason: LANDING_ONLY, cuts: 0, resumes: 0, waitsForYou: 0 });
      expect(() => controller.restartNow()).toThrow(LANDING_ONLY);
      await controller.cancel();
    });

    it("pressed while checking, lets the checks finish, then restarts without waiting for the turns", async () => {
      h.state.live = [turn()];
      r.holdOn("typecheck");
      await controller.press();
      await vi.waitFor(() => expect(r.ran).toContain("npm run typecheck"));
      controller.restartNow();
      expect(controller.info()).toMatchObject({ phase: "checking", nowPressed: true });
      await new Promise((done) => setTimeout(done, 40));
      expect(exits).toEqual([]);
      r.release();
      await vi.waitFor(() => expect(exits).toEqual([0]));
      expect(r.ran).toContain("npx vite build --outDir dist-next --emptyOutDir");
      expect(h.state.standDowns).toBe(1);
    });
  });

  describe("the hand-over's last check (round 1's bug)", () => {
    /** A promise the test resolves when it chooses. */
    const held = () => {
      let release!: () => void;
      const promise = new Promise<void>((done) => (release = done));
      return { promise, release };
    };

    it("closes the gate while it reads git, and goes back to waiting when work began meanwhile", async () => {
      const reads = held();
      g.state.showHold = reads.promise;
      await controller.press();
      await vi.waitFor(() => expect(g.calls).toContain("show 1:scripts/restart-hive.mjs"));
      // The hand-over is reading git: nothing new may start.
      expect(gate.closing).toBe(true);
      expect(controller.closing).toBe(true);
      // An ended turn's end handler began just before the gate closed.
      const endWork = gate.begin();
      reads.release();
      await new Promise((done) => setTimeout(done, 40));
      expect(exits).toEqual([]);
      expect(spawned).toEqual([]);
      expect(existsSync(join(base, "data", "restart.json"))).toBe(false);
      expect(controller.info().phase).toBe("waiting");
      expect(gate.closing).toBe(false);
      expect(gate.up).toBe(true);
      // Once it has settled, the hand-over runs again and exits.
      g.state.showHold = null;
      endWork();
      await vi.waitFor(() => expect(exits).toEqual([0]));
      expect(spawned).toHaveLength(1);
    });

    it("goes back to waiting when a landing started, or a turn runs, by the time git was read", async () => {
      const reads = held();
      g.state.showHold = reads.promise;
      await controller.press();
      await vi.waitFor(() => expect(g.calls).toContain("show 1:scripts/restart-hive.mjs"));
      h.state.landing = { cardId: "c9", title: "Ship it" };
      h.state.live = [turn()];
      reads.release();
      await new Promise((done) => setTimeout(done, 40));
      expect(exits).toEqual([]);
      expect(controller.info().phase).toBe("waiting");
      g.state.showHold = null;
      h.state.landing = null;
      h.state.live = [];
      await vi.waitFor(() => expect(exits).toEqual([0]));
    });

    it("keeps the gate closed after the hand-over, and lets work begun meanwhile settle before the exit", async () => {
      let endWork: (() => void) | null = null;
      // Something a timer starts right as the pages hear the restart.
      hub.subscribe((event) => {
        if (event.type === "restart.updated" && event.restarting) endWork = gate.begin();
      });
      await controller.press();
      await vi.waitFor(() => expect(spawned).toHaveLength(1));
      expect(gate.closing).toBe(true);
      await new Promise((done) => setTimeout(done, 40));
      expect(exits).toEqual([]);
      endWork!();
      await vi.waitFor(() => expect(exits).toEqual([0]));
      expect(gate.closing).toBe(true);
    });

    it("opens the gate again when the helper can't start", async () => {
      const failing = make({ spawn: () => { throw new Error("spawn EACCES"); } });
      await failing.press();
      await vi.waitFor(() => expect(failing.info().failure).not.toBeNull());
      expect(gate.closing).toBe(false);
      expect(gate.up).toBe(false);
      failing.stop();
    });
  });

  describe("Cancel and a failed check (bullets 3 and 4, test 8)", () => {
    it("Cancel while waiting: main back with reset --keep, dist-next removed, the gate down and the held turns started", async () => {
      h.state.live = [turn()];
      await controller.press();
      await vi.waitFor(() => expect(controller.info().phase).toBe("waiting"));
      mkdirSync(join(checkout, "packages", "frontend", "dist-next"), { recursive: true });
      writeFileSync(join(checkout, "packages", "frontend", "dist-next", "index.html"), "new page");
      const after = await controller.cancel();
      expect(g.calls).toContain("reset 1");
      expect(g.state.head).toBe(RUNNING);
      expect(existsSync(join(checkout, "packages", "frontend", "dist-next"))).toBe(false);
      expect(gate.up).toBe(false);
      expect(h.state.afterGateDown).toEqual(["cancel"]);
      expect(c.state.carried).toEqual(["cancel"]);
      expect(after).toMatchObject({ phase: "idle", failure: null });
      expect(after.steps.every((s) => s.state === "todo")).toBe(true);
      expect(exits).toEqual([]);
    });

    it("Cancel while checking stops the running check", async () => {
      r.holdOn("typecheck");
      await controller.press();
      await vi.waitFor(() => expect(r.ran).toContain("npm run typecheck"));
      const after = await controller.cancel();
      expect(after.phase).toBe("idle");
      expect(g.state.head).toBe(RUNNING);
      expect(gate.up).toBe(false);
      expect(r.ran).not.toContain("npx vite build --outDir dist-next --emptyOutDir");
    });

    it("leaves main alone when it moved on from where the fast-forward put it", async () => {
      h.state.live = [turn()];
      await controller.press();
      await vi.waitFor(() => expect(controller.info().phase).toBe("waiting"));
      g.state.head = LATER; // a hive card landed meanwhile
      await controller.cancel();
      expect(g.calls.filter((call) => call.startsWith("reset"))).toEqual([]);
      expect(g.state.head).toBe(LATER);
    });

    it("a failed typecheck shows the step and its last 40 lines, puts main back, and starts the held turns", async () => {
      const output = Array.from({ length: 55 }, (_, i) => `line ${i + 1}`);
      r.fail.set("typecheck", { ok: false, output: output.slice(-40), reason: "exit code 2" });
      await controller.press();
      await vi.waitFor(() => expect(controller.info().failure).not.toBeNull());
      const info = controller.info();
      expect(info.phase).toBe("idle");
      expect(info.failure).toEqual({
        step: "typecheck",
        message: "Typecheck failed on 2222222. The hive keeps running 1111111, main is back on 1111111, and the held turns have started.",
        output: output.slice(-40),
      });
      expect(info.steps.find((s) => s.id === "typecheck")!.state).toBe("failed");
      expect(g.state.head).toBe(RUNNING);
      expect(gate.up).toBe(false);
      expect(h.state.afterGateDown).toEqual(["failed"]);
      expect(r.ran).not.toContain("npx vite build --outDir dist-next --emptyOutDir");
      // Close clears it.
      expect((await controller.cancel()).failure).toBeNull();
    });

    it("a failed fetch ends it with main where it was", async () => {
      g.state.fetchOk = false;
      await controller.press();
      await vi.waitFor(() => expect(controller.info().failure).not.toBeNull());
      expect(controller.info().failure).toMatchObject({ step: "fetch" });
      expect(controller.info().failure!.message).toMatch(/^Fetching origin\/main failed: Could not resolve host: github\.com\. The hive keeps running 1111111, main is on 1111111/);
      expect(g.calls).not.toContain("forward");
    });

    it("checks main again when it moved while waiting, and a failure there is a failed check that leaves main alone", async () => {
      h.state.live = [turn()];
      await controller.press();
      await vi.waitFor(() => expect(controller.info().phase).toBe("waiting"));
      expect(r.ran.filter((line) => line === "npm run typecheck")).toHaveLength(1);
      g.state.head = LATER;
      r.fail.set("typecheck", { ok: false, output: ["error TS2322"], reason: "exit code 2" });
      h.state.live = [];
      gate.begin()(); // the turn's end tells the controller
      await vi.waitFor(() => expect(controller.info().failure).not.toBeNull());
      expect(r.ran.filter((line) => line === "npm run typecheck")).toHaveLength(2);
      expect(controller.info().failure).toMatchObject({ step: "typecheck", output: ["error TS2322"] });
      expect(controller.info().failure!.message).toMatch(/^Typecheck failed on 3333333\. The hive keeps running 1111111, main is on 3333333/);
      expect(g.calls.filter((call) => call.startsWith("reset"))).toEqual([]);
      expect(exits).toEqual([]);
    });

    it("checks main again when it moved while waiting, and restarts on it when it passes", async () => {
      h.state.live = [turn()];
      await controller.press();
      await vi.waitFor(() => expect(controller.info().phase).toBe("waiting"));
      g.state.head = LATER;
      h.state.live = [];
      await vi.waitFor(() => expect(exits).toEqual([0]));
      expect(r.ran.filter((line) => line === "npm run typecheck")).toHaveLength(2);
      const record = JSON.parse(readFileSync(join(base, "data", "restart.json"), "utf8")) as RestartRecord;
      expect(record).toMatchObject({ newCommit: LATER, count: 2 });
    });
  });

  describe("Home's line", () => {
    it("shows the last restart until DELETE /api/restart/last", () => {
      db.setSetting(LAST_RESTART, { kind: "updated" });
      expect(controller.info().lastRestart).toEqual({ kind: "updated" });
      expect(controller.clearLast().lastRestart).toBeNull();
      expect(db.getSetting(LAST_RESTART)).toBeUndefined();
    });
  });
});
