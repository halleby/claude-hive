import { describe, expect, it } from "vitest";
import type { RunResult, runToEnd } from "./apps";
import { TestQueue } from "./testQueue";

const passed: RunResult = { ok: true, reason: null, output: [] };

/** A queue whose suites end when the test says so. */
function queue() {
  const running: { command: string; end: () => void }[] = [];
  const started: string[] = [];
  const exec = ((command: string) => new Promise<RunResult>((resolve) => {
    started.push(command);
    running.push({ command, end: () => resolve(passed) });
  })) as typeof runToEnd;
  const q = new TestQueue(exec);
  const ask = (command: string, opts: { landing?: boolean; signal?: AbortSignal } = {}) => {
    const waited: string[] = [];
    const done = q.run({
      command, cwd: "/w", timeoutMs: 1000, signal: opts.signal ?? new AbortController().signal, landing: opts.landing,
      onWait: () => waited.push("wait"), onStart: () => waited.push("start"),
    });
    return { done, waited };
  };
  const end = async () => {
    running.shift()!.end();
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  return { ask, end, started };
}

describe("one test suite at a time", () => {
  it("starts a suite at once when nothing runs, and the next only as it ends, in the order they came", async () => {
    const { ask, end, started } = queue();
    const a = ask("a");
    const b = ask("b");
    const c = ask("c");
    expect(started).toEqual(["a"]);
    expect([a.waited, b.waited]).toEqual([["start"], ["wait"]]);
    await end();
    expect(started).toEqual(["a", "b"]);
    expect(b.waited).toEqual(["wait", "start"]);
    await end();
    await end();
    expect(started).toEqual(["a", "b", "c"]);
    expect(await Promise.all([a.done, b.done, c.done])).toEqual([passed, passed, passed]);
    ask("d");
    expect(started.at(-1)).toBe("d");
  });

  it("puts a landing before the sessions' suites that wait, and after an earlier landing", async () => {
    const { ask, end, started } = queue();
    ask("running");
    ask("session");
    ask("landing 1", { landing: true });
    ask("landing 2", { landing: true });
    for (let i = 0; i < 3; i++) await end();
    expect(started).toEqual(["running", "landing 1", "landing 2", "session"]);
  });

  it("never starts a suite stopped while it waits, and passes its turn on", async () => {
    const { ask, end, started } = queue();
    ask("a");
    const stop = new AbortController();
    const b = ask("b", { signal: stop.signal });
    ask("c");
    stop.abort();
    expect(await b.done).toMatchObject({ ok: false, reason: "It was stopped.", code: null });
    await end();
    expect(started).toEqual(["a", "c"]);
    expect(await ask("d", { signal: stop.signal }).done).toMatchObject({ ok: false, reason: "It was stopped." });
  });
});
