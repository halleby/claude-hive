import type { UsageAccount, UsageHistory, UsageInfo, UsagePeriod, UsageTips } from "@hive/shared";
import { Header } from "../components/Header";
import { ago } from "../components/ago";
import { useUsage } from "../components/usage";
import { UsageBar } from "../components/UsageBar";
import { UsageHeatmap } from "../components/UsageHeatmap";
import { UsageHistoryPanel } from "../components/UsageHistoryPanel";
import { useUsageHistory } from "../components/usageHistory";
import {
  clockTime,
  errorSentence,
  goneText,
  paceFigure,
  paceRest,
  resetText,
  retryAt,
  retryText,
  useCountdownNow,
  windowPace,
} from "../components/usageTime";
import { Chip } from "../components/ui/Chip";
import { Icon } from "../components/ui/Icon";
import { Panel } from "../components/ui/Panel";
import styles from "./Usage.module.css";

function Spinner({ children }: { children: string }) {
  return (
    <p className={styles.gathering}>
      <span className={styles.spinner} aria-hidden="true" />
      {children}
    </p>
  );
}

function Limits({ usage, now }: { usage: UsageInfo; now: number }) {
  const stale = usage.status === "failed";
  const retry = retryText(retryAt(usage), now);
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
            <h2 className={styles.panelTitle}>Plan limits</h2>
            <Spinner>Reading usage from Claude Code…</Spinner>
          </>
        ) : usage.status === "no-limits" ? (
          <>
            <h2 className={styles.panelTitle}>Plan limits</h2>
            <div className={styles.message}>
              <p>
                <strong>No plan limits could be shown.</strong>
              </p>
              <p>Claude Code may not be on a plan with usage limits, for example when it is signed in with an API key.</p>
            </div>
          </>
        ) : usage.windows.length > 0 ? (
          <>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>Plan limits</h2>
              {stale && usage.readAt ? (
                <span className={styles.panelNote}>
                  Last read at {clockTime(usage.readAt)}, {ago(usage.readAt, now)}. These may be out of date.
                </span>
              ) : null}
            </div>
            <div className={styles.limits} data-stale={stale || undefined}>
              {usage.windows.map((w) => {
                const pace = windowPace(w, now);
                const ahead = pace !== null && pace.showLine && pace.fullAt !== null;
                return (
                  <div key={`${w.kind}-${w.label}`} className={styles.limit} data-severity={w.severity}>
                    <div className={styles.limitTop}>
                      <span className={styles.limitName}>{w.label}</span>
                      <span className={styles.limitPercent}>{w.percent}% used</span>
                    </div>
                    <div className={styles.barWrap}>
                      <UsageBar percent={w.percent} severity={w.severity} stale={stale} label={w.label} />
                      {pace ? (
                        <svg className={styles.paceOverlay} viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
                          <title>{goneText(w.kind, pace.gone)}</title>
                          <line className={styles.paceMark} x1={pace.gone * 100} x2={pace.gone * 100} y1={0} y2={1} />
                        </svg>
                      ) : null}
                    </div>
                    <div className={styles.limitFoot}>
                      <p className={styles.limitReset}>{resetText(w.resetsAt, now)}</p>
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
              <p className={styles.paceKey}>
                <span className={styles.paceKeyMark} aria-hidden="true" />
                The mark on each bar is how much of the window has gone. Pace is the share used ÷ the share gone: over 1× fills
                the window before it resets.
              </p>
            ) : null}
          </>
        ) : (
          <>
            <h2 className={styles.panelTitle}>Plan limits</h2>
            <p className={styles.message}>No usage has been read since the hive started.</p>
          </>
        )}
      </Panel>
    </>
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
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>What’s contributing to your usage?</h2>
        {note ? <span className={styles.panelNote}>{note}</span> : null}
      </div>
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
      <span className={styles.accountLabel}>Claude Code is signed in as</span>
      <span className={styles.accountLine}>
        <span className={styles.accountName}>{account.name}</span>
        {account.plan ? <Chip>{account.plan}</Chip> : null}
      </span>
    </div>
  );
}

function Busiest({ history, failed, nowMs }: { history: UsageHistory | null; failed: boolean; nowMs: number }) {
  const waiting = history === null && failed ? "Shown once the history is read." : "Shown once the transcripts are read.";
  return (
    <Panel aria-label="Busiest hours">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Busiest hours</h2>
        <span className={styles.panelNote}>Last 30 days, in local time, shaded by estimated cost</span>
      </div>
      {history?.status === "ready" ? (
        <UsageHeatmap history={history} nowMs={nowMs} />
      ) : history?.status === "missing" ? (
        <p className={styles.message}>There are no transcripts to read.</p>
      ) : failed && history === null ? (
        <p className={styles.message}>{waiting}</p>
      ) : (
        <Spinner>{waiting}</Spinner>
      )}
    </Panel>
  );
}

export function Usage() {
  const usage = useUsage();
  const { history, failed } = useUsageHistory();
  // Every status: a failed read still shows the last windows' reset lines, and counts down to its retry.
  const now = useCountdownNow(usage.windows.map((w) => w.resetsAt), retryAt(usage));
  return (
    <>
      <Header />
      <main className={styles.main}>
        <div className={styles.pageHead}>
          <div>
            <h1 className={styles.title}>Usage</h1>
            <p className={styles.subtitle}>
              Read from Claude Code’s /usage and this PC’s transcripts{usage.readAt ? `, updated ${ago(usage.readAt, now)}` : ""}.
            </p>
          </div>
          <Account account={usage.account} />
        </div>
        <Limits usage={usage} now={now} />
        <UsageHistoryPanel history={history} failed={failed} nowMs={now} />
        <Busiest history={history} failed={failed} nowMs={now} />
        <Tips usage={usage} />
      </main>
    </>
  );
}
