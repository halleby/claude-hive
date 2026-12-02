// After a restart: restart.json becomes Home's line (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
// After the restart), in a temp folder that stands for HIVE_DB's.
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LastRestart, RestartRecord } from "@hive/shared";
import { HiveDb } from "../db";
import { removeTemp } from "../testing";
import { LAST_RESTART } from "./controller";
import { takeRestartRecord } from "./startup";

const OLD = "1".repeat(40);
const NEW = "2".repeat(40);

const record = (over: Partial<RestartRecord> = {}): RestartRecord => ({
  v: 1, oldCommit: OLD, newCommit: NEW, oldVersion: "v0.1.0-131-g1111111", checkout: "/hive", db: "/data/hive.db", port: 4317,
  pid: 42, lockChanged: false, oldLockHash: null, newCommits: [{ sha: NEW, subject: "New", at: "2026-12-02T10:00:00.000Z" }],
  count: 1, cutOff: 2, resumes: 1, held: 3, log: "/data/logs/restart-20261202-100000.log", at: "2026-12-02T10:00:00.000Z",
  ...over,
});

describe("takeRestartRecord", () => {
  let dir: string;
  let db: HiveDb;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hive-restart-startup-"));
    db = new HiveDb(join(dir, "hive.db"));
  });
  afterEach(() => {
    db.close();
    removeTemp(dir);
  });

  const write = (r: unknown) => writeFileSync(join(dir, "restart.json"), JSON.stringify(r));
  const take = (commit: string | null = NEW) => takeRestartRecord(dir, db, { commit, version: "v0.1.0-132-g2222222" });

  it("is nothing without a record", () => {
    expect(take()).toBeNull();
    expect(db.getSetting(LAST_RESTART)).toBeUndefined();
  });

  it("reads an update that started into lastRestart, and deletes the file", () => {
    write(record({ outcome: { result: "started", failedStep: null, output: [], log: "/data/logs/r.log", at: "x" } }));
    const last = take();
    expect(last).toMatchObject({
      kind: "updated", from: OLD, to: NEW, version: "v0.1.0-132-g2222222", count: 1, newCommits: [{ sha: NEW }],
      resumed: 1, waitsForYou: 1, heldStarted: 0, failedStep: null, down: false, output: [], log: "/data/logs/r.log",
    });
    expect(db.getSetting<LastRestart>(LAST_RESTART)).toEqual(last);
    expect(existsSync(join(dir, "restart.json"))).toBe(false);
  });

  it("reads a restart with nothing new as Restarted", () => {
    write(record({
      newCommit: OLD, newCommits: [], count: 0,
      outcome: { result: "started", failedStep: null, output: [], log: "/l", at: "x" },
    }));
    expect(take(OLD)).toMatchObject({ kind: "restarted", count: 0 });
  });

  it("reads a rollback with its failed step and output, and a hive that stayed down", () => {
    const output = ["npm ERR! code E404"];
    write(record({ outcome: { result: "rolled-back", failedStep: "install", output, log: "/l", at: "x" } }));
    expect(take(OLD)).toMatchObject({ kind: "rolled-back", failedStep: "install", output, down: false, from: OLD, to: NEW });
    write(record({ outcome: { result: "down", failedStep: "start", output, log: "/l", at: "x" } }));
    expect(take(OLD)).toMatchObject({ kind: "rolled-back", failedStep: "start", down: true });
  });

  it("reads a record the helper never finished by the commit the hive runs", () => {
    write(record());
    expect(take(NEW)).toMatchObject({ kind: "updated", log: "/data/logs/restart-20261202-100000.log" });
    write(record());
    expect(take(OLD)).toMatchObject({ kind: "rolled-back", failedStep: null });
  });

  it("deletes a record it can't read, and sets nothing", () => {
    writeFileSync(join(dir, "restart.json"), "{ not json");
    expect(take()).toBeNull();
    expect(existsSync(join(dir, "restart.json"))).toBe(false);
    expect(db.getSetting(LAST_RESTART)).toBeUndefined();
  });
});
