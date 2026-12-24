// Restart and update the hive from its page (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md).
// GET /api/restart's answer, the restarting screen's event, Home's line, and the record the hive hands to its restart
// helper. `scripts/restart-hive.mjs` can't import TypeScript, so `RestartRecord` and `HELPER_LIMITS` are its contract:
// a change to either is a change to the helper in the same commit.

import type { Lane } from "./index";

// ---------- GET /api/restart ----------

/** idle: nothing under way · checking: the checks run · waiting: for what's running · restarting: handing over. */
export type RestartPhase = "idle" | "checking" | "waiting" | "restarting";

/** The six steps, in order, as the panel lists them. */
export type RestartStepId = "fetch" | "forward" | "typecheck" | "build" | "wait" | "restart";

export const RESTART_STEPS: readonly RestartStepId[] = ["fetch", "forward", "typecheck", "build", "wait", "restart"];

/**
 * todo: not reached · running · done · failed · skipped: not needed (the fast-forward with nothing new) · moved: runs in
 * the helper after the install, because package-lock.json changed (typecheck and build).
 */
export type RestartStepState = "todo" | "running" | "done" | "failed" | "skipped" | "moved";

export interface RestartStep {
  id: RestartStepId;
  state: RestartStepState;
  /** ISO times; null until the step starts, and until it ends. */
  startedAt: string | null;
  endedAt: string | null;
  /** A line under the step, such as "Nothing new: main is on origin/main" or "After the install". Null for none. */
  note: string | null;
}

/** One commit on origin/main the running hive doesn't have. */
export interface RestartCommit {
  /** The full sha; the page shows `shortSha`. */
  sha: string;
  subject: string;
  /** The commit's time, ISO. */
  at: string;
}

/** A failed check: shown in the panel until Close (DELETE /api/restart while idle). */
export interface RestartFailure {
  step: RestartStepId;
  /**
   * The whole sentence: "Typecheck failed on e5b07d4. The hive keeps running 2c6a542, main is back on 2c6a542, and the
   * held turns have started."
   */
  message: string;
  /** The step's last output lines, at most 40. */
  output: string[];
}

/** One live turn restarting waits for: a card's (setup included) or a project chat's. */
export interface RestartRunning {
  kind: "card" | "chat";
  /** The card's or the chat's id. */
  id: string;
  projectId: string;
  /** The card's lane; null for a project chat. */
  lane: Lane | null;
  /** Who runs it, in a sentence's words: "developer", "spec keeper", "setup", "project chat". */
  who: string;
  /** The card's or the chat's title. */
  title: string;
  /** When the turn started, ISO; null when unknown. */
  startedAt: string | null;
  /** A question or permission of this turn waits for your answer: the panel marks it "Asks you". */
  asks: boolean;
  /** Cut off by Restart now, it resumes by itself after the restart; false: it gets its cut-off line ("Won't resume by itself"). */
  resumes: boolean;
}

/** A turn the gate holds: it starts after the restart, on Cancel, or after a failed check. */
export interface RestartHeld {
  kind: "card" | "chat";
  id: string;
  title: string;
  /** "product owner", "spec reviewer", "project chat". */
  who: string;
  /** ISO. */
  since: string;
}

/** Restart now's button and line (see the spec's Waiting for what's running). */
export interface RestartNowInfo {
  enabled: boolean;
  /** Why it's greyed: "The landing always finishes first, so there's nothing to restart now." Null when enabled. */
  reason: string | null;
  /** How many running turns it cuts off, and how many of those resume by themselves or wait for you. */
  cuts: number;
  resumes: number;
  waitsForYou: number;
}

export interface RestartInfo {
  /** Restart and update is offered: the hive runs under `npm start` from a git checkout. */
  on: boolean;
  /** Why it isn't: "The hive runs under npm run dev, which reloads by itself." Null when on. */
  offReason: string | null;
  /** What runs now: the commit the hive started on (full sha) and its version. */
  running: { commit: string; version: string };
  /** origin/main as last fetched. */
  origin: {
    /** Its commit, full sha; null without an origin remote or before the first good fetch. */
    commit: string | null;
    /** The newest 20 commits in `running..origin/main`, newest first. */
    newCommits: RestartCommit[];
    /** How many there are in all. */
    count: number;
    /** When the last good fetch ended, ISO; null before one. */
    fetchedAt: string | null;
  };
  /**
   * Why it can't update, as the panel says it under the greyed button: "Can't update: packages/x.ts and 2 more files
   * are changed." Null when nothing refuses. Read when the panel opens and again at the press.
   */
  refusal: string | null;
  /** No origin remote: Restart and update is a plain restart. */
  plainRestart: boolean;
  /** package-lock.json differs from what's installed: the install runs first, and the typecheck and build move into the helper. */
  lockChanged: boolean;
  phase: RestartPhase;
  /** Restart now was pressed while checking: it restarts once the checks pass, without waiting for running turns. */
  nowPressed: boolean;
  /** The six steps, always in `RESTART_STEPS` order; all `todo` while idle with no run behind them. */
  steps: RestartStep[];
  /** The last failed check, until Close; null otherwise. */
  failure: RestartFailure | null;
  /** Every live turn, card and chat, oldest first. */
  runningNow: RestartRunning[];
  /** A landing under way in the hive's own repo: it always finishes first. Null when none. */
  landing: { cardId: string; title: string } | null;
  /** The turns the gate holds, oldest first. */
  held: RestartHeld[];
  restartNow: RestartNowInfo;
  /** What the last restart did, for Home's line until you close it. */
  lastRestart: LastRestart | null;
}

// ---------- The restarting screen ----------

/** What the `restarting` event carries, so the page can say it once the hive is gone. */
export interface RestartingScreen {
  /** The commit it restarts on, full sha. */
  toCommit: string;
  /** How many new commits it brings; 0 for a plain restart. */
  count: number;
  /** package-lock.json changed, so the helper installs dependencies first. */
  install: boolean;
  /** The helper's limits added up for this restart, rollback included: `restartTimeLimit(install)`. */
  limitMs: number;
  /** The helper's log, absolute; null on a phone's stream, which gets no path of the computer's. */
  logPath: string | null;
  /**
   * The commands that start the hive by hand, in order: the install when one runs, then `npm start`, in the checkout.
   * Empty on a phone's stream.
   */
  commands: string[];
}

// ---------- Home's line ----------

/** The helper's steps that can fail. */
export type HelperStep = "stop" | "install" | "typecheck" | "build" | "start" | "health";

/** The setting `lastRestart`: what the last restart did, until you close Home's line (DELETE /api/restart/last). */
export interface LastRestart {
  /** updated: started on new commits · restarted: nothing was new · rolled-back: the new version failed, the old one runs. */
  kind: "updated" | "restarted" | "rolled-back";
  /** The commit it ran before, and the one it restarted onto (for a rollback, the one that failed); full shas. */
  from: string;
  to: string;
  /** The version the hive runs now. */
  version: string;
  /** The newest 20 of the commits it brought (for a rollback, the ones it tried), newest first, and how many in all. */
  newCommits: RestartCommit[];
  count: number;
  /** The turns Restart now cut off: those that resumed by themselves, and those that wait for you. */
  resumed: number;
  waitsForYou: number;
  /** How many held turns started after the restart. */
  heldStarted: number;
  /** The helper step that failed, for a rollback; null otherwise. */
  failedStep: HelperStep | null;
  /** The old version didn't start again either, so the hive was started by hand. */
  down: boolean;
  /** The failed step's last output lines, at most 40. */
  output: string[];
  /** The helper's log, absolute; null when unknown. */
  log: string | null;
  /** When the hive came back, ISO. */
  at: string;
}

// ---------- restart.json: the hive's hand-over to scripts/restart-hive.mjs ----------

/**
 * `restart.json`, written beside `hive.db` just before the hive exits. The helper reads it from its first argument,
 * adds `outcome` before it starts anything, and leaves it for the next start, which moves it into `lastRestart`.
 */
export interface RestartRecord {
  v: 1;
  /** The commit the hive ran on, and the one it restarts on; full shas. Equal for a plain restart. */
  oldCommit: string;
  newCommit: string;
  /** The old hive's version, from APP_VERSION. */
  oldVersion: string;
  /** The hive's own checkout, absolute: where the helper installs, builds and starts. */
  checkout: string;
  /** HIVE_DB, absolute: the helper copies it and its -wal and -shm, and every file it writes sits in its folder. */
  db: string;
  /** The port the hive listens on, and answers GET /api/health on at 127.0.0.1. */
  port: number;
  /** The old hive's pid: the helper waits for it to end, then ends that pid alone. */
  pid: number;
  /** package-lock.json changed: the helper moves node_modules aside, installs, typechecks and builds into dist-next. */
  lockChanged: boolean;
  /**
   * SHA-256 (hex) of package-lock.json as it was on disk before main moved: the helper writes it to the stamp
   * (`installed-package-lock.sha256` beside hive.db) after a rollback. Null when it couldn't be read.
   */
  oldLockHash: string | null;
  /** What's new, for Home's line: the newest 20, newest first, and how many in all. */
  newCommits: RestartCommit[];
  count: number;
  /** How many running turns the hive cut off, and how many of those resume by themselves. */
  cutOff: number;
  resumes: number;
  /** How many turns the gate holds. */
  held: number;
  /** The helper's log, absolute: `logs/restart-<stamp>.log` beside hive.db. */
  log: string;
  /** When the hive wrote it, ISO. */
  at: string;
  /** Written by the helper, before it starts the new version, and again before it starts the old one. */
  outcome?: RestartOutcome;
}

export interface RestartOutcome {
  /** started: the new version answered · rolled-back: the old one did, after a failure · down: neither did. */
  result: "started" | "rolled-back" | "down";
  failedStep: HelperStep | null;
  /** The failed step's last output lines, at most 40; empty when nothing failed. */
  output: string[];
  /** The helper's log, absolute. */
  log: string;
  /** ISO. */
  at: string;
}

/**
 * The helper's limits. `scripts/restart-hive.mjs` copies them literally as `LIMITS`, and a test keeps the two equal.
 * The install's limit holds for each of its commands (`npm ci`, then esbuild's install on Windows).
 */
export const HELPER_LIMITS = {
  /** For the old hive's pid to end by itself, before the helper ends it. */
  pidWaitMs: 30_000,
  /** For the port to be free. */
  portWaitMs: 30_000,
  /** For each install command. */
  installMs: 600_000,
  typecheckMs: 300_000,
  buildMs: 300_000,
  /** For GET /api/health to answer once the hive is started. */
  healthMs: 90_000,
} as const;

/**
 * How long a restart can take before the restarting screen says "The hive hasn't come back.": the helper's limits added
 * up, with the install's two commands, the typecheck and the build when the lockfile changed, and a rollback's port wait
 * and health wait. About 4 minutes, or about 35 with an install.
 */
export function restartTimeLimit(lockChanged: boolean): number {
  const l = HELPER_LIMITS;
  const checks = lockChanged ? 2 * l.installMs + l.typecheckMs + l.buildMs : 0;
  return l.pidWaitMs + l.portWaitMs + checks + l.healthMs + l.portWaitMs + l.healthMs;
}

/** A commit as the page shows it: its first 7 characters. */
export const shortSha = (sha: string) => sha.slice(0, 7);

/** A failed helper step in a sentence, for Home's rolled-back line: "Installing dependencies failed." */
export function helperStepWords(step: HelperStep | null): string {
  switch (step) {
    case "stop":
      return "The old hive didn't stop.";
    case "install":
      return "Installing dependencies failed.";
    case "typecheck":
      return "The typecheck failed.";
    case "build":
      return "Building the page failed.";
    case "start":
      return "The new version didn't start.";
    case "health":
      return "The new version didn't answer in time.";
    default:
      return "It didn't start.";
  }
}
