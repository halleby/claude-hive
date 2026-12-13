// The usage reads (docs/specs/2026-12-12-usage-reads-that-hang.md, The two reads), through the one Claude Code process
// the hive keeps for usage (`usageProcess.ts`). `read()` is the quick read: the SDK's usage request, without the
// transcript scan. `readFull()` is `/usage`, for the server's colours and the tips. Both run in that process, and both
// ask its accountInfo() who is signed in, so the read can be filed under its subscription
// (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription).
//
// The usage request answers from Claude Code's stored snapshot when it can't fetch, and marks nothing. So the quick read
// also reads the snapshot's age: an answer while the snapshot is over 2 minutes old is a stored one.
import type { AccountInfo, Query, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { readSignInKey, readUsageSnapshotAt } from "./account";
import type { RawAccount, ReadAccount, UsageRead } from "./classify";
import { FULL_TIMEOUT_MS, QUICK_TIMEOUT_MS, UsageProcess, UsageReadCollector, type SpawnFn } from "./usageProcess";

/** Where reads come from. Tests replace it with a fake, as they replace the session runner. */
export interface UsageSource {
  /** The quick read. */
  read(): Promise<UsageRead>;
  /** The full `/usage` read, for the colours and the tips. A source without it has no full reads. */
  readFull?(): Promise<UsageRead>;
  /** End what the source keeps running. */
  close?(): void;
}

/** An answer while Claude Code's snapshot is older than this came from the snapshot: it couldn't fetch. */
export const STORED_AFTER_MS = 2 * 60_000;
/**
 * Claude Code writes the snapshot after it answers, measured 44 ms to 1.2 s later. A snapshot that looks old is read
 * again for this long, within the read's deadline, before the answer counts as stored.
 */
export const SNAPSHOT_SETTLE_MS = 3_000;
const SNAPSHOT_POLL_MS = 100;

/**
 * Keep what a `/usage` query says: the usage_report on its (synthetic) assistant message, that message's text, and the
 * result's subtype. `onResult` runs when the result arrives, so the caller can end the input and let the process exit.
 */
export async function collectUsageRead(messages: AsyncIterable<SDKMessage>, onResult?: () => void): Promise<UsageRead> {
  const collector = new UsageReadCollector();
  for await (const m of messages) if (collector.take(m)) onResult?.();
  return collector.read();
}

/**
 * The subscription accountInfo() names: its organization, trimmed, is the key, and an empty or absent one means there
 * is none (after `/logout`, an API key, a third-party provider). The type and email ride along, trimmed, empty as null.
 */
export function toAccount(info: AccountInfo): RawAccount | "none" {
  const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
  const organization = text(info?.organization);
  if (!organization) return "none";
  return { organization, subscriptionType: text(info.subscriptionType), email: text(info.email) };
}

/** Ask the query who is signed in, with the rejection handled at the call: a failure is null, never an unhandled rejection. */
function askAccount(q: Query): Promise<ReadAccount> {
  try {
    return q.accountInfo().then(toAccount, () => null);
  } catch {
    return Promise.resolve(null);
  }
}

export interface SdkUsageSourceOptions {
  /** Claude Code's `.claude.json`: the sign-in and the usage snapshot. */
  configPath: string;
  /** The process's start and restart lines. */
  log: (message: string) => void;
  /** Shorter deadlines, a shorter wait for the snapshot and a fake spawn, in tests. */
  quickTimeoutMs?: number;
  fullTimeoutMs?: number;
  settleMs?: number;
  spawn?: SpawnFn;
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export class SdkUsageSource implements UsageSource {
  private readonly process: UsageProcess;
  private readonly quickTimeoutMs: number;
  private readonly fullTimeoutMs: number;
  private readonly settleMs: number;

  constructor(private readonly options: SdkUsageSourceOptions) {
    this.quickTimeoutMs = options.quickTimeoutMs ?? QUICK_TIMEOUT_MS;
    this.fullTimeoutMs = options.fullTimeoutMs ?? FULL_TIMEOUT_MS;
    this.settleMs = options.settleMs ?? SNAPSHOT_SETTLE_MS;
    this.process = new UsageProcess({
      log: options.log,
      signInKey: () => readSignInKey(options.configPath),
      ...(options.spawn ? { spawn: options.spawn } : {}),
      quickTimeoutMs: this.quickTimeoutMs,
      fullTimeoutMs: this.fullTimeoutMs,
    });
  }

  /** The usage request, then the snapshot's age, all within the quick read's deadline. */
  read(): Promise<UsageRead> {
    const until = Date.now() + this.quickTimeoutMs;
    return this.withAccount(until, async (onQuery) => {
      const response = await this.process.quick(onQuery);
      const stored = await this.isStored(Math.min(Date.now() + this.settleMs, until));
      return { kind: "quick", response, stored };
    });
  }

  /** `/usage`, within the full read's deadline. */
  readFull(): Promise<UsageRead> {
    return this.withAccount(Date.now() + this.fullTimeoutMs, (onQuery) => this.process.full(onQuery));
  }

  close(): void {
    this.process.close();
  }

  /**
   * Run a read and ask its query who is signed in meanwhile. The read's own deadline also ends the wait for
   * accountInfo(): one that never settles counts as null, and the read still returns. An error read still names who is
   * signed in, when the call answered: accountInfo() reads Claude Code's own sign-in.
   */
  private async withAccount(until: number, run: (onQuery: (q: Query) => void) => Promise<UsageRead>): Promise<UsageRead> {
    let account: Promise<ReadAccount> = Promise.resolve(null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), Math.max(0, until - Date.now()))));
    // The read's verdict is settled before the account is awaited, so a deadline that passes meanwhile never turns a
    // finished read into a failed one.
    let read: UsageRead;
    try {
      read = await run((q) => (account = askAccount(q)));
    } catch (err) {
      read = { kind: "error", message: messageOf(err) };
    }
    try {
      return { ...read, account: await Promise.race([account, deadline]) };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Whether the answer came from the stored snapshot: the snapshot is over 2 minutes old, and stays so until `until`.
   * A file that can't be read or parsed is a write in progress, and counts as fresh.
   */
  private async isStored(until: number): Promise<boolean> {
    for (;;) {
      const at = await readUsageSnapshotAt(this.options.configPath);
      if (at === null || Date.now() - at <= STORED_AFTER_MS) return false;
      const left = until - Date.now();
      if (left <= 0) return true;
      await new Promise((resolve) => setTimeout(resolve, Math.min(SNAPSHOT_POLL_MS, left)));
    }
  }
}
