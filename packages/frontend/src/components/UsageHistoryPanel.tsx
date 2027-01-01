import { useMemo, useState } from "react";
import { PRICES_UPDATED, tokenCount, type UsageHistory as History } from "@hive/shared";
import { UsageChart } from "./UsageChart";
import { useReducedMotion } from "./animation";
import { Button } from "./ui/Button";
import { Panel } from "./ui/Panel";
import { PanelHead } from "./ui/PanelHead";
import { Segmented } from "./ui/Segmented";
import { exactTokens, unpricedLine } from "./tokenWords";
import {
  PERIODS,
  PERIOD_WORDS,
  figuresOf,
  money,
  moreProjects,
  periodRows,
  periodTotals,
  shortDay,
  topShare,
  useChangedFigures,
  type Period,
} from "./usageHistory";
import styles from "./UsageHistoryPanel.module.css";

interface Props {
  /** Null until the first fetch answers. */
  history: History | null;
  /** The last fetch failed. */
  failed: boolean;
  nowMs: number;
  /** Reads the history again. Given, a failed first read offers Read again; left out, its line says it tries by itself. */
  onRetry?: () => void;
}

function Reading({ progress }: { progress: History["progress"] }) {
  const files = progress ? `: ${progress.done.toLocaleString("en-US")} of ${progress.total.toLocaleString("en-US")} files` : "";
  return (
    <div className={styles.reading}>
      <p className={styles.gathering}>
        <span className={styles.spinner} aria-hidden="true" />
        {`Reading Claude Code’s transcripts on this PC${files}. This happens once; after it, each turn adds its own.`}
      </p>
      <div className={styles.skeletonChart} aria-hidden="true" />
      <div className={styles.skeletonLine} aria-hidden="true" />
      <div className={styles.skeletonLine} aria-hidden="true" />
    </div>
  );
}

function Body({ history, period, nowMs }: { history: History; period: Period; nowMs: number }) {
  const rows = useMemo(() => periodRows(history, period, nowMs), [history, period, nowMs]);
  const totals = useMemo(() => periodTotals(rows, period, nowMs), [rows, period, nowMs]);
  const projects = history.projects[period];
  const figures = useMemo(() => figuresOf(totals, projects), [totals, projects]);
  const fresh = useChangedFigures(period, figures);
  const share = topShare(projects);
  const first = projects.top[0]?.dollars ?? 0;
  return (
    <>
      <div className={styles.totals}>
        <div className={styles.total}>
          <span className={styles.totalLabel}>{totals.label}</span>
          <span className={styles.totalFigure} key={`c${figures["total.cost"]}`} data-fresh={fresh.has("total.cost") || undefined}>
            {money(totals.dollars)}
          </span>
          <span
            className={styles.totalSub}
            key={`t${figures["total.tokens"]}`}
            data-fresh={fresh.has("total.tokens") || undefined}
            title={exactTokens(totals.tokens)}
          >
            {tokenCount(totals.tokens)} tokens
          </span>
        </div>
        {totals.busiest ? (
          <div className={styles.total}>
            <span className={styles.totalLabel}>{totals.busiest.label}</span>
            <span className={styles.totalSecond}>{money(totals.busiest.dollars)}</span>
            <span className={styles.totalSub}>{totals.busiest.when}</span>
          </div>
        ) : null}
        {totals.average ? (
          <div className={styles.total}>
            <span className={styles.totalLabel}>Daily average</span>
            <span className={styles.totalSecond}>{money(totals.average.dollars)}</span>
            <span className={styles.totalSub}>{totals.average.sub}</span>
          </div>
        ) : null}
      </div>
      <UsageChart rows={rows} period={period} firstDay={history.firstDay} />
      <p className={styles.note}>
        {`Every Claude Code session on this PC, terminal and hive. Estimated cost at API list prices from the hive’s price table, checked ${shortDay(PRICES_UPDATED)}: not what the plan bills.`}
      </p>
      {projects.unpriced > 0 ? <p className={styles.note}>{unpricedLine(projects.unpriced)}</p> : null}
      <div className={styles.subhead}>
        <h3 className={styles.subheadTitle}>Top projects, {PERIOD_WORDS[period]}</h3>
        {share !== null ? <span className={styles.subNote}>{share}% of the cost</span> : null}
      </div>
      {projects.top.length > 0 ? (
        <ol className={styles.projects}>
          {projects.top.map((p, i) => (
            <li key={`${p.path ?? ""}|${p.name}`} className={styles.project}>
              <span className={styles.rank}>{i + 1}</span>
              <span className={styles.projectName}>{p.name}</span>
              <svg className={styles.share} viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
                <rect className={styles.shareTrack} x={0} y={0} width={100} height={1} />
                <rect className={styles.shareFill} x={0} y={0} width={first > 0 ? (p.dollars / first) * 100 : 0} height={1} />
              </svg>
              <span
                className={styles.cost}
                key={`c${money(p.dollars)}`}
                data-fresh={fresh.has(`project.${i}.${p.name}.cost`) || undefined}
              >
                {money(p.dollars)}
              </span>
              <span className={styles.tokens} title={exactTokens(p.tokens)}>
                {tokenCount(p.tokens)}
              </span>
            </li>
          ))}
          {projects.rest.count > 0 ? (
            <li className={styles.project} data-rest>
              <span className={styles.rank} />
              <span className={styles.projectName}>{moreProjects(projects.rest.count)}</span>
              <span />
              <span className={styles.cost}>{money(projects.rest.dollars)}</span>
              <span className={styles.tokens}>{tokenCount(projects.rest.tokens)}</span>
            </li>
          ) : null}
        </ol>
      ) : (
        <p className={styles.note}>No usage in this period.</p>
      )}
    </>
  );
}

/**
 * The History panel: a period toggle, the totals, the cost chart and the top projects. A first read that failed has
 * nothing for a period to pick from, so the toggle is gone, and the panel says so in a plain line, with its one next
 * step. It is no alert: the plan's limits over it still read.
 */
export function UsageHistoryPanel({ history, failed, nowMs, onRetry }: Props) {
  const [period, setPeriod] = useState<Period>("7d");
  const reduced = useReducedMotion();
  const unread = history === null && failed;
  return (
    <Panel aria-label="History" className={styles.panel} data-still={reduced || undefined}>
      <PanelHead title="History">
        {unread ? null : (
          <Segmented label="Period" className={styles.period}>
            {PERIODS.map((p) => (
              <Button key={p.id} compact aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>
                {p.label}
              </Button>
            ))}
          </Segmented>
        )}
      </PanelHead>
      {history === null ? (
        failed ? (
          <div className={styles.unread}>
            <p>
              Couldn’t read the history, so the chart and the busiest hours aren’t shown.
              {onRetry ? null : " It tries again on the next change."}
            </p>
            {onRetry ? (
              <Button compact onClick={onRetry}>
                Read again
              </Button>
            ) : null}
          </div>
        ) : (
          <div className={styles.skeletonChart} aria-hidden="true" />
        )
      ) : history.status === "reading" ? (
        <Reading progress={history.progress} />
      ) : history.status === "missing" ? (
        <p className={styles.muted}>Claude Code’s transcripts folder wasn’t found: {history.folder}.</p>
      ) : (
        <Body history={history} period={period} nowMs={nowMs} />
      )}
    </Panel>
  );
}
