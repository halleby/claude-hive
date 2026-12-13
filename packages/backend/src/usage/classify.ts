// What a `/usage` read means (docs/specs/2026-11-29-usage-status.md, Reading `/usage`): the status, the windows as the
// server sent them, and the tips. Windows are classified on `kind`, never on a label, and the server's severity is
// passed through: the hive never grades a percentage itself.
//
// The quick read (docs/specs/2026-12-12-usage-reads-that-hang.md, What the page gets) is the SDK's usage request, which
// has no severity: its windows take label, severity and order from the last full `/usage` read, for 30 minutes at most,
// and only while the reset time is the same.
import type { SDKControlGetUsageResponse, SDKUsageReport } from "@anthropic-ai/claude-agent-sdk";
import type { UsageStatus, UsageTips, UsageWindow } from "@hive/shared";
import { parseTips } from "./tips";

/**
 * What the SDK's accountInfo() said, trimmed, empty as null. Backend only: it holds the email, so it stays in memory
 * and is never stored, logged or sent (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription).
 */
export interface RawAccount {
  organization: string;
  email: string | null;
  subscriptionType: string | null;
}

/**
 * Who accountInfo() said is signed in, on the same query: a `RawAccount` when it answered with an organization, `"none"`
 * when it answered without one (after `/logout`, an API key, a third-party provider), and null, or missing, when it
 * rejected or didn't answer in time.
 */
export type ReadAccount = RawAccount | "none" | null;

/** What a read brought back, before it's judged. classify() ignores `account`; the service files the read under it. */
export type UsageRead =
  /** The read itself failed: an error, or no answer in time. */
  | { kind: "error"; message: string; account?: ReadAccount }
  /** A full `/usage` read ended: its result's subtype (null without a result), the usage_report, and the message's text. */
  | { kind: "done"; resultSubtype: string | null; report: SDKUsageReport | null; text: string; account?: ReadAccount }
  /**
   * A quick read: the usage request's answer, and whether it came from Claude Code's stored snapshot, which it answers
   * from when it can't fetch.
   */
  | { kind: "quick"; response: SDKControlGetUsageResponse; stored: boolean; account?: ReadAccount };

export interface UsageVerdict {
  status: Exclude<UsageStatus, "reading">;
  /** The read's windows when `ok`; empty otherwise. */
  windows: UsageWindow[];
  /** The read's tips, for any status but `failed`. */
  tips: UsageTips | null;
  /** What went wrong, when `failed`. */
  error: string | null;
}

type LimitRow = NonNullable<NonNullable<SDKUsageReport["rate_limits"]>["limits"]>[number];

export const NO_PLAN_USAGE = "Claude Code returned no plan usage";
export const COULDNT_FETCH = "Claude Code couldn't fetch the plan usage";

/** How long a full read lends its label, severity and order to the quick read's windows, and keeps its own rows current. */
export const FULL_LEND_MS = 30 * 60_000;

/** The server's timestamp (microseconds, "+00:00") as a plain ISO time every browser parses; kept as sent if unreadable. */
function isoTime(at: string | null): string | null {
  if (!at) return null;
  const t = Date.parse(at);
  return Number.isNaN(t) ? at : new Date(t).toISOString();
}

/** The one place a window's label is made. */
export function windowLabel(row: Pick<LimitRow, "kind" | "scope">): string {
  if (row.kind === "session") return "Current session";
  if (row.kind === "weekly_all") return "Current week (all models)";
  if (row.kind === "weekly_scoped") {
    const name = row.scope?.model?.display_name || row.scope?.surface?.display_name;
    if (name) return `Current week (${name})`;
  }
  // An unknown kind, or a scoped row with nothing to name: the kind in words.
  const words = row.kind.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const failed = (error: string): UsageVerdict => ({ status: "failed", windows: [], tips: null, error });

/** Judge a read. `hadOk` is whether any read since the hive started was `ok`: after one, a read without rows failed. */
export function classify(read: UsageRead, hadOk: boolean): UsageVerdict {
  if (read.kind === "error") return failed(read.message);
  if (read.kind === "quick") {
    // An answer from the stored snapshot shows old numbers as current. It counts only when it brought plan limits: a
    // snapshot left from another sign-in never fails a read that has none.
    const { response } = read;
    if (read.stored && response.rate_limits_available && response.rate_limits) return failed(COULDNT_FETCH);
    return classifyQuick(response, hadOk);
  }
  if (read.resultSubtype !== "success") {
    return failed(
      read.resultSubtype ? `Claude Code's /usage ended with ${read.resultSubtype}` : "Claude Code's /usage ended without a result",
    );
  }
  const rateLimits = read.report?.rate_limits ?? null;
  // The SDK: limits is null while Claude Code's own usage fetch fails.
  if (rateLimits && rateLimits.limits === null) return failed(COULDNT_FETCH);
  const limits = rateLimits?.limits ?? [];
  if (limits.length === 0) {
    // A plan doesn't vanish mid-run: after an ok read, this is a fetch that failed.
    if (hadOk) return failed(NO_PLAN_USAGE);
    return { status: "no-limits", windows: [], tips: parseTips(read.text), error: null };
  }
  return {
    status: "ok",
    windows: limits.map((row) => ({
      kind: row.kind,
      label: windowLabel(row),
      percent: row.percent,
      resetsAt: isoTime(row.resets_at),
      severity: row.severity,
      // The header picks Fable's week on this, never on the label.
      ...(row.scope?.model?.display_name ? { model: row.scope.model.display_name } : {}),
    })),
    tips: parseTips(read.text),
    error: null,
  };
}

type Bucket = { utilization: number | null; resets_at: string | null } | null | undefined;

/**
 * Judge the usage request's answer: `five_hour` is the session, `seven_day` the all-models week, and each `model_scoped`
 * entry a model's week. Other buckets, and a bucket with no utilization, are left out. Each window has today's label and
 * no severity: the service lends one from the last full read. No tips: those come from the full read too.
 */
export function classifyQuick(response: SDKControlGetUsageResponse, hadOk: boolean): UsageVerdict {
  if (!response.rate_limits_available) return { status: "no-limits", windows: [], tips: null, error: null };
  const limits = response.rate_limits;
  if (!limits) return failed(COULDNT_FETCH);
  const windows: UsageWindow[] = [];
  const add = (kind: string, bucket: Bucket, model?: string) => {
    if (!bucket || typeof bucket.utilization !== "number") return;
    windows.push({
      kind,
      label: windowLabel({ kind, scope: model ? { model: { display_name: model } } : null }),
      percent: Math.round(bucket.utilization),
      resetsAt: isoTime(bucket.resets_at),
      severity: "",
      ...(model ? { model } : {}),
    });
  };
  add("session", limits.five_hour);
  add("weekly_all", limits.seven_day);
  for (const scoped of limits.model_scoped ?? []) add("weekly_scoped", scoped, scoped.display_name?.trim() || undefined);
  if (windows.length === 0) {
    // A plan doesn't vanish mid-run: after an ok read, this is a fetch that failed.
    if (hadOk) return failed(NO_PLAN_USAGE);
    return { status: "no-limits", windows: [], tips: null, error: null };
  }
  return { status: "ok", windows, tips: null, error: null };
}

/** The newest `ok` full read the service keeps: its windows, when it ended, and the subscription it named. */
export interface KeptFullRead {
  windows: UsageWindow[];
  at: number;
  subscriptionId: string | null;
}

const sameWindow = (a: UsageWindow, b: UsageWindow) => a.kind === b.kind && (a.model ?? null) === (b.model ?? null);

function sameReset(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  return Number.isNaN(ta) || Number.isNaN(tb) ? a === b : ta === tb;
}

/**
 * Build the windows the page gets from an `ok` quick read (docs/specs/2026-12-12-usage-reads-that-hang.md, What the page
 * gets):
 * 1. the quick read's own windows;
 * 2. each takes `label`, `severity` and its place in the order from the full read's row of the same kind and model,
 *    while that full read is at most 30 minutes old and the row's reset time is its own;
 * 3. a row only the full read has follows with its own figures, `stale` once the full read is over 30 minutes old.
 * The full read's matched rows come first, in its order, then the other quick windows in their own order, then the
 * full read's own rows. A full read of another subscription lends nothing and adds nothing.
 */
export function lendFromFull(
  quick: UsageWindow[],
  full: KeptFullRead | null,
  subscriptionId: string | null,
  now: number,
): UsageWindow[] {
  if (!full || full.subscriptionId !== subscriptionId) return quick;
  const fresh = now - full.at <= FULL_LEND_MS;
  const matched: { index: number; window: UsageWindow }[] = [];
  const unmatched: UsageWindow[] = [];
  for (const w of quick) {
    const index = full.windows.findIndex((row) => sameWindow(row, w));
    const row = index >= 0 ? full.windows[index]! : null;
    if (fresh && row && sameReset(row.resetsAt, w.resetsAt)) {
      matched.push({ index, window: { ...w, label: row.label, severity: row.severity } });
    } else unmatched.push(w);
  }
  matched.sort((a, b) => a.index - b.index);
  const fullOnly = full.windows
    .filter((row) => !quick.some((w) => sameWindow(row, w)))
    .map((row) => (fresh ? row : { ...row, stale: true }));
  return [...matched.map((m) => m.window), ...unmatched, ...fullOnly];
}
