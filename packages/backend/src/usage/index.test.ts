import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKControlGetUsageResponse, SDKUsageReport } from "@anthropic-ai/claude-agent-sdk";
import type { HiveEvent, UsageInfo } from "@hive/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HiveDb } from "../db";
import { EventHub } from "../events";
import type { RunningTurn, SessionRunner, TurnHandlers, TurnOutcome, TurnRequest } from "../sessions/types";
import { FAKE_ACCOUNT, FakeRunner, FakeUsageSource, okUsageRead } from "../testing";
import { NO_PLAN_USAGE, type ReadAccount, type UsageRead } from "./classify";
import quickUsage from "./fixtures/quickUsage.json";
import fixture from "./fixtures/usage.json";
import {
  refreshUsageAfterTurns, USAGE_FULL_REFRESH_MS, USAGE_LIMIT_REFRESH_MS, USAGE_REFRESH_MS, USAGE_RETRY_MS, USAGE_TURN_THROTTLE_MS,
  UsageService,
} from "./index";
import { FIXED_USAGE_POLL_MS } from "./fixed";
import { LimitHold, type LiftReason } from "./limitHold";
import { toSubscription, subscriptionId } from "./subscription";
import { SubscriptionStore } from "./subscriptions";

const T0 = new Date("2026-11-29T05:00:00.000Z").getTime();
const failure = { kind: "error", message: "getaddrinfo ENOTFOUND claude.ai" } as const;
const empty = { kind: "done", resultSubtype: "success", report: null, text: "" } as const;

/** Let promise callbacks run (fake timers fake setImmediate, so `settle()` from testing.ts would hang). */
async function flush() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

function setup() {
  const source = new FakeUsageSource();
  const hub = new EventHub();
  const events: UsageInfo[] = [];
  hub.subscribe((e: HiveEvent) => {
    if (e.type === "usage.updated") events.push(e.usage);
  });
  const usage = new UsageService({ source, hub });
  return { source, hub, events, usage };
}

describe("UsageService (docs/specs/2026-11-29-usage-status.md, The service)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setImmediate", "Date"] });
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  it("starts as reading, reads at once on start(), and emits usage.updated with ok when the read ends", async () => {
    const { source, events, usage } = setup();
    expect(usage.info()).toEqual({ status: "reading", windows: [], tips: null, readAt: null, error: null, nextReadAt: null, limit: null });
    source.reads.push(okUsageRead(16, 2, fixture.text));
    usage.start();
    expect(source.calls).toBe(1);
    expect(usage.info().status).toBe("reading");
    await flush();
    expect(events).toHaveLength(1);
    const info = usage.info();
    expect(events[0]).toEqual(info);
    expect(info.status).toBe("ok");
    expect(info.windows.map((w) => [w.kind, w.label, w.percent])).toEqual([
      ["session", "Current session", 16],
      ["weekly_all", "Current week (all models)", 2],
    ]);
    expect(info.tips?.kind === "parsed" && info.tips.periods.map((p) => p.name)).toEqual(["Last 24h", "Last 7d"]);
    expect(info.readAt).toBe(new Date(T0).toISOString());
    expect(info.error).toBeNull();
    usage.stop();
  });

  it("runs one read at a time: a second read() joins the one in flight", async () => {
    const { source, events, usage } = setup();
    source.held = true;
    const a = usage.read();
    const b = usage.read();
    expect(a).toBe(b);
    expect(source.calls).toBe(1);
    source.release();
    await a;
    expect(events).toHaveLength(1);
    // Once it ended, the next read() is a new one.
    source.held = false;
    await usage.read();
    expect(source.calls).toBe(2);
  });

  it("reads every 5 minutes, and nextReadAt says when", async () => {
    const { source, usage } = setup();
    usage.start();
    await flush();
    expect(usage.info().nextReadAt).toBe(new Date(T0 + USAGE_REFRESH_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_REFRESH_MS - 1);
    expect(source.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(source.calls).toBe(2);
    await flush();
    expect(usage.info().nextReadAt).toBe(new Date(T0 + 2 * USAGE_REFRESH_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_REFRESH_MS);
    expect(source.calls).toBe(3);
    usage.stop();
  });

  it("retries a failed read once after 30 s, then waits for the 5-minute tick", async () => {
    const { source, events, usage } = setup();
    source.reads.push(okUsageRead(), failure, failure, failure);
    usage.start();
    await flush();
    await vi.advanceTimersByTimeAsync(USAGE_REFRESH_MS);
    expect(source.calls).toBe(2);
    await flush();
    expect(usage.info().status).toBe("failed");
    const failedAt = Date.now();
    expect(usage.info().nextReadAt).toBe(new Date(failedAt + USAGE_RETRY_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_RETRY_MS);
    expect(source.calls).toBe(3);
    await flush();
    // The retry failed too: the next try is 5 minutes away, not another 30 s.
    expect(usage.info().nextReadAt).toBe(new Date(failedAt + USAGE_RETRY_MS + USAGE_REFRESH_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_REFRESH_MS - 1);
    expect(source.calls).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(source.calls).toBe(4);
    // Every read, failed or not, went out as an event.
    await flush();
    expect(events.map((e) => e.status)).toEqual(["ok", "failed", "failed", "failed"]);
    usage.stop();
  });

  it("retries a first read that fails at startup after 30 s", async () => {
    const { source, usage } = setup();
    source.reads.push(failure);
    usage.start();
    await flush();
    expect(usage.info()).toMatchObject({ status: "failed", windows: [], tips: null, readAt: null, error: failure.message });
    await vi.advanceTimersByTimeAsync(USAGE_RETRY_MS);
    expect(source.calls).toBe(2);
    await flush();
    expect(usage.info().status).toBe("ok");
    usage.stop();
  });

  it("keeps the last good windows, tips and readAt when a read fails, and replaces them on the next ok", async () => {
    const { source, usage } = setup();
    source.reads.push(okUsageRead(16, 2, fixture.text), failure, okUsageRead(30, 4));
    await usage.read();
    const good = usage.info();
    vi.setSystemTime(T0 + 41 * 60_000);
    await usage.read();
    const failed = usage.info();
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe(failure.message);
    expect(failed.windows).toEqual(good.windows);
    expect(failed.tips).toEqual(good.tips);
    expect(failed.readAt).toBe(good.readAt);
    await usage.read();
    const next = usage.info();
    expect(next.status).toBe("ok");
    expect(next.error).toBeNull();
    expect(next.windows.map((w) => w.percent)).toEqual([30, 4]);
    expect(next.tips).toEqual({ kind: "parsed", note: null, periods: [] });
    expect(next.readAt).toBe(new Date(T0 + 41 * 60_000).toISOString());
  });

  it("is no-limits for a read without rows before any ok, and failed after one", async () => {
    const { source, usage } = setup();
    source.reads.push(empty, okUsageRead(), empty);
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "no-limits", windows: [], error: null });
    expect(usage.info().tips).toEqual({ kind: "parsed", note: null, periods: [] });
    await usage.read();
    expect(usage.info().status).toBe("ok");
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "failed", error: NO_PLAN_USAGE });
    expect(usage.info().windows).toHaveLength(2);
  });

  it("keeps the last outcome's status while a later read runs", async () => {
    const { source, usage } = setup();
    await usage.read();
    source.held = true;
    const later = usage.read();
    expect(usage.info().status).toBe("ok");
    source.release();
    await later;
  });

  it("reads at once after a turn when no read started in the last minute", async () => {
    const { source, usage } = setup();
    usage.start();
    await flush();
    vi.setSystemTime(T0 + USAGE_TURN_THROTTLE_MS);
    usage.afterTurn();
    expect(source.calls).toBe(2);
    usage.stop();
  });

  it("reads once, a minute after the last read started, for a burst of turn ends", async () => {
    const { source, usage } = setup();
    usage.start();
    await flush();
    await vi.advanceTimersByTimeAsync(20_000);
    usage.afterTurn();
    usage.afterTurn();
    expect(source.calls).toBe(1);
    expect(usage.info().nextReadAt).toBe(new Date(T0 + USAGE_TURN_THROTTLE_MS).toISOString());
    await vi.advanceTimersByTimeAsync(30_000);
    usage.afterTurn();
    expect(source.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(source.calls).toBe(2);
    await flush();
    // That read stands in for the 5-minute one: the next is 5 minutes after it.
    expect(usage.info().nextReadAt).toBe(new Date(T0 + USAGE_TURN_THROTTLE_MS + USAGE_REFRESH_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_REFRESH_MS);
    expect(source.calls).toBe(3);
    usage.stop();
  });

  it("doesn't put off a sooner retry for a turn end", async () => {
    const { source, usage } = setup();
    source.reads.push(failure);
    usage.start();
    await flush();
    usage.afterTurn();
    expect(usage.info().nextReadAt).toBe(new Date(T0 + USAGE_RETRY_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_RETRY_MS);
    expect(source.calls).toBe(2);
    usage.stop();
  });

  it("reads a minute after the last start for a turn that ends while a read runs", async () => {
    const { source, usage } = setup();
    source.held = true;
    usage.start();
    usage.afterTurn();
    expect(source.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(4_000);
    source.release();
    await flush();
    expect(usage.info().nextReadAt).toBe(new Date(T0 + USAGE_TURN_THROTTLE_MS).toISOString());
    source.held = false;
    await vi.advanceTimersByTimeAsync(USAGE_TURN_THROTTLE_MS - 4_000);
    expect(source.calls).toBe(2);
    usage.stop();
  });

  it("reads nothing more once stopped, and a turn end before start() reads nothing", async () => {
    const { source, usage } = setup();
    usage.afterTurn();
    expect(source.calls).toBe(0);
    usage.start();
    await flush();
    usage.stop();
    await vi.advanceTimersByTimeAsync(2 * USAGE_REFRESH_MS);
    usage.afterTurn();
    expect(source.calls).toBe(1);
  });

  it("treats a source that throws as a failed read", async () => {
    const { source, usage } = setup();
    source.read = async () => {
      throw new Error("spawn ENOENT");
    };
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "failed", error: "spawn ENOENT" });
  });
});

// docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, The limit hold: usage reads.
describe("UsageService with the limit hold", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setImmediate", "Date"] });
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  function withHold() {
    const source = new FakeUsageSource();
    const hub = new EventHub();
    const events: UsageInfo[] = [];
    hub.subscribe((e: HiveEvent) => {
      if (e.type === "usage.updated") events.push(e.usage);
    });
    const hold = new LimitHold({ db: new HiveDb(":memory:") });
    const lifts: LiftReason[] = [];
    hold.onLift((reason) => lifts.push(reason));
    let waiting = 0;
    const usage = new UsageService({ source, hub, hold, waitingCount: () => waiting });
    return { source, events, hold, usage, lifts, setWaiting: (n: number) => (waiting = n) };
  }
  // okUsageRead's session window resets at 10:00 on the 29th.
  const RESET = "2026-11-29T10:00:00.000Z";

  it("reads every minute while the hold stands, and 5 minutes after it lifts", async () => {
    const { source, hold, usage, lifts } = withHold();
    usage.start();
    await flush();
    expect(source.calls).toBe(1);
    source.reads.push(okUsageRead(100), okUsageRead(100), okUsageRead(4));
    hold.hit({ type: "five_hour", resetsAt: RESET, cardId: "c1" });
    expect(usage.info().nextReadAt).toBe(new Date(T0 + USAGE_LIMIT_REFRESH_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_LIMIT_REFRESH_MS);
    expect(source.calls).toBe(2);
    await flush();
    expect(lifts).toEqual([]);
    await vi.advanceTimersByTimeAsync(USAGE_LIMIT_REFRESH_MS);
    expect(source.calls).toBe(3);
    await flush();
    await vi.advanceTimersByTimeAsync(USAGE_LIMIT_REFRESH_MS);
    expect(source.calls).toBe(4);
    await flush();
    // That read found the window below 100%: the hold lifted, and the next read is 5 minutes away.
    expect(lifts).toEqual(["read"]);
    expect(usage.info().limit).toBeNull();
    const at = Date.now();
    expect(usage.info().nextReadAt).toBe(new Date(at + USAGE_REFRESH_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_REFRESH_MS - 1);
    expect(source.calls).toBe(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(source.calls).toBe(5);
    usage.stop();
  });

  it("puts the next read 5 minutes out when Retry all lifts the hold", async () => {
    const { source, hold, usage } = withHold();
    usage.start();
    await flush();
    hold.hit({ type: "five_hour", resetsAt: RESET, cardId: "c1" });
    hold.retryAll();
    expect(usage.info().nextReadAt).toBe(new Date(T0 + USAGE_REFRESH_MS).toISOString());
    await vi.advanceTimersByTimeAsync(USAGE_LIMIT_REFRESH_MS);
    expect(source.calls).toBe(1);
    usage.stop();
  });

  it("names the hold in info().limit with the waiting count, and sends usage.updated when either changes", async () => {
    const { events, hold, usage, setWaiting } = withHold();
    hold.hit({ type: "five_hour", resetsAt: RESET, cardId: "c1" });
    expect(events.at(-1)?.limit).toEqual({ name: "5-hour limit", resetsAt: RESET, waiting: 0 });
    setWaiting(2);
    hold.countChanged();
    expect(events.at(-1)?.limit).toEqual({ name: "5-hour limit", resetsAt: RESET, waiting: 2 });
    expect(usage.info().limit?.waiting).toBe(2);
    hold.retryAll();
    expect(events.at(-1)?.limit).toBeNull();
  });
});

describe("refreshUsageAfterTurns", () => {
  const request = { role: { name: "developer" } } as TurnRequest;
  const handlers = {} as TurnHandlers;

  it("passes start() through to the runner and calls afterTurn when the turn's done settles", async () => {
    const runner = new FakeRunner();
    const afterTurn = vi.fn();
    const wrapped = refreshUsageAfterTurns(runner, { afterTurn });
    const turn = wrapped.start(request, handlers);
    expect(turn).toBe(runner.last);
    expect(runner.last.request).toBe(request);
    expect(afterTurn).not.toHaveBeenCalled();
    await runner.last.end({ kind: "error", message: "boom" });
    expect(afterTurn).toHaveBeenCalledTimes(1);
  });

  it("calls afterTurn when the turn's done rejects, and leaves the rejection to the caller", async () => {
    let reject!: (err: Error) => void;
    const done = new Promise<TurnOutcome>((_, r) => (reject = r));
    const turn: RunningTurn = { push: () => true, interrupt: async () => {}, kill: () => {}, done };
    const runner: SessionRunner = { start: () => turn };
    const afterTurn = vi.fn();
    const wrapped = refreshUsageAfterTurns(runner, { afterTurn });
    expect(wrapped.start(request, handlers)).toBe(turn);
    reject(new Error("crashed"));
    await expect(turn.done).rejects.toThrow("crashed");
    await flush();
    expect(afterTurn).toHaveBeenCalledTimes(1);
  });
});

describe("UsageService per subscription (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, The service)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setImmediate", "Date"] });
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  const A = { organization: "FOSS (Corvus)", subscriptionType: "Claude Team", email: "you@example.com" };
  const B = { organization: "Acme", subscriptionType: "max", email: "me@acme.test" };
  const subA = toSubscription(A);
  const subB = toSubscription(B);
  const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

  function withStore(db = new HiveDb(":memory:"), hold?: LimitHold) {
    const source = new FakeUsageSource();
    const hub = new EventHub();
    const events: UsageInfo[] = [];
    hub.subscribe((e: HiveEvent) => {
      if (e.type === "usage.updated") events.push(e.usage);
    });
    const subscriptions = new SubscriptionStore(db);
    const usage = new UsageService({ source, hub, subscriptions, hold });
    return { db, source, events, subscriptions, usage };
  }

  /** Read once, at `minutes` past T0. */
  async function readAt(usage: UsageService, minutes: number) {
    vi.setSystemTime(T0 + minutes * 60_000);
    await usage.read();
    return usage.info();
  }

  it("an ok read with an organization names it and stores its windows and time under it", async () => {
    const { source, subscriptions, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, "", A));
    const info = await readAt(usage, 0);
    expect(info.account).toEqual(subA);
    expect(info.others).toEqual([]);
    expect(subscriptions.get(subA.id)).toEqual({ ...subA, windows: info.windows, readAt: at(0) });
  });

  it("an ok read with no organization, or whose call didn't answer, names nobody and stores nothing", async () => {
    const { source, subscriptions, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, "", "none"), okUsageRead(20, 2, "", null), { ...okUsageRead(24, 2), account: undefined });
    for (const minutes of [0, 5, 10]) {
      const info = await readAt(usage, minutes);
      expect(info.status).toBe("ok");
      expect(info.account).toBeNull();
      expect(info.readAt).toBe(at(minutes));
    }
    expect(usage.info().windows.map((w) => w.percent)).toEqual([24, 2]);
    expect(subscriptions.list()).toEqual([]);
  });

  it("no-limits takes the read's organization, or nobody, with no windows, and stores nothing", async () => {
    const { source, subscriptions, usage } = withStore();
    source.reads.push({ ...empty, account: A }, { ...empty, account: "none" });
    expect(await readAt(usage, 0)).toMatchObject({ status: "no-limits", account: subA, windows: [] });
    expect(await readAt(usage, 5)).toMatchObject({ status: "no-limits", account: null, windows: [] });
    expect(subscriptions.list()).toEqual([]);
  });

  it("a switch from A to B names B with B's windows, and lists A with the windows and time it last had", async () => {
    const { source, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, "", A), okUsageRead(70, 30, "", B));
    const a = await readAt(usage, 0);
    const b = await readAt(usage, 5);
    expect(b.account).toEqual(subB);
    expect(b.windows.map((w) => w.percent)).toEqual([70, 30]);
    expect(b.others).toEqual([{ ...subA, windows: a.windows, readAt: at(0) }]);
  });

  it("each read refreshes the stored plan", async () => {
    const { source, subscriptions, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, "", A), okUsageRead(17, 2, "", { ...A, subscriptionType: "Claude Enterprise", email: null }));
    await readAt(usage, 0);
    await readAt(usage, 5);
    expect(subscriptions.get(subA.id)).toMatchObject({ plan: "Enterprise plan", readAt: at(5) });
  });

  it("a failed read whose call didn't answer changes nothing", async () => {
    const { source, subscriptions, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, "", A), failure, { ...failure, account: null });
    const good = await readAt(usage, 0);
    for (const minutes of [5, 10]) {
      const info = await readAt(usage, minutes);
      expect(info).toMatchObject({ status: "failed", account: subA, windows: good.windows, readAt: at(0), error: failure.message });
    }
    expect(subscriptions.get(subA.id)?.readAt).toBe(at(0));
  });

  it("a failed read naming the held subscription keeps its windows, greyed", async () => {
    const { source, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, fixture.text, A), { ...failure, account: A });
    const good = await readAt(usage, 0);
    const info = await readAt(usage, 5);
    expect(info).toMatchObject({ status: "failed", account: subA, windows: good.windows, tips: good.tips, readAt: at(0) });
    expect(info.others).toEqual([]);
  });

  it("a failed read saying none while the windows belong to nobody keeps them", async () => {
    const { source, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, "", "none"), { ...failure, account: "none" });
    const good = await readAt(usage, 0);
    expect(await readAt(usage, 5)).toMatchObject({ status: "failed", account: null, windows: good.windows, readAt: at(0) });
  });

  it("a failed read naming another subscription takes that one's stored windows and time", async () => {
    const { source, usage } = withStore();
    source.reads.push(okUsageRead(70, 30, "", B), okUsageRead(16, 2, "", A), { ...failure, account: B });
    const b = await readAt(usage, 0);
    const a = await readAt(usage, 5);
    const info = await readAt(usage, 10);
    expect(info).toMatchObject({ status: "failed", account: subB, windows: b.windows, readAt: at(0), error: failure.message });
    expect(info.others).toEqual([{ ...subA, windows: a.windows, readAt: at(5) }]);
  });

  it("a failed read naming another subscription with nothing stored has no windows and no time", async () => {
    const { source, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, fixture.text, A), { ...failure, account: B });
    const a = await readAt(usage, 0);
    const info = await readAt(usage, 5);
    expect(info).toMatchObject({ status: "failed", account: subB, windows: [], readAt: null });
    // The tips come from this Mac's sessions, not from an account: they stay.
    expect(info.tips).toEqual(a.tips);
    expect(info.others).toEqual([{ ...subA, windows: a.windows, readAt: at(0) }]);
  });

  it("a failed read saying none while A is held names nobody, clears the windows, and lists A", async () => {
    const { source, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, "", A), { ...failure, account: "none" });
    const a = await readAt(usage, 0);
    const info = await readAt(usage, 5);
    expect(info).toMatchObject({ status: "failed", account: null, windows: [], readAt: null, error: failure.message });
    expect(info.others).toEqual([{ ...subA, windows: a.windows, readAt: at(0) }]);
  });

  it("stores nothing on a failed or no-limits read", async () => {
    const { source, subscriptions, usage } = withStore();
    source.reads.push({ ...empty, account: A }, { ...failure, account: B });
    await readAt(usage, 0);
    await readAt(usage, 5);
    expect(subscriptions.list()).toEqual([]);
  });

  it("after a restart, lists every stored subscription in others until the first read names one", async () => {
    const db = new HiveDb(":memory:");
    const before = withStore(db);
    before.source.reads.push(okUsageRead(70, 30, "", B), okUsageRead(16, 2, "", A));
    await readAt(before.usage, 0);
    await readAt(before.usage, 5);
    // A new service over the same db is what a restart builds.
    const after = withStore(db);
    // The fake takes its answer when the read starts, and holds it until release().
    after.source.reads.push(okUsageRead(18, 3, "", A));
    after.source.held = true;
    after.usage.start();
    const reading = after.usage.info();
    expect(reading).toMatchObject({ status: "reading", account: null, windows: [], readAt: null });
    expect(reading.others!.map((s) => [s.name, s.readAt])).toEqual([["Acme", at(0)], ["FOSS (Corvus)", at(5)]]);
    after.source.release();
    await flush();
    const info = after.usage.info();
    expect(info.account).toEqual(subA);
    expect(info.others!.map((s) => s.name)).toEqual(["Acme"]);
    after.usage.stop();
  });

  it("forget drops a subscription, tells every page, and the next ok read for it brings it back", async () => {
    const { source, events, usage } = withStore();
    source.reads.push(okUsageRead(16, 2, "", A), okUsageRead(70, 30, "", B), okUsageRead(17, 2, "", A));
    await readAt(usage, 0);
    await readAt(usage, 5);
    const sent = events.length;
    const info = usage.forget(subA.id);
    expect(info?.others).toEqual([]);
    expect(events).toHaveLength(sent + 1);
    expect(events.at(-1)).toEqual(info);
    expect(usage.forget(subA.id)).toBeUndefined();
    expect(events).toHaveLength(sent + 1);
    // Signed in to A again: B moves to others, and A is stored again by its read.
    await readAt(usage, 10);
    expect(usage.forget(subA.id)).toBeDefined();
  });

  it("forget of an id never stored answers undefined", () => {
    const { usage } = withStore();
    expect(usage.forget("0123456789abcdef")).toBeUndefined();
  });

  it("an ok read naming nobody still reaches the limit hold", async () => {
    const hold = new LimitHold({ db: new HiveDb(":memory:") });
    const lifts: LiftReason[] = [];
    hold.onLift((reason) => lifts.push(reason));
    const { source, usage } = withStore(new HiveDb(":memory:"), hold);
    hold.hit({ type: "five_hour", resetsAt: "2026-11-29T10:00:00.000Z", cardId: "c1" });
    source.reads.push(okUsageRead(4, 2, "", "none"));
    await usage.read();
    expect(lifts).toEqual(["read"]);
  });

  it("a service without a store keeps nothing and lists no others", async () => {
    const { source, usage } = setup();
    source.reads.push(okUsageRead(16, 2, "", A));
    await usage.read();
    expect(usage.info().account).toEqual(subA);
    expect(usage.info().others).toBeUndefined();
    expect(usage.forget(subA.id)).toBeUndefined();
  });

  it("an ok read from a personal account is stored and shown under a name with no email in it", async () => {
    const { source, db, usage } = withStore();
    const personal = { organization: "someone@example.com's Organization", subscriptionType: "max", email: "Someone@Example.com" };
    source.reads.push(okUsageRead(16, 2, "", personal));
    const info = await readAt(usage, 0);
    expect(info.account).toEqual({ id: subscriptionId(personal.organization), name: "Personal", plan: "Max plan" });
    expect(JSON.stringify(info)).not.toContain("@");
    expect(JSON.stringify(db.getSetting("usageSubscriptions"))).not.toContain("@");
  });

  it("names a personal subscription by .claude.json's display name when its organization is the same one", async () => {
    const source = new FakeUsageSource();
    const personal = { organization: "someone@example.com's Organization", subscriptionType: "max", email: null };
    const usage = new UsageService({
      source, hub: new EventHub(),
      claudeUser: async () => ({ displayName: "Hallaxy", organizationName: "someone@example.com's Organization" }),
    });
    source.reads.push(okUsageRead(16, 2, "", personal));
    expect((await usage.read()).account?.name).toBe("Hallaxy");
  });

  it("reads a claudeUser reader that throws as no user", async () => {
    const source = new FakeUsageSource();
    const personal = { organization: "someone@example.com's Organization", subscriptionType: null, email: null };
    const usage = new UsageService({ source, hub: new EventHub(), claudeUser: () => Promise.reject(new Error("EACCES")) });
    source.reads.push(okUsageRead(16, 2, "", personal));
    expect((await usage.read()).account).toEqual({ id: subscriptionId(personal.organization), name: "Personal", plan: null });
  });
});

describe("refreshUsageAfterTurns and the usage history", () => {
  it("scans the transcripts once when a turn's done settles", async () => {
    const runner = new FakeRunner();
    const usage = { afterTurn: vi.fn() };
    const history = { afterTurn: vi.fn() };
    const wrapped = refreshUsageAfterTurns(runner, usage, history);
    wrapped.start({ role: { name: "developer" } } as TurnRequest, {} as TurnHandlers);
    expect(history.afterTurn).not.toHaveBeenCalled();
    await runner.last.end({ kind: "error", message: "boom" });
    expect(usage.afterTurn).toHaveBeenCalledTimes(1);
    expect(history.afterTurn).toHaveBeenCalledTimes(1);
  });
});

describe("UsageService fixed mode (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, The fixed usage file)", () => {
  let dir: string;
  let fixedPath: string;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "Date"] });
    vi.setSystemTime(T0);
    dir = mkdtempSync(join(tmpdir(), "usage-fixed-"));
    fixedPath = join(dir, "fixed-usage.json");
  });
  afterEach(() => {
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });

  function fixedSetup(withHold = false) {
    const source = new FakeUsageSource();
    const hub = new EventHub();
    const events: UsageInfo[] = [];
    hub.subscribe((e: HiveEvent) => {
      if (e.type === "usage.updated") events.push(e.usage);
    });
    const hold = withHold ? new LimitHold({ db: new HiveDb(":memory:"), log: () => {} }) : undefined;
    const holdRead = hold ? vi.spyOn(hold, "read") : undefined;
    const usage = new UsageService({ source, hub, hold, fixedPath });
    return { source, events, usage, hold, holdRead };
  }

  it("never reads from the source, feeds no hold, and shows the file with fixedFrom and its own limit", async () => {
    const limit = { name: "5-hour limit", resetsAt: null, waiting: 1 };
    writeFileSync(fixedPath, JSON.stringify({ status: "ok", limit }));
    const { source, usage, hold, holdRead } = fixedSetup(true);
    hold!.hit({ type: "five_hour", resetsAt: new Date(Date.now() + 3_600_000).toISOString(), cardId: null });
    usage.start();
    usage.afterTurn();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    usage.afterTurn();
    await flush();
    expect(source.calls).toBe(0);
    expect(holdRead).not.toHaveBeenCalled();
    const info = usage.info();
    expect(info.fixedFrom).toBe(fixedPath);
    expect(info.status).toBe("ok");
    expect(info.limit).toEqual(limit);
    expect(await usage.read()).toEqual(info);
    expect(source.calls).toBe(0);
    usage.stop();
  });

  // Check round 1: the page lists the file's subscriptions there, so Forget must never reach the real store.
  it("forgets nothing in fixed mode, leaving the real store's subscriptions as they are", () => {
    writeFileSync(fixedPath, JSON.stringify({ status: "ok" }));
    const subscriptions = new SubscriptionStore(new HiveDb(":memory:"));
    const acme = { id: subscriptionId("Acme"), name: "Acme", plan: "Max plan" };
    subscriptions.put(acme, [], "2026-12-06T13:05:00.000Z");
    const usage = new UsageService({ source: new FakeUsageSource(), hub: new EventHub(), fixedPath, subscriptions });
    usage.start();
    expect(usage.isFixed()).toBe(true);
    expect(usage.forget(acme.id)).toBeUndefined();
    expect(subscriptions.list().map((s) => s.id)).toEqual([acme.id]);
    usage.stop();
  });

  it("emits usage.updated with the new info when the file changes, and a deleted file is a failed read", async () => {
    writeFileSync(fixedPath, JSON.stringify({ status: "ok" }));
    const { source, events, usage } = fixedSetup();
    usage.start();
    expect(events).toHaveLength(0);
    writeFileSync(fixedPath, JSON.stringify({ status: "no-limits" }));
    await vi.advanceTimersByTimeAsync(FIXED_USAGE_POLL_MS);
    expect(events).toHaveLength(1);
    expect(events[0]!.status).toBe("no-limits");
    expect(events[0]).toEqual(usage.info());
    rmSync(fixedPath);
    await vi.advanceTimersByTimeAsync(FIXED_USAGE_POLL_MS);
    expect(usage.info().status).toBe("failed");
    expect(usage.info().error).toContain(fixedPath);
    expect(source.calls).toBe(0);
    usage.stop();
    writeFileSync(fixedPath, JSON.stringify({ status: "ok" }));
    await vi.advanceTimersByTimeAsync(FIXED_USAGE_POLL_MS * 3);
    expect(events).toHaveLength(2);
  });

  it("without the file start() makes one real read, and a file that appears later changes nothing", async () => {
    const { source, usage } = fixedSetup();
    source.reads.push(okUsageRead(16, 2, fixture.text));
    usage.start();
    expect(source.calls).toBe(1);
    await flush();
    writeFileSync(fixedPath, JSON.stringify({ status: "failed" }));
    await vi.advanceTimersByTimeAsync(FIXED_USAGE_POLL_MS * 3);
    expect(usage.info().fixedFrom).toBeUndefined();
    expect(usage.info().status).toBe("ok");
    usage.stop();
  });
});

describe("UsageService refresh (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setImmediate", "Date"] });
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  const A = { organization: "FOSS (Corvus)", subscriptionType: "Claude Team", email: "you@example.com" };
  const B = { organization: "Acme", subscriptionType: "max", email: "me@acme.test" };
  const subA = toSubscription(A);
  const subB = toSubscription(B);

  function withStore(hold?: LimitHold) {
    const source = new FakeUsageSource();
    const hub = new EventHub();
    const events: UsageInfo[] = [];
    hub.subscribe((e: HiveEvent) => {
      if (e.type === "usage.updated") events.push(e.usage);
    });
    const subscriptions = new SubscriptionStore(new HiveDb(":memory:"));
    const usage = new UsageService({ source, hub, subscriptions, hold });
    return { source, events, usage };
  }

  it("with no read in flight, starts one at once and resolves with the applied state after usage.updated", async () => {
    const { source, events, usage } = setup();
    source.reads.push(okUsageRead(30, 5));
    const done = usage.refresh();
    expect(source.calls).toBe(1);
    const info = await done;
    expect(events).toHaveLength(1);
    expect(info).toEqual(usage.info());
    expect(info.windows[0]?.percent).toBe(30);
  });

  it("with a read in flight, waits for it and reads again, answering with the second read", async () => {
    const { source, events, usage } = setup();
    source.held = true;
    source.reads.push(okUsageRead(10), okUsageRead(20));
    const first = usage.read();
    const refreshed = usage.refresh();
    expect(refreshed).not.toBe(first);
    expect(source.calls).toBe(1);
    source.held = false;
    source.release();
    const info = await refreshed;
    expect(source.calls).toBe(2);
    expect(info.windows[0]?.percent).toBe(20);
    expect(events.map((e) => e.windows[0]?.percent)).toEqual([10, 20]);
    expect(usage.info().windows[0]?.percent).toBe(20);
  });

  it("names the new subscription when the follow-up read answers another one, and lists the old in others", async () => {
    const { source, usage } = withStore();
    source.held = true;
    source.reads.push(okUsageRead(16, 2, "", A), okUsageRead(40, 7, "", B));
    const first = usage.read();
    const refreshed = usage.refresh();
    source.held = false;
    source.release();
    await first;
    const info = await refreshed;
    for (const i of [info, usage.info()]) {
      expect(i.account).toEqual(subB);
      expect(i.windows.map((w) => w.percent)).toEqual([40, 7]);
      expect(i.others!.map((s) => s.id)).toEqual([subA.id]);
    }
  });

  it("shares one follow-up read between presses during one read in flight", async () => {
    const { source, usage } = setup();
    source.held = true;
    const first = usage.read();
    const a = usage.refresh();
    const b = usage.refresh();
    const c = usage.refresh();
    expect(b).toBe(a);
    expect(c).toBe(a);
    source.held = false;
    source.release();
    await first;
    await a;
    expect(source.calls).toBe(2);
  });

  it("a press while the follow-up itself runs waits for it and reads once more", async () => {
    const { source, usage } = setup();
    source.held = true;
    const first = usage.read();
    const second = usage.refresh();
    source.release();
    await first;
    await flush();
    // The follow-up read is now in flight (held).
    expect(source.calls).toBe(2);
    const third = usage.refresh();
    expect(third).not.toBe(second);
    source.held = false;
    source.release();
    await second;
    await third;
    expect(source.calls).toBe(3);
  });

  it("counts the next automatic read from the refresh, and the earlier timer no longer fires", async () => {
    const { source, usage } = setup();
    usage.start();
    await flush();
    expect(source.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    const at = Date.now();
    await usage.refresh();
    expect(source.calls).toBe(2);
    expect(usage.info().nextReadAt).toBe(new Date(at + USAGE_REFRESH_MS).toISOString());
    // The first read's timer was due 4 minutes from now: it doesn't fire.
    await vi.advanceTimersByTimeAsync(USAGE_REFRESH_MS - 1);
    expect(source.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(source.calls).toBe(3);
    usage.stop();
  });

  it("a refresh that fails right after a failed read waits for the 5-minute tick; one that succeeds clears the error", async () => {
    const { source, usage } = setup();
    usage.start();
    await flush();
    source.reads.push(failure);
    await vi.advanceTimersByTimeAsync(USAGE_REFRESH_MS);
    // The first failure, after an ok read, is retried in 30 s.
    expect(usage.info().status).toBe("failed");
    expect(usage.info().nextReadAt).toBe(new Date(Date.now() + USAGE_RETRY_MS).toISOString());
    await vi.advanceTimersByTimeAsync(10_000);
    source.reads.push(failure);
    const failed = await usage.refresh();
    expect(failed.status).toBe("failed");
    expect(failed.nextReadAt).toBe(new Date(Date.now() + USAGE_REFRESH_MS).toISOString());
    const ok = await usage.refresh();
    expect(ok.status).toBe("ok");
    expect(ok.error).toBeNull();
    usage.stop();
  });

  it("lifts the limit hold on an ok refresh whose matching window is below 100%", async () => {
    const hold = new LimitHold({ db: new HiveDb(":memory:") });
    const lifts: LiftReason[] = [];
    hold.onLift((reason) => lifts.push(reason));
    const source = new FakeUsageSource();
    const usage = new UsageService({ source, hub: new EventHub(), hold });
    hold.hit({ type: "five_hour", resetsAt: "2026-11-29T10:00:00.000Z", cardId: "c1" });
    expect(usage.info().limit).not.toBeNull();
    source.reads.push(okUsageRead(4));
    await usage.refresh();
    expect(lifts).toEqual(["read"]);
    expect(usage.info().limit).toBeNull();
  });

  it("in fixed mode answers the file as it stands and reads nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "usage-refresh-fixed-"));
    try {
      const fixedPath = join(dir, "fixed-usage.json");
      writeFileSync(fixedPath, JSON.stringify({ status: "ok" }));
      const source = new FakeUsageSource();
      const usage = new UsageService({ source, hub: new EventHub(), fixedPath });
      usage.start();
      expect(await usage.refresh()).toEqual(usage.info());
      expect(source.calls).toBe(0);
      usage.stop();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("UsageService with quick and full reads (docs/specs/2026-12-12-usage-reads-that-hang.md)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setImmediate", "Date"] });
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  const SESSION_RESET = "2026-11-29T10:00:00.000+00:00";
  const WEEK_RESET = "2026-12-06T02:00:00.000+00:00";
  const B = { organization: "Other Org", subscriptionType: "max", email: "b@example.com" };

  /** A quick read: the usage request's answer, from the real fixture with these figures. */
  function quickOk(session = 16, week = 2, account: ReadAccount = FAKE_ACCOUNT, sessionReset = SESSION_RESET): UsageRead {
    const base = quickUsage as unknown as SDKControlGetUsageResponse;
    const response = {
      ...base,
      rate_limits: {
        ...base.rate_limits!,
        five_hour: { utilization: session, resets_at: sessionReset },
        seven_day: { utilization: week, resets_at: WEEK_RESET },
        model_scoped: [],
      },
    } as SDKControlGetUsageResponse;
    return { kind: "quick", response, stored: false, account };
  }

  /** A full read: `/usage` with a warning on the session, a Fable week the quick read doesn't have, and tips. */
  function fullOk(account: ReadAccount = FAKE_ACCOUNT): UsageRead {
    const read = okUsageRead(80, 9, fixture.text, account) as Extract<UsageRead, { kind: "done" }>;
    const limits = read.report!.rate_limits!.limits!;
    const fable = { ...limits[1]!, kind: "weekly_scoped", percent: 3, scope: { model: { display_name: "Fable" }, surface: null } };
    const rows = [{ ...limits[0]!, severity: "warning" }, limits[1]!, fable];
    return { ...read, report: { ...read.report!, rate_limits: { ...read.report!.rate_limits!, limits: rows } } as SDKUsageReport };
  }

  /** The fake source with a full read: scripted answers, a time each takes, and close(). */
  class FullSource extends FakeUsageSource {
    fullCalls = 0;
    fullReads: UsageRead[] = [];
    fullMs = 0;
    running = 0;
    maxRunning = 0;
    closed = 0;
    async readFull(): Promise<UsageRead> {
      this.fullCalls++;
      this.running++;
      this.maxRunning = Math.max(this.maxRunning, this.running);
      const answer = this.fullReads.shift() ?? fullOk();
      if (this.fullMs) await new Promise((resolve) => setTimeout(resolve, this.fullMs));
      this.running--;
      return answer;
    }
    close(): void {
      this.closed++;
    }
  }

  function setupFull(options: { subscriptions?: SubscriptionStore; hold?: LimitHold; withFull?: boolean } = {}) {
    const source = options.withFull === false ? new FakeUsageSource() : new FullSource();
    const hub = new EventHub();
    const events: UsageInfo[] = [];
    hub.subscribe((e: HiveEvent) => {
      if (e.type === "usage.updated") events.push(e.usage);
    });
    const logs: string[] = [];
    const usage = new UsageService({ source, hub, log: (m) => logs.push(m), subscriptions: options.subscriptions, hold: options.hold });
    return { source: source as FullSource, events, logs, usage };
  }

  /** A source whose read answers after `ms` of fake time, as the real one does at its deadline. */
  class SlowSource extends FakeUsageSource {
    ms = 0;
    async read(): Promise<UsageRead> {
      const answer = await super.read();
      await new Promise((resolve) => setTimeout(resolve, this.ms));
      return answer;
    }
  }

  it("logs one line per quick read: how it ended and its time", async () => {
    const source = new SlowSource();
    const logs: string[] = [];
    const usage = new UsageService({ source, hub: new EventHub(), log: (m) => logs.push(m) });
    source.reads.push(quickOk(), { kind: "error", message: "Claude Code didn't answer within 15 s" }, quickOk());
    source.ms = 400;
    let read = usage.read();
    await vi.advanceTimersByTimeAsync(400);
    await read;
    source.ms = 15_000;
    read = usage.read();
    await vi.advanceTimersByTimeAsync(15_000);
    await read;
    source.ms = 260;
    source.reads.unshift({ ...quickOk(), response: { ...(quickOk() as { response: SDKControlGetUsageResponse }).response, rate_limits_available: false, rate_limits: null } } as UsageRead);
    read = usage.read();
    await vi.advanceTimersByTimeAsync(260);
    await read;
    expect(logs).toEqual([
      "Usage quick read: ok in 0.4 s",
      "Usage quick read: failed in 15.0 s: Claude Code didn't answer within 15 s",
      "Usage quick read: no plan limits in 0.3 s",
    ]);
    // Never a name, an email or an id.
    expect(logs.join("\n")).not.toMatch(/Acme|example|@/);
  });

  it("runs a full read at start, then 15 minutes after it ended, one at a time, and logs each", async () => {
    const { source, logs, usage } = setupFull();
    source.fullMs = 34_200;
    usage.start();
    expect(source.fullCalls).toBe(1);
    await vi.advanceTimersByTimeAsync(34_200);
    expect(logs).toContain("Usage full read: ok in 34.2 s");
    // A refresh or a turn's read never starts a full read.
    await usage.refresh();
    usage.afterTurn();
    expect(source.fullCalls).toBe(1);
    await vi.advanceTimersByTimeAsync(USAGE_FULL_REFRESH_MS - 1);
    expect(source.fullCalls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(source.fullCalls).toBe(2);
    await vi.advanceTimersByTimeAsync(34_200 + USAGE_FULL_REFRESH_MS);
    expect(source.fullCalls).toBe(3);
    expect(source.maxRunning).toBe(1);
    usage.stop();
  });

  it("runs no full read without readFull, or in fixed mode", async () => {
    const plain = setupFull({ withFull: false });
    plain.usage.start();
    await flush();
    expect(plain.logs.filter((l) => l.startsWith("Usage full read"))).toEqual([]);
    plain.usage.stop();

    const dir = mkdtempSync(join(tmpdir(), "usage-fixed-full-"));
    try {
      const fixedPath = join(dir, "fixed-usage.json");
      writeFileSync(fixedPath, JSON.stringify({ status: "ok", windows: [], tips: null, readAt: null, error: null, nextReadAt: null }));
      const source = new FullSource();
      const usage = new UsageService({ source, hub: new EventHub(), fixedPath, log: () => {} });
      usage.start();
      await vi.advanceTimersByTimeAsync(USAGE_FULL_REFRESH_MS * 2);
      expect(source.fullCalls).toBe(0);
      expect(source.calls).toBe(0);
      usage.stop();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lends the full read's colours and tips to the quick read's windows, and adds its own rows", async () => {
    const { source, events, usage } = setupFull();
    source.reads.push(quickOk(82, 10));
    usage.start();
    await flush();
    const info = usage.info();
    expect(info.status).toBe("ok");
    expect(info.windows.map((w) => [w.kind, w.model ?? null, w.percent, w.severity, w.stale ?? false])).toEqual([
      ["session", null, 82, "warning", false],
      ["weekly_all", null, 10, "normal", false],
      ["weekly_scoped", "Fable", 3, "normal", false],
    ]);
    expect(info.tips?.kind === "parsed" && info.tips.periods.map((p) => p.name)).toEqual(["Last 24h", "Last 7d"]);
    expect(events.at(-1)).toEqual(info);
    usage.stop();
  });

  it("builds the windows again when a full read lands after the quick read, keeping its status, time and error", async () => {
    const { source, events, usage } = setupFull();
    source.fullMs = 40_000;
    source.reads.push(quickOk(82, 10));
    usage.start();
    await flush();
    const before = usage.info();
    expect(before.windows.map((w) => w.severity)).toEqual(["", ""]);
    expect(before.tips).toBeNull();
    const sent = events.length;
    await vi.advanceTimersByTimeAsync(40_000);
    const after = usage.info();
    expect(events.length).toBe(sent + 1);
    expect(after.windows.map((w) => [w.kind, w.percent, w.severity])).toEqual([
      ["session", 82, "warning"],
      ["weekly_all", 10, "normal"],
      ["weekly_scoped", 3, "normal"],
    ]);
    expect(after.tips?.kind).toBe("parsed");
    expect([after.status, after.readAt, after.error]).toEqual([before.status, before.readAt, before.error]);
    usage.stop();
  });

  it("keeps everything as it was when a full read fails, and only logs", async () => {
    const { source, events, logs, usage } = setupFull();
    source.fullReads.push({ kind: "error", message: "Claude Code's /usage didn't answer within 5 min" });
    // Before the 5-minute tick's quick read, so only the full read could change anything.
    source.fullMs = 299_000;
    source.reads.push(quickOk(82, 10));
    usage.start();
    await flush();
    const before = usage.info();
    const sent = events.length;
    await vi.advanceTimersByTimeAsync(299_000);
    expect(logs).toContain("Usage full read: failed in 299.0 s: Claude Code's /usage didn't answer within 5 min");
    expect(usage.info()).toEqual(before);
    expect(events.length).toBe(sent);
    usage.stop();
  });

  it("drops a window's colour once it reset since the full read, and greys the full read's own rows after 30 minutes", async () => {
    const { source, usage } = setupFull();
    source.reads.push(quickOk(82, 10));
    usage.start();
    await flush();
    // 31 minutes on, the session has reset: a new reset time, and the full read is too old to lend.
    vi.setSystemTime(T0 + 31 * 60_000);
    source.reads.push(quickOk(2, 11, FAKE_ACCOUNT, "2026-11-29T15:00:00.000+00:00"));
    await usage.read();
    expect(usage.info().windows.map((w) => [w.kind, w.percent, w.severity, w.stale ?? false])).toEqual([
      ["session", 2, "", false],
      ["weekly_all", 11, "", false],
      ["weekly_scoped", 3, "normal", true],
    ]);
    usage.stop();
  });

  it("gives the limit hold the quick read's own windows, never a row only the full read had", async () => {
    const hold = new LimitHold({ db: new HiveDb(":memory:") });
    const read = vi.spyOn(hold, "read");
    const { source, usage } = setupFull({ hold });
    source.reads.push(quickOk(82, 10));
    usage.start();
    await flush();
    expect(usage.info().windows).toHaveLength(3);
    const given = read.mock.calls.at(-1)![0];
    expect(given.map((w) => [w.kind, w.percent])).toEqual([
      ["session", 82],
      ["weekly_all", 10],
    ]);
    usage.stop();
  });

  it("lends nothing from another subscription's full read", async () => {
    const { source, usage } = setupFull();
    source.fullReads.push(fullOk(B));
    source.reads.push(quickOk(82, 10));
    usage.start();
    await flush();
    expect(usage.info().windows.map((w) => [w.kind, w.severity])).toEqual([
      ["session", ""],
      ["weekly_all", ""],
    ]);
    usage.stop();
  });

  it("holds windowsLive: absent before the first read, true after an ok one, kept on a failed one", async () => {
    const { source, usage } = setupFull();
    expect("windowsLive" in usage.info()).toBe(false);
    source.reads.push(failure, quickOk(), failure, { kind: "quick", response: (quickOk() as { response: SDKControlGetUsageResponse }).response, stored: true, account: FAKE_ACCOUNT });
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "failed", windows: [] });
    expect(usage.info().windowsLive).toBeFalsy();
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "ok", windowsLive: true });
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "failed", windowsLive: true });
    expect(usage.info().windows).toHaveLength(2);
    // A stored answer is a failed read too, and keeps the numbers live and greyed.
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "failed", windowsLive: true, error: "Claude Code couldn't fetch the plan usage" });
  });

  it("is not live for another subscription's stored windows after a sign-in change, nor for no-limits", async () => {
    const subscriptions = new SubscriptionStore(new HiveDb(":memory:"));
    const { source, usage } = setupFull({ subscriptions, withFull: false });
    // B was read once, earlier: its windows are stored.
    source.reads.push(quickOk(50, 5, B), quickOk(16, 2), { ...failure, account: B });
    await usage.read();
    await usage.read();
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "failed", windowsLive: false, account: toSubscription(B) });
    expect(usage.info().windows.map((w) => w.percent)).toEqual([50, 5]);
    const noLimits = { ...(quickOk() as { response: SDKControlGetUsageResponse }).response, rate_limits_available: false, rate_limits: null };
    source.reads.push({ kind: "quick", response: noLimits, stored: false, account: "none" });
    await usage.read();
    expect(usage.info()).toMatchObject({ status: "no-limits", windowsLive: false });
  });

  it("answers a refresh pressed during a quick read that hangs within 30 s", async () => {
    const source = new SlowSource();
    // The real source fails a quick read at its 15 s deadline.
    source.ms = 15_000;
    source.reads.push(failure, failure);
    const usage = new UsageService({ source, hub: new EventHub() });
    void usage.read();
    vi.setSystemTime(T0 + 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    let answered = false;
    const pressed = Date.now();
    void usage.refresh().then(() => (answered = true));
    await vi.advanceTimersByTimeAsync(28_999);
    expect(answered).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(answered).toBe(true);
    expect(Date.now() - pressed).toBeLessThanOrEqual(30_000);
  });

  it("closes the source on stop()", () => {
    const { source, usage } = setupFull();
    usage.start();
    usage.stop();
    expect(source.closed).toBe(1);
  });
});
