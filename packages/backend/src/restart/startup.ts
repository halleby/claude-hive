// After a restart: the hand-over record becomes Home's line (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
// After the restart). The helper left restart.json beside hive.db with its outcome; the next start moves it into the
// `lastRestart` setting and deletes the file.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { LastRestart, RestartRecord } from "@hive/shared";
import type { HiveDb } from "../db";
import { LAST_RESTART } from "./controller";

/**
 * Reads `<dbDir>/restart.json` into `lastRestart` and deletes it. Updated: it started on new commits. Restarted:
 * nothing was new. Rolled back: the helper's outcome names a failed step, or the hive runs some other commit than the
 * one it restarted onto. Null when there's no record, or it can't be read.
 */
export function takeRestartRecord(
  dbDir: string, db: Pick<HiveDb, "setSetting">, now: { commit: string | null; version: string },
): LastRestart | null {
  const path = join(dbDir, "restart.json");
  if (!existsSync(path)) return null;
  let record: RestartRecord | null = null;
  try {
    record = JSON.parse(readFileSync(path, "utf8")) as RestartRecord;
  } catch {
    record = null;
  }
  try {
    rmSync(path, { force: true });
  } catch {
    // left for the next start
  }
  if (!record || record.v !== 1) return null;
  const outcome = record.outcome;
  const failed = outcome ? outcome.result !== "started" : !!now.commit && now.commit !== record.newCommit;
  const brought = record.newCommit !== record.oldCommit || record.count > 0;
  const last: LastRestart = {
    kind: failed ? "rolled-back" : brought ? "updated" : "restarted",
    from: record.oldCommit,
    to: record.newCommit,
    version: now.version,
    newCommits: record.newCommits ?? [],
    count: record.count ?? 0,
    resumed: record.resumes ?? 0,
    waitsForYou: Math.max(0, (record.cutOff ?? 0) - (record.resumes ?? 0)),
    heldStarted: 0,
    failedStep: outcome?.failedStep ?? null,
    down: outcome?.result === "down",
    output: outcome?.output ?? [],
    log: outcome?.log ?? record.log ?? null,
    at: new Date().toISOString(),
  };
  db.setSetting(LAST_RESTART, last);
  return last;
}
