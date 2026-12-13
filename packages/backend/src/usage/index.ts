// The plan usage the hive holds (docs/specs/2026-11-29-usage-status.md, The service): read at startup, every 5 minutes
// and shortly after session turns end, one read at a time, held in memory and pushed as `usage.updated`. While the limit
// hold stands, it reads every minute and hands each read to the hold, which may lift it
// (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, The limit hold).
//
// Each read also names the subscription signed in, and every `ok` read with an organization is stored under it, so the
// Usage page can show each subscription's last known usage
// (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription). The held read itself still
// starts empty after a restart: stored numbers never pose as current. They're only listed in `others`, with their age,
// and the header meter reads the live read alone. The held windows follow the signed-in subscription, so one
// subscription's numbers never show under another's name.
//
// With a `fixed-usage.json` beside the database at start, the service is in fixed mode for its whole life: it shows that
// file as it stands, reads nothing from Claude Code, schedules no timer and never feeds the limit hold. Without
// `fixedPath`, or without the file, nothing changes; a file that appears later changes nothing.
//
// `refresh()` is the Usage page's Refresh: a read that starts after the press, waiting first for one in flight.
//
// Those reads are quick reads (docs/specs/2026-12-12-usage-reads-that-hang.md, The two reads): the SDK's usage request,
// which has no severity and no tips. A full `/usage` read runs at start and then 15 minutes after the last one ended,
// one at a time, when the source has one. The quick read's windows take label, severity and order from the newest `ok`
// full read, for 30 minutes at most, and the tips are that full read's. A full read that fails only logs. Each read logs
// one line, with its time and how it ended, and never a name, an email or an id.
import { existsSync } from "node:fs";
import type { UsageAccount, UsageInfo, UsageTips, UsageWindow } from "@hive/shared";
import type { EventHub } from "../events";
import type { RunningTurn, SessionRunner, TurnHandlers, TurnRequest } from "../sessions/types";
import type { ClaudeUser } from "./account";
import { classify, lendFromFull, type KeptFullRead, type UsageRead, type UsageVerdict } from "./classify";
import { FixedUsage } from "./fixed";
import type { LimitHold } from "./limitHold";
import type { UsageSource } from "./sdkUsage";
import { toSubscription } from "./subscription";
import type { SubscriptionStore } from "./subscriptions";

export { SdkUsageSource, type UsageSource } from "./sdkUsage";

/** A read every 5 minutes. */
export const USAGE_REFRESH_MS = 5 * 60_000;
/** A failed read is retried once after 30 s; if the retry fails too, the next try is the 5-minute tick. */
export const USAGE_RETRY_MS = 30_000;
/** Reads after turns: at most one a minute, counted from when the last read started. */
export const USAGE_TURN_THROTTLE_MS = 60_000;
/** A read every minute while the limit hold stands. */
export const USAGE_LIMIT_REFRESH_MS = 60_000;
/** A full `/usage` read 15 minutes after the last one ended, for the colours and the tips. */
export const USAGE_FULL_REFRESH_MS = 15 * 60_000;

/** A duration as the log says it: seconds with one decimal. */
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** How a read ended, as its log line says it. */
function outcomeWords(v: UsageVerdict, ms: number): string {
  if (v.status === "ok") return `ok in ${seconds(ms)}`;
  if (v.status === "no-limits") return `no plan limits in ${seconds(ms)}`;
  return `failed in ${seconds(ms)}: ${v.error}`;
}

export class UsageService {
  private state: UsageInfo = { status: "reading", windows: [], tips: null, readAt: null, error: null, nextReadAt: null, limit: null };
  private hadOk = false;
  private inFlight: Promise<UsageInfo> | null = null;
  /** The read that waits for the one in flight (refresh()); presses meanwhile share it. */
  private followUp: Promise<UsageInfo> | null = null;
  private lastStart: number | null = null;
  /** The one timer for the next read, and when it's due. */
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerDue: number | null = null;
  /** A turn ended while the last read was too recent: a read at or after this time covers it. */
  private turnDue: number | null = null;
  private stopped = true;
  /** Inside apply(): the read's own usage.updated follows, so the hold's changes send none of their own. */
  private applying = false;
  /** Whether the hold stood at the last change, to tell a lift. */
  private held = false;
  /** Set once in fixed mode. */
  private fixed: FixedUsage | null = null;
  /** The last `ok` quick read's own windows and the subscription it named: rebuilt when a full read lands. */
  private lastQuick: { windows: UsageWindow[]; subscriptionId: string | null } | null = null;
  /** The newest `ok` full read, and the newest full read's tips (an `ok` or a no-limits one). */
  private fullRead: KeptFullRead | null = null;
  private fullTips: UsageTips | null = null;
  private fullRunning = false;
  /** The timer for the next full read. */
  private fullTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly deps: {
      source: UsageSource;
      hub: EventHub;
      /** The limit hold: every ok read goes to it, and its changes go out as usage.updated. */
      hold?: LimitHold;
      /** How many cards wait for the limit: the header's count. */
      waitingCount?: () => number;
      /** Every subscription's last known usage. Without it nothing is kept, and `others` is left out. */
      subscriptions?: SubscriptionStore;
      /**
       * Claude Code's own names for the user (`.claude.json`), read beside each read: they name a personal subscription.
       */
      claudeUser?: () => Promise<ClaudeUser | null>;
      /** The fixed usage file's path; fixed mode when the file is there at start(). */
      fixedPath?: string;
      /** Told once when fixed mode starts, and one line per read. */
      log?: (message: string) => void;
    },
  ) {
    this.held = !!deps.hold?.standing();
    deps.hold?.onChange(() => this.holdChanged());
  }

  /** Start reading: the first read at once, then on the timer. */
  start(): void {
    const path = this.deps.fixedPath;
    if (path && existsSync(path)) {
      // Fixed mode, for the rest of this service's life: stopped stays true so no read is ever scheduled.
      this.stopped = true;
      this.fixed = new FixedUsage(path);
      this.deps.log?.(`Usage fixed from ${path}, not read from Claude Code`);
      this.fixed.start((info) => this.deps.hub.emit({ type: "usage.updated", usage: info }));
      return;
    }
    this.stopped = false;
    void this.read();
    this.readFull();
  }

  stop(): void {
    this.stopped = true;
    this.fixed?.stop();
    this.clearTimer();
    if (this.fullTimer) clearTimeout(this.fullTimer);
    this.fullTimer = null;
    this.deps.source.close?.();
  }

  /**
   * The held state, answered at once, with the limit hold and how many cards wait for it, and every stored
   * subscription but the signed-in one, sorted by name. `account` and `others` are there when the hive keeps subscriptions. Starts no read.
   */
  info(): UsageInfo {
    if (this.fixed) return this.fixed.current();
    const limit = this.deps.hold?.info(this.deps.waitingCount?.() ?? 0) ?? null;
    if (!this.deps.subscriptions) return { ...this.state, limit };
    const own = this.state.account?.id;
    return { ...this.state, account: this.state.account ?? null, limit, others: this.deps.subscriptions.list().filter((s) => s.id !== own) };
  }

  /** The usage comes from a fixed file on a test hive, not from Claude Code's `/usage`. */
  isFixed(): boolean {
    return this.fixed !== null;
  }

  /**
   * Forget a stored subscription: every open page hears at once. Undefined when none was stored under that id, and in
   * fixed mode, where the page lists the file's subscriptions, so the real store is never touched.
   */
  forget(id: string): UsageInfo | undefined {
    if (this.fixed) return undefined;
    if (!this.deps.subscriptions?.forget(id)) return undefined;
    const info = this.info();
    this.deps.hub.emit({ type: "usage.updated", usage: info });
    return info;
  }

  /** Read now, or join the read in flight. Resolves with the state once the read is applied. */
  read(): Promise<UsageInfo> {
    if (this.fixed) return Promise.resolve(this.info());
    if (this.inFlight) return this.inFlight;
    this.clearTimer();
    this.lastStart = Date.now();
    // This read covers every turn that ended before it started.
    this.turnDue = null;
    const run = (async () => {
      const claudeUser = this.deps.claudeUser?.().catch(() => null);
      const started = Date.now();
      let read: UsageRead;
      try {
        read = await this.deps.source.read();
      } catch (err) {
        read = { kind: "error", message: err instanceof Error ? err.message : String(err) };
      }
      const took = Date.now() - started;
      const user = claudeUser ? await claudeUser : null;
      this.applying = true;
      let verdict: UsageVerdict;
      try {
        verdict = this.apply(read, user);
      } finally {
        this.applying = false;
      }
      this.deps.log?.(`Usage quick read: ${outcomeWords(verdict, took)}`);
      this.inFlight = null;
      const info = this.info();
      this.deps.hub.emit({ type: "usage.updated", usage: info });
      return info;
    })();
    this.inFlight = run;
    return run;
  }

  /**
   * Refresh on the Usage page (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription): a
   * read that starts after the press. With a read in flight, wait for it to end, then read; presses meanwhile share
   * that one follow-up. In fixed mode the file as it stands.
   */
  refresh(): Promise<UsageInfo> {
    if (this.fixed) return Promise.resolve(this.info());
    if (!this.inFlight) return this.read();
    this.followUp ??= this.inFlight.then(() => {
      this.followUp = null;
      return this.read();
    });
    return this.followUp;
  }

  /** A session turn ended: read at once, unless a read started in the last minute; then one read a minute after it. */
  afterTurn(): void {
    if (this.stopped) return;
    const due = this.lastStart === null ? 0 : this.lastStart + USAGE_TURN_THROTTLE_MS;
    if (!this.inFlight && Date.now() >= due) {
      void this.read();
      return;
    }
    this.turnDue = due;
    // While a read runs, its end schedules the next one with turnDue in mind.
    if (!this.inFlight) this.scheduleAt(due);
  }

  /**
   * Take a read in, following the signed-in subscription: an `ok` read with an organization is stored under it, and a
   * failed read never leaves one subscription's windows under another's name.
   */
  private apply(read: UsageRead, user: ClaudeUser | null): UsageVerdict {
    const before = this.state;
    const v = classify(read, this.hadOk);
    const now = Date.now();
    const readAt = new Date(now).toISOString();
    // A raw account when accountInfo() named an organization, "none" when it answered without one, null when it didn't answer.
    const said = read.account ?? null;
    const named: UsageAccount | null = said && said !== "none" ? toSubscription(said, user) : null;
    // A quick read has no severity and no tips: the newest full read lends them. A `done` read brings its own.
    const quick = read.kind === "quick";
    if (v.status === "ok") {
      this.hadOk = true;
      let windows = v.windows;
      let tips = v.tips;
      if (quick) {
        this.lastQuick = { windows: v.windows, subscriptionId: named?.id ?? null };
        windows = lendFromFull(v.windows, this.fullRead, named?.id ?? null, now);
        tips = this.fullTips;
      }
      if (named) this.deps.subscriptions?.put(named, windows, readAt);
      this.state = { status: "ok", account: named, windows, windowsLive: true, tips, readAt, error: null, nextReadAt: null, limit: null };
    } else if (v.status === "no-limits") {
      const tips = quick ? this.fullTips : v.tips;
      this.state = { status: "no-limits", account: named, windows: [], windowsLive: false, tips, readAt, error: null, nextReadAt: null, limit: null };
    } else {
      // By default the last good read's windows, tips and time stay, greyed on the page: when the call didn't answer,
      // when it names the held windows' subscription, or "none" while they belong to none.
      const failed: UsageInfo = { ...before, status: "failed", error: v.error, nextReadAt: null };
      const held = before.account;
      if (named && named.id !== held?.id) {
        // Another subscription is signed in: its own stored windows and their time, or none. They aren't live.
        const stored = this.deps.subscriptions?.get(named.id);
        this.state = { ...failed, account: named, windows: stored?.windows ?? [], windowsLive: false, readAt: stored?.readAt ?? null };
      } else if (said === "none" && held) {
        // Signed out, or an API key: the old subscription moves to others, and Plan limits names nobody.
        this.state = { ...failed, account: null, windows: [], windowsLive: false, readAt: null };
      } else if (named) {
        // The same subscription: its name and plan may have changed.
        this.state = { ...failed, account: named };
      } else {
        this.state = failed;
      }
    }
    // The hold may fill in its reset, or lift: the waiting cards carry on. It gets the read's own windows, never a row
    // only a full read had.
    if (v.status === "ok") this.deps.hold?.read(v.windows);
    if (this.stopped) return v;
    // A failure right after a read that didn't fail is retried soon; a failed retry waits for the 5-minute tick.
    const retry = v.status === "failed" && before.status !== "failed";
    let next = now + (retry ? USAGE_RETRY_MS : this.refreshMs());
    if (this.turnDue !== null) next = Math.min(next, Math.max(this.turnDue, now));
    this.scheduleAt(next);
    return v;
  }

  /** A full `/usage` read, when the source has one: one at a time, then the next 15 minutes after it ended. */
  private readFull(): void {
    const readFull = this.deps.source.readFull?.bind(this.deps.source);
    if (!readFull || this.stopped || this.fixed || this.fullRunning) return;
    this.fullRunning = true;
    const started = Date.now();
    void (async () => {
      let read: UsageRead;
      try {
        read = await readFull();
      } catch (err) {
        read = { kind: "error", message: err instanceof Error ? err.message : String(err) };
      }
      this.fullRunning = false;
      if (this.stopped) return;
      this.applyFull(read, Date.now() - started);
      this.fullTimer = setTimeout(() => {
        this.fullTimer = null;
        this.readFull();
      }, USAGE_FULL_REFRESH_MS);
      this.fullTimer.unref?.();
    })();
  }

  /**
   * Keep a full read: its windows and subscription when `ok`, its tips when `ok` or no-limits. The held windows are
   * built again from the last quick read's, and the page hears. Status, time and error stay the quick read's. A failed
   * full read only logs.
   */
  private applyFull(read: UsageRead, took: number): void {
    const v = classify(read, this.hadOk);
    this.deps.log?.(`Usage full read: ${outcomeWords(v, took)}`);
    if (v.status === "failed") return;
    const now = Date.now();
    const said = read.account ?? null;
    if (v.status === "ok") this.fullRead = { windows: v.windows, at: now, subscriptionId: said && said !== "none" ? toSubscription(said, null).id : null };
    this.fullTips = v.tips;
    const state = this.state;
    let windows = state.windows;
    const last = this.lastQuick;
    // Only the windows a quick read of the same subscription brought: never another subscription's stored ones.
    if (last && state.windowsLive && last.subscriptionId === (state.account?.id ?? null)) {
      windows = lendFromFull(last.windows, this.fullRead, last.subscriptionId, now);
    }
    this.state = { ...state, windows, tips: this.fullTips };
    this.deps.hub.emit({ type: "usage.updated", usage: this.info() });
  }

  /** Every minute while the hold stands, every 5 minutes otherwise. */
  private refreshMs(): number {
    return this.deps.hold?.standing() ? Math.min(USAGE_LIMIT_REFRESH_MS, USAGE_REFRESH_MS) : USAGE_REFRESH_MS;
  }

  /**
   * The hold changed, or the count waiting for it: the page hears at once. A hold that appears brings the next read
   * within a minute; one that lifts puts it 5 minutes out again. A read in flight schedules the next itself.
   */
  private holdChanged(): void {
    const held = !!this.deps.hold?.standing();
    const lifted = this.held && !held;
    this.held = held;
    if (this.applying) return;
    if (!this.stopped && !this.inFlight) {
      const now = Date.now();
      if (held) this.scheduleAt(now + USAGE_LIMIT_REFRESH_MS);
      else if (lifted) {
        this.clearTimer();
        this.scheduleAt(this.turnDue !== null ? Math.max(this.turnDue, now) : now + USAGE_REFRESH_MS);
      }
    }
    this.deps.hub.emit({ type: "usage.updated", usage: this.info() });
  }

  /** Run the next read at `due`, unless the timer is already due sooner. */
  private scheduleAt(due: number): void {
    if (this.timerDue !== null && this.timerDue <= due) return;
    this.clearTimer();
    this.timerDue = due;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.timerDue = null;
      void this.read();
    }, Math.max(0, due - Date.now()));
    this.timer.unref?.();
    this.state = { ...this.state, nextReadAt: new Date(due).toISOString() };
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerDue = null;
  }
}

/**
 * The session runner, with a usage read after each turn ends, and a scan of the transcripts for the usage history
 * (docs/specs/2026-12-03-usage-history-on-the-usage-page.md). `Hive` and `ProjectChats` get this instead of the bare
 * runner, so neither changes. The trust probe and the usage read itself don't go through the runner.
 */
export function refreshUsageAfterTurns(
  runner: SessionRunner,
  usage: Pick<UsageService, "afterTurn">,
  history?: { afterTurn(): void },
): SessionRunner {
  return {
    start(request: TurnRequest, handlers: TurnHandlers): RunningTurn {
      const turn = runner.start(request, handlers);
      const after = () => {
        usage.afterTurn();
        history?.afterTurn();
      };
      turn.done.then(after, after);
      return turn;
    },
  };
}
