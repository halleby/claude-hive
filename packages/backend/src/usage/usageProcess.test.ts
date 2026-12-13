// The kept usage process (docs/specs/2026-12-12-usage-reads-that-hang.md, The usage process): one start, restarts with
// their reasons, deadlines, the sign-in rule and close(). The SDK's query() is a fake, and so is Node's spawn: no test
// starts a real process or calls the Claude API.
import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import type { SDKMessage, SDKUsageReport } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import quickUsage from "./fixtures/quickUsage.json";
import fixture from "./fixtures/usage.json";
import {
  CLOSED_MESSAGE,
  EXITED_MESSAGE,
  FULL_TIMEOUT_MESSAGE,
  QUICK_TIMEOUT_MESSAGE,
  UsageProcess,
  type SpawnFn,
} from "./usageProcess";

const sdk = vi.hoisted(() => {
  /** An async iterable the test pushes into, ends, or makes throw. */
  class Channel<T> {
    private items: T[] = [];
    private waiting: { resolve: (r: IteratorResult<T>) => void; reject: (e: unknown) => void } | null = null;
    private ended = false;
    private error: unknown = null;
    push(item: T) {
      if (this.waiting) {
        const w = this.waiting;
        this.waiting = null;
        w.resolve({ value: item, done: false });
      } else this.items.push(item);
    }
    end(error: unknown = null) {
      this.ended = true;
      this.error = error;
      const w = this.waiting;
      this.waiting = null;
      if (w) error ? w.reject(error) : w.resolve({ value: undefined, done: true });
    }
    [Symbol.asyncIterator](): AsyncIterator<T> {
      return {
        next: () => {
          const item = this.items.shift();
          if (item !== undefined) return Promise.resolve({ value: item, done: false });
          if (this.ended) return this.error ? Promise.reject(this.error) : Promise.resolve({ value: undefined, done: true });
          return new Promise((resolve, reject) => (this.waiting = { resolve, reject }));
        },
      };
    }
  }

  class FakeQuery {
    readonly messages = new Channel<unknown>();
    closeCalls = 0;
    readonly child: { pid?: number; kill: () => boolean };
    /** The prompts the process read, in order. */
    readonly prompts: string[] = [];
    inputEnded = false;
    usageCalls = 0;
    constructor(
      prompt: AsyncIterable<{ message: { content: string } }>,
      readonly options: Record<string, unknown> & { spawnClaudeCodeProcess: (o: unknown) => { pid?: number; kill: () => boolean } },
    ) {
      // The real SDK spawns the process inside query().
      this.child = options.spawnClaudeCodeProcess({ command: "claude", args: [], env: {}, signal: new AbortController().signal });
      void (async () => {
        for await (const m of prompt) {
          this.prompts.push(m.message.content);
          if (m.message.content === "/usage") state.onFullRead(this);
        }
        this.inputEnded = true;
      })();
    }
    [Symbol.asyncIterator]() {
      return this.messages[Symbol.asyncIterator]();
    }
    usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET() {
      this.usageCalls++;
      return state.quickAnswer(this);
    }
    accountInfo() {
      return Promise.resolve({});
    }
    /** As the SDK's close(): the messages end. */
    close() {
      this.closeCalls++;
      this.messages.end();
    }
  }

  const state = {
    queries: [] as FakeQuery[],
    quickAnswer: (_q: FakeQuery): Promise<unknown> => Promise.resolve(null),
    onFullRead: (_q: FakeQuery): void => {},
    Channel,
    FakeQuery,
  };
  return state;
});

vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  query: ({ prompt, options }: { prompt: never; options: never }) => {
    const q = new sdk.FakeQuery(prompt, options);
    sdk.queries.push(q);
    return q;
  },
}));

const report = fixture.usage_report as SDKUsageReport;
const assistant = { type: "assistant", parent_tool_use_id: null, message: { role: "assistant", content: [{ type: "text", text: fixture.text }] }, usage_report: report } as unknown as SDKMessage;
const success = { type: "result", subtype: "success" } as unknown as SDKMessage;

let logs: string[];
let pid: number;
let kills: number[];
let key: string | null | undefined;
let spawn: SpawnFn;

function fakeSpawn(): SpawnFn {
  return () => {
    const child = Object.assign(new EventEmitter(), { pid: ++pid }) as unknown as ChildProcess & { pid: number };
    child.kill = () => {
      kills.push(child.pid);
      return true;
    };
    return child;
  };
}

const process_ = () => new UsageProcess({ log: (m) => logs.push(m), signInKey: async () => key, spawn });
const answer = () => Promise.resolve(quickUsage);
const never = () => new Promise<never>(() => {});

beforeEach(() => {
  logs = [];
  pid = 100;
  kills = [];
  key = "account/org";
  spawn = fakeSpawn();
  sdk.queries.length = 0;
  sdk.quickAnswer = answer;
  sdk.onFullRead = (q) => {
    q.messages.push(assistant);
    q.messages.push(success);
  };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("UsageProcess: one start", () => {
  it("starts one process on the first read and logs its pid; later reads use it", async () => {
    const p = process_();
    expect(sdk.queries).toHaveLength(0);
    expect(await p.quick()).toEqual(quickUsage);
    expect(await p.quick()).toEqual(quickUsage);
    expect(sdk.queries).toHaveLength(1);
    expect(logs).toEqual(["Usage process started (pid 101)"]);
    p.close();
  });

  it("shares one start between two first calls at once", async () => {
    const p = process_();
    const [a, b] = await Promise.all([p.quick(), p.full()]);
    expect(a).toEqual(quickUsage);
    expect(b).toEqual({ kind: "done", resultSubtype: "success", report, text: fixture.text });
    expect(sdk.queries).toHaveLength(1);
    expect(logs).toEqual(["Usage process started (pid 101)"]);
    p.close();
  });

  it("runs a full read as /usage in the kept input, and answers a quick read while it runs", async () => {
    let finish!: () => void;
    sdk.onFullRead = (q) => (finish = () => (q.messages.push(assistant), q.messages.push(success)));
    const p = process_();
    const full = p.full();
    await vi.waitFor(() => expect(sdk.queries[0]?.prompts).toEqual(["/usage"]));
    expect(await p.quick()).toEqual(quickUsage);
    finish();
    expect((await full).kind).toBe("done");
    // The input stays open for the next read.
    expect(sdk.queries[0]!.inputEnded).toBe(false);
    p.close();
  });
});

describe("UsageProcess: restarts", () => {
  it("fails the full read in flight when the process exits, and restarts on the next read", async () => {
    sdk.onFullRead = (q) => q.messages.end();
    const p = process_();
    await expect(p.full()).rejects.toThrow(EXITED_MESSAGE);
    expect(await p.quick()).toEqual(quickUsage);
    expect(sdk.queries).toHaveLength(2);
    expect(logs).toEqual(["Usage process started (pid 101)", "Usage process restarted: it exited", "Usage process started (pid 102)"]);
    p.close();
  });

  it("fails a quick read in flight with the loop's own error when it throws", async () => {
    sdk.quickAnswer = (q) => {
      q.messages.end(new Error("Claude Code process exited with code 1"));
      return never();
    };
    const p = process_();
    await expect(p.quick()).rejects.toThrow("Claude Code process exited with code 1");
    sdk.quickAnswer = answer;
    expect(await p.quick()).toEqual(quickUsage);
    expect(logs.slice(1)).toEqual(["Usage process restarted: it exited", "Usage process started (pid 102)"]);
    p.close();
  });

  it("only fails a quick read that misses 15 s in a young process that answered nothing", async () => {
    vi.useFakeTimers();
    sdk.quickAnswer = never;
    const p = process_();
    const first = expect(p.quick()).rejects.toThrow(QUICK_TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(15_000);
    await first;
    expect(kills).toEqual([]);
    // Still under 2 minutes old: the next miss fails without a restart too.
    const second = expect(p.quick()).rejects.toThrow(QUICK_TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(15_000);
    await second;
    expect(sdk.queries).toHaveLength(1);
    expect(logs).toEqual(["Usage process started (pid 101)"]);
    p.close();
  });

  it("restarts after a missed quick read once the process is 2 minutes old", async () => {
    vi.useFakeTimers();
    sdk.quickAnswer = never;
    const p = process_();
    const first = expect(p.quick()).rejects.toThrow(QUICK_TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(15_000);
    await first;
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    const late = expect(p.quick()).rejects.toThrow(QUICK_TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(15_000);
    await late;
    expect(kills).toEqual([101]);
    expect(sdk.queries[0]!.closeCalls).toBe(1);
    sdk.quickAnswer = answer;
    expect(await p.quick()).toEqual(quickUsage);
    expect(logs).toEqual(["Usage process started (pid 101)", "Usage process restarted: a read got no answer", "Usage process started (pid 102)"]);
    p.close();
  });

  it("restarts after a missed quick read in a young process that has answered before", async () => {
    vi.useFakeTimers();
    const p = process_();
    await p.quick();
    sdk.quickAnswer = never;
    const miss = expect(p.quick()).rejects.toThrow(QUICK_TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(15_000);
    await miss;
    expect(kills).toEqual([101]);
    p.close();
  });

  it("restarts after a full read that misses 5 minutes, and the next read starts a new process", async () => {
    vi.useFakeTimers();
    sdk.onFullRead = () => {};
    const p = process_();
    const full = expect(p.full()).rejects.toThrow(FULL_TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(5 * 60_000 - 1);
    expect(kills).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await full;
    expect(kills).toEqual([101]);
    expect(await p.quick()).toEqual(quickUsage);
    expect(logs).toEqual(["Usage process started (pid 101)", "Usage process restarted: a read got no answer", "Usage process started (pid 102)"]);
    p.close();
  });

  it("fails a full read in flight when a quick read's miss restarts the process", async () => {
    vi.useFakeTimers();
    sdk.onFullRead = () => {};
    const p = process_();
    await p.quick();
    const full = expect(p.full()).rejects.toThrow("Claude Code's usage process restarted: a read got no answer");
    sdk.quickAnswer = never;
    const miss = expect(p.quick()).rejects.toThrow(QUICK_TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(15_000);
    await miss;
    await full;
    p.close();
  });
});

describe("UsageProcess: the sign-in", () => {
  it("restarts when another account is signed in", async () => {
    const p = process_();
    await p.quick();
    key = "other-account/org";
    await p.quick();
    expect(kills).toEqual([101]);
    expect(logs).toEqual(["Usage process started (pid 101)", "Usage process restarted: the sign-in changed", "Usage process started (pid 102)"]);
    p.close();
  });

  it("restarts after a sign-out, and again after a sign-in", async () => {
    const p = process_();
    await p.quick();
    key = null;
    await p.quick();
    key = "account/org";
    await p.quick();
    expect(sdk.queries).toHaveLength(3);
    expect(logs.filter((l) => l.includes("sign-in changed"))).toHaveLength(2);
    p.close();
  });

  it("keeps the process while .claude.json can't be read", async () => {
    const p = process_();
    await p.quick();
    key = undefined;
    await p.quick();
    key = "account/org";
    await p.quick();
    expect(sdk.queries).toHaveLength(1);
    p.close();
  });

  it("never logs the key", async () => {
    key = "secret-account-uuid/secret-org-uuid";
    const p = process_();
    await p.quick();
    key = "another-secret/org-2";
    await p.quick();
    p.close();
    expect(logs.join("\n")).not.toMatch(/secret|another|org-2/);
  });
});

describe("UsageProcess.close()", () => {
  it("ends the input, closes the query and kills the process before it returns", async () => {
    const p = process_();
    await p.quick();
    const q = sdk.queries[0]!;
    p.close();
    // Synchronous: nothing awaited between close() and these.
    expect(q.closeCalls).toBe(1);
    expect(kills).toEqual([101]);
    await vi.waitFor(() => expect(q.inputEnded).toBe(true));
  });

  it("fails the reads in flight, and starts nothing after it", async () => {
    sdk.onFullRead = () => {};
    const p = process_();
    const full = p.full();
    await vi.waitFor(() => expect(sdk.queries[0]?.prompts).toEqual(["/usage"]));
    p.close();
    await expect(full).rejects.toThrow(CLOSED_MESSAGE);
    await expect(p.quick()).rejects.toThrow(CLOSED_MESSAGE);
    await expect(p.full()).rejects.toThrow(CLOSED_MESSAGE);
    expect(sdk.queries).toHaveLength(1);
  });

  it("does nothing before a process started", () => {
    const p = process_();
    p.close();
    expect(sdk.queries).toHaveLength(0);
  });
});
