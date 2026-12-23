// Restart and update (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md). What's new on origin/main
// against the commit the hive runs, the press, the checks in the hive's own checkout while the old hive keeps running,
// the wait for what's running, Restart now and Cancel, and the hand-over to the restart helper at the exit.
import { spawn as nodeSpawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  HELPER_LIMITS, RESTART_STEPS, restartTimeLimit, shortSha, type LastRestart, type RestartFailure, type RestartHeld,
  type RestartInfo, type RestartingScreen, type RestartNowInfo, type RestartPhase, type RestartRecord, type RestartRunning,
  type RestartStep, type RestartStepId, type RestartStepState,
} from "@hive/shared";
import type { HiveDb } from "../db";
import type { EventHub } from "../events";
import { HttpError, type HeldWhy } from "../hive";
import type { RestartGate } from "./gate";
import * as realGit from "./git";
import { runCommand, type CommandResult, type CommandRunner } from "./run";

/** The setting Home's line reads until you close it. */
export const LAST_RESTART = "lastRestart";
export const DEV_REASON = "The hive runs under npm run dev, which reloads by itself.";
export const NOT_NPM_START = "The hive wasn't started with npm start, so it can't restart itself.";
export const NO_CHECKOUT = "The hive doesn't run from a git checkout, so it can't update itself.";
export const LANDING_ONLY = "The landing always finishes first, so there's nothing to restart now.";
export const UNDER_WAY = "The restart is already under way.";
/** What the API answers while the hand-over runs (RestartGate.closing). */
export const RESTARTING_NOW = "The hive is restarting. Try again once it's back.";

/** The longest the exit waits for work in flight that started during the hand-over. */
const SETTLE_MS = 10_000;

/** The stamp `hive` writes after a good install, beside hive.db. */
export const STAMP_FILE = "installed-package-lock.sha256";

/** What the controller needs of the hive. */
export interface RestartHive {
  liveWork(): RestartRunning[];
  landingNow(): { cardId: string; title: string } | null;
  landingIn(root: string): boolean;
  heldList(): RestartHeld[];
  holdFollowUps(): number;
  standDownAll(): number;
  afterGateDown(why: Exclude<HeldWhy, "restart">): number;
  onLandingEnded(listener: (root: string) => void): void;
}

/** What the controller needs of the project chats. */
export interface RestartChats {
  liveWork(): RestartRunning[];
  heldList(): RestartHeld[];
  holdFollowUps(): number;
  standDownAll(): number;
  carryOnHeld(why: HeldWhy): number;
}

export type RestartGit = Pick<
  typeof realGit,
  "commitOf" | "hasOrigin" | "currentBranch" | "fetchMain" | "commitsBetween" | "refusal" | "fastForward" | "resetKeep" |
  "lockChanged" | "readStamp" | "showFile"
>;

export interface SpawnedHelper {
  unref(): void;
}

export interface RestartDeps {
  hive: RestartHive;
  chats: RestartChats;
  gate: RestartGate;
  hub: EventHub;
  db: Pick<HiveDb, "getSetting" | "setSetting" | "deleteSetting" | "listHeld">;
  /** The hive's own checkout, from `git rev-parse --show-toplevel`; null outside one. */
  checkout: string | null;
  /** HEAD when the hive started: the commit it runs. */
  runningCommit: string | null;
  version: string;
  /** HIVE_DB, absolute: every file the restart writes sits in its folder. */
  dbPath: string;
  port: number;
  /** `npm_lifecycle_event`: Restart and update is on only under `npm start`. */
  lifecycle: string | undefined;
  git?: RestartGit;
  run?: CommandRunner;
  spawn?: (file: string, args: string[], options: Parameters<typeof nodeSpawn>[2]) => SpawnedHelper;
  exit?: (code: number) => void;
  platform?: NodeJS.Platform;
  log?: (message: string) => void;
  /** How often origin/main is fetched while idle: 10 minutes. */
  fetchEveryMs?: number;
  /** How often the wait looks again, besides the gate's own changes: a second. */
  pollMs?: number;
  /** How long the restarting event has to reach the pages before the exit. */
  flushMs?: number;
  /** How long the exit waits at most for work in flight that started during the hand-over. */
  settleMs?: number;
  pid?: number;
}

const freshSteps = (): RestartStep[] =>
  RESTART_STEPS.map((id) => ({ id, state: "todo", startedAt: null, endedAt: null, note: null }));

/** A file stamp in `hive`'s own format, local time: 20261202-153012. */
function stamp(at: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
}

const samePath = (a: string, b: string) => process.platform === "win32"
  ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b);

type CheckResult = "ok" | "failed" | "cancelled";

export class RestartController {
  readonly on: boolean;
  readonly offReason: string | null;
  private readonly git: RestartGit;
  private readonly run: CommandRunner;
  private phase: RestartPhase = "idle";
  private steps: RestartStep[] = freshSteps();
  private failure: RestartFailure | null = null;
  private nowPressed = false;
  private origin: RestartInfo["origin"] = { commit: null, newCommits: [], count: 0, fetchedAt: null };
  private refusalText: string | null = null;
  private plain = false;
  private lockChangedNow = false;
  /** HEAD before the fast-forward, and after it: Cancel and a failed check put main back only from the second. */
  private forwardFrom: string | null = null;
  private forwardTo: string | null = null;
  /** The commit the typecheck and page build passed on. */
  private checkedCommit: string | null = null;
  /** The stamp as it was at the press: what the moved-aside node_modules hold, for a rollback. */
  private oldStamp: string | null = null;
  private abort: AbortController | null = null;
  private cancelled = false;
  private checks: Promise<void> | null = null;
  private finishing: Promise<void> | null = null;
  private fetchTimer: ReturnType<typeof setInterval> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshing: Promise<void> | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(private deps: RestartDeps) {
    this.git = deps.git ?? realGit;
    this.run = deps.run ?? runCommand;
    if (deps.lifecycle !== "start") {
      this.on = false;
      this.offReason = deps.lifecycle === "dev" ? DEV_REASON : NOT_NPM_START;
    } else if (!deps.checkout || !deps.runningCommit) {
      this.on = false;
      this.offReason = NO_CHECKOUT;
    } else {
      this.on = true;
      this.offReason = null;
    }
    // The held note's "once N sessions finish".
    deps.gate.liveCount = () => this.live().length;
  }

  private log(message: string): void {
    (this.deps.log ?? console.error)(message);
  }

  private get stampPath(): string {
    return join(dirname(this.deps.dbPath), STAMP_FILE);
  }

  private get running(): string {
    return this.deps.runningCommit ?? "";
  }

  /** Fetches at once and every 10 minutes, and reads the count again after every landing in the hive's own repo. */
  start(): void {
    this.deps.gate.onChange(() => {
      if (this.phase === "waiting") this.maybeRestart();
    });
    if (!this.on) return;
    // What runs and what's held change with the turns: the panel's Running now and "Waiting for the restart" follow.
    this.unsubscribe = this.deps.hub.subscribe((event) => {
      if (event.type === "turn.started" || event.type === "turn.ended" || event.type === "card.updated" ||
        event.type === "projectChat.updated") this.emitSoon();
    });
    this.deps.hive.onLandingEnded((root) => {
      if (this.deps.checkout && samePath(root, this.deps.checkout)) void this.refresh(false);
    });
    this.fetchTimer = setInterval(() => void this.refresh(true), this.deps.fetchEveryMs ?? 10 * 60_000);
    this.fetchTimer.unref?.();
    void this.refresh(true);
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.fetchTimer) clearInterval(this.fetchTimer);
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.fetchTimer = this.pollTimer = this.emitTimer = null;
  }

  // ---------- reads ----------

  info(): RestartInfo {
    const runningNow = this.live();
    const held = [...this.deps.hive.heldList(), ...this.deps.chats.heldList()].sort((a, b) => a.since.localeCompare(b.since));
    return {
      on: this.on,
      offReason: this.offReason,
      running: { commit: this.running, version: this.deps.version },
      origin: { ...this.origin, newCommits: [...this.origin.newCommits] },
      refusal: this.refusalText,
      plainRestart: this.plain,
      lockChanged: this.lockChangedNow,
      phase: this.phase,
      nowPressed: this.nowPressed,
      steps: this.steps.map((s) => ({ ...s })),
      failure: this.failure,
      runningNow,
      landing: this.deps.hive.landingNow(),
      held,
      restartNow: this.restartNowInfo(runningNow),
      lastRestart: this.deps.db.getSetting<LastRestart>(LAST_RESTART) ?? null,
    };
  }

  /** Every live turn, cards' and chats', oldest first: what restarting waits for. */
  private live(): RestartRunning[] {
    return [...this.deps.hive.liveWork(), ...this.deps.chats.liveWork()]
      .sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""));
  }

  private restartNowInfo(live: RestartRunning[]): RestartNowInfo {
    const resumes = live.filter((w) => w.resumes).length;
    const underWay = this.phase === "checking" || this.phase === "waiting";
    const landingOnly = live.length === 0 && this.deps.hive.landingNow() !== null;
    return {
      enabled: underWay && !landingOnly,
      reason: underWay && landingOnly ? LANDING_ONLY : null,
      cuts: live.length,
      resumes,
      waitsForYou: live.length - resumes,
    };
  }

  /**
   * Reads what's new again: fetches first when `fetch` (never while a landing in the same repo runs, nor while the
   * checkout isn't on main), then origin/main's commit, the new commits against the running one, the refusal and the
   * lockfile. A failed fetch keeps the last count. Only while idle: the checks read these themselves.
   */
  refresh(fetch: boolean): Promise<void> {
    if (!this.on || this.phase !== "idle") return Promise.resolve();
    if (this.refreshing) return this.refreshing;
    this.refreshing = this.refreshNow(fetch).finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  private async refreshNow(fetch: boolean): Promise<void> {
    const root = this.deps.checkout!;
    try {
      this.plain = !(await this.git.hasOrigin(root));
      const onMain = (await this.git.currentBranch(root)) === "main";
      if (fetch && !this.plain && onMain && !this.deps.hive.landingIn(root)) {
        const fetched = await this.git.fetchMain(root);
        if (fetched.ok) this.origin.fetchedAt = new Date().toISOString();
        else this.log(`Fetching origin/main for the restart failed: ${fetched.reason}`);
      }
      if (this.phase !== "idle") return;
      await this.readOrigin(true);
      this.refusalText = await this.git.refusal(root);
    } catch (error) {
      this.log(`Reading what's new for the restart failed: ${String(error)}`);
    }
    this.emit();
  }

  /** origin/main (or main without a remote), the commits it has that the running one doesn't, and the lockfile. */
  private async readOrigin(lock: boolean): Promise<void> {
    const root = this.deps.checkout!;
    const target = this.plain ? await this.git.commitOf(root, "HEAD") : await this.git.commitOf(root, "refs/remotes/origin/main");
    this.origin.commit = this.plain ? null : target;
    const between = target ? await this.git.commitsBetween(root, this.running, target) : { commits: [], count: 0 };
    this.origin.newCommits = between.commits;
    this.origin.count = between.count;
    if (lock) this.lockChangedNow = await this.git.lockChanged(root, this.running, target ?? this.running, this.stampPath);
  }

  // ---------- the press ----------

  /** POST /api/restart: the refusals again, then the gate goes up and the checks run. */
  async press(): Promise<RestartInfo> {
    if (!this.on) throw new HttpError(409, this.offReason ?? NO_CHECKOUT);
    if (this.phase !== "idle") throw new HttpError(409, UNDER_WAY);
    const root = this.deps.checkout!;
    const refusal = await this.git.refusal(root);
    this.refusalText = refusal;
    if (refusal) {
      this.emit();
      throw new HttpError(409, refusal);
    }
    if (this.phase !== "idle") throw new HttpError(409, UNDER_WAY);
    this.phase = "checking";
    this.steps = freshSteps();
    this.failure = null;
    this.nowPressed = false;
    this.cancelled = false;
    this.forwardFrom = this.forwardTo = this.checkedCommit = null;
    this.oldStamp = this.git.readStamp(this.stampPath);
    // From here on no new turn starts (docs/specs/…, No new turn starts).
    this.deps.gate.raise();
    this.checks = this.runChecks().catch((error: unknown) => this.checksThrew(error));
    this.emit();
    return this.info();
  }

  /**
   * A check threw rather than fail, such as a lockfile another program held. It ends as a failed check: left there, the
   * gate would hold every turn back until the hive is closed (docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md).
   */
  private async checksThrew(error: unknown): Promise<void> {
    const reason = error instanceof Error ? error.message : String(error);
    this.log(`The restart's checks failed: ${reason}`);
    if (this.phase === "idle" || this.phase === "restarting") return;
    const step = this.steps.find((s) => s.state === "running") ?? this.steps.find((s) => s.state === "todo") ?? this.steps[0]!;
    try {
      if (this.cancelled) await this.afterCancel();
      else await this.failCheck(step.id, `The check stopped: ${reason.replace(/\.$/, "")}`, [reason]);
    } catch (again) {
      // Even putting main back failed: the hive goes on running all the same.
      this.log(`Ending the restart failed: ${String(again)}`);
      this.endRun();
      this.lowerGate("failed");
      this.emit();
    }
  }

  private async runChecks(): Promise<void> {
    const root = this.deps.checkout!;
    this.plain = !(await this.git.hasOrigin(root));
    // A landing in the same repo fetches and moves main: the checks wait for it.
    if (this.deps.hive.landingIn(root)) {
      this.setStep("fetch", "running", "Waits for the landing to finish first.");
      while (this.deps.hive.landingIn(root) && !this.cancelled) await this.sleep(this.deps.pollMs ?? 1000);
    }
    if (this.cancelled) return this.afterCancel();

    if (this.plain) {
      this.setStep("fetch", "skipped", "No origin remote: a plain restart.");
    } else {
      this.setStep("fetch", "running", null);
      const fetched = await this.git.fetchMain(root);
      if (this.cancelled) return this.afterCancel();
      if (!fetched.ok) return this.failCheck("fetch", `Fetching origin/main failed: ${fetched.reason.replace(/\.$/, "")}`, [fetched.reason]);
      this.origin.fetchedAt = new Date().toISOString();
      this.setStep("fetch", "done", null);
    }

    const before = await this.git.commitOf(root, "HEAD");
    this.forwardFrom = before;
    if (this.plain) {
      this.setStep("forward", "skipped", "No origin remote: main stays where it is.");
    } else {
      const target = await this.git.commitOf(root, "refs/remotes/origin/main");
      if (!target || target === before) {
        this.setStep("forward", "skipped", "Nothing new: main is on origin/main");
      } else {
        this.setStep("forward", "running", null);
        const ff = await this.git.fastForward(root);
        if (!ff.ok) return this.failCheck("forward", `Moving main forward failed: ${ff.reason.replace(/\.$/, "")}`, ff.output.split(/\r?\n/));
        this.forwardTo = await this.git.commitOf(root, "HEAD");
        this.setStep("forward", "done", `Main moved to ${shortSha(this.forwardTo ?? "")}.`);
      }
    }
    if (this.cancelled) return this.afterCancel();
    await this.readOrigin(false);

    const checked = await this.checkCode();
    if (checked === "cancelled" || this.cancelled) return this.afterCancel();
    if (checked === "failed") return;
    this.phase = "waiting";
    this.setStep("wait", "running", null);
    this.pollTimer = setInterval(() => this.maybeRestart(), this.deps.pollMs ?? 1000);
    this.pollTimer.unref?.();
    this.maybeRestart();
  }

  /**
   * The typecheck and the page build into dist-next on HEAD, or, with the lockfile changed, both moved into the helper,
   * after the install. A failure is a failed check.
   */
  private async checkCode(): Promise<CheckResult> {
    const root = this.deps.checkout!;
    const head = await this.git.commitOf(root, "HEAD");
    this.lockChangedNow = await this.git.lockChanged(root, this.running, head ?? this.running, this.stampPath);
    if (this.lockChangedNow) {
      const note = "package-lock.json changed: it runs after the install, in the restart.";
      this.setStep("typecheck", "moved", note);
      this.setStep("build", "moved", note);
      this.checkedCommit = head;
      return "ok";
    }
    this.setStep("typecheck", "running", null);
    const typecheck = await this.command(["npm", "run", "typecheck"], root, HELPER_LIMITS.typecheckMs);
    if (this.cancelled) return "cancelled";
    if (!typecheck.ok) {
      await this.failCheck("typecheck", `Typecheck failed on ${shortSha(head ?? "")}`, typecheck.output);
      return "failed";
    }
    this.setStep("typecheck", "done", null);
    this.setStep("build", "running", null);
    // The new page carries the new version.
    const version = await this.command([process.execPath, "scripts/gen-version.mjs"], root, HELPER_LIMITS.buildMs);
    const build = version.ok
      ? await this.command(["npx", "vite", "build", "--outDir", "dist-next", "--emptyOutDir"], join(root, "packages", "frontend"),
        HELPER_LIMITS.buildMs)
      : version;
    if (this.cancelled) return "cancelled";
    if (!build.ok) {
      await this.failCheck("build", `Building the page failed on ${shortSha(head ?? "")}`, build.output);
      return "failed";
    }
    this.setStep("build", "done", null);
    this.checkedCommit = head;
    return "ok";
  }

  private async command(command: string[], cwd: string, limitMs: number): Promise<CommandResult> {
    // Cancel pressed before the check got here: it doesn't start.
    if (this.cancelled) return { ok: false, output: [], reason: "it was stopped" };
    this.abort = new AbortController();
    try {
      return await this.run(command, cwd, limitMs, this.abort.signal);
    } finally {
      this.abort = null;
    }
  }

  // ---------- waiting, Restart now and Cancel ----------

  /** Restarts once no turn runs (or Restart now was pressed), nothing is in flight and nothing lands. */
  private ready(): boolean {
    return (this.nowPressed || this.live().length === 0) && this.deps.gate.inFlight === 0 && this.deps.hive.landingNow() === null;
  }

  private maybeRestart(): void {
    if (this.phase !== "waiting" || this.finishing || this.cancelled) return;
    this.emitSoon();
    if (!this.ready()) return;
    this.finishing = this.finish()
      .catch((error: unknown) => this.log(`Restarting the hive failed: ${String(error)}`))
      .finally(() => (this.finishing = null));
  }

  private async finish(): Promise<void> {
    const root = this.deps.checkout!;
    // A hive card that landed meanwhile moved main past the checked commit: check what will run.
    const head = await this.git.commitOf(root, "HEAD");
    if (head !== this.checkedCommit) {
      this.setStep("wait", "running", `Main moved to ${shortSha(head ?? "")} while it waited: checking it again.`);
      const checked = await this.checkCode();
      if (checked !== "ok" || this.cancelled || this.phase !== "waiting") return;
      if (!this.ready()) return;
    }
    if (this.cancelled || this.phase !== "waiting") return;
    await this.handOver();
  }

  /** POST /api/restart/now: skips the wait for running turns; work in flight and a landing still finish first. */
  restartNow(): RestartInfo {
    if (this.phase !== "checking" && this.phase !== "waiting") throw new HttpError(409, "No restart is under way.");
    const info = this.restartNowInfo(this.live());
    if (!info.enabled) throw new HttpError(409, info.reason ?? "Restart now isn't on offer.");
    this.nowPressed = true;
    this.emit();
    this.maybeRestart();
    return this.info();
  }

  /**
   * DELETE /api/restart: Cancel while checking or waiting, as a failed check without the failure; while idle, Close of
   * a failed check's panel.
   */
  async cancel(): Promise<RestartInfo> {
    if (this.phase === "restarting") throw new HttpError(409, "The hive is restarting.");
    if (this.phase === "idle") {
      this.failure = null;
      this.emit();
      return this.info();
    }
    this.cancelled = true;
    this.abort?.abort();
    if (this.phase === "checking") {
      await this.checks;
    } else {
      await this.finishing;
      await this.afterCancel();
    }
    return this.info();
  }

  private async afterCancel(): Promise<void> {
    if (this.phase === "idle" || this.phase === "restarting") return;
    await this.putMainBack();
    this.removeDistNext();
    this.endRun();
    this.steps = freshSteps();
    this.lowerGate("cancel");
    this.emit();
    void this.refresh(false);
  }

  /** A failed check: main back, dist-next gone, the gate down and the held turns started; the panel says why. */
  private async failCheck(step: RestartStepId, lead: string, output: string[]): Promise<void> {
    this.setStep(step, "failed", null);
    const back = await this.putMainBack();
    this.removeDistNext();
    this.endRun();
    const started = this.lowerGate("failed");
    this.failure = {
      step,
      message: `${lead}. The hive keeps running ${shortSha(this.running)}, main is ${back.moved ? "back " : ""}on ` +
        `${shortSha(back.head ?? "")}${started > 0 ? ", and the held turns have started" : ""}.`,
      output: output.filter((line, i, all) => line.trim() || i < all.length - 1).slice(-40),
    };
    this.emit();
    void this.refresh(false);
  }

  private endRun(): void {
    this.phase = "idle";
    this.nowPressed = false;
    this.cancelled = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  /** Main back on the commit before the fast-forward, only if it's still where the fast-forward put it. */
  private async putMainBack(): Promise<{ head: string | null; moved: boolean }> {
    const root = this.deps.checkout!;
    let head = await this.git.commitOf(root, "HEAD");
    let moved = false;
    if (this.forwardFrom && this.forwardTo && this.forwardFrom !== this.forwardTo && head === this.forwardTo) {
      const reset = await this.git.resetKeep(root, this.forwardFrom);
      if (reset.ok) {
        moved = true;
        head = this.forwardFrom;
      } else {
        this.log(`Putting main back on ${shortSha(this.forwardFrom)} failed: ${reset.reason}`);
      }
    }
    this.forwardFrom = this.forwardTo = null;
    return { head, moved };
  }

  private removeDistNext(): void {
    try {
      rmSync(join(this.deps.checkout!, "packages", "frontend", "dist-next"), { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
      this.log(`Removing dist-next failed: ${String(error)}`);
    }
  }

  private lowerGate(why: Exclude<HeldWhy, "restart">): number {
    this.deps.gate.lower();
    let started = 0;
    try {
      started += this.deps.hive.afterGateDown(why);
    } catch (error) {
      this.log(`Carrying the held card turns on failed: ${String(error)}`);
    }
    try {
      started += this.deps.chats.carryOnHeld(why);
    } catch (error) {
      this.log(`Carrying the held chat turns on failed: ${String(error)}`);
    }
    return started;
  }

  // ---------- the hand-over ----------

  /**
   * Writes restart.json beside hive.db, copies the running commit's helper beside it and starts it, tells the pages,
   * then ends every running turn's process with its end handlers off, and exits.
   */
  private async handOver(): Promise<void> {
    const root = this.deps.checkout!;
    const dbDir = dirname(resolve(this.deps.dbPath));
    // From here no new work starts (the API refuses it, and Land on main queues without its checks), so nothing the
    // exit would cut off mid-git can begin while the hand-over reads git.
    this.deps.gate.close();
    let head: string;
    let helper: string | null;
    let brought: { commits: RestartRecord["newCommits"]; count: number };
    try {
      head = (await this.git.commitOf(root, "HEAD")) ?? this.running;
      // The running commit's own helper, never the new one: a broken update can't break its own way back.
      helper = await this.git.showFile(root, this.running, "scripts/restart-hive.mjs");
      brought = helper === null ? { commits: [], count: 0 } : await this.git.commitsBetween(root, this.running, head);
    } catch (error) {
      this.deps.gate.open();
      throw error;
    }
    if (this.cancelled || this.phase !== "waiting") {
      this.deps.gate.open();
      return;
    }
    if (helper === null) return this.failRestart("The restart helper isn't in the commit the hive runs");
    // Checked again after git: work that began meanwhile (an ended turn's end handler, a move pressed just before the
    // gate closed, a turn that ended after Restart now) settles first. The wait carries on, and this runs again once it
    // has.
    if (!this.ready()) {
      this.deps.gate.open();
      return;
    }

    // From here to the exit nothing awaits but the flush, so the counts below are what the hive cuts off and holds.
    this.setStep("wait", "done", null);
    this.setStep("restart", "running", null);
    this.phase = "restarting";
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    const live = this.live();
    this.deps.hive.holdFollowUps();
    this.deps.chats.holdFollowUps();
    const now = new Date();
    const logPath = join(dbDir, "logs", `restart-${stamp(now)}.log`);
    const recordPath = join(dbDir, "restart.json");
    const helperPath = join(dbDir, "restart", "helper.mjs");
    const record: RestartRecord = {
      v: 1,
      oldCommit: this.running,
      newCommit: head,
      oldVersion: this.deps.version,
      checkout: root,
      db: resolve(this.deps.dbPath),
      port: this.deps.port,
      pid: this.deps.pid ?? process.pid,
      lockChanged: this.lockChangedNow,
      oldLockHash: this.oldStamp,
      newCommits: brought.commits,
      count: brought.count,
      cutOff: live.length,
      resumes: live.filter((w) => w.resumes).length,
      held: this.deps.db.listHeld().length,
      log: logPath,
      at: now.toISOString(),
    };
    try {
      mkdirSync(join(dbDir, "restart"), { recursive: true });
      mkdirSync(join(dbDir, "logs"), { recursive: true });
      writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
      writeFileSync(helperPath, helper);
      const spawn = this.deps.spawn ?? ((file, args, options) => nodeSpawn(file, args, options!));
      const child = spawn(process.execPath, [helperPath, recordPath], {
        detached: true, windowsHide: true, stdio: "ignore", env: process.env, cwd: dbDir,
      });
      child.unref();
    } catch (error) {
      rmSync(recordPath, { force: true });
      return this.failRestart(`The restart helper couldn't start: ${(error as Error).message.replace(/\.$/, "")}`);
    }
    const screen: RestartingScreen = {
      toCommit: head,
      count: brought.count,
      install: this.lockChangedNow,
      limitMs: restartTimeLimit(this.lockChangedNow),
      logPath,
      commands: this.handCommands(root),
    };
    this.deps.hub.emit({ type: "restart.updated", restarting: screen });
    this.deps.hive.standDownAll();
    this.deps.chats.standDownAll();
    this.log(`Restarting: the helper takes over (record ${recordPath}, log ${logPath}).`);
    await new Promise((done) => setTimeout(done, this.deps.flushMs ?? 300));
    // Nothing new can start now, and the killed turns run no end handlers; anything a timer started meanwhile (a limit
    // that lifted reads a review's diff) still settles before the exit, for at most SETTLE_MS.
    await Promise.race([this.deps.gate.settled(), new Promise((done) => setTimeout(done, this.deps.settleMs ?? SETTLE_MS))]);
    (this.deps.exit ?? ((code: number) => process.exit(code)))(0);
  }

  /** The API refuses new work while the hand-over runs: see RestartGate.closing. */
  get closing(): boolean {
    return this.deps.gate.closing;
  }

  /** The handover couldn't start the helper: as a failed check, on the restart step. */
  private async failRestart(lead: string): Promise<void> {
    this.phase = "waiting";
    await this.failCheck("restart", lead, []);
  }

  /** The commands that start the hive by hand: the install when one runs, then npm start, in the checkout. */
  private handCommands(root: string): string[] {
    const platform = this.deps.platform ?? process.platform;
    const install = !this.lockChangedNow ? []
      : platform === "win32" ? ["npm ci --ignore-scripts", "node node_modules/esbuild/install.js"] : ["npm ci"];
    return [`cd "${root}"`, ...install, "npm start"];
  }

  // ---------- Home's line ----------

  /** DELETE /api/restart/last: Home's line closes. */
  clearLast(): RestartInfo {
    this.deps.db.deleteSetting(LAST_RESTART);
    this.emit();
    return this.info();
  }

  // ---------- helpers ----------

  private setStep(id: RestartStepId, state: RestartStepState, note: string | null): void {
    const now = new Date().toISOString();
    this.steps = this.steps.map((step) => {
      if (step.id !== id) return step;
      const startedAt = state === "running" ? (step.state === "running" ? step.startedAt : now) : step.startedAt ?? (state === "done" || state === "failed" ? now : null);
      const endedAt = state === "running" || state === "todo" ? null : now;
      return { id, state, startedAt, endedAt, note };
    });
    this.emit();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((done) => {
      const t = setTimeout(done, ms);
      t.unref?.();
    });
  }

  /** `restart.updated`, with no body: the desktop pages refetch GET /api/restart. */
  private emit(): void {
    if (this.emitTimer) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    this.deps.hub.emit({ type: "restart.updated" });
  }

  /** At most four a second while the wait's counts change with every end of work. */
  private emitSoon(): void {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.deps.hub.emit({ type: "restart.updated" });
    }, 250);
    this.emitTimer.unref?.();
  }
}
