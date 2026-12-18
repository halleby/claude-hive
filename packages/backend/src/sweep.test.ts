// The branch sweep: a Dropped card's branches go DROP_KEEP_DAYS days after the Drop
// (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The branch sweep), on a real repo in a temp folder.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent } from "@hive/shared";
import { HiveDb, type CardRow } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive, type GitService } from "./hive";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, type TempRepo } from "./testing";

const DAY = 24 * 60 * 60_000;
const NOW = Date.parse("2026-12-16T12:00:00.000Z");
const daysBack = (n: number) => new Date(NOW - n * DAY).toISOString();

describe("the branch sweep", () => {
  let db: HiveDb;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let logged: string[];
  let events: HiveEvent[];

  const role = (name: string): Role => ({ name, model: "opus", kind: "work", instructions: `Be the ${name}.` });
  const newHive = (gitService: GitService = git) => {
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    return new Hive({
      db, hub, git: gitService, runner: new FakeRunner(), probe: new FakeProbe(), role, log: (m) => logged.push(m),
      specFormatDir: format.dir, today: () => "2026-12-16",
    });
  };

  beforeEach(() => {
    db = new HiveDb(":memory:");
    format = makeSpecFormat();
    repo = makeRepo();
    logged = [];
    events = [];
    db.insertProject({ id: "p", name: "repo", path: repo.root, trustWarning: false, color: "blue", icon: "anchor", notify: true });
    hive = newHive();
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  /** A card dropped `days` ago, with its own branch, a parked branch and an idea's kept branch, all in git. */
  function dropped(id: string, days: number, over: Partial<CardRow> = {}): [string, string, string] {
    const own = `hive/${id}-2`;
    const parked = `hive/${id}`;
    const idea = `hive/${id}-idea`;
    for (const branch of [own, parked, idea]) repo.git("branch", branch);
    db.insertCard({
      id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "done", state: "needs-you", branch: own,
      worktreePath: null, brief: null, moveError: null, specPath: null, reviewedSpecHash: null, reviewApplying: false,
      plan: null, build: null, check: null, setup: null, port: null, feedback: null, appStopped: false, landing: null,
      landed: null, shipAfterCheck: false,
    });
    db.updateCard(id, { dropped: { at: daysBack(days), from: "build", branchesGone: null }, ...over });
    db.addEvent(id, "park", { lane: "build", branch: parked, specPath: null, mockup: null }, `park-${id}`, daysBack(days + 5));
    db.addEvent(id, "drop", { lane: "build", branch: own, specPath: null, ideaBranches: [idea] }, `drop-${id}`, daysBack(days));
    return [own, parked, idea];
  }
  const has = (branch: string) => repo.git("branch", "--list", branch) !== "";

  it("deletes the branches of a card dropped 31 days back, and writes branchesGone", async () => {
    const branches = dropped("old", 31);
    await hive.sweepDroppedBranches(NOW);
    for (const branch of branches) expect(has(branch), branch).toBe(false);
    expect(db.getCard("old")!.dropped).toMatchObject({ branchesGone: new Date(NOW).toISOString() });
    expect(events).toContainEqual({ type: "card.updated", card: expect.objectContaining({ id: "old" }) });
  });

  it("keeps the branches of a card dropped 29 days back", async () => {
    const branches = dropped("young", 29);
    await hive.sweepDroppedBranches(NOW);
    for (const branch of branches) expect(has(branch), branch).toBe(true);
    expect(db.getCard("young")!.dropped!.branchesGone).toBeNull();
  });

  it("logs a refused delete, keeps branchesGone null, and tries again next time", async () => {
    const [own, parked, idea] = dropped("held", 31);
    let refuse = true;
    hive.close();
    hive = newHive({
      ...git,
      deleteBranch: async (root: string, branch: string) => {
        if (refuse && branch === parked) throw new Error("The branch is checked out somewhere");
        return git.deleteBranch(root, branch);
      },
    });
    await hive.sweepDroppedBranches(NOW);
    expect(has(own)).toBe(false);
    expect(has(idea)).toBe(false);
    expect(has(parked)).toBe(true);
    expect(db.getCard("held")!.dropped!.branchesGone).toBeNull();
    expect(logged.some((line) => line.includes(`couldn't delete ${parked}`) && line.includes("checked out somewhere"))).toBe(true);

    refuse = false;
    await hive.sweepDroppedBranches(NOW);
    expect(has(parked)).toBe(false);
    expect(db.getCard("held")!.dropped!.branchesGone).not.toBeNull();
  });

  it("touches no branch of a card that isn't Dropped, and leaves a swept card alone", async () => {
    repo.git("branch", "hive/landed");
    db.insertCard({
      id: "landed", projectId: "p", title: "landed", ideaTitle: "landed", ideaText: "An idea.", lane: "done", state: "needs-you",
      branch: "hive/landed", worktreePath: null, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
      reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null, appStopped: false,
      landing: null, landed: null, shipAfterCheck: false,
    });
    const [own] = dropped("swept", 40);
    db.updateCard("swept", { dropped: { at: daysBack(40), from: "build", branchesGone: daysBack(1) } });
    await hive.sweepDroppedBranches(NOW);
    expect(has("hive/landed")).toBe(true);
    expect(has(own)).toBe(true);
  });

  it("runs once at once when started, and close() stops its timer", async () => {
    const branches = dropped("old", 31 + (Date.now() - NOW) / DAY);
    hive.startBranchSweep();
    await waitFor(() => db.getCard("old")!.dropped!.branchesGone !== null);
    for (const branch of branches) expect(has(branch), branch).toBe(false);
    hive.close();
  });
});
