// The one Claude Code process the hive keeps for usage reads (docs/specs/2026-12-12-usage-reads-that-hang.md, The usage
// process). Starting a process took 4 s to 2 min on Windows, so it starts once, on the first read, and its input stays
// open. A quick read is the SDK's usage request without the transcript scan; a full read is `/usage` pushed into the
// input and collected up to its result. Both run in this process, side by side: a quick read answered in under 125 ms
// while a full read's scan ran.
//
// It restarts when its message loop ends or throws, when a read misses its deadline, and when the sign-in changed. The
// read in flight fails, the old process is closed, and the next read starts a new one, after a log line that says why.
// The options are today's for a `/usage` read, checked against the SDK's own type definitions (0.3.358), with one more:
// `spawnClaudeCodeProcess`, the only way to the process's pid, which the log names.
import { query } from "@anthropic-ai/claude-agent-sdk";
import type { Query, SDKControlGetUsageResponse, SDKMessage, SDKUsageReport, SpawnedProcess, SpawnOptions } from "@anthropic-ai/claude-agent-sdk";
import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions as NodeSpawnOptions } from "node:child_process";
import { tmpdir } from "node:os";
import { InputQueue, SETTING_SOURCES } from "../sessions/sdkRunner";
import type { UsageRead } from "./classify";

/** A quick read's deadline: the usage request answered in 4 ms to 9 s, the start-up included. */
export const QUICK_TIMEOUT_MS = 15_000;
export const QUICK_TIMEOUT_MESSAGE = "Claude Code didn't answer within 15 s";
/** A full read's deadline: `/usage`'s transcript scan took 5–148 s in a kept process. */
export const FULL_TIMEOUT_MS = 5 * 60_000;
export const FULL_TIMEOUT_MESSAGE = "Claude Code's /usage didn't answer within 5 min";
/** A process this young that has answered nothing may still be starting: a quick read that misses only fails. */
export const YOUNG_PROCESS_MS = 2 * 60_000;
export const EXITED_MESSAGE = "Claude Code's usage process exited";
export const CLOSED_MESSAGE = "Claude Code's usage process is closed";

/** Why the process restarts, as the log says it. */
const NO_ANSWER = "a read got no answer";
const SIGN_IN_CHANGED = "the sign-in changed";
const EXITED = "it exited";

/**
 * What one `/usage` query says: the usage_report on its (synthetic) assistant message, that message's text, and the
 * result's subtype. Fed one message at a time, by `collectUsageRead` or by the kept process's message loop.
 */
export class UsageReadCollector {
  private report: SDKUsageReport | null = null;
  private readonly text: string[] = [];
  private resultSubtype: string | null = null;

  /** Take one message: true when it is the result, which ends the read. */
  take(m: SDKMessage): boolean {
    if (m.type === "assistant" && m.parent_tool_use_id === null) {
      if (m.usage_report && !this.report) this.report = m.usage_report;
      for (const block of m.message.content) if (block.type === "text") this.text.push(block.text);
      return false;
    }
    if (m.type === "result") {
      this.resultSubtype = m.subtype;
      return true;
    }
    return false;
  }

  read(): UsageRead {
    return { kind: "done", resultSubtype: this.resultSubtype, report: this.report, text: this.text.join("\n") };
  }
}

/** Node's `spawn` as the process uses it; tests pass a fake with a pid. */
export type SpawnFn = (command: string, args: readonly string[], options: NodeSpawnOptions) => ChildProcess;

export interface UsageProcessDeps {
  log: (message: string) => void;
  /**
   * Who is signed in now (`readSignInKey`): a key, null for no account, undefined when `.claude.json` couldn't be read.
   * Never logged.
   */
  signInKey: () => Promise<string | null | undefined>;
  spawn?: SpawnFn;
  now?: () => number;
  /** The deadlines, shorter in tests. */
  quickTimeoutMs?: number;
  fullTimeoutMs?: number;
}

type Outcome<T> = { kind: "ok"; value: T } | { kind: "failed"; message: string } | { kind: "late" };

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** One started process: its query, its input, and the full read in flight. */
class Live {
  readonly input = new InputQueue();
  readonly abort = new AbortController();
  q: Query | null = null;
  child: ChildProcess | null = null;
  /** Any read answered: a process past its start-up. */
  answered = false;
  /** Closed by the hive, not by an exit of its own. */
  closing = false;
  ended = false;
  /** Settles once the message loop ends or the process is closed, with why the reads in flight fail. Never rejects. */
  readonly end: Promise<string>;
  private markEnd!: (message: string) => void;
  full: { collector: UsageReadCollector; resolve: (read: UsageRead) => void; reject: (err: Error) => void } | null = null;

  constructor(
    readonly startedAt: number,
    public key: string | null | undefined,
  ) {
    this.end = new Promise((resolve) => (this.markEnd = resolve));
  }

  take(m: SDKMessage): void {
    const full = this.full;
    if (!full || !full.collector.take(m)) return;
    this.full = null;
    this.answered = true;
    full.resolve(full.collector.read());
  }

  finish(message: string): void {
    if (this.ended) return;
    this.ended = true;
    this.markEnd(message);
    this.full?.reject(new Error(message));
    this.full = null;
  }

  /** End it now, synchronously: the input, the query and the process. */
  shut(message: string): void {
    this.closing = true;
    this.input.end();
    try {
      this.q?.close();
    } catch {
      // Already closed.
    }
    try {
      this.child?.kill();
    } catch {
      // Already gone.
    }
    this.abort.abort();
    this.finish(message);
  }
}

export class UsageProcess {
  private live: Live | null = null;
  private starting: Promise<Live> | null = null;
  /** Why the last process ended, logged before the next one starts. */
  private restartReason: string | null = null;
  private closed = false;
  private readonly spawn: SpawnFn;
  private readonly now: () => number;
  private readonly quickTimeoutMs: number;
  private readonly fullTimeoutMs: number;

  constructor(private readonly deps: UsageProcessDeps) {
    this.spawn = deps.spawn ?? (nodeSpawn as SpawnFn);
    this.now = deps.now ?? Date.now;
    this.quickTimeoutMs = deps.quickTimeoutMs ?? QUICK_TIMEOUT_MS;
    this.fullTimeoutMs = deps.fullTimeoutMs ?? FULL_TIMEOUT_MS;
  }

  /**
   * The usage request, without the transcript scan. First the sign-in: another account or a sign-out restarts the
   * process, since a kept one might go on reading the old account. `onQuery` gets the live query before the request
   * goes, so the caller can ask it who is signed in. Rejects with why the read failed.
   */
  async quick(onQuery?: (q: Query) => void): Promise<SDKControlGetUsageResponse> {
    if (this.closed) throw new Error(CLOSED_MESSAGE);
    const key = await this.readKey();
    const current = this.live;
    if (current && !current.ended && key !== undefined) {
      if (current.key === undefined) current.key = key;
      else if (key !== current.key) this.restart(current, SIGN_IN_CHANGED);
    }
    const live = await this.ensure(key);
    const q = live.q!;
    onQuery?.(q);
    // An async call, so a query that throws at once fails the read like one that rejects.
    const request = (async () => q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }))();
    const outcome = await this.within(live, request, this.quickTimeoutMs);
    if (outcome.kind === "ok") {
      live.answered = true;
      return outcome.value;
    }
    if (outcome.kind === "late") {
      // A process that is young and has answered nothing may still be starting: it goes on.
      const young = this.now() - live.startedAt < YOUNG_PROCESS_MS && !live.answered;
      if (!young) this.restart(live, NO_ANSWER);
      throw new Error(QUICK_TIMEOUT_MESSAGE);
    }
    throw new Error(outcome.message);
  }

  /** `/usage`, collected up to its result, one at a time. Resolves with the `done` read; rejects with why it failed. */
  async full(onQuery?: (q: Query) => void): Promise<UsageRead> {
    if (this.closed) throw new Error(CLOSED_MESSAGE);
    const live = await this.ensure();
    if (live.full) throw new Error("A full usage read is already running");
    onQuery?.(live.q!);
    const done = new Promise<UsageRead>((resolve, reject) => (live.full = { collector: new UsageReadCollector(), resolve, reject }));
    live.input.push("/usage");
    const outcome = await this.within(live, done, this.fullTimeoutMs);
    if (outcome.kind === "ok") return outcome.value;
    if (outcome.kind === "late") {
      this.restart(live, NO_ANSWER);
      throw new Error(FULL_TIMEOUT_MESSAGE);
    }
    throw new Error(outcome.message);
  }

  /** End the process for good, synchronously, so the hive's exit handler can call it. Nothing starts after it. */
  close(): void {
    this.closed = true;
    this.live?.shut(CLOSED_MESSAGE);
    this.live = null;
  }

  private async readKey(): Promise<string | null | undefined> {
    try {
      return await this.deps.signInKey();
    } catch {
      return undefined;
    }
  }

  /** The live process, or a new one; calls that come while one starts share it. */
  private ensure(key?: string | null): Promise<Live> {
    const live = this.live;
    if (live && !live.ended) return Promise.resolve(live);
    this.starting ??= this.start(key).finally(() => (this.starting = null));
    return this.starting;
  }

  private async start(known?: string | null): Promise<Live> {
    const key = known !== undefined ? known : await this.readKey();
    if (this.closed) throw new Error(CLOSED_MESSAGE);
    if (this.restartReason) {
      this.deps.log(`Usage process restarted: ${this.restartReason}`);
      this.restartReason = null;
    }
    const live = new Live(this.now(), key);
    live.q = query({
      prompt: live.input,
      options: {
        // The OS temp folder, so no project's settings or CLAUDE.md load; the user's settings give the login.
        cwd: tmpdir(),
        settingSources: [...SETTING_SOURCES],
        // None of the user's hooks, or their plugins' hooks, run in a process kept all day.
        settings: { disableAllHooks: true },
        // Over stdin: leaving it unset is deprecated, and warns once per process where `spawnClaudeCodeProcess` is set.
        settingsDelivery: "initialize",
        // No MCP server starts, no tool is offered, and no transcript is written.
        strictMcpConfig: true,
        tools: [],
        persistSession: false,
        abortController: live.abort,
        spawnClaudeCodeProcess: (options) => this.spawnProcess(live, options),
      },
    });
    this.live = live;
    void this.consume(live);
    return live;
  }

  /** Start Claude Code with Node's `spawn`, keeping the `ChildProcess`: the SDK's query has no pid. */
  private spawnProcess(live: Live, o: SpawnOptions): SpawnedProcess {
    const child = this.spawn(o.command, o.args, {
      cwd: o.cwd,
      env: o.env,
      signal: o.signal,
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    live.child = child;
    // A process that fails to start ends the message loop; its error must not end the hive.
    child.on("error", () => {});
    this.deps.log(`Usage process started (pid ${child.pid ?? "unknown"})`);
    return child as unknown as SpawnedProcess;
  }

  /** The one message loop: it feeds the full read in flight, and a loop that ends fails the reads in flight. */
  private async consume(live: Live): Promise<void> {
    try {
      for await (const m of live.q!) live.take(m);
      live.finish(EXITED_MESSAGE);
    } catch (err) {
      live.finish(messageOf(err));
    }
    if (live.closing) return;
    if (this.live === live) this.live = null;
    this.restartReason = EXITED;
  }

  /** Fail the reads in flight, close the process, and let the next read start a new one. */
  private restart(live: Live, reason: string): void {
    this.restartReason = reason;
    live.shut(`Claude Code's usage process restarted: ${reason}`);
    if (this.live === live) this.live = null;
  }

  /** The work, the process's end or the deadline, whichever comes first. */
  private within<T>(live: Live, work: Promise<T>, ms: number): Promise<Outcome<T>> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<Outcome<T>>((resolve) => {
      timer = setTimeout(() => resolve({ kind: "late" }), ms);
      timer.unref?.();
    });
    return Promise.race<Outcome<T>>([
      work.then(
        (value): Outcome<T> => ({ kind: "ok", value }),
        (err): Outcome<T> => ({ kind: "failed", message: messageOf(err) }),
      ),
      live.end.then((message): Outcome<T> => ({ kind: "failed", message })),
      late,
    ]).finally(() => clearTimeout(timer));
  }
}
