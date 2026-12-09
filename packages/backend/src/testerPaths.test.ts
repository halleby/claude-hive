// The path review's findings on the tester's runs, the seeder's turns and Park
// (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md): a folder Windows holds never leaves a run up, a
// Park keeps the worktree's data whole whether it finishes or not, Resume never starts a run under one still ending,
// and no seed is left running with nothing to carry it on. Driven through the fake runner, apps and ports on a
// throwaway repo, with the local data set aside and put back for real.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LANES, type ChatItem, type Lane, type SkipLane } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, HttpError } from "./hive";
import { fakeApps } from "./preview/apps";
import { localDataOps, setAside } from "./preview/localData";
import { fakePorts } from "./preview/ports";
import type { Role, SizeCardInput } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, type TempRepo, withResult } from "./testing";
import { LimitHold, type Schedule } from "./usage/limitHold";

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
const built = { status: "done", blockedReason: null, summary: "Added a font size per printer.", departures: [], issues: [], decisions: [] };
const review = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const SPEC = withResult([
  "# Printer font size", "", "## Outcome", "", "**What you get:**", "", "- A size per printer.", "",
  "**How to verify:**", "", "- **Open:** the printer settings show a size field.", "- **Save:** a saved size stays.", "",
  "## Design", "", "The spec.", "",
].join("\n"));

const tested = {
  status: "done", blockedReason: null, summary: "Checked in a browser.", mockup: "", issues: [], shared: [],
  bullets: [1, 2].map((n) => ({ n, result: "pass", evidence: "Seen." })),
};

type Data = { kind: "worktree" | "outside" | "none"; where: string } | null;
/** A setup whose app has a page to open on the card's first port, keeping its data where `data` says. */
const webSetup = (port: number, data: Data) => ({
  status: "done", blockedReason: null, installed: "npm install", test: "npm test", shared: [], notes: "",
  start: [{ what: "the app", command: "npm run dev", dir: ".", port, url: `http://localhost:${port}/`, open: true }],
  ...(data === null ? {} : { data }),
});
const sizing = (skip: SkipLane[]): SizeCardInput => ({
  size: "small", sizeReason: "One setting on one page.", route: "spec", routeReason: "Nothing new to see.",
  skip: skip.map((lane) => ({ lane, reason: `No ${lane} needed.` })),
});

function captured() {
  const timer: Schedule = () => () => undefined;
  return { timer };
}

/** A promise the test resolves by hand. */
function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

const held = (path: string) => Object.assign(new Error(`EBUSY: resource busy or locked, rmdir '${path}'`), { code: "EBUSY" });

describe("the tester's and seeder's paths", { timeout: 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let hub: EventHub;
  let apps: ReturnType<typeof fakeApps>;
  let ports: ReturnType<typeof fakePorts>;
  let dataDir: string;
  let gitService: typeof git;
  let pauseWaitMs: number | undefined;
  const ops = { ...localDataOps, retry: { ...localDataOps.retry } };
  const leftovers: string[] = [];

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "work", instructions: `Be the ${name}.` });
  const newHive = () => new Hive({
    db, hub, git: gitService, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
    today: () => "2026-12-05", apps, ports, dataDir, hiveUrl: "http://localhost:5210",
    limit: new LimitHold({ db, timer: captured().timer }), timer: captured().timer,
    ...(pauseWaitMs !== undefined ? { pauseWaitMs } : {}),
  });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    runner.holdSetup = true;
    hub = new EventHub();
    format = makeSpecFormat();
    repo = makeRepo();
    writeFileSync(join(repo.root, ".gitignore"), "data/\n");
    repo.git("add", "-A");
    repo.git("commit", "-q", "-m", "ignore data");
    apps = fakeApps();
    ports = fakePorts();
    gitService = git;
    pauseWaitMs = undefined;
    dataDir = mkdtempSync(join(tmpdir(), "hive-paths-data-"));
    hive = newHive();
  });
  afterEach(() => {
    localDataOps.rm = ops.rm;
    localDataOps.copyFile = ops.copyFile;
    localDataOps.retry = { ...ops.retry };
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
    rmSync(dataDir, { recursive: true, force: true });
    for (const path of leftovers.splice(0)) rmSync(path, { recursive: true, force: true });
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const lastOf = (roleName: string) => turnsOf(roleName).at(-1)!;
  const notes = (id: string, lanes: Lane[] = LANES.map((l) => l.id)) =>
    Object.values(db.chatsByLane(id, lanes)).flat()
      .flatMap((c: ChatItem) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  const lastLine = (id: string) => hive.card(id).chat.at(-1)!;
  const setAsideFolder = (id: string) => join(dataDir, "set-aside", id);
  async function refusal(call: () => unknown): Promise<[number, string] | null> {
    try {
      await call();
    } catch (error) {
      if (error instanceof HttpError) return [error.status, error.message];
      throw error;
    }
    return null;
  }

  /**
   * A card through Build, its developer's done report in: in Check with its reviewer running, or, with `skip` leaving
   * out Check, on its way into Try it. The worktree's git-ignored data/dev.db holds "as the build left it".
   */
  async function built_(data: Data, skip: SkipLane[] = [], beforeBuildEnds?: (id: string) => Promise<void>) {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => runner.setupTurns.length === 1);
    await runner.setupTurns[0]!.end({ kind: "ok", report: webSetup(hive.card(card.id).port!, data) });
    await waitFor(() => hive.card(card.id).setup?.status !== "running");
    const worktree = hive.card(card.id).worktreePath!;
    mkdirSync(join(worktree, "data"), { recursive: true });
    writeFileSync(join(worktree, "data", "dev.db"), "as the build left it");
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    if (skip.length) await po.request.hiveTools!.sizeCard!(sizing(skip));
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = runner.last;
    writeFileSync(join(worktree, hive.card(card.id).spec!.path), SPEC);
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(card.id);
    const planner = runner.last;
    planner.handlers.onSessionCreated();
    await planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = lastOf("developer");
    developer.handlers.onSessionCreated();
    await beforeBuildEnds?.(card.id);
    await developer.end({ kind: "ok", report: built });
    return { id: card.id, worktree, localDb: join(worktree, "data", "dev.db") };
  }

  /** A card in Check whose tester runs, its data set aside. The setup doesn't say where the data is: no seeder. */
  async function testing() {
    const s = await built_(null);
    await waitFor(() => turnsOf("reviewer").length === 1);
    const reviewer = lastOf("reviewer");
    reviewer.handlers.onSessionCreated();
    await reviewer.end({ kind: "ok", report: review });
    await waitFor(() => turnsOf("tester").length === 1);
    const tester = lastOf("tester");
    tester.handlers.onSessionCreated();
    expect(existsSync(join(setAsideFolder(s.id), "entries.json"))).toBe(true);
    return { ...s, tester };
  }

  it("ends a tester's run whose output folder Windows still holds: the round lands and the card can pause", async () => {
    const { id, tester } = await testing();
    // The browser's output folder stays held, past every retry.
    localDataOps.retry = { tries: 2, overMs: 0 };
    localDataOps.rm = async (path, options) => {
      if (path.startsWith(join(tmpdir(), "hive-tester-"))) {
        leftovers.push(path);
        throw held(path);
      }
      return ops.rm(path, options);
    };
    await tester.end({ kind: "ok", report: tested });
    await waitFor(() => hive.card(id).lane === "tryit");
    expect(hive.card(id).check?.tester?.outcome).toBe("checked");
    expect(leftovers.length).toBeGreaterThan(0);
    // Nothing of the run is left: Pause doesn't call the card moving.
    expect(await refusal(() => hive.pause(id))).toBeNull();
    expect(hive.card(id).paused).not.toBeNull();
  });

  it("puts the build's data back into the worktree when Park's checkpoint fails during the tester's turn", async () => {
    hive.close();
    gitService = {
      ...git,
      commitAll: async (worktree: string, message: string) => {
        if (message.startsWith("Parked")) throw new Error("disk full");
        return git.commitAll(worktree, message);
      },
    };
    hive = newHive();
    const { id, localDb } = await testing();
    writeFileSync(localDb, "the tester changed it");
    expect((await refusal(() => hive.park(id)))?.[0]).toBe(409);
    expect(readFileSync(localDb, "utf8")).toBe("as the build left it");
    expect(existsSync(setAsideFolder(id))).toBe(false);
    expect(notes(id, ["check"])).toContain("The local data the tester's run set aside is back in the worktree.");
    expect(lastLine(id)).toMatchObject({ kind: "error", message: "The tester was stopped." });
    expect(hive.card(id).lane).toBe("check");
  });

  it("drops a copy an earlier put back kept when Park removes the worktree, and Start drops one left behind", async () => {
    const { id, worktree } = await built_(null);
    await waitFor(() => turnsOf("reviewer").length === 1);
    lastOf("reviewer").handlers.onSessionCreated();
    // A put back that failed kept its copy in the card's set-aside folder.
    await setAside(worktree, setAsideFolder(id));
    expect(existsSync(setAsideFolder(id))).toBe(true);
    await hive.park(id);
    expect(hive.card(id).lane).toBe("ideas");
    expect(existsSync(setAsideFolder(id))).toBe(false);

    // One a restart cut off before Park's removal: the new start never gets it.
    mkdirSync(join(setAsideFolder(id), "files", "data"), { recursive: true });
    writeFileSync(join(setAsideFolder(id), "files", "data", "dev.db"), "the old start's data");
    writeFileSync(join(setAsideFolder(id), "entries.json"), JSON.stringify({ entries: ["data/dev.db"] }));
    await hive.moveCard(id, "refine");
    expect(existsSync(setAsideFolder(id))).toBe(false);
  });

  it("refuses Resume while a paused tester's put back still runs, then begins the run again", async () => {
    hive.close();
    pauseWaitMs = 50;
    hive = newHive();
    const { id, worktree, tester } = await testing();
    // The put back's copies into the worktree wait, as a large .hive-data/ copied in full on NTFS does.
    const slow = gate();
    localDataOps.copyFile = async (src, dst, mode) => {
      if (dst.startsWith(worktree)) await slow.promise;
      return ops.copyFile(src, dst, mode);
    };
    await hive.pause(id);
    expect(tester.interrupted).toBe(true);
    expect(await refusal(() => hive.resume(id))).toEqual([409, "The card is moving. Resume it in a moment."]);
    expect(turnsOf("tester")).toHaveLength(1);

    slow.open();
    await waitFor(() => notes(id, ["check"]).some((n) => n.includes("local data is back as the build left it")));
    let refused: [number, string] | null = [409, ""];
    for (let i = 0; i < 100 && refused; i++) {
      refused = await refusal(() => hive.resume(id));
      if (refused) await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(refused).toBeNull();
    await waitFor(() => turnsOf("tester").length === 2);
    expect(apps.started.filter((s) => s.cardId === id)).toHaveLength(2);
  });

  it("ends a seed that stood down for a Park whose checkpoint fails as stopped, with Retry, and starts the app", async () => {
    const folder = gate();
    // Only the seeder's call waits: the setup makes the data folder first, at the card's start.
    let holdFolder = false;
    hive.close();
    gitService = {
      ...git,
      ensureDataFolder: async (worktree: string) => {
        if (holdFolder) await folder.promise;
        return git.ensureDataFolder(worktree);
      },
      commitAll: async (worktree: string, message: string) => {
        if (message.startsWith("Parked")) throw new Error("disk full");
        return git.commitAll(worktree, message);
      },
    };
    hive = newHive();
    const { id } = await built_({ kind: "worktree", where: ".hive-data/" }, ["check"], async () => {
      holdFolder = true;
    });
    await waitFor(() => hive.card(id).lane === "tryit" && hive.card(id).seed?.state === "running");
    // Park comes while the seeder's start makes the data folder.
    const parked = refusal(() => hive.park(id));
    setTimeout(() => folder.open(), 20);
    expect((await parked)?.[0]).toBe(409);
    await waitFor(() => hive.card(id).seed?.state !== "running");
    expect(turnsOf("seeder")).toHaveLength(0);
    expect(hive.card(id).seed).toMatchObject({ state: "didnt-finish", reason: "The seeder was stopped." });
    expect(lastLine(id)).toMatchObject({ kind: "error", message: "The seeder was stopped.", actions: ["retry"] });
    await waitFor(() => apps.started.some((s) => s.cardId === id));
  });

  it("ends a seed on a paused card that holds another turn as didn't run, so Resume starts Try it's app", async () => {
    // The setup runs again while Build works, so the card enters Try it with its seeder waiting for the setup.
    const { id } = await built_({ kind: "worktree", where: ".hive-data/" }, ["check"], async (cardId) => {
      hive.setupAgain(cardId);
      await waitFor(() => runner.setupTurns.length === 2);
    });
    await waitFor(() => hive.card(id).lane === "tryit");
    expect(hive.card(id).seed).toBeNull();
    // Send back's reading runs, and Pause makes it the paused turn.
    await hive.feedback(id, { text: "The label overlaps on small screens." });
    await waitFor(() => db.getCard(id)!.judging !== null);
    await hive.pause(id);
    expect(db.getCard(id)!.paused?.turn).not.toBeNull();

    await runner.setupTurns[1]!.end({ kind: "ok", report: webSetup(hive.card(id).port!, { kind: "worktree", where: ".hive-data/" }) });
    await waitFor(() => hive.card(id).seed !== null && hive.card(id).seed?.state !== "running");
    expect(turnsOf("seeder")).toHaveLength(0);
    expect(hive.card(id).seed?.state).toBe("didnt-finish");
    expect(hive.card(id).seed?.reason).toContain("paused");
    expect(apps.started.filter((s) => s.cardId === id)).toHaveLength(0);

    await hive.resume(id);
    await waitFor(() => apps.started.some((s) => s.cardId === id));
  });

  it("starts the hive when an orphan set-aside folder can't be removed", async () => {
    mkdirSync(join(setAsideFolder("gone-card"), "files"), { recursive: true });
    localDataOps.retry = { tries: 2, overMs: 0 };
    localDataOps.rm = async (path) => {
      throw held(path);
    };
    await expect(hive.putBackAfterRestart()).resolves.toBeUndefined();
    localDataOps.rm = ops.rm;
    expect(existsSync(setAsideFolder("gone-card"))).toBe(true);
  });
});
