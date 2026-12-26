// Ship prepares the worktree again before its tests (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md): when
// a CLAUDE.md or a lockfile changed since the setup, or when you press Prepare again & land. On a throwaway repo with a
// bare origin.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import { RestartGate } from "./restart/gate";
import type { Role } from "./sessions/types";
import {
  addOrigin, FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, waitsOnYou, type TempRepo,
} from "./testing";

const sh = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();
const setupReport = (test: string) => ({
  status: "done", blockedReason: null, installed: "", start: [], once: null, test, shared: [], notes: "",
  data: { kind: "none", where: "" },
});
const message = { status: "done", blockedReason: null, subject: "Printers get their own font size", body: "" };
const CHANGED = "A CLAUDE.md or a lockfile changed since the worktree was set up, so the setup runs again before the tests.";

describe("Ship prepares the worktree again", { timeout: process.platform === "win32" ? 150_000 : 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let base: string;
  let gate: RestartGate;
  /** Runs as the landing reads the worktree's commit, just before it starts the setup. */
  let beforeSetup: () => void;

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    base = mkdtempSync(join(tmpdir(), "hive-origin-"));
    addOrigin(repo.root, join(base, "origin.git"));
    gate = new RestartGate();
    beforeSetup = () => {};
    hive = newHive();
    await hive.addProject(repo.root);
  });
  function newHive(): Hive {
    const role = (name: string): Role =>
      ({ name, model: "opus", kind: name === "committer" ? "one-off" : "work", instructions: `Be the ${name}.` });
    return new Hive({
      db, hub: new EventHub(), runner,
      git: { ...git, headCommit: (worktree) => (beforeSetup(), git.headCommit(worktree)) }, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-25", ports: fakePorts(), apps: fakeApps(), gate,
    });
  }
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    rmSync(base, { recursive: true, force: true });
    db.close();
  });

  const chat = (id: string) =>
    db.chatFor(id, "ship").map((c) => (c.kind === "message" ? c.text : `ERROR ${c.message} [${c.actions.join(",")}]`));
  const setupTurn = () => runner.setupTurns.at(-1)!;

  /** A card put in Ship by hand, with one commit and a finished setup whose tests are `test`. Later setups are held. */
  async function inShip(test = "echo tests ok") {
    const card = hive.createCard(hive.board().projects[0]!.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    await runner.last.end();
    const worktree = hive.card(card.id).worktreePath!;
    writeFileSync(join(worktree, `fonts-${card.id}.txt`), "12 pt\n");
    sh(worktree, "add", "-A");
    sh(worktree, "commit", "-q", "-m", "fonts");
    db.updateCard(card.id, { lane: "ship", state: "needs-you", setup: { ...hive.card(card.id).setup!, test } });
    runner.holdSetup = true;
    return { id: card.id, worktree };
  }

  /** Someone else pushes `file` to origin's main. */
  function push(file: string) {
    const other = join(base, "other");
    if (!existsSync(other)) sh(base, "clone", "-q", join(base, "origin.git"), other);
    else sh(other, "pull", "-q", "origin", "main");
    writeFileSync(join(other, file), "changed\n");
    sh(other, "add", "-A");
    sh(other, "commit", "-q", "-m", file);
    sh(other, "push", "-q", "origin", "main");
  }

  async function land(id: string, body = {}) {
    const before = runner.turns.length;
    await hive.land(id, body);
    await waitFor(() => runner.turns.length === before + 1);
    await runner.last.end({ kind: "ok", report: message });
  }
  const stopped = (id: string) => waitFor(() => waitsOnYou(hive.card(id)) && !hive.card(id).landing);

  it.each(["CLAUDE.md", "package-lock.json"])("runs the setup again when main changed %s, and tests with its command", async (file) => {
    const { id } = await inShip("exit 9");
    push(file);
    await land(id);
    await waitFor(() => runner.setupTurns.length === 2);
    expect(chat(id)).toContain(CHANGED);
    expect(setupTurn().request.message).toContain("its code has changed since");
    expect(hive.card(id)).toMatchObject({ lane: "ship", state: "working", landing: true });
    await setupTurn().end({ kind: "ok", report: setupReport("echo new tests") });
    await waitFor(() => hive.card(id).lane === "done");
    expect(chat(id)).toContain("Running the tests on it: echo new tests");
  });

  it("runs no setup when main changed something else, or for a setup from before the fingerprint", async () => {
    const first = await inShip();
    push("notes.txt");
    await land(first.id);
    await waitFor(() => hive.card(first.id).lane === "done");
    runner.holdSetup = false;
    const second = await inShip();
    const { inputs: _none, ...old } = hive.card(second.id).setup!;
    db.updateCard(second.id, { setup: old });
    push("CLAUDE.md");
    await land(second.id);
    await waitFor(() => hive.card(second.id).lane === "done");
    expect(runner.setupTurns).toHaveLength(2);
  });

  it("lands with the earlier setup when the automatic one doesn't finish, and puts back what it changed", async () => {
    const { id, worktree } = await inShip();
    push("CLAUDE.md");
    await land(id);
    await waitFor(() => runner.setupTurns.length === 2);
    writeFileSync(join(worktree, "stray.txt"), "left\n");
    await setupTurn().end({ kind: "error", message: "It broke." });
    await waitFor(() => hive.card(id).lane === "done");
    expect(chat(id)).toContain("Running the tests on it: echo tests ok");
    expect(chat(id).find((l) => l.startsWith("The setup changed files"))).toContain("?? stray.txt");
  });

  it("offers Prepare again & land on a failed test run only, and stops when that setup doesn't finish", async () => {
    const { id } = await inShip("exit 3");
    await expect(hive.land(id, { prepare: true })).rejects.toMatchObject({ status: 409 });
    expect((await hive.shipPlan(id)).prepare).toBeUndefined();
    await land(id);
    await stopped(id);
    expect(chat(id).at(-1)).toMatch(/^ERROR The tests failed on the squash.*\[retry,prepare-and-land,back-to-build\]$/s);
    expect((await hive.shipPlan(id)).prepare).toBe(true);

    await land(id, { prepare: true });
    await waitFor(() => runner.setupTurns.length === 2);
    expect(chat(id)).toContain("Preparing the worktree again before the tests.");
    await setupTurn().end({ kind: "error", message: "It broke." });
    await stopped(id);
    expect(chat(id).at(-1)).toMatch(/^ERROR The worktree couldn't be prepared again: .*\[retry,prepare-and-land,back-to-build\]$/s);
    expect(hive.card(id).setup).toMatchObject({ status: "done", test: "exit 3" });

    await land(id, { prepare: true });
    await waitFor(() => runner.setupTurns.length === 3);
    await setupTurn().end({ kind: "ok", report: setupReport("echo fixed") });
    await waitFor(() => hive.card(id).lane === "done");
  });

  it("ends the setup with the landing's Stop, and Retry prepares again", async () => {
    const { id } = await inShip();
    push("CLAUDE.md");
    await land(id);
    await waitFor(() => runner.setupTurns.length === 2);
    const stop = hive.stop(id);
    await stop;
    expect(setupTurn().interrupted).toBe(true);
    expect(chat(id).at(-1)).toBe("ERROR Landing was stopped. Nothing reached main. [retry,back-to-build]");
    expect(hive.card(id).setup).toMatchObject({ status: "done", test: "echo tests ok" });
    const turns = runner.turns.length;
    await hive.retry(id);
    await waitFor(() => runner.turns.length === turns + 1);
    await runner.last.end({ kind: "ok", report: message });
    await waitFor(() => runner.setupTurns.length === 3);
    await setupTurn().end({ kind: "ok", report: setupReport("echo ok") });
    await waitFor(() => hive.card(id).lane === "done");
  });

  it("lands nothing untested when the setup that ran again finds no test command", async () => {
    const { id } = await inShip();
    push("CLAUDE.md");
    await land(id);
    await waitFor(() => runner.setupTurns.length === 2);
    await setupTurn().end({ kind: "ok", report: setupReport("") });
    await stopped(id);
    expect(chat(id).at(-1)).toMatch(/^ERROR The worktree was prepared again, and that setup found no test command.*\[retry,back-to-build\]$/s);
    expect(hive.card(id).lane).toBe("ship");
  });

  it("puts the earlier setup back when the hive stops in the middle, so Retry still runs the tests", async () => {
    const { id } = await inShip();
    push("CLAUDE.md");
    await land(id);
    await waitFor(() => runner.setupTurns.length === 2);
    hive.close();
    hive = newHive();
    hive.recoverAfterRestart();
    await waitFor(() => chat(id).at(-1) === "ERROR Landing was cut off. Nothing reached main. [retry]");
    expect(runner.setupTurns).toHaveLength(2);
    expect(hive.card(id).setup).toMatchObject({ status: "done", test: "echo tests ok" });
    const turns = runner.turns.length;
    await waitFor(() => !hive.card(id).landing);
    await hive.retry(id);
    await waitFor(() => runner.turns.length === turns + 1);
    await runner.last.end({ kind: "ok", report: message });
    await waitFor(() => runner.setupTurns.length === 3);
    await setupTurn().end({ kind: "ok", report: setupReport("echo ok") });
    await waitFor(() => hive.card(id).lane === "done");
    expect(chat(id)).toContain("Running the tests on it: echo ok");
  });

  it("queues the landing for after a restart instead of waiting for a setup that can't start", async () => {
    const { id } = await inShip();
    push("CLAUDE.md");
    const before = runner.turns.length;
    await hive.land(id, {});
    await waitFor(() => runner.turns.length === before + 1);
    gate.raise();
    await runner.last.end({ kind: "ok", report: message });
    await waitFor(() => db.getCard(id)!.queueTicket !== null && !hive.card(id).landing);
    expect(hive.landingNow()).toBeNull();
    expect(hive.card(id)).toMatchObject({ lane: "ship", state: "working" });
    expect(runner.setupTurns).toHaveLength(1);

    gate.lower();
    hive.afterGateDown("cancel" as never);
    await waitFor(() => runner.turns.length === before + 2);
    await runner.last.end({ kind: "ok", report: message });
    await waitFor(() => runner.setupTurns.length === 2);
    await setupTurn().end({ kind: "ok", report: setupReport("echo ok") });
    await waitFor(() => hive.card(id).lane === "done");
  });

  it("waits with the landing when the setup hits the plan's limit, and carries on once it lifts", async () => {
    const { id } = await inShip();
    push("CLAUDE.md");
    await land(id);
    await waitFor(() => runner.setupTurns.length === 2);
    await setupTurn().end({
      kind: "error", message: "limit",
      apiError: { kind: "limit", error: "rate_limit", text: "limit", limit: { type: "five_hour", resetsAt: null } },
    } as never);
    await waitFor(() => !!db.getCard(id)!.waiting && !hive.card(id).landing);
    expect(hive.card(id)).toMatchObject({ lane: "ship", state: "working", setup: { status: "done" } });
    const turns = runner.turns.length;
    hive.retryAll();
    await waitFor(() => runner.turns.length === turns + 1);
    await runner.last.end({ kind: "ok", report: message });
    await waitFor(() => runner.setupTurns.length === 3);
    await setupTurn().end({ kind: "ok", report: setupReport("echo ok") });
    await waitFor(() => hive.card(id).lane === "done");
    expect(runner.setupTurns).toHaveLength(3);
  });

  it("hears a Stop pressed just before the setup starts", async () => {
    const { id } = await inShip();
    push("CLAUDE.md");
    let stop: Promise<void> | undefined;
    beforeSetup = () => (stop ??= hive.stop(id));
    await land(id);
    await stopped(id);
    await stop;
    expect(chat(id).at(-1)).toBe("ERROR Landing was stopped. Nothing reached main. [retry,back-to-build]");
    expect(runner.setupTurns).toHaveLength(1);
    expect(hive.card(id).setup).toMatchObject({ status: "done", test: "echo tests ok" });
  });

  it("queues the landing when the restart begins just before the setup starts", async () => {
    const { id } = await inShip();
    push("CLAUDE.md");
    beforeSetup = () => gate.raise();
    await land(id);
    await waitFor(() => db.getCard(id)!.queueTicket !== null && !hive.card(id).landing);
    expect(hive.landingNow()).toBeNull();
    expect(runner.setupTurns).toHaveLength(1);
    expect(hive.card(id).setup).toMatchObject({ status: "done", test: "echo tests ok" });
  });

  it("gives up the project's landing when the limit comes while its setup waits in the queue", async () => {
    const { id } = await inShip();
    const other = hive.createCard(hive.board().projects[0]!.id, "Labels", "Bigger labels.");
    await hive.moveCard(other.id, "refine");
    await waitFor(() => runner.setupTurns.length === 2);
    push("CLAUDE.md");
    await land(id);
    await waitFor(() => db.getCard(id)!.setupTicket !== null);
    await setupTurn().end({
      kind: "error", message: "limit",
      apiError: { kind: "limit", error: "rate_limit", text: "limit", limit: { type: "five_hour", resetsAt: null } },
    } as never);
    await waitFor(() => !!db.getCard(id)!.waiting && !hive.card(id).landing);
    expect(hive.landingNow()).toBeNull();
    expect(hive.card(id)).toMatchObject({ lane: "ship", state: "working", setup: { status: "done", test: "echo tests ok" } });
    expect(db.getCard(id)!.setupTicket).toBeNull();
  });

  it("puts the branch back when the setup commits, so the tests run on what lands", async () => {
    const { id, worktree } = await inShip();
    push("CLAUDE.md");
    await land(id);
    await waitFor(() => runner.setupTurns.length === 2);
    writeFileSync(join(worktree, "sneaked.txt"), "in\n");
    sh(worktree, "add", "-A");
    sh(worktree, "commit", "-q", "-m", "sneaked");
    await setupTurn().end({ kind: "ok", report: setupReport("test ! -e sneaked.txt") });
    await waitFor(() => hive.card(id).lane === "done");
    expect(chat(id)).toContain("The setup moved the card's branch, so it was put back to what lands.");
    expect(sh(join(base, "origin.git"), "ls-tree", "--name-only", "main")).not.toContain("sneaked.txt");
  });

  it("leaves no file behind that the setup hid with a .gitignore of its own", async () => {
    const { id, worktree } = await inShip();
    push("CLAUDE.md");
    await land(id);
    await waitFor(() => runner.setupTurns.length === 2);
    writeFileSync(join(worktree, ".gitignore"), "hidden.txt\n");
    writeFileSync(join(worktree, "hidden.txt"), "in\n");
    sh(worktree, "add", "-A");
    sh(worktree, "commit", "-q", "-m", "hides a file");
    await setupTurn().end({ kind: "ok", report: setupReport("test ! -e hidden.txt") });
    await waitFor(() => hive.card(id).lane === "done");
    expect(chat(id)).toContain("The setup changed files that aren't on the card's branch, so they were put back:\n\n?? hidden.txt");
  });

  it("fingerprints every CLAUDE.md and lockfile, and nothing else", async () => {
    const { worktree } = await inShip();
    const before = await git.setupInputs(worktree);
    writeFileSync(join(worktree, "notes.md"), "x\n");
    sh(worktree, "add", "-A");
    expect(await git.setupInputs(worktree)).toBe(before);
    writeFileSync(join(worktree, "yarn.lock"), "x\n");
    sh(worktree, "add", "-A");
    expect(await git.setupInputs(worktree)).not.toBe(before);
    // A folder that is no repo has none.
    expect(await git.setupInputs(base)).toBeNull();
  });
});
