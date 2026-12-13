import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AccountInfo, SDKMessage, SDKUsageReport } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { removeTemp } from "../testing";
import { classify } from "./classify";
import quickUsage from "./fixtures/quickUsage.json";
import fixture from "./fixtures/usage.json";
import { collectUsageRead, SdkUsageSource, STORED_AFTER_MS, toAccount } from "./sdkUsage";
import { FULL_TIMEOUT_MESSAGE, QUICK_TIMEOUT_MESSAGE } from "./usageProcess";

// A scripted query(): an async iterable of messages, plus accountInfo(). The tests never call the real Claude API.
const sdk = vi.hoisted(() => ({
  messages: [] as unknown[],
  /** How long the messages take before they start, in ms; null holds them until the read's abort, which throws. */
  delayMs: 0 as number | null,
  /** Throw this after the messages, as a query that fails does. */
  fail: null as Error | null,
  accountInfo: (): Promise<unknown> => Promise.resolve({}),
  /** The usage request's answer (the quick read). */
  usage: (): Promise<unknown> => Promise.resolve(null),
}));

vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  query: vi.fn(({ options }: { options: { abortController: AbortController } }) => {
    const { messages, delayMs, fail } = sdk;
    const signal = options.abortController.signal;
    const generator = (async function* () {
      await new Promise<void>((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
        if (delayMs !== null) setTimeout(resolve, delayMs);
      });
      for (const m of messages) yield m;
      if (fail) throw fail;
    })();
    return Object.assign(generator, {
      accountInfo: vi.fn(() => sdk.accountInfo()),
      usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: vi.fn(() => sdk.usage()),
    });
  }),
  getSessionMessages: vi.fn(async () => []),
  createSdkMcpServer: vi.fn(),
  tool: vi.fn(),
}));

const report = fixture.usage_report as SDKUsageReport;

// Scripted SDK messages, shaped as a real `/usage` query sends them: init, one synthetic assistant message, the result.
const init = { type: "system", subtype: "init" } as unknown as SDKMessage;
const assistant = (text: string, usage_report?: SDKUsageReport, parent_tool_use_id: string | null = null) =>
  ({
    type: "assistant",
    parent_tool_use_id,
    message: { role: "assistant", content: [{ type: "text", text }] },
    ...(usage_report ? { usage_report } : {}),
  }) as unknown as SDKMessage;
const result = (subtype: string) => ({ type: "result", subtype }) as unknown as SDKMessage;

async function* script(...messages: SDKMessage[]): AsyncIterable<SDKMessage> {
  for (const m of messages) yield m;
}

describe("collectUsageRead (docs/specs/2026-11-29-usage-status.md, Reading `/usage`)", () => {
  it("keeps the assistant message's usage_report and text, and the result's subtype", async () => {
    let ended = 0;
    const read = await collectUsageRead(script(init, assistant(fixture.text, report), result("success")), () => ended++);
    expect(read).toEqual({ kind: "done", resultSubtype: "success", report, text: fixture.text });
    // The caller is told when the result arrives, so it can end the input.
    expect(ended).toBe(1);
    expect(classify(read, false).status).toBe("ok");
  });

  it("ignores a subagent's assistant message", async () => {
    const read = await collectUsageRead(
      script(assistant("not this", report, "toolu_1"), assistant(fixture.text, report), result("success")),
    );
    expect(read.kind === "done" && read.text).toBe(fixture.text);
  });

  it("brings back a result that isn't success, for classify() to fail", async () => {
    const read = await collectUsageRead(script(init, result("error_during_execution")));
    expect(read).toEqual({ kind: "done", resultSubtype: "error_during_execution", report: null, text: "" });
    const v = classify(read, false);
    expect(v.status).toBe("failed");
    expect(v.error).toContain("error_during_execution");
  });

  it("brings back a read with no assistant message, which classify() judges by whether a read was ok", async () => {
    const read = await collectUsageRead(script(init, result("success")));
    expect(read).toEqual({ kind: "done", resultSubtype: "success", report: null, text: "" });
    expect(classify(read, false).status).toBe("no-limits");
    expect(classify(read, true).status).toBe("failed");
  });

  it("brings back a query that ends with no result", async () => {
    const read = await collectUsageRead(script(init));
    expect(read).toEqual({ kind: "done", resultSubtype: null, report: null, text: "" });
    expect(classify(read, false).status).toBe("failed");
  });
});

describe("toAccount (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription)", () => {
  it("names the organization, trimmed, with its type and email", () => {
    expect(toAccount({ organization: "  FOSS (Corvus) ", subscriptionType: "Claude Team", email: " you@example.com " })).toEqual({
      organization: "FOSS (Corvus)",
      subscriptionType: "Claude Team",
      email: "you@example.com",
    });
  });

  it("says there is none when the organization is empty, whitespace or absent", () => {
    expect(toAccount({ organization: "", email: "you@example.com" })).toBe("none");
    expect(toAccount({ organization: "   ", subscriptionType: "max" })).toBe("none");
    expect(toAccount({ apiKeySource: "user" } as AccountInfo)).toBe("none");
    expect(toAccount({})).toBe("none");
  });

  it("turns an empty or absent type or email into null", () => {
    expect(toAccount({ organization: "Acme", subscriptionType: " ", email: "" })).toEqual({
      organization: "Acme",
      subscriptionType: null,
      email: null,
    });
    expect(toAccount({ organization: "Acme" })).toEqual({ organization: "Acme", subscriptionType: null, email: null });
  });
});

// The full read's deadline, shorter; no `.claude.json` to read, so the sign-in key counts as unreadable.
const fullSource = (fullTimeoutMs: number) =>
  new SdkUsageSource({ configPath: join(tmpdir(), "hive-no-such-folder", ".claude.json"), log: () => {}, fullTimeoutMs });

describe("SdkUsageSource.readFull() with accountInfo() (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md)", () => {
  const corvus = { organization: "FOSS (Corvus)", subscriptionType: "Claude Team", email: "you@example.com" };
  const ok = [init, assistant(fixture.text, report), result("success")];

  afterEach(() => {
    sdk.messages = [];
    sdk.delayMs = 0;
    sdk.fail = null;
    sdk.accountInfo = () => Promise.resolve({});
  });

  it("attaches the account to a read that ended", async () => {
    sdk.messages = ok;
    sdk.accountInfo = () => Promise.resolve(corvus);
    const read = await fullSource(2_000).readFull();
    expect(read).toEqual({ kind: "done", resultSubtype: "success", report, text: fixture.text, account: corvus });
  });

  it("attaches the account to an error read, so it names who is signed in while the usage fetch fails", async () => {
    sdk.messages = [init];
    sdk.fail = new Error("offline");
    sdk.accountInfo = () => Promise.resolve(corvus);
    const read = await fullSource(2_000).readFull();
    expect(read).toEqual({ kind: "error", message: "offline", account: corvus });
  });

  it("says none when the call answered without an organization", async () => {
    sdk.messages = ok;
    sdk.accountInfo = () => Promise.resolve({ apiKeySource: "user" });
    const read = await fullSource(2_000).readFull();
    expect(read.account).toBe("none");
  });

  it("counts a rejected call as null, with no unhandled rejection, even when it fails while the messages are read", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      sdk.messages = ok;
      sdk.delayMs = 40;
      sdk.accountInfo = () => new Promise((_, reject) => setTimeout(() => reject(new Error("no account")), 5));
      const read = await fullSource(2_000).readFull();
      expect(read.kind).toBe("done");
      expect(read.account).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("counts a call that never settles as null, returns by the read's deadline, and keeps a finished read as it ended", async () => {
    sdk.messages = ok;
    sdk.accountInfo = () => new Promise(() => {});
    const started = Date.now();
    const read = await fullSource(150).readFull();
    const took = Date.now() - started;
    // The deadline passed while the account was awaited: the read that had ended is still a read, not the timeout error.
    expect(read).toEqual({ kind: "done", resultSubtype: "success", report, text: fixture.text, account: null });
    expect(took).toBeGreaterThanOrEqual(140);
    expect(took).toBeLessThan(1_000);
  });

  it("keeps a call that answered after the messages but before the deadline", async () => {
    sdk.messages = ok;
    sdk.accountInfo = () => new Promise((resolve) => setTimeout(() => resolve(corvus), 30));
    const read = await fullSource(2_000).readFull();
    expect(read.kind).toBe("done");
    expect(read.account).toEqual(corvus);
  });

  it("still names the account on a read that timed out", async () => {
    sdk.delayMs = null;
    sdk.accountInfo = () => Promise.resolve(corvus);
    const read = await fullSource(50).readFull();
    expect(read).toEqual({ kind: "error", message: FULL_TIMEOUT_MESSAGE, account: corvus });
  });
});

describe("SdkUsageSource.read(), the quick read (docs/specs/2026-12-12-usage-reads-that-hang.md, a stored answer)", () => {
  const corvus = { organization: "FOSS (Corvus)", subscriptionType: "Claude Team", email: "you@example.com" };
  let dir: string;
  let configPath: string;
  const snapshot = (fetchedAtMs: number | "unparsable") =>
    writeFileSync(
      configPath,
      fetchedAtMs === "unparsable" ? '{ "cachedUsageUtilization": { "fetchedAtMs": 17' : JSON.stringify({ cachedUsageUtilization: { fetchedAtMs, utilization: {} } }),
    );
  const source = (settleMs = 50) => new SdkUsageSource({ configPath, log: () => {}, settleMs });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hive-usage-source-"));
    configPath = join(dir, ".claude.json");
    sdk.usage = () => Promise.resolve(quickUsage);
    sdk.accountInfo = () => Promise.resolve(corvus);
    // The kept process's message loop waits: no message comes between reads.
    sdk.delayMs = null;
  });

  afterEach(() => {
    sdk.delayMs = 0;
    sdk.usage = () => Promise.resolve(null);
    sdk.accountInfo = () => Promise.resolve({});
    removeTemp(dir);
  });

  it("is a fresh answer, with the account, while the snapshot is under 2 minutes old", async () => {
    snapshot(Date.now() - 30_000);
    const s = source();
    expect(await s.read()).toEqual({ kind: "quick", response: quickUsage, stored: false, account: corvus });
    s.close();
  });

  it("counts an unreadable or missing snapshot as fresh: a write in progress", async () => {
    snapshot("unparsable");
    const s = source();
    expect((await s.read()) as { stored?: boolean }).toMatchObject({ kind: "quick", stored: false });
    s.close();
    const missing = new SdkUsageSource({ configPath: join(dir, "missing.json"), log: () => {}, settleMs: 50 });
    expect((await missing.read()) as { stored?: boolean }).toMatchObject({ kind: "quick", stored: false });
    missing.close();
  });

  it("is a stored answer while the snapshot stays over 2 minutes old", async () => {
    snapshot(Date.now() - STORED_AFTER_MS - 5_000);
    const s = source();
    const read = await s.read();
    expect(read).toEqual({ kind: "quick", response: quickUsage, stored: true, account: corvus });
    expect(classify(read, true).status).toBe("failed");
    s.close();
  });

  it("waits for the snapshot an ok fetch writes after its answer", async () => {
    snapshot(Date.now() - 5 * 60_000);
    // Claude Code writes fetchedAtMs up to about a second after it answers.
    setTimeout(() => snapshot(Date.now()), 120);
    const s = source(2_000);
    expect((await s.read()) as { stored?: boolean }).toMatchObject({ kind: "quick", stored: false });
    s.close();
  });

  it("is an error read, with the account, when the usage request fails", async () => {
    snapshot(Date.now());
    sdk.usage = () => Promise.reject(new Error("control request failed"));
    const s = source();
    expect(await s.read()).toEqual({ kind: "error", message: "control request failed", account: corvus });
    s.close();
  });

  it("is an error read within the quick read's deadline when no answer comes", async () => {
    snapshot(Date.now());
    sdk.usage = () => new Promise(() => {});
    sdk.accountInfo = () => new Promise(() => {});
    const s = new SdkUsageSource({ configPath, log: () => {}, quickTimeoutMs: 80 });
    const started = Date.now();
    const read = await s.read();
    expect(read).toEqual({ kind: "error", message: QUICK_TIMEOUT_MESSAGE, account: null });
    expect(Date.now() - started).toBeLessThan(1_000);
    s.close();
  });

  it("gives readFull() a done read with the account, in the same process", async () => {
    snapshot(Date.now());
    sdk.delayMs = 0;
    sdk.messages = [init, assistant(fixture.text, report), result("success")];
    const s = source();
    expect(await s.readFull()).toEqual({ kind: "done", resultSubtype: "success", report, text: fixture.text, account: corvus });
    s.close();
    sdk.messages = [];
  });
});
