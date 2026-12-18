// ■ stopped, read from the lane's newest chat line and never stored (docs/specs/2026-12-16-way-out-for-stopped-cards.md,
// The stopped state), driven through a fake runner on a throwaway repo.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, waitFor, waitsOnYou, type TempRepo, withResult } from "./testing";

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

describe("■ stopped", { timeout: 30_000 }, () => {
  let db: HiveDb;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;
  let hub: EventHub;
  let events: HiveEvent[];

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: name === "spec-reviewer" ? "one-off" : "conversation", instructions: `Be the ${name}.` });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    hub = new EventHub();
    events = [];
    hub.subscribe((e) => events.push(e));
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-12-16" });
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (roleName: string) => runner.turns.filter((t) => t.request.role.name === roleName);
  const tile = (id: string) => hive.board().cards.find((c) => c.id === id)!;

  /** A card whose spec is signed off and whose planner is running. */
  async function inPlan() {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const card = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(card.id, { skipMockup: true });
    const writer = runner.last;
    const detail = hive.card(card.id);
    writeFileSync(join(detail.worktreePath!, detail.spec!.path), withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    await writer.end();
    hive.review(card.id);
    await runner.last.end({ kind: "ok", report: { status: "done", blockedReason: null, summary: "", findings: [] } });
    await hive.signoff(card.id);
    return { id: card.id, planner: runner.last };
  }

  /** A card in Build, its developer's first turn running. */
  async function inBuild() {
    const s = await inPlan();
    await s.planner.end({ kind: "ok", report: plan });
    await waitFor(() => turnsOf("developer").length === 1);
    const developer = turnsOf("developer").at(-1)!;
    developer.handlers.onSessionCreated();
    return { ...s, developer };
  }

  it("reads Stopped in board(), card() and a card.updated event after Stop, and Home still lists it", async () => {
    const { id } = await inBuild();
    expect(hive.card(id).state).toBe("working");
    events.length = 0;
    await hive.stop(id);
    await waitFor(() => waitsOnYou(hive.card(id)));

    expect(hive.card(id).chat.at(-1)).toMatchObject({ kind: "error", message: "The developer was stopped.", actions: ["retry"] });
    expect(hive.card(id).state).toBe("stopped");
    expect(tile(id).state).toBe("stopped");
    expect(events.some((e) => e.type === "card.updated" && e.card.id === id && e.card.state === "stopped")).toBe(true);
    // The stored state stays needs you, so Home, its count and the Stuck notification don't change.
    expect(db.getCard(id)!.state).toBe("needs-you");
    expect(hive.forYou().items.map((i) => i.card.id)).toContain(id);
  });

  it("reads Working again after Retry", async () => {
    const { id } = await inBuild();
    await hive.stop(id);
    await waitFor(() => hive.card(id).state === "stopped");
    await hive.retry(id);
    await waitFor(() => turnsOf("developer").length === 2);
    expect(hive.card(id).state).toBe("working");
    expect(tile(id).state).toBe("working");
  });

  it("reads Needs you while a question is open, though the newest line is still the error", async () => {
    const { id } = await inBuild();
    await hive.stop(id);
    await waitFor(() => hive.card(id).state === "stopped");
    const session = db.getSessionFor(id, "build", "developer")!;
    db.insertPending({ item: { id: "q1", kind: "question", questions: [] }, cardId: id, sessionId: session.id });
    expect(hive.card(id).chat.at(-1)).toMatchObject({ kind: "error" });
    expect(hive.card(id).state).toBe("needs-you");
    expect(tile(id).state).toBe("needs-you");
  });

  it("reads Needs you on a plan that has to wait for code", async () => {
    const s = await inPlan();
    await s.planner.end({
      kind: "ok",
      report: { ...plan, status: "waiting", steps: [], chunks: [], tests: [], missing: "The lanes editor", waitsFor: null },
    });
    await waitFor(() => waitsOnYou(hive.card(s.id)));
    expect(hive.card(s.id).chat.at(-1)).toMatchObject({ kind: "error", wait: { missing: "The lanes editor" } });
    expect(hive.card(s.id).state).toBe("needs-you");
    expect(tile(s.id).state).toBe("needs-you");
  });

  it("follows a note that comes after the error: back to Needs you", async () => {
    const { id } = await inBuild();
    await hive.stop(id);
    await waitFor(() => hive.card(id).state === "stopped");
    // The state follows the newest line: a note after the error ends the stop.
    db.addEvent(id, "chat", { lane: "build", from: "hive", text: "A note." }, "n1", new Date().toISOString());
    expect(hive.card(id).state).toBe("needs-you");
    expect(tile(id).state).toBe("needs-you");
  });

  it("leaves a paused card Paused, whatever its newest line", async () => {
    const { id } = await inBuild();
    await hive.stop(id);
    await waitFor(() => hive.card(id).state === "stopped");
    await hive.pause(id);
    expect(hive.card(id).state).toBe("paused");
    expect(tile(id).state).toBe("paused");
  });
});
