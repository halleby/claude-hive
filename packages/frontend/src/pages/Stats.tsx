import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  TESTER_OUTCOMES,
  addCost,
  dollarsOf,
  gapOf,
  levelsTotal,
  mondayOf,
  perCatch,
  SPEND_ROLES,
  emptyCost,
  sumCells,
  tokensOf,
  type CatchPick,
  type Cost,
  type Gap,
  type Levels,
  type ProjectSummary,
  type StatsCell,
  type StatsFigures,
  type StatsStart,
  type StatsView,
} from "@hive/shared";
import { Link } from "react-router";
import { api } from "../api/client";
import { PageFrame, PageHead, PageNote } from "../components/PageFrame";
import { useProjectFilter } from "../components/projectFilterContext";
import { Button } from "../components/ui/Button";
import { FoldPanel } from "../components/ui/FoldPanel";
import { Icon } from "../components/ui/Icon";
import { MarkSlot } from "../components/ui/MarkSlot";
import { Panel } from "../components/ui/Panel";
import { PanelHead } from "../components/ui/PanelHead";
import { ProjectMark } from "../components/ui/ProjectMark";
import { Segmented } from "../components/ui/Segmented";
import {
  MATRIX_KEY,
  MATRIX_NOTE,
  NOT_RECORDED,
  NOT_RECORDED_BEFORE_SEEDER,
  NOT_RECORDED_BEFORE_TESTER,
  SOME_NOT_RECORDED,
  TESTER_OUTCOME_WORDS,
  THIS_WEEK,
  coverageLine,
  hostSessionLine,
  nBeforeTester,
  plural,
  sendBacksRead,
  shareText,
  spendOrder,
  spendRoleName,
  startLine,
  turnsRolesLine,
  weekLabel,
  type RowKind,
} from "../components/statsWords";
import { NO_FIGURE, approxDollars, exactTokens, minutesText, tokenCount } from "../components/tokenWords";
import styles from "./Stats.module.css";

// The Stats page (docs/changelog/2026-12-23-stats-page.md): what every role costs, and what the check roles catch for
// theirs. It fetches once and adds the shown projects' cells up itself, so the Projects filter needs no fetch.

type RowsBy = "week" | "project";

interface Row {
  key: string;
  kind: RowKind;
  /** A week row's Monday. */
  week?: string;
  project?: ProjectSummary;
  cells: StatsCell[];
}

// ---------- Picks: what each kind of catch is set against ----------

type Pick = (c: StatsFigures) => CatchPick;
const PICKS = {
  reviewerFailed: (c) => ({ cost: c.reviewer.cost, catches: c.reviewer.failedRounds, complete: true }),
  reviewerBugs: (c) => ({ cost: c.reviewer.cost, catches: c.reviewer.bugs, complete: true }),
  reviewerSmall: (c) => ({ cost: c.reviewer.cost, catches: c.reviewer.smallBugs, complete: c.reviewer.smallMissing === 0 }),
  reviewerIssues: (c) => ({ cost: c.reviewer.cost, catches: levelsTotal(c.reviewer.issues), complete: true }),
  testerFailed: (c) => ({ cost: c.tester.cost, catches: c.tester.failed, complete: true }),
  testerIssues: (c) => ({ cost: c.tester.cost, catches: levelsTotal(c.tester.issues), complete: true }),
  fixes: (c) => ({ cost: c.specReview.cost, catches: c.specReview.fixes, complete: true }),
  decisions: (c) => ({ cost: c.specReview.cost, catches: c.specReview.decisions, complete: true }),
  checkBugs: (c) => ({
    cost: addCost(addCost(c.reviewer.cost, c.tester.cost), c.seeder.inCheck),
    catches: c.reviewer.bugs + c.tester.failed,
    complete: true,
  }),
} satisfies Record<string, Pick>;

// ---------- Small pieces ----------

/** A figure and its gap: "Not recorded" for all of it, the figure with "some not recorded" under it for part. */
function Fig({ gap, children }: { gap: Gap; children: ReactNode }) {
  if (gap === "all") return <span className={styles.notRecorded}>{NOT_RECORDED}</span>;
  return (
    <>
      {children}
      {gap === "some" ? <span className={styles.sub}><i className={styles.notRecorded}>{SOME_NOT_RECORDED}</i></span> : null}
    </>
  );
}

const timeText = (cost: Cost) => (cost.turns === 0 ? "0 min" : minutesText(cost.ms));
const tokensGap = (cost: Cost) => gapOf(cost.turns, cost.tokensMissing);
const timeGap = (cost: Cost) => gapOf(cost.turns, cost.timeMissing);

/** A time is words ("4 min"), so its cell is in the UI's face, with tabular figures. */
function TimeCell({ cost }: { cost: Cost }) {
  return (
    <td className={styles.time}>
      <Fig gap={timeGap(cost)}>{timeText(cost)}</Fig>
    </td>
  );
}
/** Tokens and dollars miss together, so the dollars beside them say when it's part of them. */
function TokensCell({ cost }: { cost: Cost }) {
  return (
    <td title={tokensGap(cost) === "all" ? undefined : exactTokens(tokensOf(cost))}>
      {tokensGap(cost) === "all" ? <Fig gap="all">{null}</Fig> : tokenCount(tokensOf(cost))}
    </td>
  );
}
function DollarsCell({ cost }: { cost: Cost }) {
  return (
    <td className={styles.strong}>
      <Fig gap={tokensGap(cost)}>{approxDollars(dollarsOf(cost))}</Fig>
    </td>
  );
}
/** Time, Tokens and ≈ Dollars of one cost. */
function CostCells({ cost }: { cost: Cost }) {
  return (
    <>
      <TimeCell cost={cost} />
      <TokensCell cost={cost} />
      <DollarsCell cost={cost} />
    </>
  );
}

/** A dollars-per-catch figure, `each` after it when no column head says so, with its coverage line when a cell was left out. */
function PerCatchText({ cells, pick, kind, each }: { cells: StatsCell[]; pick: Pick; kind: RowKind; each?: boolean }) {
  const per = perCatch(cells, pick);
  const coverage = coverageLine(kind, per.used, per.spans);
  return (
    <>
      {per.dollars === null ? NO_FIGURE : `${approxDollars(per.dollars)}${each ? " each" : ""}`}
      {coverage ? <span className={styles.sub}>{coverage}</span> : null}
    </>
  );
}

function Tile({ label, children, each }: { label: string; children: ReactNode; each?: ReactNode }) {
  return (
    <div className={styles.tile}>
      <span className={styles.tileLabel}>{label}</span>
      <span className={styles.tileValue}>{children}</span>
      {each ? <span className={styles.tileEach}>{each}</span> : null}
    </div>
  );
}

/** A role's whole cost on its Rounds tile: "≈ $4.20 in all", or "Not recorded", never a 0 for a cost nobody counted. */
function InAllText({ cost }: { cost: Cost }) {
  return <Fig gap={tokensGap(cost)}>{approxDollars(dollarsOf(cost))} in all</Fig>;
}

function EachText({ cells, pick }: { cells: StatsCell[]; pick: Pick }) {
  return <PerCatchText cells={cells} pick={pick} kind="all" each />;
}

const levelsText = (l: Levels) =>
  `${l.minor} minor · ${l.signoff} changed what you signed off · ${l.severe} severe · ${l.notJudged} not judged`;

// ---------- Rows ----------

function startsIn(week: string, starts: StatsView["starts"], which: StatsStart[]): string[] {
  const lines: string[] = [];
  for (const s of which) {
    const date = starts[s];
    if (date && mondayOf(date) === week) lines.push(startLine(s, date));
  }
  return lines;
}

interface TableProps {
  label: string;
  /** "Week" or "Project" is the first heading; these follow. */
  heads: string[];
  rows: Row[];
  total: Row;
  by: RowsBy;
  view: StatsView;
  weekNotes: StatsStart[];
  firstWeek: string | undefined;
  /** The row's figure cells. */
  cells: (row: Row, figures: StatsFigures) => ReactNode;
  /** The table is Every role's: its cells are shaded by share, and its last column is set apart. */
  matrix?: boolean;
}

function RowsTable({ label, heads, rows, total, by, view, weekNotes, firstWeek, cells, matrix }: TableProps) {
  return (
    <div className={styles.tableScroll}>
      <table className={matrix ? `${styles.table} ${styles.matrix}` : styles.table} aria-label={label}>
        <thead>
          <tr>
            <th>{by === "week" ? "Week" : "Project"}</th>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className={styles.rowLabel}>
                {row.project ? (
                  <span className={styles.projectName}>
                    <MarkSlot size="sm">
                      <ProjectMark color={row.project.color} icon={row.project.icon} size="sm" />
                    </MarkSlot>
                    {row.project.name}
                  </span>
                ) : (
                  <>
                    {weekLabel(row.week!)}
                    {row.week === firstWeek ? <span className={styles.sub}>{THIS_WEEK}</span> : null}
                    {startsIn(row.week!, view.starts, weekNotes).map((line) => (
                      <span key={line} className={styles.sub}>
                        {line}
                      </span>
                    ))}
                  </>
                )}
              </th>
              {cells(row, sumCells(row.cells))}
            </tr>
          ))}
          <tr className={styles.totalRow}>
            <th scope="row" className={styles.rowLabel}>
              Total
            </th>
            {cells(total, sumCells(total.cells))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// ---------- The page ----------

export function Stats() {
  const [view, setView] = useState<StatsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [by, setBy] = useState<RowsBy>("week");
  const { isShown, filtered, projects, showAll } = useProjectFilter();

  useEffect(() => {
    document.title = "Stats · Claude Hive";
    let current = true;
    api
      .stats()
      .then((v) => current && setView(v))
      .catch((err) => current && setError(err instanceof Error ? err.message : "Could not read the stats."));
    return () => {
      current = false;
    };
  }, []);

  const shown = useMemo(() => (view ? view.cells.filter((c) => isShown(c.projectId)) : []), [view, isShown]);
  const rows = useMemo<Row[]>(() => {
    if (!view) return [];
    if (by === "week") {
      return view.weeks.map((week) => ({ key: week, kind: "week", week, cells: shown.filter((c) => c.week === week) }));
    }
    return projects
      .filter((p) => isShown(p.id))
      .map((project) => ({ key: project.id, kind: "project" as const, project, cells: shown.filter((c) => c.projectId === project.id) }))
      .filter((r) => r.cells.length > 0);
  }, [view, by, shown, projects, isShown]);
  const total: Row = { key: "total", kind: "all", cells: shown };
  const all = useMemo(() => sumCells(shown), [shown]);

  const shownCount = projects.filter((p) => isShown(p.id)).length;
  const common = { rows, total, by, view: view!, firstWeek: view?.weeks[0] };

  return (
    <PageFrame>
      <PageHead
        title="Stats"
        actions={
          <Segmented label="Rows">
            <Button compact aria-pressed={by === "week"} onClick={() => setBy("week")}>
              By week
            </Button>
            <Button compact aria-pressed={by === "project"} onClick={() => setBy("project")}>
              By project
            </Button>
          </Segmented>
        }
      >
        <Link className={styles.back} to="/settings">
          <Icon name="navigation.back" className={styles.backIcon} />
          Settings
        </Link>
        <PageNote>
          What every role costs, and what the reviewer, tester, seeder and blind spec review catch for theirs. Dollars
          are estimated at API list prices, from the Tokens page's table.
        </PageNote>
        {filtered ? (
          <p className={styles.filterLine}>
            {shownCount} of {projects.length} projects shown, from the Projects filter.{" "}
            <Button variant="ghost" compact onClick={showAll}>
              Show all
            </Button>
          </p>
        ) : null}
      </PageHead>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {!view && !error ? <p className={styles.muted}>Loading the stats…</p> : null}
      {view ? (
        <>
          <WhereTheMoneyGoes all={all} />
          <RoleMatrix {...common} all={all} />
          <Overview all={all} cells={shown} />
          <CheckCaught {...common} />
          <ReviewerPanel {...common} all={all} cells={shown} />
          <TesterPanel {...common} all={all} cells={shown} />
          <SeederPanel {...common} all={all} />
          <SpecReviewPanel {...common} all={all} cells={shown} />
          <HowCounted />
        </>
      ) : null}
    </PageFrame>
  );
}

/** A share drawn as a bar: the accent over a track, never a status colour. Its figure stands beside it. */
function ShareBar({ part, whole }: { part: number; whole: number }) {
  const width = whole > 0 ? Math.max(0, Math.min(1, part / whole)) * 100 : 0;
  return (
    <svg className={styles.bar} viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
      <rect className={styles.barTrack} x={0} y={0} width={100} height={1} />
      <rect className={styles.barFill} x={0} y={0} width={width} height={1} />
    </svg>
  );
}

// ---------- Where the money goes ----------

function WhereTheMoneyGoes({ all }: { all: StatsFigures }) {
  const hive = all.hive.cost;
  const hiveDollars = dollarsOf(hive);
  const keys = spendOrder([...SPEND_ROLES, ...Object.keys(all.roles)]);
  const gap = tokensGap(hive);
  /** The dollars beside it say when part of them wasn't recorded, so a share says only that it has no figure. */
  const shareCell = (cost: Cost) => {
    const none = cost.turns === 0 || tokensGap(cost) === "all";
    return (
      <td className={styles.shareCell}>
        <span className={styles.shareInner}>
          <span className={styles.shareText}>{none ? NO_FIGURE : shareText(dollarsOf(cost), hiveDollars)}</span>
          <ShareBar part={none ? 0 : dollarsOf(cost)} whole={hiveDollars} />
        </span>
      </td>
    );
  };
  return (
    <Panel aria-label="Where the money goes" title="Where the money goes">
      <div className={styles.total}>
        <div className={styles.totalMain}>
          <span className={styles.totalLabel}>The hive's spend</span>
          <span className={styles.totalFigure}>
            <Fig gap={gap}>{approxDollars(hiveDollars)}</Fig>
          </span>
          <span className={styles.totalSub}>
            {gap === "all" ? null : <span>{tokenCount(tokensOf(hive))} tokens</span>}
            <span>
              <span className={styles.factLabel}>Time</span> <Fig gap={timeGap(hive)}>{timeText(hive)}</Fig>
            </span>
            <span>{turnsRolesLine(hive.turns, keys.length)}</span>
          </span>
        </div>
      </div>
      <div className={styles.tableScroll}>
        <table className={`${styles.table} ${styles.money}`} aria-label="Where the money goes by role">
          <thead>
            <tr>
              <th>Role</th>
              <th title="Estimated at API list prices">≈ Dollars</th>
              <th className={styles.shareCell}>Share</th>
              <th>Tokens</th>
              <th>Time</th>
              <th>Turns</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => {
              const cost = all.roles[key] ?? emptyCost();
              const host = hostSessionLine(key);
              return (
                <tr key={key}>
                  <th scope="row" className={styles.rowLabel}>
                    {spendRoleName(key)}
                    {host ? <span className={styles.sub}>{host}</span> : null}
                  </th>
                  <DollarsCell cost={cost} />
                  {shareCell(cost)}
                  <TokensCell cost={cost} />
                  <TimeCell cost={cost} />
                  <td>{cost.turns}</td>
                </tr>
              );
            })}
            <tr className={styles.totalRow}>
              <th scope="row" className={styles.rowLabel}>
                Total
              </th>
              <DollarsCell cost={hive} />
              {shareCell(hive)}
              <TokensCell cost={hive} />
              <TimeCell cost={hive} />
              <td>{hive.turns}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ---------- Every role by week / by project ----------

function RoleMatrix({ all, ...table }: Common & { all: StatsFigures }) {
  const keys = spendOrder([...SPEND_ROLES, ...Object.keys(all.roles)]);
  const title = table.by === "week" ? "Every role by week" : "Every role by project";
  return (
    <Panel aria-label={title} title={title}>
      <RowsTable
        {...table}
        label={title}
        heads={[...keys.map(spendRoleName), "Total"]}
        weekNotes={["tokens"]}
        matrix
        cells={(_row, f) => {
          const rowDollars = dollarsOf(f.hive.cost);
          return (
            <>
              {keys.map((key) => {
                const cost = f.roles[key] ?? emptyCost();
                const d = dollarsOf(cost);
                return (
                  <td
                    key={key}
                    data-share={rowDollars > 0 ? String(Math.round((d / rowDollars) * 10)) : "0"}
                    title={rowDollars > 0 ? `${shareText(d, rowDollars)} of the row` : undefined}
                  >
                    {cost.turns === 0 ? <span className={styles.none}>{NO_FIGURE}</span> : <Fig gap={tokensGap(cost)}>{approxDollars(d)}</Fig>}
                  </td>
                );
              })}
              <td className={styles.matrixTotal}>
                <Fig gap={tokensGap(f.hive.cost)}>{approxDollars(dollarsOf(f.hive.cost))}</Fig>
              </td>
            </>
          );
        }}
      />
      <p className={styles.note}>{MATRIX_NOTE}</p>
      <p className={styles.key}>
        <span className={styles.ramp} aria-hidden="true" />
        {MATRIX_KEY}
      </p>
    </Panel>
  );
}

// ---------- Cost against catches ----------

type Common = Omit<TableProps, "label" | "heads" | "cells" | "weekNotes">;

function fourCost(f: StatsFigures): Cost {
  return addCost(addCost(addCost(f.reviewer.cost, f.tester.cost), f.seeder.cost), f.specReview.cost);
}

function Overview({ all, cells }: { all: StatsFigures; cells: StatsCell[] }) {
  const four = fourCost(all);
  const hive = dollarsOf(all.hive.cost);
  const roleCosts: { name: string; cost: Cost }[] = [
    { name: "Reviewer", cost: all.reviewer.cost },
    { name: "Tester", cost: all.tester.cost },
    { name: "Seeder", cost: all.seeder.cost },
    { name: "Blind spec review", cost: all.specReview.cost },
  ];
  const share = `${shareText(dollarsOf(four), hive)} of the hive's spend`;
  const fourGap = tokensGap(four);

  const catchRow = (role: string, label: string, f: (c: StatsFigures) => number, pick: Pick, gap?: Gap) => {
    const n = f(all);
    return (
      <tr key={`${role} ${label}`} className={styles.catchRow}>
        <th scope="row" className={styles.catchLabel}>
          {label}
        </th>
        <td colSpan={4} />
        <td>{gap && gap !== "none" ? <Fig gap={gap}>{n}</Fig> : n}</td>
        <td>
          <PerCatchText cells={cells} pick={pick} kind="all" />
        </td>
      </tr>
    );
  };
  const testerRounds = TESTER_OUTCOMES.reduce((n, o) => n + all.tester.outcomes[o], 0);
  const testerGap = gapOf(all.reviewer.rounds, all.tester.before);
  const smallGap = gapOf(all.reviewer.rounds, all.reviewer.smallMissing);

  return (
    <Panel aria-label="Cost against catches" title="Cost against catches">
      <div className={styles.total}>
        <div className={styles.totalMain}>
          <span className={styles.totalLabel}>The four roles together</span>
          <span className={styles.totalFigure}>
            <Fig gap={fourGap}>{approxDollars(dollarsOf(four))}</Fig>
          </span>
          <span className={styles.totalSub}>
            {fourGap === "all" ? null : <span>{tokenCount(tokensOf(four))} tokens</span>}
            <span>
              <Fig gap={timeGap(four)}>{timeText(four)}</Fig>
            </span>
            <span>{share}</span>
          </span>
        </div>
        <ul className={styles.bars} aria-label="Dollars by role">
          {roleCosts.map((r) => (
            <li key={r.name} className={styles.barRow}>
              <span>{r.name}</span>
              <ShareBar part={dollarsOf(r.cost)} whole={dollarsOf(four)} />
              <span className={styles.barFigure}>
                <Fig gap={tokensGap(r.cost)}>{approxDollars(dollarsOf(r.cost))}</Fig>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.tableScroll}>
        <table className={styles.table} aria-label="Cost against catches by role">
          <thead>
            <tr>
              <th>Role</th>
              <th>Ran</th>
              <th>Time</th>
              <th>Tokens</th>
              <th title="Estimated at API list prices">≈ Dollars</th>
              <th>How many</th>
              <th>≈ Dollars a catch</th>
            </tr>
          </thead>
          <tbody>
            <tr className={styles.roleRow}>
              <th scope="row" className={styles.rowLabel}>Reviewer</th>
              <td>{plural(all.reviewer.rounds, "round")}</td>
              <CostCells cost={all.reviewer.cost} />
              <td colSpan={2} />
            </tr>
            {catchRow("reviewer", "Failed rounds", (f) => f.reviewer.failedRounds, PICKS.reviewerFailed)}
            {catchRow("reviewer", "Bugs", (f) => f.reviewer.bugs, PICKS.reviewerBugs)}
            {catchRow("reviewer", "Small bugs", (f) => f.reviewer.smallBugs, PICKS.reviewerSmall, smallGap)}
            {catchRow("reviewer", "Spec issues", (f) => levelsTotal(f.reviewer.issues), PICKS.reviewerIssues)}
            <tr className={styles.roleRow}>
              <th scope="row" className={styles.rowLabel}>Tester</th>
              <td>
                {testerGap === "all" ? (
                  <span className={styles.notRecorded}>{NOT_RECORDED_BEFORE_TESTER}</span>
                ) : (
                  <>
                    {plural(testerRounds, "round")}
                    {testerGap === "some" ? <span className={styles.sub}><i className={styles.notRecorded}>{nBeforeTester(all.tester.before)}</i></span> : null}
                  </>
                )}
              </td>
              <CostCells cost={all.tester.cost} />
              <td colSpan={2} />
            </tr>
            {catchRow("tester", "Failed bullets", (f) => f.tester.failed, PICKS.testerFailed)}
            {catchRow("tester", "Spec issues", (f) => levelsTotal(f.tester.issues), PICKS.testerIssues)}
            <tr className={styles.roleRow}>
              <th scope="row" className={styles.rowLabel}>Seeder</th>
              <td>{plural(all.seeder.cost.turns, "run")}</td>
              <CostCells cost={all.seeder.cost} />
              <td colSpan={2} className={styles.noCatch}>
                Catches nothing itself. Its data is what the tester and you start from.
              </td>
            </tr>
            <tr className={styles.roleRow}>
              <th scope="row" className={styles.rowLabel}>Blind spec review</th>
              <td>{plural(all.specReview.reviews, "review")}</td>
              <CostCells cost={all.specReview.cost} />
              <td colSpan={2} />
            </tr>
            {catchRow("specReview", "Fixes", (f) => f.specReview.fixes, PICKS.fixes)}
            {catchRow("specReview", "Decisions", (f) => f.specReview.decisions, PICKS.decisions)}
            <tr className={`${styles.roleRow} ${styles.totalRow}`}>
              <th scope="row" className={styles.rowLabel}>All four</th>
              <td />
              <CostCells cost={four} />
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        The costs per catch don't add up: each kind of catch is set against the role's whole cost.
      </p>
    </Panel>
  );
}

// ---------- What Check caught and missed ----------

function CheckCaught(props: Common) {
  return (
    <Panel aria-label="What Check caught and missed" title="What Check caught and missed">
      <RowsTable
        {...props}
        label="What Check caught and missed"
        heads={["Rounds", "Time", "≈ Dollars", "Reviewer's bugs", "Tester's failed bullets", "Bugs caught", "≈ Dollars a bug caught", "Found in Try it"]}
        weekNotes={["tokens", "tester", "seeder"]}
        cells={(row, f) => {
          const cost = addCost(addCost(f.reviewer.cost, f.tester.cost), f.seeder.inCheck);
          return (
            <>
              <td>{f.reviewer.rounds}</td>
              <TimeCell cost={cost} />
              <DollarsCell cost={cost} />
              <td>{f.reviewer.bugs}</td>
              <td>{f.tester.failed}</td>
              <td className={styles.strong}>{f.reviewer.bugs + f.tester.failed}</td>
              <td>
                <PerCatchText cells={row.cells} pick={PICKS.checkBugs} kind={row.kind} />
              </td>
              <td>
                {f.missed.bugs}
                {f.missed.read < f.missed.sendBacks ? (
                  <span className={styles.sub}>{sendBacksRead(f.missed.read, f.missed.sendBacks)}</span>
                ) : null}
              </td>
            </>
          );
        }}
      />
    </Panel>
  );
}

// ---------- Role panels ----------

/** A role's panel head: its name, what it does, and its whole cost at the row's end. */
function RoleHead({ name, line, cost }: { name: string; line: string; cost: Cost }) {
  return (
    <PanelHead title={name}>
      <span className={styles.roleLine}>{line}</span>
      <span className={styles.roleTotal}>
        <Fig gap={tokensGap(cost)}>{approxDollars(dollarsOf(cost))}</Fig>
      </span>
    </PanelHead>
  );
}

type PanelProps = Common & { all: StatsFigures };

function ReviewerPanel({ all, cells, ...table }: PanelProps & { cells: StatsCell[] }) {
  const r = all.reviewer;
  const smallGap = gapOf(r.rounds, r.smallMissing);
  return (
    <Panel aria-label="Reviewer">
      <RoleHead name="Reviewer" line="Reviews the whole branch against main and the spec." cost={r.cost} />
      <div className={styles.tiles}>
        <Tile label="Rounds" each={<InAllText cost={r.cost} />}>{r.rounds}</Tile>
        <Tile label="Failed rounds" each={<EachText cells={cells} pick={PICKS.reviewerFailed} />}>{r.failedRounds}</Tile>
        <Tile label="Bugs" each={<EachText cells={cells} pick={PICKS.reviewerBugs} />}>{r.bugs}</Tile>
        <Tile label="Small bugs" each={<EachText cells={cells} pick={PICKS.reviewerSmall} />}>
          <Fig gap={smallGap}>{r.smallBugs}</Fig>
        </Tile>
        <Tile label="Spec issues" each={<><EachText cells={cells} pick={PICKS.reviewerIssues} /><span className={styles.sub}>{levelsText(r.issues)}</span></>}>
          {levelsTotal(r.issues)}
        </Tile>
      </div>
      <RowsTable
        {...table}
        label="Reviewer by row"
        heads={["Rounds", "Time", "Tokens", "≈ Dollars", "Failed rounds", "Bugs", "Small bugs", "Minor", "Changed what you signed off", "Severe", "Not judged"]}
        weekNotes={["tokens", "smallBugs"]}
        cells={(_row, f) => (
          <>
            <td>{f.reviewer.rounds}</td>
            <CostCells cost={f.reviewer.cost} />
            <td>{f.reviewer.failedRounds}</td>
            <td>{f.reviewer.bugs}</td>
            <td>
              <Fig gap={gapOf(f.reviewer.rounds, f.reviewer.smallMissing)}>{f.reviewer.smallBugs}</Fig>
            </td>
            <td>{f.reviewer.issues.minor}</td>
            <td>{f.reviewer.issues.signoff}</td>
            <td>{f.reviewer.issues.severe}</td>
            <td>{f.reviewer.issues.notJudged}</td>
          </>
        )}
      />
    </Panel>
  );
}

function TesterPanel({ all, cells, ...table }: PanelProps & { cells: StatsCell[] }) {
  const t = all.tester;
  const rounds = TESTER_OUTCOMES.reduce((n, o) => n + t.outcomes[o], 0);
  const didntRun = TESTER_OUTCOMES.filter((o) => o !== "checked");
  return (
    <Panel aria-label="Tester">
      <RoleHead name="Tester" line="Checks each How-to-verify bullet in the app." cost={t.cost} />
      <div className={styles.tiles}>
        <Tile label="Rounds" each={<InAllText cost={t.cost} />}>{rounds}</Tile>
        <Tile label="Failed bullets" each={<EachText cells={cells} pick={PICKS.testerFailed} />}>{t.failed}</Tile>
        <Tile label="Passed bullets">{t.passed}</Tile>
        <Tile label="Can't verify">{t.cantVerify}</Tile>
        <Tile label="Spec issues" each={<><EachText cells={cells} pick={PICKS.testerIssues} /><span className={styles.sub}>{levelsText(t.issues)}</span></>}>
          {levelsTotal(t.issues)}
        </Tile>
        <div className={styles.tile} aria-label="Didn't run">
          <span className={styles.tileLabel}>Didn't run</span>
          <ul className={styles.reasons}>
            {didntRun.map((o) => (
              <li key={o}>
                {TESTER_OUTCOME_WORDS[o]}: {t.outcomes[o]}
              </li>
            ))}
          </ul>
        </div>
        <Tile label="Before the tester">{t.before}</Tile>
      </div>
      <RowsTable
        {...table}
        label="Tester by row"
        heads={["Rounds", "Time", "Tokens", "≈ Dollars", "Failed", "Passed", "Can't verify", "Spec issues", "Didn't run"]}
        weekNotes={["tokens", "tester"]}
        cells={(_row, f) => {
          const gap = gapOf(f.reviewer.rounds, f.tester.before);
          if (gap === "all") {
            return (
              <td colSpan={9} className={styles.wide}>
                <span className={styles.notRecorded}>{NOT_RECORDED_BEFORE_TESTER}</span>
              </td>
            );
          }
          const n = TESTER_OUTCOMES.reduce((sum, o) => sum + f.tester.outcomes[o], 0);
          const skipped = n - f.tester.outcomes.checked;
          return (
            <>
              <td>
                {n}
                {gap === "some" ? <span className={styles.sub}><i className={styles.notRecorded}>{nBeforeTester(f.tester.before)}</i></span> : null}
              </td>
              <CostCells cost={f.tester.cost} />
              <td>{f.tester.failed}</td>
              <td>{f.tester.passed}</td>
              <td>{f.tester.cantVerify}</td>
              <td>{levelsTotal(f.tester.issues)}</td>
              <td>{skipped}</td>
            </>
          );
        }}
      />
    </Panel>
  );
}

function SeederPanel({ all, ...table }: PanelProps) {
  const s = all.seeder;
  const seederStart = table.view.starts.seeder;
  const beforeSeeder = (row: Row) =>
    seederStart === null ? row.kind !== "project" : row.kind === "week" && row.week! < mondayOf(seederStart);
  return (
    <Panel aria-label="Seeder">
      <RoleHead name="Seeder" line="Makes the test data. Cost only: it catches nothing itself." cost={s.cost} />
      <RowsTable
        {...table}
        label="Seeder by row"
        heads={["Runs", "Time", "Tokens", "≈ Dollars", "≈ Dollars in Check"]}
        weekNotes={["tokens", "seeder"]}
        cells={(row, f) =>
          beforeSeeder(row) ? (
            <td colSpan={5} className={styles.wide}>
              <span className={styles.notRecorded}>{NOT_RECORDED_BEFORE_SEEDER}</span>
            </td>
          ) : (
            <>
              <td>{f.seeder.cost.turns}</td>
              <CostCells cost={f.seeder.cost} />
              <DollarsCell cost={f.seeder.inCheck} />
            </>
          )
        }
      />
    </Panel>
  );
}

function SpecReviewPanel({ all, cells, ...table }: PanelProps & { cells: StatsCell[] }) {
  const b = all.specReview;
  return (
    <Panel aria-label="Blind spec review">
      <RoleHead name="Blind spec review" line="Reads the spec cold, before you sign off." cost={b.cost} />
      <div className={styles.tiles}>
        <Tile label="Reviews" each={<InAllText cost={b.cost} />}>{b.reviews}</Tile>
        <Tile label="Fixes" each={<EachText cells={cells} pick={PICKS.fixes} />}>{b.fixes}</Tile>
        <Tile label="Decisions" each={<EachText cells={cells} pick={PICKS.decisions} />}>{b.decisions}</Tile>
        <Tile label="Found nothing to change">{b.nothing}</Tile>
      </div>
      <RowsTable
        {...table}
        label="Blind spec review by row"
        heads={["Reviews", "Time", "Tokens", "≈ Dollars", "Fixes", "Decisions", "Found nothing to change"]}
        weekNotes={["tokens"]}
        cells={(_row, f) => (
          <>
            <td>{f.specReview.reviews}</td>
            <CostCells cost={f.specReview.cost} />
            <td>{f.specReview.fixes}</td>
            <td>{f.specReview.decisions}</td>
            <td>{f.specReview.nothing}</td>
          </>
        )}
      />
    </Panel>
  );
}

// ---------- How these are counted ----------

function HowCounted() {
  return (
    <FoldPanel id="stats:counted" title="How these are counted" summary={[]}>
      <dl className={styles.foldList}>
        <dt>Dollars</dt>
        <dd>
          Each turn's tokens, its subagents' included, priced at API list prices from the Tokens page's table when the
          page opens. A corrected price changes this page and every Tokens page alike.
        </dd>
        <dt>Time</dt>
        <dd>
          The sum of how long the role's own turns ran, in the week each started. A turn a restart cut off counts as not
          recorded. A turn that asked you something counts its wait for your answer, so the chat roles can read in hours
          or days. Setup's place in the queue, a wait for the plan's limit and a paused stretch aren't counted.
        </dd>
        <dt>Roles</dt>
        <dd>
          Every session a card runs, by its role. Dropped cards and every start of a parked card count; a deleted card
          doesn't. The turns that ride in the spec writer's and the developer's sessions have rows of their own, and
          Applying the review is in the spec writer's row on the Tokens page. Next's rankings, project chats, the trust
          probe and usage reads aren't recorded, so they aren't here.
        </dd>
        <dt>Share</dt>
        <dd>A row's dollars over the hive's spend, in the projects shown. A turn with no token count is left out of both.</dd>
        <dt>Cost per catch</dt>
        <dd>
          A row's dollars over its catches, counting only the cells where both were recorded: no unrecorded token count
          for the role, and that kind of catch recorded for every round. Each kind is set against the role's whole cost,
          so the costs per catch don't add up. When a cell was left out, a line under the figure says how many were used.
        </dd>
        <dt>Where bugs and spec issues come from</dt>
        <dd>
          Bugs are the reviewer's own, a step outside the repo it didn't find where it went, and the tester's failed
          How-to-verify bullets. A spec issue found in Check is the tester's when its where, problem and guess match one
          in that card's tester report, and the reviewer's otherwise. Issues found in Build are the developer's and are
          left out. An issue without a level is "Not judged". The verifier's read-backs after Run the step are cost only.
        </dd>
        <dt>The blind review</dt>
        <dd>Counted from the "The review found …" note in Spec, so reviews from before this page count too.</dd>
        <dt>Found in Try it</dt>
        <dd>
          The bugs the spec keeper read in your Send back feedback. A Send back whose reading wasn't recorded isn't
          counted, and the column says how many were read.
        </dd>
        <dt>Not recorded</dt>
        <dd>
          Never 0. A turn with no token count, a turn cut off by a restart, a Check round from before small bugs or
          before the tester, and a week before the first seeder session read "Not recorded", or "some not recorded" under
          a figure that has part of it.
        </dd>
      </dl>
    </FoldPanel>
  );
}
