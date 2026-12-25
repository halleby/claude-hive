// A card's `holdsPhone` (docs/changelog/2026-12-25-the-card-that-holds-the-phone.md), from the phone lock to Home.
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { HiveEvent } from "@hive/shared";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, type TempRepo } from "./testing";

let db: HiveDb;
let hive: Hive;
let repo: TempRepo;
let format: ReturnType<typeof makeSpecFormat>;
let events: HiveEvent[];
let folder: string | null;
let changed: () => void;

const hold = (at: string | null) => {
  folder = at;
  changed();
};
const sent = () => events.flatMap((e) => (e.type === "card.updated" ? [[e.card.id, e.card.holdsPhone]] : []));

beforeEach(async () => {
  db = new HiveDb(":memory:");
  repo = makeRepo();
  format = makeSpecFormat();
  events = [];
  folder = null;
  const hub = new EventHub();
  hub.subscribe((e) => events.push(e));
  hive = new Hive({
    db, hub, git, runner: new FakeRunner(), probe: new FakeProbe(), log: () => {}, specFormatDir: format.dir,
    role: (name) => ({ name, model: "opus", kind: "work", instructions: `Be the ${name}.` }),
    ports: fakePorts(), apps: fakeApps(),
    phoneLock: { holder: () => folder, onChange: (fn) => (changed = fn) },
  });
  await hive.addProject(repo.root);
});
afterEach(() => {
  hive.close();
  repo.cleanup();
  format.cleanup();
  db.close();
});

it("marks the card whose worktree the phone's lock was taken from, and moves the mark with the lock", async () => {
  const projectId = hive.board().projects[0]!.id;
  const [a, b, idea] = ["Size", "Label", "Idea"].map((title) => hive.createCard(projectId, title, "Text.").id) as [string, string, string];
  await hive.moveCard(a, "refine");
  await hive.moveCard(b, "refine");
  const onBoard = () => hive.board().cards.filter((c) => c.holdsPhone).map((c) => c.id);
  expect(onBoard()).toEqual([]);

  events = [];
  hold(join(hive.card(a).worktreePath!, "app"));
  expect(sent()).toEqual([[a, true]]);
  expect(onBoard()).toEqual([a]);
  expect(hive.card(a).holdsPhone).toBe(true);
  expect(hive.card(idea).holdsPhone).toBe(false);

  events = [];
  hold(hive.card(b).worktreePath!);
  expect(sent()).toEqual([[a, false], [b, true]]);

  events = [];
  hold(repo.root); // the project's own folder, above every worktree
  expect(sent()).toEqual([[b, false]]);
  expect(onBoard()).toEqual([]);
});
