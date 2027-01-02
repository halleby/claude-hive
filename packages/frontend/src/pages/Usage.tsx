import { useRef, useState } from "react";
import {
  resetWords,
  type SubscriptionUsage,
  type UsageAccount,
  type UsageHistory,
  type UsageInfo,
  type UsagePeriod,
  type UsageTips,
  type UsageWindow,
} from "@hive/shared";
import { api } from "../api/client";
import { ago } from "../components/ago";
import { PageColumns, PageFrame, PageHead, PageNote } from "../components/PageFrame";
import { useUsage } from "../components/usage";
import { UsageBar } from "../components/UsageBar";
import { UsageHeatmap } from "../components/UsageHeatmap";
import { UsageHistoryPanel } from "../components/UsageHistoryPanel";
import { useSideColumn } from "../components/sideColumn";
import { useUsageHistory } from "../components/usageHistory";
import {
  clockResets,
  clockTime,
  errorSentence,
  goneText,
  paceFigure,
  paceRest,
  readWhen,
  resetSinceRead,
  resetText,
  retryAt,
  retryText,
  useCountdownNow,
  windowPace,
} from "../components/usageTime";
import { Button } from "../components/ui/Button";
import { Chip } from "../components/ui/Chip";
import { Icon } from "../components/ui/Icon";
import { Panel } from "../components/ui/Panel";
import { PanelHead } from "../components/ui/PanelHead";
import styles from "./Usage.module.css";

const REFRESH_TITLE = "Read the plan usage now. The hive also reads it every 5 minutes.";
const READING_TITLE = "Reading the plan usage…";

function Spinner({ children }: { children: string }) {
  return (
    <p className={styles.gathering}>
      <span className={styles.spinner} aria-hidden="true" />
      {children}
    </p>
  );
}

function Limits({ usage, now, busy }: { usage: UsageInfo; now: number; busy: boolean }) {
  const stale = usage.status === "failed";
  // While this page's refresh runs, the old retry time no longer says anything.
  const retry = busy && stale ? "Trying again…" : retryText(retryAt(usage), now);
  return (
    <>
      {stale ? (
        <p className={styles.error}>
          <span role="alert">{errorSentence(usage.error)}</span>
          {retry ? (
            <>
              {" "}
              <span className={styles.retry}>{retry}</span>
            </>
          ) : null}
        </p>
      ) : null}
      <Panel aria-label="Plan limits">
        {usage.status === "reading" ? (
          <>
            <PanelHead title="Plan limits" />
            <Spinner>Reading usage from Claude Code…</Spinner>
          </>
        ) : usage.status === "no-limits" ? (
          <>
            <PanelHead title="Plan limits" />
            <div className={styles.message}>
              <p>
                <strong>No plan limits could be shown.</strong>
              </p>
              <p>Claude Code may not be on a plan with usage limits, for example when it is signed in with an API key.</p>
            </div>
          </>
        ) : usage.windows.length > 0 ? (
          <>
            <PanelHead title="Plan limits">
              {stale && usage.readAt ? (
                <span className={styles.panelNote}>
                  Last read at {clockTime(usage.readAt)}, {ago(usage.readAt, now)}. These may be out of date.
                </span>
              ) : null}
            </PanelHead>
            <div className={styles.limits} data-stale={stale || undefined}>
              {usage.windows.map((w) => {
                // After a failed read the windows are an earlier read's, maybe another subscription's from days ago: a
                // window whose reset passed since that read shows as reset, never its old figure.
                const reset = stale && resetSinceRead(w.resetsAt, usage.readAt, now);
                const pace = reset ? null : windowPace(w, now);
                const ahead = pace !== null && pace.showLine && pace.fullAt !== null;
                return (
                  <div key={`${w.kind}-${w.label}`} className={styles.limit} data-severity={reset ? undefined : w.severity} data-stale={w.stale || undefined}>
                    <div className={styles.limitTop}>
                      <span className={styles.limitName}>{w.label}</span>
                      {reset ? null : <span className={styles.limitPercent}><span className={styles.limitFigure}>{w.percent}%</span> used</span>}
                    </div>
                    <div className={styles.barWrap}>
                      <UsageBar
                        percent={reset ? 0 : w.percent}
                        severity={reset ? "" : w.severity}
                        stale={stale || w.stale === true}
                        label={w.label}
                      />
                      {pace ? (
                        <svg className={styles.paceOverlay} viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
                          <title>{goneText(w.kind, pace.gone)}</title>
                          <line className={styles.paceMark} x1={pace.gone * 100} x2={pace.gone * 100} y1={0} y2={1} />
                        </svg>
                      ) : null}
                    </div>
                    <div className={styles.limitFoot}>
                      <p className={styles.limitReset}>
                        {reset
                          ? `Reset at ${resetWords(w.resetsAt ?? "", new Date(now))}, after this read`
                          : resetText(w.resetsAt, now)}
                      </p>
                      {pace && pace.showLine ? (
                        <p className={styles.pace} data-tone={ahead ? "ahead" : undefined}>
                          {ahead ? <Icon name="usage.pace-ahead" size="md" /> : null}
                          <span>
                            <span className={styles.paceFigure}>{paceFigure(pace)}</span> {paceRest(pace, now)}
                          </span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
            {usage.windows.some((w) => windowPace(w, now) !== null) ? (
              <div className={styles.paceKeyRow}>
                <p className={styles.paceKey}>
                  <span className={styles.paceKeyMark} aria-hidden="true" />
                  The mark on each bar is how much of the window has gone. Pace is the share used ÷ the share gone: over 1× fills
                  the window before it resets.
                </p>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <PanelHead title="Plan limits" />
            <p className={styles.message}>
              {usage.account
                ? "No usage has been read for this subscription yet."
                : (usage.others ?? []).length > 0
                  ? "No usage has been read for the account Claude Code is signed in with."
                  : "No usage has been read since the hive started."}
            </p>
          </>
        )}
      </Panel>
    </>
  );
}

/** A subscription's windows, read earlier: greyed. A row whose reset passed since its read shows as reset, never a guessed next reset. */
function SavedWindows({ windows, now, readAt }: { windows: UsageWindow[]; now: number; readAt: string }) {
  return (
    <div className={styles.limits} data-stale>
      {windows.map((w) => {
        const reset = resetSinceRead(w.resetsAt, readAt, now);
        return (
          <div key={`${w.kind}-${w.label}`} className={styles.limit} data-severity={reset ? undefined : w.severity}>
            <div className={styles.limitTop}>
              <span className={styles.limitName}>{w.label}</span>
              {reset ? null : <span className={styles.limitPercent}><span className={styles.limitFigure}>{w.percent}%</span> used</span>}
            </div>
            <UsageBar percent={reset ? 0 : w.percent} severity={reset ? "" : w.severity} stale label={w.label} />
            <p className={styles.limitReset}>
              {reset ? `Reset at ${resetWords(w.resetsAt ?? "", new Date(now))}, after this read` : resetText(w.resetsAt, now)}
            </p>
          </div>
        );
      })}
    </div>
  );
}

/** One other subscription. `fixed`: the usage comes from a test file, so there is nothing to forget. */
function Subscription({ sub, now, fixed }: { sub: SubscriptionUsage; now: number; fixed: boolean }) {
  const [busy, setBusy] = useState(false);
  // A ref as well as state: a second click before the re-render must not send a second request.
  const busyRef = useRef(false);

  async function forget() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await api.forgetSubscription(sub.id);
    } catch {
      // The section stays; usage.updated brings the state.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={styles.subscription} aria-label={sub.name}>
      <div className={styles.subscriptionHead}>
        <div className={styles.subscriptionWho}>
          <span className={styles.subscriptionLine}>
            <h3 className={styles.subscriptionName}>{sub.name}</h3>
            {sub.plan ? <Chip>{sub.plan}</Chip> : null}
          </span>
          <span className={styles.panelNote}>
            Read {readWhen(sub.readAt, now)} · {ago(sub.readAt, now)}
          </span>
        </div>
        {fixed ? null : (
          <Button compact disabled={busy} onClick={() => void forget()}>
            Forget
          </Button>
        )}
      </div>
      <SavedWindows windows={sub.windows} now={now} readAt={sub.readAt} />
    </section>
  );
}

function Others({ others, now, fixed }: { others: SubscriptionUsage[] | undefined; now: number; fixed: boolean }) {
  if (!others || others.length === 0) return null;
  return (
    <Panel aria-label="Other subscriptions">
      <PanelHead title="Other subscriptions">
        <span className={styles.panelNote}>Last known usage, read while you were signed in to each.</span>
      </PanelHead>
      <div className={styles.subscriptions}>
        {others.map((sub) => (
          <Subscription key={sub.id} sub={sub} now={now} fixed={fixed} />
        ))}
      </div>
    </Panel>
  );
}

function Period({ period }: { period: UsagePeriod }) {
  return (
    <section className={styles.period} aria-label={period.name}>
      <div className={styles.periodHead}>
        <h3 className={styles.periodName}>{period.name}</h3>
        <span className={styles.periodCount}>
          {period.requests.toLocaleString("en-US")} requests · {period.sessions.toLocaleString("en-US")} sessions
        </span>
      </div>
      <ul className={styles.tips}>
        {period.tips.map((tip, i) => (
          <li key={i} className={styles.tip}>
            <span className={styles.tipShare}>{tip.share}%</span>
            <span className={styles.tipBody}>
              <span className={styles.tipTitle}>{tip.title}</span>
              {tip.detail ? <span className={styles.tipDetail}>{tip.detail}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      {period.tops.length > 0 ? (
        <div className={styles.tops}>
          {period.tops.map((top) => (
            <div key={top.name} className={styles.top}>
              <span className={styles.legend}>Top {top.name}</span>
              <span className={styles.topChips}>
                {top.items.map((item) => (
                  <Chip key={item.name} mono>
                    {item.name} {item.share}%
                  </Chip>
                ))}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function TipsBody({ tips }: { tips: UsageTips }) {
  if (tips.kind === "raw") return <pre className={styles.raw}>{tips.text}</pre>;
  if (tips.periods.length === 0) return <p className={styles.message}>Claude Code listed nothing.</p>;
  return (
    <div className={styles.periods}>
      {tips.periods.map((period) => (
        <Period key={period.name} period={period} />
      ))}
    </div>
  );
}

function Tips({ usage }: { usage: UsageInfo }) {
  const note = usage.tips?.kind === "parsed" ? usage.tips.note : null;
  return (
    <Panel aria-label="What's contributing to your usage?">
      <PanelHead title="What’s contributing to your usage?">
        {note ? <span className={styles.panelNote}>{note}</span> : null}
      </PanelHead>
      {usage.tips === null && usage.status !== "reading" ? (
        <p className={styles.message}>No tips have been read since the hive started.</p>
      ) : usage.tips === null ? (
        <>
          <Spinner>Gathering tips from this machine’s sessions. This takes a few seconds.</Spinner>
          <div className={styles.periods} aria-hidden="true" data-testid="tips-skeleton">
            {[0, 1].map((i) => (
              <div key={i} className={styles.skeleton}>
                <div className={styles.skeletonLine} data-width="short" />
                <div className={styles.skeletonLine} data-width="long" />
                <div className={styles.skeletonLine} data-width="medium" />
                <div className={styles.skeletonLine} data-width="long" />
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className={styles.tipsBody} data-stale={usage.status === "failed" || undefined}>
          <TipsBody tips={usage.tips} />
        </div>
      )}
    </Panel>
  );
}

/** The account Claude Code is signed in with; nothing when the hive read none. */
function Account({ account }: { account: UsageAccount | null | undefined }) {
  if (!account) return null;
  return (
    <div className={styles.account} aria-label="Account">
      <span className={styles.accountLabel}>Claude Code is signed in to</span>
      <span className={styles.accountLine}>
        <span className={styles.accountName}>{account.name}</span>
        {account.plan ? <Chip>{account.plan}</Chip> : null}
      </span>
    </div>
  );
}

/** The busiest hours, from the history. A first read that failed draws no panel: History's own line says so, once. */
function Busiest({ history, failed, nowMs }: { history: UsageHistory | null; failed: boolean; nowMs: number }) {
  const waiting = "Shown once the transcripts are read.";
  if (failed && history === null) return null;
  return (
    <Panel aria-label="Busiest hours">
      <PanelHead title="Busiest hours">
        <span className={styles.panelNote}>Last 30 days, in local time, shaded by estimated cost</span>
      </PanelHead>
      {history?.status === "ready" ? (
        <UsageHeatmap history={history} nowMs={nowMs} />
      ) : history?.status === "missing" ? (
        <p className={styles.message}>There are no transcripts to read.</p>
      ) : (
        <Spinner>{waiting}</Spinner>
      )}
    </Panel>
  );
}

export function Usage() {
  const usage = useUsage();
  const { history, failed, reload } = useUsageHistory();
  const [busy, setBusy] = useState(false);
  // A ref as well as state: a second click before the re-render must not send a second request.
  const busyRef = useRef(false);
  // Every status: a failed read still shows the last windows' reset lines, and counts down to its retry. The other
  // subscriptions' resets count too, so a row flips to reset on the second its reset passes.
  const now = useCountdownNow(clockResets(usage), retryAt(usage));
  // Greyed while this page's own request runs, and while the hive's first read runs.
  const greyed = busy || usage.status === "reading";
  // In a window with the room, the tips stand beside the limits and the history, not under them.
  const side = useSideColumn();

  async function refresh() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await api.refreshUsage();
    } catch {
      // usage.updated brings the state.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <PageFrame width="reading">
      <PageHead
        title="Usage"
        actions={
          usage.fixedFrom ? null : (
            <Button disabled={greyed} title={greyed ? READING_TITLE : REFRESH_TITLE} onClick={() => void refresh()}>
              {busy ? "Reading…" : "Refresh"}
            </Button>
          )
        }
      >
        <div className={styles.headLine}>
          <PageNote>
            {usage.fixedFrom
              ? `Fixed usage from ${usage.fixedFrom}: a test file, not /usage.`
              : `Read from Claude Code’s /usage and this PC’s transcripts${usage.readAt ? `, updated ${ago(usage.readAt, now)}` : ""}.`}
          </PageNote>
          <Account account={usage.account} />
        </div>
      </PageHead>
      <PageColumns sideLabel="What's contributing to your usage" side={side ? <Tips usage={usage} /> : null}>
      <Limits usage={usage} now={now} busy={busy} />
      <Others others={usage.others} now={now} fixed={!!usage.fixedFrom} />
      <UsageHistoryPanel history={history} failed={failed} nowMs={now} onRetry={reload} />
      <Busiest history={history} failed={failed} nowMs={now} />
      {side ? null : <Tips usage={usage} />}
      </PageColumns>
    </PageFrame>
  );
}
