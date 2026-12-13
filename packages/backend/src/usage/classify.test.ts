import type { SDKControlGetUsageResponse, SDKUsageReport } from "@anthropic-ai/claude-agent-sdk";
import type { UsageWindow } from "@hive/shared";
import { describe, expect, it } from "vitest";
import {
  classify,
  classifyQuick,
  COULDNT_FETCH,
  FULL_LEND_MS,
  lendFromFull,
  NO_PLAN_USAGE,
  windowLabel,
  type UsageRead,
} from "./classify";
import quickUsage from "./fixtures/quickUsage.json";
import fixture from "./fixtures/usage.json";

const report = fixture.usage_report as SDKUsageReport;
const done = (r: SDKUsageReport | null, text = fixture.text, resultSubtype: string | null = "success"): UsageRead => ({
  kind: "done",
  resultSubtype,
  report: r,
  text,
});
const withLimits = (limits: unknown): SDKUsageReport =>
  ({ ...report, rate_limits: { ...report.rate_limits!, limits } }) as SDKUsageReport;

describe("classify (docs/specs/2026-11-29-usage-status.md, the status table)", () => {
  it("is ok with every row of a real read, in the server's order, kind and severity verbatim", () => {
    const v = classify(done(report), false);
    expect(v.status).toBe("ok");
    expect(v.error).toBeNull();
    expect(v.windows).toEqual([
      { kind: "session", label: "Current session", percent: 41, resetsAt: "2026-11-29T09:59:59.731Z", severity: "normal" },
      { kind: "weekly_all", label: "Current week (all models)", percent: 5, resetsAt: "2026-12-06T01:59:59.731Z", severity: "normal" },
      { kind: "weekly_scoped", label: "Current week (Fable)", percent: 2, resetsAt: "2026-12-06T01:59:59.731Z", severity: "normal", model: "Fable" },
    ]);
    expect(v.tips?.kind).toBe("parsed");
    expect(v.tips?.kind === "parsed" && v.tips.periods.length).toBe(2);
    // Same after an earlier ok.
    expect(classify(done(report), true).status).toBe("ok");
  });

  it("keeps a reset time it can't read as it was sent", () => {
    const v = classify(
      done(withLimits([{ kind: "session", group: "session", percent: 1, resets_at: "soon", scope: null, severity: "normal", is_active: true }])),
      false,
    );
    expect(v.windows[0]!.resetsAt).toBe("soon");
  });

  it("passes an unknown severity and kind through, and never grades a percentage", () => {
    const v = classify(
      done(
        withLimits([
          { kind: "weekly_opus", group: "weekly", percent: 97, resets_at: null, scope: null, severity: "normal", is_active: false },
          { kind: "session", group: "session", percent: 3, resets_at: null, scope: null, severity: "brand-new", is_active: true },
        ]),
      ),
      false,
    );
    expect(v.windows).toEqual([
      { kind: "weekly_opus", label: "Weekly opus", percent: 97, resetsAt: null, severity: "normal" },
      { kind: "session", label: "Current session", percent: 3, resetsAt: null, severity: "brand-new" },
    ]);
  });

  it("is failed with the error for an error read, a timeout, or a result that isn't success", () => {
    expect(classify({ kind: "error", message: "spawn failed" }, false)).toEqual({
      status: "failed",
      windows: [],
      tips: null,
      error: "spawn failed",
    });
    expect(classify({ kind: "error", message: "Claude Code didn't answer within 30 s" }, true).error).toBe(
      "Claude Code didn't answer within 30 s",
    );
    const v = classify(done(report, fixture.text, "error_during_execution"), false);
    expect(v.status).toBe("failed");
    expect(v.error).toContain("error_during_execution");
    expect(v.windows).toEqual([]);
    expect(classify(done(null, "", null), false).status).toBe("failed");
  });

  it("is failed when limits is null while rate_limits is there, before or after an ok", () => {
    for (const hadOk of [false, true]) {
      const v = classify(done(withLimits(null)), hadOk);
      expect(v.status).toBe("failed");
      expect(v.error).toBeTruthy();
    }
  });

  it("is no-limits for no usage_report, rate_limits null or empty limits, before any ok read", () => {
    const cases = [done(null, "You are using an API key"), done({ ...report, rate_limits: null }), done(withLimits([]))];
    for (const read of cases) {
      const v = classify(read, false);
      expect(v.status).toBe("no-limits");
      expect(v.windows).toEqual([]);
      expect(v.error).toBeNull();
      expect(v.tips).not.toBeNull();
    }
    expect(classify(done(null, "no tips here"), false).tips).toEqual({ kind: "parsed", note: null, periods: [] });
  });

  it("is failed, never no-limits, for the same reads after an ok one", () => {
    const cases = [done(null, ""), done({ ...report, rate_limits: null }), done(withLimits([]))];
    for (const read of cases) {
      expect(classify(read, true)).toEqual({ status: "failed", windows: [], tips: null, error: NO_PLAN_USAGE });
    }
  });
});

describe("windowLabel", () => {
  it("names the session, the all-models week, and a scoped week by model or surface", () => {
    expect(windowLabel({ kind: "session", scope: null })).toBe("Current session");
    expect(windowLabel({ kind: "weekly_all", scope: null })).toBe("Current week (all models)");
    expect(windowLabel({ kind: "weekly_scoped", scope: { model: { display_name: "Fable" }, surface: null } })).toBe(
      "Current week (Fable)",
    );
    expect(windowLabel({ kind: "weekly_scoped", scope: { model: null, surface: { display_name: "Claude Code" } } })).toBe(
      "Current week (Claude Code)",
    );
  });

  it("falls back to the kind in words for a scoped row with nothing to name, and for an unknown kind", () => {
    expect(windowLabel({ kind: "weekly_scoped", scope: null })).toBe("Weekly scoped");
    expect(windowLabel({ kind: "weekly_scoped", scope: { model: null, surface: null } })).toBe("Weekly scoped");
    expect(windowLabel({ kind: "weekly_scoped", scope: {} })).toBe("Weekly scoped");
    expect(windowLabel({ kind: "weekly_opus", scope: null })).toBe("Weekly opus");
    expect(windowLabel({ kind: "monthly", scope: undefined })).toBe("Monthly");
  });
});

// The usage request's answer, as a real one came back on 2026-12-12 (no five-hour window that day).
const quickFixture = quickUsage as unknown as SDKControlGetUsageResponse;
const quickRead = (response: SDKControlGetUsageResponse, stored = false): UsageRead => ({ kind: "quick", response, stored });
const withBuckets = (buckets: Record<string, unknown>): SDKControlGetUsageResponse =>
  ({ ...quickFixture, rate_limits: { ...quickFixture.rate_limits!, ...buckets } }) as SDKControlGetUsageResponse;
const session = { utilization: 41.6, resets_at: "2026-12-13T14:59:59.731000+00:00" };

describe("classifyQuick (docs/specs/2026-12-12-usage-reads-that-hang.md, What the page gets)", () => {
  it("maps a real answer's week and model week, with today's labels and no severity", () => {
    const v = classifyQuick(quickFixture, false);
    expect(v).toEqual({
      status: "ok",
      windows: [
        { kind: "weekly_all", label: "Current week (all models)", percent: 10, resetsAt: "2026-12-20T04:59:59.519Z", severity: "" },
        { kind: "weekly_scoped", label: "Current week (Fable)", percent: 6, resetsAt: "2026-12-20T04:59:59.519Z", severity: "", model: "Fable" },
      ],
      tips: null,
      error: null,
    });
  });

  it("maps five_hour to the session, first, and rounds each utilization to a whole percent", () => {
    const v = classifyQuick(
      withBuckets({ five_hour: session, seven_day: { utilization: 9.4, resets_at: null }, model_scoped: [{ display_name: "Fable", utilization: 5.5, resets_at: null }] }),
      true,
    );
    expect(v.windows.map((w) => [w.kind, w.label, w.percent])).toEqual([
      ["session", "Current session", 42],
      ["weekly_all", "Current week (all models)", 9],
      ["weekly_scoped", "Current week (Fable)", 6],
    ]);
    expect(v.windows[0]!.resetsAt).toBe("2026-12-13T14:59:59.731Z");
  });

  it("leaves out the other buckets and a bucket with no utilization", () => {
    const v = classifyQuick(
      withBuckets({
        five_hour: { utilization: null, resets_at: null },
        seven_day_opus: { utilization: 80, resets_at: null },
        seven_day_sonnet: { utilization: 12, resets_at: null },
        model_scoped: [{ display_name: "Fable", utilization: null, resets_at: null }],
      }),
      false,
    );
    expect(v.windows.map((w) => w.kind)).toEqual(["weekly_all"]);
  });

  it("is no-limits when plan limits don't apply, before or after an ok read", () => {
    for (const hadOk of [false, true]) {
      expect(classifyQuick({ ...quickFixture, rate_limits_available: false, rate_limits: null }, hadOk)).toEqual({
        status: "no-limits",
        windows: [],
        tips: null,
        error: null,
      });
    }
  });

  it("is failed when rate_limits is null while plan limits apply", () => {
    for (const hadOk of [false, true]) {
      expect(classifyQuick({ ...quickFixture, rate_limits: null }, hadOk)).toEqual({ status: "failed", windows: [], tips: null, error: COULDNT_FETCH });
    }
  });

  it("is failed for no windows after an ok read, and no-limits before one", () => {
    const empty = withBuckets({ seven_day: null, model_scoped: [] });
    expect(classifyQuick(empty, true)).toEqual({ status: "failed", windows: [], tips: null, error: NO_PLAN_USAGE });
    expect(classifyQuick(empty, false).status).toBe("no-limits");
  });
});

describe("classify() of a quick read (docs/specs/2026-12-12-usage-reads-that-hang.md, a stored answer)", () => {
  it("judges a fresh answer as classifyQuick does", () => {
    expect(classify(quickRead(quickFixture), false)).toEqual(classifyQuick(quickFixture, false));
  });

  it("is failed for an answer from the stored snapshot, with Claude Code's words", () => {
    for (const hadOk of [false, true]) {
      expect(classify(quickRead(quickFixture, true), hadOk)).toEqual({ status: "failed", windows: [], tips: null, error: COULDNT_FETCH });
    }
  });

  it("never fails a stored answer that brought no plan limits", () => {
    expect(classify(quickRead({ ...quickFixture, rate_limits_available: false, rate_limits: null }, true), true).status).toBe("no-limits");
  });
});

describe("lendFromFull (docs/specs/2026-12-12-usage-reads-that-hang.md, What the page gets)", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  const w = (kind: string, percent: number, resetsAt: string | null, extra: Partial<UsageWindow> = {}): UsageWindow => ({
    kind,
    label: windowLabel({ kind, scope: extra.model ? { model: { display_name: extra.model } } : null }),
    percent,
    resetsAt,
    severity: "",
    ...extra,
  });
  const S = "2026-12-13T14:59:59.731Z";
  const W = "2026-12-20T04:59:59.519Z";
  const fullWindows: UsageWindow[] = [
    w("session", 80, S, { label: "Current session", severity: "warning" }),
    w("weekly_all", 9, W, { severity: "normal" }),
    w("weekly_scoped", 5, W, { model: "Fable", severity: "normal" }),
    w("weekly_scoped", 3, W, { model: "Opus", severity: "normal" }),
  ];
  const full = (agoMs: number, subscriptionId: string | null = "sub-a") => ({ windows: fullWindows, at: now - agoMs, subscriptionId });
  const quick = [w("weekly_scoped", 6, W, { model: "Fable" }), w("session", 82, S), w("weekly_all", 10, W)];

  it("gives each quick window the full read's label, severity and place, with its own figures", () => {
    const got = lendFromFull(quick, full(10 * 60_000), "sub-a", now);
    expect(got.map((x) => [x.kind, x.model ?? null, x.percent, x.severity, x.stale ?? false])).toEqual([
      ["session", null, 82, "warning", false],
      ["weekly_all", null, 10, "normal", false],
      ["weekly_scoped", "Fable", 6, "normal", false],
      // A row only the full read has follows, with its own figures, and isn't stale yet.
      ["weekly_scoped", "Opus", 3, "normal", false],
    ]);
  });

  it("lends at 30 minutes, and not after: the full read's own rows turn stale", () => {
    expect(lendFromFull(quick, full(FULL_LEND_MS), "sub-a", now)[0]!.severity).toBe("warning");
    const got = lendFromFull(quick, full(FULL_LEND_MS + 1), "sub-a", now);
    expect(got.map((x) => [x.kind, x.model ?? null, x.severity, x.stale ?? false])).toEqual([
      // No quick window matches: they keep their own order and have no colour.
      ["weekly_scoped", "Fable", "", false],
      ["session", null, "", false],
      ["weekly_all", null, "", false],
      ["weekly_scoped", "Opus", "normal", true],
    ]);
  });

  it("takes nothing for a window that reset since the full read: it loses its old colour at once", () => {
    const reset = [w("session", 2, "2026-12-13T19:59:59.000Z"), w("weekly_all", 10, W)];
    const got = lendFromFull(reset, full(60_000), "sub-a", now);
    expect(got.map((x) => [x.kind, x.model ?? null, x.percent, x.severity])).toEqual([
      ["weekly_all", null, 10, "normal"],
      ["session", null, 2, ""],
      ["weekly_scoped", "Fable", 5, "normal"],
      ["weekly_scoped", "Opus", 3, "normal"],
    ]);
  });

  it("matches a reset time sent with another precision as the same", () => {
    const got = lendFromFull([w("weekly_all", 10, "2026-12-20T04:59:59.519+00:00")], full(0), "sub-a", now);
    expect(got[0]!.severity).toBe("normal");
  });

  it("lends nothing and adds nothing from another subscription's full read, or with none", () => {
    expect(lendFromFull(quick, full(60_000, "sub-b"), "sub-a", now)).toEqual(quick);
    expect(lendFromFull(quick, full(60_000, "sub-a"), null, now)).toEqual(quick);
    expect(lendFromFull(quick, null, "sub-a", now)).toEqual(quick);
  });
});
