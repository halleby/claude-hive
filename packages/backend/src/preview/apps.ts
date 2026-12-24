// The card's app as the hive runs it in Try it: the setup's start commands as the hive's own child processes, each
// the head of its own process tree so Stop ends all of it (docs/specs/2026-11-27-try-it-runs-the-app.md, The runner).
// Beside the servers, the setup's command that runs once: no port, Done on exit 0, and it waits for the servers
// (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md, The run-once command).
// Starting a command and ending its tree differ by platform, in shell.ts.
import type { ChildProcess } from "node:child_process";
import { join } from "node:path";
import type { AppProcess, OnceProcess } from "@hive/shared";
import { listeners } from "./ports";
import { LineSplitter } from "../lines";
import { killTree, killTreesSync, spawnShell } from "./shell";

/** One process to run, checked by the hive: its folder is inside the worktree and its port is the card's. */
export interface AppEntry {
  what: string;
  command: string;
  /** Relative to the worktree. */
  dir: string;
  port: number | null;
  url: string | null;
  /** Set when the hive refused to start it, e.g. its port is outside the card's block. */
  refused?: string;
}

/** The setup's command that runs once, checked by the hive: its folder is inside the worktree. */
export interface OnceEntry {
  what: string;
  command: string;
  /** Relative to the worktree. */
  dir: string;
  /** Set when the hive refused to run it: its folder is outside the worktree. */
  refused?: string;
}

/** What changed in the run-once. `started` is a change of state that also says a run has just started. */
export type OnceChange = "state" | "output" | "started";

export interface AppRunner {
  /**
   * Starts the entries that aren't starting or running. Calls `onChange` on every change of state or output. A
   * run-once waiting for the servers is checked again on each of their changes of state.
   */
  start(cardId: string, entries: AppEntry[], worktree: string, onChange: (kind: "state" | "output") => void): void;
  /** The ports of the entries that are starting or running, which a sweep before a start must leave alone. */
  livePorts(cardId: string): number[];
  /**
   * Stops the card's servers: SIGTERM to each group, SIGKILL after the grace. Keeps their status. A run-once still
   * waiting for them is dropped, unless `restarting`: then it keeps waiting, and the next `start` checks it again.
   * A running run-once is left alone.
   */
  stop(cardId: string, options?: { restarting?: boolean }): Promise<void>;
  /** Stops the card's servers and its run-once and forgets them, as the card leaves Try it. */
  clear(cardId: string): Promise<void>;
  status(cardId: string): AppProcess[];
  /**
   * Runs the card's command once, ending a running one first (Run again). With `afterServers` it waits while a
   * server is starting, runs once every server is running, and is dropped when one stops first. A refused entry
   * never runs.
   */
  runOnce(
    cardId: string, entry: OnceEntry, worktree: string, onChange: (kind: OnceChange) => void,
    options: { afterServers: boolean },
  ): Promise<void>;
  /**
   * Ends the run-once: SIGTERM, then SIGKILL after the grace, and it shows as stopped. With `idle` (Prepare it again)
   * it shows as not run whatever it was, and a waiting one is simply dropped.
   */
  stopOnce(cardId: string, options?: { idle?: boolean }): Promise<void>;
  /** The run-once as the page shows it; null when the card has had none since the hive started. */
  onceStatus(cardId: string): OnceProcess | null;
  /** Another card of the project has run its command: marks this one out of date if it has run. Whether it did. */
  markOutOfDate(cardId: string): boolean;
  /**
   * Resolves once none of the card's servers is starting: each came up, stopped, or ran out of its time to come up
   * (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, The tester's run). At once for a card with none.
   */
  settled(cardId: string): Promise<void>;
  /** As the hive exits: SIGKILL to every group it started, synchronously. */
  killAll(): void;
}

/**
 * A setup's link as the hive shows and passes it on: `127.0.0.1` and `[::1]` become `localhost`, which browsers, curl
 * and Node try over both IPv6 and IPv4. Vite's default host listens on `[::1]` alone, and setups tend to write
 * `127.0.0.1`, so the link they report can be refused while the app runs.
 */
export function openableUrl(url: string | null): string | null {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "[::1]") return url;
    parsed.hostname = "localhost";
    return parsed.toString();
  } catch {
    return url;
  }
}

/** The port in a setup's link, for setups made before start entries had a port of their own; null when it has none. */
export function portFromUrl(url: string | null): number | null {
  try {
    const port = Number(new URL(url ?? "").port);
    return Number.isInteger(port) && port > 0 ? port : null;
  } catch {
    return null;
  }
}

const OUTPUT_LINES = 200;

const SLOW_START = "Didn't come up in";

/** Whether an app stopped only because it took longer to come up than the hive waits. */
export const slowStart = (reason: string | null): boolean => !!reason?.startsWith(SLOW_START);

interface Proc {
  entry: AppEntry;
  child: ChildProcess | null;
  state: AppProcess["state"];
  reason: string | null;
  output: string[];
  stopping: boolean;
  onChange: (kind: "state" | "output") => void;
}

const alive = (child: ChildProcess | null) => !!child && child.exitCode === null && child.signalCode === null;

interface OnceProc {
  entry: OnceEntry;
  worktree: string;
  child: ChildProcess | null;
  state: OnceProcess["state"];
  reason: string | null;
  startedAt: string | null;
  endedAt: string | null;
  outOfDate: boolean;
  output: string[];
  /** Why the hive is ending it, which decides how its exit reads; null while it runs on its own. */
  ending: "stopped" | "idle" | "replaced" | null;
  onChange: (kind: OnceChange) => void;
}

function onceView(once: OnceProc): OnceProcess {
  return {
    what: once.entry.what, command: once.entry.command, state: once.state, reason: once.reason,
    startedAt: once.startedAt, endedAt: once.endedAt, outOfDate: once.outOfDate, output: once.output.slice(-20),
  };
}

/**
 * A waiting run-once against the card's servers: dropped, with the first server that won't come up (a refused one
 * counts), run once every server is running, or still waiting.
 */
function waitVerdict(servers: { what: string; state: AppProcess["state"] }[]): { drop: string } | "run" | "wait" {
  const down = servers.find((s) => s.state === "stopped");
  if (down) return { drop: `Didn't run: ${down.what} didn't start.` };
  return servers.every((s) => s.state === "running") ? "run" : "wait";
}

/** The real runner. `readyMs` is how long a process may take to listen on its port. */
export function processApps(options: { readyMs?: number; graceMs?: number } = {}): AppRunner {
  const readyMs = options.readyMs ?? 2 * 60_000;
  const graceMs = options.graceMs ?? 5000;
  const cards = new Map<string, Proc[]>();
  const onces = new Map<string, OnceProc>();
  /** Cards whose servers are restarting: their waiting run-once isn't dropped while the servers are down. */
  const holding = new Set<string>();
  const settling = new Map<string, (() => void)[]>(); // card id → what waits for none of its servers to be starting

  /** Lets go of what waits for the card, once none of its servers is starting. */
  const checkSettled = (cardId: string) => {
    const waiting = settling.get(cardId);
    if (!waiting || (cards.get(cardId) ?? []).some((p) => p.state === "starting")) return;
    settling.delete(cardId);
    for (const resolve of waiting) resolve();
  };

  const killGroup = (child: ChildProcess, signal: "SIGTERM" | "SIGKILL") => killTree(child, signal);

  /** Settles once none of `children` is alive, or after `ms`. */
  async function exited(children: ChildProcess[], ms: number) {
    const deadline = Date.now() + ms;
    while (children.some(alive) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  }

  /**
   * SIGTERM, SIGKILL after the grace, then a short wait for the exit to be seen. Each wait counts from when its kill
   * has run: on Windows `killTree` scans for the tree before taskkill, which takes seconds on a busy machine, and a
   * wait counted from the press could end before the tree did (docs/changelog/2026-12-13-stop-waits-for-taskkill.md).
   */
  async function endChildren(children: ChildProcess[]) {
    const live = children.filter(alive);
    if (!live.length) return;
    await Promise.all(live.map((child) => killGroup(child, "SIGTERM")));
    await exited(live, graceMs);
    const left = live.filter(alive);
    if (!left.length) return;
    await Promise.all(left.map((child) => killGroup(child, "SIGKILL")));
    await exited(left, 2000);
  }

  const endChild = (child: ChildProcess) => endChildren([child]);

  function launchOnce(once: OnceProc) {
    const { entry } = once;
    once.state = "running";
    once.reason = null;
    once.output = [];
    once.outOfDate = false;
    once.ending = null;
    once.startedAt = new Date().toISOString();
    once.endedAt = null;
    let child: ChildProcess;
    try {
      child = spawnShell(entry.command, join(once.worktree, entry.dir));
    } catch (error) {
      once.child = null;
      once.state = "failed";
      once.reason = `It couldn't start: ${(error as Error).message}`;
      once.endedAt = new Date().toISOString();
      once.onChange("started");
      return;
    }
    once.child = child;
    const splitters = { stdout: new LineSplitter(), stderr: new LineSplitter() };
    let settled = false;
    const take = (stream: "stdout" | "stderr") => (chunk: string) => {
      if (once.child !== child) return;
      once.output.push(...splitters[stream].push(chunk));
      if (once.output.length > OUTPUT_LINES) once.output.splice(0, once.output.length - OUTPUT_LINES);
      once.onChange("output");
    };
    // Decoded as UTF-8 by the stream, so a character split between two chunks isn't garbled.
    child.stdout?.setEncoding("utf8").on("data", take("stdout"));
    child.stderr?.setEncoding("utf8").on("data", take("stderr"));
    const settle = (state: OnceProcess["state"], reason: string | null) => {
      // A run that Run again or clear replaced says nothing about the run there is now; each run settles once.
      if (settled || once.child !== child || once.ending === "replaced") return;
      settled = true;
      once.output.push(...splitters.stdout.end(), ...splitters.stderr.end());
      if (once.ending === "stopped") [state, reason] = ["stopped", "You stopped it."];
      else if (once.ending === "idle") [state, reason] = ["idle", null];
      once.state = state;
      once.reason = reason;
      once.endedAt = new Date().toISOString();
      once.onChange("state");
    };
    child.on("error", (error) => settle("failed", `It couldn't start: ${error.message}`));
    child.on("exit", (code, signal) =>
      code === 0
        ? settle("done", null)
        : settle("failed", code !== null ? `It exited with ${code}.` : `It was stopped by signal ${signal}.`));
    once.onChange("started");
  }

  /** A waiting run-once, checked against the card's servers. */
  function checkWait(cardId: string) {
    const once = onces.get(cardId);
    if (!once || once.state !== "waiting" || holding.has(cardId)) return;
    const verdict = waitVerdict((cards.get(cardId) ?? []).map((p) => ({ what: p.entry.what, state: p.state })));
    if (verdict === "wait") return;
    if (verdict === "run") return launchOnce(once);
    once.state = "idle";
    once.reason = verdict.drop;
    once.onChange("state");
  }

  function launch(proc: Proc, worktree: string) {
    const { entry } = proc;
    proc.state = "starting";
    proc.reason = null;
    proc.output = [];
    proc.stopping = false;
    let child: ChildProcess;
    try {
      child = spawnShell(entry.command, join(worktree, entry.dir));
    } catch (error) {
      proc.state = "stopped";
      proc.reason = `Couldn't start: ${(error as Error).message}`;
      proc.onChange("state");
      return;
    }
    proc.child = child;
    const splitters = { stdout: new LineSplitter(), stderr: new LineSplitter() };
    const take = (stream: "stdout" | "stderr") => (chunk: string) => {
      proc.output.push(...splitters[stream].push(chunk));
      if (proc.output.length > OUTPUT_LINES) proc.output.splice(0, proc.output.length - OUTPUT_LINES);
      proc.onChange("output");
    };
    // Decoded as UTF-8 by the stream, so a character split between two chunks isn't garbled.
    child.stdout?.setEncoding("utf8").on("data", take("stdout"));
    child.stderr?.setEncoding("utf8").on("data", take("stderr"));
    child.on("error", (error) => {
      proc.state = "stopped";
      proc.reason = `Couldn't start: ${error.message}`;
      proc.onChange("state");
    });
    child.on("exit", (code, signal) => {
      proc.output.push(...splitters.stdout.end(), ...splitters.stderr.end());
      proc.state = "stopped";
      proc.reason = proc.stopping
        ? proc.reason ?? "Stopped."
        : code !== null ? `Stopped (exit ${code}).` : `Stopped by signal ${signal}.`;
      proc.onChange("state");
    });

    // Running once its own child is alive and something listens on its port.
    const started = Date.now();
    const poll = async () => {
      if (proc.child !== child || !alive(child)) return;
      if (entry.port !== null && (await listeners(entry.port)).length > 0) {
        if (proc.child === child && alive(child)) {
          proc.state = "running";
          proc.onChange("state");
        }
        return;
      }
      if (Date.now() - started > readyMs) {
        proc.stopping = true;
        proc.reason = `${SLOW_START} ${Math.round(readyMs / 60_000) || 1} minutes.`;
        void killGroup(child, "SIGTERM").then(() => {
          setTimeout(() => alive(child) && void killGroup(child, "SIGKILL"), graceMs).unref?.();
        });
        return;
      }
      setTimeout(() => void poll(), 500).unref?.();
    };
    void poll();
  }

  async function stopProcs(procs: Proc[]) {
    const live = procs.filter((p) => alive(p.child));
    for (const p of live) {
      p.stopping = true;
      p.reason = "Stopped.";
    }
    await endChildren(live.map((p) => p.child!));
  }

  return {
    start(cardId, entries, worktree, onChange) {
      // A server's change of state is one for a run-once waiting on it, checked before the page hears of it.
      const changed = (kind: "state" | "output") => {
        if (kind === "state") checkWait(cardId);
        onChange(kind);
        // Every change of state is also a chance that the card has settled.
        if (kind === "state") checkSettled(cardId);
      };
      const procs = cards.get(cardId) ?? [];
      const next: Proc[] = entries.map((entry) => {
        const same = procs.find((p) => p.entry.what === entry.what && p.entry.port === entry.port);
        if (same && (same.state === "starting" || same.state === "running")) return same;
        return { entry, child: null, state: "stopped", reason: null, output: [], stopping: false, onChange: changed };
      });
      cards.set(cardId, next);
      holding.delete(cardId);
      for (const proc of next) {
        if (proc.state !== "stopped") continue;
        if (proc.entry.refused) {
          proc.reason = proc.entry.refused;
          continue;
        }
        launch(proc, worktree);
      }
      checkWait(cardId);
      onChange("state");
      checkSettled(cardId);
    },
    livePorts(cardId) {
      return (cards.get(cardId) ?? []).filter((p) => alive(p.child) && p.entry.port !== null).map((p) => p.entry.port!);
    },
    async stop(cardId, { restarting = false } = {}) {
      const once = onces.get(cardId);
      if (restarting) holding.add(cardId);
      else if (once?.state === "waiting") {
        once.state = "idle";
        once.reason = "Didn't run: you stopped the servers.";
        once.onChange("state");
      }
      await stopProcs(cards.get(cardId) ?? []);
    },
    async clear(cardId) {
      const once = onces.get(cardId);
      onces.delete(cardId);
      holding.delete(cardId);
      if (once) once.ending = "replaced";
      await Promise.all([stopProcs(cards.get(cardId) ?? []), once?.child ? endChild(once.child) : undefined]);
      cards.delete(cardId);
      checkSettled(cardId);
    },
    settled(cardId) {
      return new Promise<void>((resolve) => {
        settling.set(cardId, [...(settling.get(cardId) ?? []), resolve]);
        checkSettled(cardId);
      });
    },
    status(cardId) {
      return (cards.get(cardId) ?? []).map((p) => ({
        what: p.entry.what, port: p.entry.port, url: p.entry.url, state: p.state, reason: p.reason,
        output: p.output.slice(-20),
      }));
    },
    async runOnce(cardId, entry, worktree, onChange, { afterServers }) {
      const before = onces.get(cardId);
      if (before?.child && alive(before.child)) {
        before.ending = "replaced";
        await endChild(before.child);
        // The card left, or another Run began, while the old one ended: this one starts nothing.
        if (onces.get(cardId) !== before) return;
      }
      // A new record each time, so a replaced run's late exit can't touch it. What the last run left stays shown.
      const once: OnceProc = {
        entry, worktree, child: null, state: "idle", reason: null, startedAt: before?.startedAt ?? null,
        endedAt: before?.endedAt ?? null, outOfDate: before?.outOfDate ?? false, output: before?.output ?? [],
        ending: null, onChange,
      };
      onces.set(cardId, once);
      if (entry.refused) {
        once.reason = entry.refused;
        onChange("state");
        return;
      }
      if (!afterServers) return launchOnce(once);
      once.state = "waiting";
      onChange("state");
      checkWait(cardId);
    },
    async stopOnce(cardId, { idle = false } = {}) {
      const once = onces.get(cardId);
      if (!once) return;
      const settle = () => {
        once.state = idle ? "idle" : "stopped";
        once.reason = idle ? null : "You stopped it.";
        if (idle) once.outOfDate = false;
        once.onChange("state");
      };
      if (once.state === "waiting") return settle();
      if (once.state !== "running" || !once.child) {
        if (idle && (once.state !== "idle" || once.reason !== null)) settle();
        return;
      }
      once.ending = idle ? "idle" : "stopped";
      const child = once.child;
      await endChild(child);
      // An exit never seen reads as ended all the same; a late one is ignored.
      if (onces.get(cardId) === once && once.child === child && once.state === "running") {
        once.child = null;
        once.endedAt = new Date().toISOString();
        settle();
      }
    },
    onceStatus(cardId) {
      const once = onces.get(cardId);
      return once ? onceView(once) : null;
    },
    markOutOfDate(cardId) {
      const once = onces.get(cardId);
      if (!once || once.outOfDate || !["done", "running", "stopped"].includes(once.state)) return false;
      once.outOfDate = true;
      return true;
    },
    killAll() {
      // One scan and one taskkill for every app and run-once command, so the exit's time doesn't grow with their number.
      const children = [...[...cards.values()].flat().map((p) => p.child), ...[...onces.values()].map((once) => once.child)];
      killTreesSync(children.filter((child): child is ChildProcess => alive(child)));
    },
  };
}

/**
 * For tests: every entry that isn't refused is running at once, unless `holdServers(true)` keeps new ones starting
 * until `serversUp`; `exit` makes one stop by itself. A run-once runs until `finishOnce`, and waits for the servers as
 * the real runner's does. `calls` lists start and runOnce calls in order.
 */
export function fakeApps(): AppRunner & {
  started: { cardId: string; entries: AppEntry[] }[];
  stopped: string[];
  onceRuns: { cardId: string; entry: OnceEntry; afterServers: boolean }[];
  calls: string[];
  exit(cardId: string, what: string, code: number): void;
  /**
   * The next starts of an entry, by its `what`, fail at once as a crash with some output, or stay starting until
   * `finish`; null goes back to running at once.
   */
  behave(what: string, how: "fail" | "starting" | null): void;
  finish(cardId: string, what: string, ok: boolean): void;
  holdServers(on: boolean): void;
  serversUp(cardId: string): void;
  finishOnce(cardId: string, code: number): void;
  onceOutput(cardId: string, line: string): void;
} {
  const cards = new Map<string, { procs: AppProcess[]; onChange: (kind: "state" | "output") => void }>();
  const onces = new Map<string, { proc: OnceProcess; onChange: (kind: OnceChange) => void }>();
  const holding = new Set<string>();
  const started: { cardId: string; entries: AppEntry[] }[] = [];
  const stopped: string[] = [];
  const onceRuns: { cardId: string; entry: OnceEntry; afterServers: boolean }[] = [];
  const calls: string[] = [];
  let slow = false;
  const how = new Map<string, "fail" | "starting">();
  const settling = new Map<string, (() => void)[]>();
  const checkSettled = (cardId: string) => {
    const waiting = settling.get(cardId);
    if (!waiting || (cards.get(cardId)?.procs ?? []).some((p) => p.state === "starting")) return;
    settling.delete(cardId);
    for (const resolve of waiting) resolve();
  };

  const launch = (once: { proc: OnceProcess; onChange: (kind: OnceChange) => void }) => {
    Object.assign(once.proc, {
      state: "running", reason: null, outOfDate: false, output: [], startedAt: new Date().toISOString(), endedAt: null,
    });
    once.onChange("started");
  };
  const checkWait = (cardId: string) => {
    const once = onces.get(cardId);
    if (!once || once.proc.state !== "waiting" || holding.has(cardId)) return;
    const verdict = waitVerdict(cards.get(cardId)?.procs ?? []);
    if (verdict === "wait") return;
    if (verdict === "run") return launch(once);
    Object.assign(once.proc, { state: "idle", reason: verdict.drop });
    once.onChange("state");
  };

  return {
    started,
    stopped,
    onceRuns,
    calls,
    start(cardId, entries, _worktree, onChange) {
      started.push({ cardId, entries });
      calls.push(`start ${cardId}`);
      const before = cards.get(cardId)?.procs ?? [];
      const procs = entries.map((e): AppProcess => {
        const same = before.find((p) => p.what === e.what && p.port === e.port && p.state !== "stopped");
        if (same) return same;
        if (e.refused) return { what: e.what, port: e.port, url: e.url, state: "stopped", reason: e.refused, output: [] };
        const behaviour = how.get(e.what);
        if (behaviour === "fail") {
          return {
            what: e.what, port: e.port, url: e.url, state: "stopped", reason: "Stopped (exit 1).",
            output: ["Error: listen EADDRINUSE", "at Server.listen"],
          };
        }
        const state = behaviour === "starting" || slow ? "starting" : "running";
        return { what: e.what, port: e.port, url: e.url, state, reason: null, output: [] };
      });
      cards.set(cardId, { procs, onChange });
      holding.delete(cardId);
      checkWait(cardId);
      onChange("state");
      checkSettled(cardId);
    },
    behave(what, behaviour) {
      if (behaviour) how.set(what, behaviour);
      else how.delete(what);
    },
    finish(cardId, what, ok) {
      const card = cards.get(cardId);
      const p = card?.procs.find((x) => x.what === what);
      if (p) Object.assign(p, ok ? { state: "running" } : { state: "stopped", reason: "Didn't come up in 2 minutes." });
      checkWait(cardId);
      card?.onChange("state");
      checkSettled(cardId);
    },
    settled(cardId) {
      return new Promise<void>((resolve) => {
        settling.set(cardId, [...(settling.get(cardId) ?? []), resolve]);
        checkSettled(cardId);
      });
    },
    livePorts(cardId) {
      return (cards.get(cardId)?.procs ?? []).filter((p) => p.state !== "stopped" && p.port !== null).map((p) => p.port!);
    },
    async stop(cardId, { restarting = false } = {}) {
      stopped.push(cardId);
      const once = onces.get(cardId);
      if (restarting) holding.add(cardId);
      else if (once?.proc.state === "waiting") {
        Object.assign(once.proc, { state: "idle", reason: "Didn't run: you stopped the servers." });
        once.onChange("state");
      }
      const card = cards.get(cardId);
      for (const p of card?.procs ?? []) if (p.state !== "stopped") Object.assign(p, { state: "stopped", reason: "Stopped." });
      card?.onChange("state");
    },
    async clear(cardId) {
      stopped.push(cardId);
      calls.push(`clear ${cardId}`);
      cards.delete(cardId);
      onces.delete(cardId);
      holding.delete(cardId);
      checkSettled(cardId);
    },
    status(cardId) {
      return (cards.get(cardId)?.procs ?? []).map((p) => ({ ...p, output: p.output.slice(-20) }));
    },
    async runOnce(cardId, entry, _worktree, onChange, { afterServers }) {
      onceRuns.push({ cardId, entry, afterServers });
      calls.push(`runOnce ${cardId}${afterServers ? " afterServers" : ""}`);
      const before = onces.get(cardId)?.proc;
      const once = {
        proc: {
          what: entry.what, command: entry.command, state: "idle", reason: null, startedAt: before?.startedAt ?? null,
          endedAt: before?.endedAt ?? null, outOfDate: before?.outOfDate ?? false, output: before?.output ?? [],
        } as OnceProcess,
        onChange,
      };
      onces.set(cardId, once);
      if (entry.refused) {
        once.proc.reason = entry.refused;
        onChange("state");
        return;
      }
      if (!afterServers) return launch(once);
      once.proc.state = "waiting";
      onChange("state");
      checkWait(cardId);
    },
    async stopOnce(cardId, { idle = false } = {}) {
      const once = onces.get(cardId);
      if (!once) return;
      const { state } = once.proc;
      if (!idle && state !== "running" && state !== "waiting") return;
      Object.assign(once.proc, idle
        ? { state: "idle", reason: null, outOfDate: false }
        : { state: "stopped", reason: "You stopped it." });
      if (state === "running") once.proc.endedAt = new Date().toISOString();
      once.onChange("state");
    },
    onceStatus(cardId) {
      const once = onces.get(cardId);
      return once ? { ...once.proc, output: once.proc.output.slice(-20) } : null;
    },
    markOutOfDate(cardId) {
      const once = onces.get(cardId);
      if (!once || once.proc.outOfDate || !["done", "running", "stopped"].includes(once.proc.state)) return false;
      once.proc.outOfDate = true;
      return true;
    },
    killAll() {},
    exit(cardId, what, code) {
      const card = cards.get(cardId);
      const p = card?.procs.find((x) => x.what === what);
      if (p) Object.assign(p, { state: "stopped", reason: `Stopped (exit ${code}).` });
      checkWait(cardId);
      card?.onChange("state");
      checkSettled(cardId);
    },
    holdServers(on) {
      slow = on;
    },
    serversUp(cardId) {
      const card = cards.get(cardId);
      for (const p of card?.procs ?? []) if (p.state === "starting") p.state = "running";
      checkWait(cardId);
      card?.onChange("state");
      checkSettled(cardId);
    },
    finishOnce(cardId, code) {
      const once = onces.get(cardId);
      if (!once || once.proc.state !== "running") return;
      Object.assign(once.proc, {
        state: code === 0 ? "done" : "failed", reason: code === 0 ? null : `It exited with ${code}.`,
        endedAt: new Date().toISOString(),
      });
      once.onChange("state");
    },
    onceOutput(cardId, line) {
      const once = onces.get(cardId);
      if (!once) return;
      once.proc.output.push(line);
      once.onChange("output");
    },
  };
}

/** How long a command killed at its time limit may take to let go of its output before `runToEnd` stops waiting. */
const LINGER_MS = 10_000;

/** The most lines that name a failure `runToEnd` keeps from one run: the first ones. */
const FAILURE_LINES = 40;

/** The last lines `runToEnd` keeps: more than a running app's, since a failure can be far from a run's last line. */
const RUN_OUTPUT_LINES = 2000;

/**
 * A line that names a failure, in words most test runners print, so it stays project-agnostic: vitest's and jest's
 * `FAIL` lines and their `×`, `✕` or `✗` lines, a line that starts with `FAILED` (pytest) or ends with it (cargo,
 * gradle), go's `--- FAIL:`, and summaries such as `1 failed` or mocha's `2 failing`. A count of 0 isn't a failure.
 * FAIL counts only where runners put it, so a passing test named "shows the FAIL badge" isn't one.
 */
const FAILURE = /^\s*(?:FAIL(?:ED)?\b|--- FAIL:)|\bFAILED\s*$|^\s*[×✕✗✖]\s|\b[1-9]\d* (?:failed|failing)\b/;

/**
 * A token that names a file: folders (`/` or `\`), then a name with an extension of letters only, then perhaps
 * pytest's `::test id` or a `:line` or `:line:column`, which are cut.
 */
const FILE_TOKEN = /^((?:[A-Za-z]:)?[\\/]?(?:[^\s\\/:]+[\\/])*[\w@+-][\w.@+-]*\.[A-Za-z]+)(?:::\S*|:\d+(?::\d+)?)?$/;

/**
 * The test file a failure line names: its first token that looks like a file path, or null
 * (docs/specs/2026-12-06-ship-s-test-run-stops-failing-on-flaky-t.md, Which files failed). A URL names no file, and
 * nor does a line for one test (`×`, `✕`, `✗` or `✖` first): the test's name holds words that can look like a file.
 */
export function fileInFailure(line: string): string | null {
  if (/^\s*[×✕✗✖]/.test(line)) return null;
  for (const token of line.trim().split(/\s+/)) {
    if (token.includes("://")) continue;
    const match = FILE_TOKEN.exec(token);
    if (match) return match[1]!;
  }
  return null;
}

/** How a command `runToEnd` ran ended. */
export type RunResult =
  | { ok: true; reason: null; output: string[] }
  | {
      ok: false; reason: string; output: string[];
      /** Its exit code when it exited by itself; null when it couldn't start, ran too long or a signal stopped it. */
      code: number | null;
      /** The lines that name a failure, from the whole run and not only its last lines: trimmed, each once, in order. */
      failures: string[];
      /**
       * The test files those lines name (`fileInFailure`), from every failure line and not only the kept ones: each
       * once, in order.
       */
      files: string[];
    };

/** A run that failed. */
export type FailedRun = Extract<RunResult, { ok: false }>;

/** The commands `runToEnd` has running, so the hive can end them as it exits. */
const runs = new Set<ChildProcess>();

/**
 * As the hive exits: ends the tree of every command `runToEnd` still runs, synchronously, with `killTreesSync` as
 * `processApps().killAll()` does. Each runs apart from the hive's terminal, so a Ctrl+C never reaches it, and a
 * landing's tests would otherwise run on in a worktree that the restart's recovery switches back to its branch
 * (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md).
 */
export function killRunsToEnd(): void {
  try {
    killTreesSync([...runs]);
  } catch {
    // the trees are gone already
  }
}

/** Why a run `runToEnd` was given an aborted signal for ended (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md). */
export const RUN_STOPPED = "It was stopped.";

/** The result of a run that was stopped before it started. */
export const stoppedRun = (): FailedRun =>
  ({ ok: false, reason: RUN_STOPPED, output: [], code: null, failures: [], files: [] });

/**
 * Runs a command to its end in a folder, as Ship runs the tests on the squash: whether it passed, why not, its last
 * 2,000 lines of output, and for a failed run the lines that name its failures, wherever they were. Past the time limit its
 * whole process group is killed, and that counts as a failure. An abort of `signal` ends the tree the same way, at
 * once, and the run ends as `RUN_STOPPED` with no exit code, whatever the code it exited with.
 */
export function runToEnd(command: string, cwd: string, timeoutMs: number, signal?: AbortSignal): Promise<RunResult> {
  return new Promise((resolve) => {
    const output: string[] = [];
    const failures: string[] = [];
    const files: string[] = [];
    const stoppedRun = (): FailedRun => ({ ok: false, reason: RUN_STOPPED, output, code: null, failures, files });
    if (signal?.aborted) {
      resolve(stoppedRun());
      return;
    }
    // Each stream's unfinished last line, kept apart so a line from one isn't glued onto the other's.
    const splitters = { stdout: new LineSplitter(), stderr: new LineSplitter() };
    let timedOut = false;
    // Set by an abort of `signal`, as `timedOut` is by the time limit: on Windows a tree taskkill ended can exit with
    // a code, so this decides, not the code.
    let stopped = false;
    let child: ChildProcess;
    try {
      child = spawnShell(command, cwd);
    } catch (error) {
      const reason = `It couldn't start: ${(error as Error).message}`;
      resolve({ ok: false, reason, output, code: null, failures, files });
      return;
    }
    runs.add(child);
    const keep = (lines: string[]) => {
      output.push(...lines);
      if (output.length > RUN_OUTPUT_LINES) output.splice(0, output.length - RUN_OUTPUT_LINES);
      for (const line of lines) {
        if (!FAILURE.test(line)) continue;
        // Files come from every failure line, so Ship's judgment sees every file a run named; the cap is the lines'.
        const file = fileInFailure(line);
        if (file && !files.includes(file)) files.push(file);
        const text = line.trim();
        if (failures.length < FAILURE_LINES && !failures.includes(text)) failures.push(text);
      }
    };
    // Decoded as UTF-8 by the stream, so a × or ✓ split between two chunks isn't garbled: FAILURE matches them.
    const take = (stream: "stdout" | "stderr") => (chunk: string) => keep(splitters[stream].push(chunk));
    child.stdout?.setEncoding("utf8").on("data", take("stdout"));
    child.stderr?.setEncoding("utf8").on("data", take("stderr"));
    const tooLong = (): FailedRun => {
      const minutes = Math.round(timeoutMs / 60_000) || 1;
      const reason = `It ran longer than ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
      return { ok: false, reason, output, code: null, failures, files };
    };
    let lingering: NodeJS.Timeout | undefined;
    // `close` waits for the output pipes, and a process the kill didn't reach can hold them open for good. The answer
    // is the same either way, so it isn't waited for longer than this. The wait counts from when the kill has run: on
    // Windows its scan can take longer than LINGER_MS, and a run that answered before then would leave its tree
    // running beside the next one.
    const end = (answer: () => FailedRun) => {
      void killTree(child, "SIGKILL").then(() => {
        if (closed) return;
        lingering = setTimeout(() => {
          child.stdout?.destroy();
          child.stderr?.destroy();
          resolve(answer());
        }, LINGER_MS);
      });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      end(tooLong);
    }, timeoutMs);
    const onAbort = () => {
      if (closed || timedOut || stopped) return;
      stopped = true;
      clearTimeout(timer);
      end(stoppedRun);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    let closed = false;
    child.on("error", (error) => {
      closed = true;
      runs.delete(child);
      clearTimeout(timer);
      clearTimeout(lingering);
      signal?.removeEventListener("abort", onAbort);
      if (stopped) resolve(stoppedRun());
      else resolve({ ok: false, reason: `It couldn't start: ${error.message}`, output, code: null, failures, files });
    });
    child.on("close", (code, killedBy) => {
      closed = true;
      runs.delete(child);
      clearTimeout(timer);
      clearTimeout(lingering);
      signal?.removeEventListener("abort", onAbort);
      keep([...splitters.stdout.end(), ...splitters.stderr.end()]);
      if (stopped) resolve(stoppedRun());
      else if (timedOut) resolve(tooLong());
      else if (code === 0) resolve({ ok: true, reason: null, output });
      else {
        const reason = code !== null ? `It exited with ${code}.` : `It was stopped by ${killedBy}.`;
        resolve({ ok: false, reason, output, code, failures, files });
      }
    });
  });
}
