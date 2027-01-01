import { Fragment, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import {
  LANES,
  PRICES,
  PRICES_UPDATED,
  PRICING_URL,
  cardTotals,
  laneTotals,
  modelTotals,
  roundTotals,
  rowTally,
  visitRoundAnchor,
  type CardDetail,
  type CardTokens,
  type TokensLane,
  type TokensRound,
  type TokensRow,
  type TokensSubagent,
  type TokensTotals,
} from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents } from "../api/events";
import { CardBand, PageFrame, PageHead, PageNote } from "../components/PageFrame";
import { usePhoneWidth } from "../components/phone";
import { useOneAtATime } from "../components/useOneAtATime";
import { Badge } from "../components/ui/Badge";
import { ButtonLink } from "../components/ui/Button";
import { Chip } from "../components/ui/Chip";
import { Panel } from "../components/ui/Panel";
import { Segmented } from "../components/ui/Segmented";
import { roleName, turnsText } from "../components/sessionWords";
import {
  approxDollars,
  byModel,
  dayText,
  dollarsCell,
  exactTokens,
  modelCell,
  NO_FIGURE,
  notRecordedNote,
  priceText,
  roundWhen,
  roundWord,
  runningNote,
  tokenCount,
  turnWord,
  unpricedNote,
} from "../components/tokenWords";
import styles from "./Tokens.module.css";

/** What a card's sessions and subagents used, live: refetched when a turn starts or its tokens are written. */
function useCardTokens(id: string | undefined) {
  const { data, error, load } = useOneAtATime(id, api.tokens, "Could not read the tokens.");
  useHiveEvents((event) => {
    if ((event.type === "tokens.updated" || event.type === "turn.started") && event.cardId === id) load();
    else if (event.type === "card.updated" && event.card.id === id) load();
  });
  return { tokens: data, error };
}

const GONE = /404|not found|no such card/i;

/** A card's own pages, in the order its ⋯ lists them: the way between them in each one's head. */
const CARD_PAGES = [
  { path: "history", name: "History" },
  { path: "sessions", name: "Sessions" },
  { path: "tokens", name: "Tokens" },
] as const;

/**
 * A card's tokens and what they'd cost, by lane and round (docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md).
 * Wider than a phone, the head's actions hold the way to the card's History and Sessions pages, as links.
 */
export function Tokens() {
  const { id } = useParams();
  const phone = usePhoneWidth();
  const { tokens, error } = useCardTokens(id);
  const [card, setCard] = useState<Pick<CardDetail, "title" | "projectColor" | "projectIcon"> | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setCard(null);
    api.card(id).then(
      (detail) => alive && setCard({ title: detail.title, projectColor: detail.projectColor, projectIcon: detail.projectIcon }),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [id]);
  useEffect(() => {
    document.title = "Tokens · Claude Hive";
  }, []);
  // A link from the History page names a round: scroll to it once the tokens first load, once per hash.
  const { hash } = useLocation();
  const scrolled = useRef<string | null>(null);
  const loaded = tokens !== null;
  useEffect(() => {
    if (!loaded || !hash || scrolled.current === hash) return;
    scrolled.current = hash;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.({ block: "start" });
  }, [loaded, hash]);

  return (
    <PageFrame>
      <PageHead
        title="Tokens"
        actions={
          phone || !id ? null : (
            <Segmented label="This card's pages" className={styles.cardPages}>
              {CARD_PAGES.map((page) => (
                <ButtonLink
                  key={page.path}
                  compact
                  to={`/cards/${encodeURIComponent(id)}/${page.path}`}
                  aria-current={page.path === "tokens" ? "page" : undefined}
                >
                  {page.name}
                </ButtonLink>
              ))}
            </Segmented>
          )
        }
      >
        <CardBand cardId={id} card={card} />
        <PageNote>
          What every session and subagent of this card used, by lane and round, counted as each turn ends. Dollars are an
          estimate at API list prices.
        </PageNote>
      </PageHead>
      {error ? (
        <p className={styles.error} role="alert">
          {GONE.test(error) ? "This card is gone." : error}
        </p>
      ) : null}
      {!tokens && !error ? <p className={styles.muted}>Loading the tokens…</p> : null}
      {id && tokens ? (
        <>
          <CardTotal card={tokens} />
          {tokens.lanes.length === 0 ? <p className={styles.muted}>This card has run no session yet.</p> : <LanesTable cardId={id} lanes={tokens.lanes} />}
        </>
      ) : null}
      <PricesFold />
    </PageFrame>
  );
}

function CardTotal({ card }: { card: CardTokens }) {
  const totals = cardTotals(card);
  const recordedOnly = totals.notRecordedIn.length > 0;
  const notes = [runningNote(totals), notRecordedNote(card, totals), unpricedNote(card)];
  // Nothing recorded yet: say so, never 0 (the rows below say why).
  const none = totals.turns.recorded === 0;
  const kinds: [string, number][] = [
    ["Input", totals.counts.input],
    ["Cache write", totals.counts.cacheWrite],
    ["Cache read", totals.counts.cacheRead],
    ["Output", totals.counts.output],
  ];
  return (
    <Panel aria-label="This card">
      <div className={styles.total}>
        <div className={styles.totalMain}>
          <span className={styles.totalLabel}>
            This card{recordedOnly ? ", what was recorded" : totals.runningIn.length > 0 ? ", so far" : ""}
          </span>
          <span className={styles.totalFigure}>
            {none ? (totals.turns.running > 0 ? "Counted when the turns end" : "Not recorded") : approxDollars(totals.dollars)}
          </span>
          <span className={styles.totalSub} title={none ? undefined : exactTokens(totals.tokens)}>
            {/* Each figure in the mono face, as the table's are; its word stays in the UI's. */}
            {none ? null : (
              <>
                <span className={styles.figure}>{tokenCount(totals.tokens)}</span> tokens ·{" "}
              </>
            )}
            <span className={styles.figure}>{totals.sessions}</span> {totals.sessions === 1 ? "session" : "sessions"} ·{" "}
            <span className={styles.figure}>{totals.subagents}</span> {totals.subagents === 1 ? "subagent" : "subagents"}
          </span>
        </div>
        <div className={styles.kinds}>
          {kinds.map(([label, n]) => (
            <div key={label} className={styles.kind} title={none ? undefined : exactTokens(n)}>
              <span className={styles.kindLabel}>{label}</span>
              <span className={styles.kindValue}>{none ? NO_FIGURE : tokenCount(n)}</span>
            </div>
          ))}
        </div>
        {notes.map((note, i) =>
          note ? (
            <p key={i} className={styles.totalNote} data-tone={i === 0 ? "working" : undefined}>
              {note}
            </p>
          ) : null,
        )}
      </div>
      {Object.keys(totals.models).length > 0 ? (
        <p className={styles.models}>
          <span className={styles.modelsLabel}>By model</span>
          {byModel(totals.models).map((m) => (
            <span key={m.model} className={styles.modelShare} title={exactTokens(m.tokens)}>
              <strong>{m.label}</strong>{" "}
              <span className={styles.figure}>
                {m.dollars} · {tokenCount(m.tokens)}
              </span>
            </span>
          ))}
        </p>
      ) : null}
    </Panel>
  );
}

/** What a lane's row says under its name besides its rounds: turns still running, and turns nobody recorded. */
function laneNotes(lane: TokensLane, t: TokensTotals): string[] {
  const gaps = t.turns.notRecorded + t.turns.cutOff > 0;
  if (t.turns.recorded === 0 && t.turns.running === 0) return ["Not recorded"];
  return [
    lane.rounds.length > 1 ? roundWord(lane.rounds.length) : null,
    t.turns.running > 0 ? `${turnWord(t.turns.running)} running` : null,
    t.turns.recorded > 0 && gaps ? "some not recorded" : null,
  ].filter((note): note is string => note !== null);
}

/** What a round is called beside its time: "Round 2", an amendment's chip, and "Before rounds were recorded". */
function RoundLabel({ round, named }: { round: TokensRound; named: boolean }) {
  return (
    <>
      {round.n === null ? <span className={styles.roundNote}>Before rounds were recorded</span> : named ? <span>{`Round ${round.n}`}</span> : null}
      {round.amendment ? <Chip>Amendment {round.amendment}</Chip> : null}
      <span className={styles.roundWhen}>{roundWhen(round, Date.now())}</span>
    </>
  );
}

/**
 * One panel, one table, one column head. A lane is a shaded row with its name in the heading face and its figures. A
 * lane with one round carries that round's time beside its name and its sessions follow. A lane with several has its
 * sums in every column, then each round as a plain row with its sessions indented under it.
 */
function LanesTable({ cardId, lanes }: { cardId: string; lanes: TokensLane[] }) {
  return (
    <Panel aria-label="By lane and round">
      <table className={styles.usage}>
        <colgroup>
          <col className={styles.colWho} />
          <col className={styles.colModel} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <col key={i} className={styles.colNum} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Round, session or subagent</th>
            <th scope="col">Model</th>
            {KINDS.map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
            <th scope="col" title="Estimated at API list prices">
              ≈ Dollars
            </th>
          </tr>
        </thead>
        {lanes.map((lane) => (
          <LaneBody key={lane.lane} cardId={cardId} lane={lane} />
        ))}
      </table>
    </Panel>
  );
}

/** The columns of token counts, in their order. A narrow page has no columns, so each figure carries its name. */
const KINDS = ["Input", "Cache write", "Cache read", "Output", "Total"];

/** The six number cells of a row: input, cache write, cache read, output, total and dollars. */
function Numbers({ t, dash }: { t: TokensTotals; dash?: boolean }) {
  if (dash) {
    return (
      <>
        {KINDS.map((label) => (
          <td key={label} data-label={label} data-none="">{NO_FIGURE}</td>
        ))}
        <td className={styles.dollars}>{NO_FIGURE}</td>
      </>
    );
  }
  const counts = [t.counts.input, t.counts.cacheWrite, t.counts.cacheRead, t.counts.output, t.tokens];
  return (
    <>
      {KINDS.map((label, i) => (
        <td key={label} data-label={label} title={exactTokens(counts[i]!)}>
          {tokenCount(counts[i]!)}
        </td>
      ))}
      <td className={styles.dollars}>{dollarsCell(t)}</td>
    </>
  );
}

function LaneBody({ cardId, lane }: { cardId: string; lane: TokensLane }) {
  const name = LANES.find((l) => l.id === lane.lane)?.name ?? lane.lane;
  const totals = laneTotals(lane);
  const dash = totals.turns.recorded === 0;
  const single = lane.rounds.length === 1 ? lane.rounds[0]! : null;
  const notes = laneNotes(lane, totals);
  return (
    <tbody aria-label={name}>
      {/* A lane with one round answers the round's link too: History's "Ship, round 2" lands on this row. */}
      <tr className={styles.laneRow} id={single ? visitRoundAnchor({ lane: lane.lane, n: single.n }) : undefined}>
        <th scope="row">
          <span className={styles.laneName}>
            {name}
            {single ? <RoundLabel round={single} named={single.n !== 1} /> : null}
            {notes.map((note) => (
              <span key={note} className={styles.laneNote} data-none={note === "Not recorded" || undefined}>
                {note}
              </span>
            ))}
          </span>
        </th>
        <td />
        <Numbers t={totals} dash={dash} />
      </tr>
      {single ? <RoundRows cardId={cardId} round={single} level={1} /> : null}
      {single
        ? null
        : lane.rounds.map((round, i) => <RoundBody key={i} cardId={cardId} lane={lane.lane} round={round} />)}
    </tbody>
  );
}

/** A round of a lane that has several: its own row, with its time and its sums, then its sessions. */
function RoundBody({ cardId, lane, round }: { cardId: string; lane: TokensLane["lane"]; round: TokensRound }) {
  const t = roundTotals(round);
  const dash = round.rows.length === 0 || t.turns.recorded === 0;
  return (
    <>
      <tr className={styles.roundRow} id={visitRoundAnchor({ lane, n: round.n })}>
        <th scope="row">
          <span className={styles.roundName}>
            <RoundLabel round={round} named />
          </span>
        </th>
        <td />
        <Numbers t={t} dash={dash} />
      </tr>
      <RoundRows cardId={cardId} round={round} level={2} />
    </>
  );
}

/** A round's sessions, each with its subagents under it, `level` steps in. */
function RoundRows({ cardId, round, level }: { cardId: string; round: TokensRound; level: 1 | 2 }) {
  return (
    <>
      {round.rows.length === 0 ? (
        <tr className={styles.roundEmpty} data-level={level}>
          <td colSpan={8}>No session ran in this round.</td>
        </tr>
      ) : null}
      {round.rows.map((row, i) => (
        <Fragment key={i}>
          <SessionRow cardId={cardId} row={row} level={level} />
          {row.subagents.map((sub) => (
            <SubagentRow key={sub.id} cardId={cardId} row={row} sub={sub} level={level + 1} />
          ))}
        </Fragment>
      ))}
    </>
  );
}

const feedHref = (cardId: string, sessionId: string) =>
  `/cards/${encodeURIComponent(cardId)}/sessions/${encodeURIComponent(sessionId)}`;

function ModelCell({ models }: { models: TokensSubagent["models"] }) {
  const cell = modelCell(models);
  return (
    <td data-label="Model" title={cell.title ?? undefined}>
      {cell.main}
      {cell.more.length > 0 ? <span className={styles.modelMore}>+ {cell.more.join(", ")}</span> : null}
    </td>
  );
}

function SessionRow({ cardId, row, level }: { cardId: string; row: TokensRow; level: number }) {
  const tally = rowTally(row);
  const gaps = [
    tally.recorded > 0 && tally.notRecorded > 0 ? `${tally.notRecorded} not recorded` : null,
    tally.recorded > 0 && tally.cutOff > 0 ? `${tally.cutOff} cut off` : null,
  ].filter(Boolean);
  const meta =
    [
      row.turns === null ? null : `${turnsText(row.turns)}${gaps.length ? `, ${gaps.join(", ")}` : ""}`,
      row.ride ? "in the spec writer's session" : null,
    ]
      .filter(Boolean)
      .join(", ") + (row.sessionLabel ? ` · ${row.sessionLabel}` : "");
  let cells;
  if (tally.recorded === 0 && tally.running > 0) {
    cells = <td colSpan={6} className={styles.cellNote}>Counted when the turn ends</td>;
  } else if (tally.recorded === 0) {
    const lost = tally.cutOff > 0 && tally.notRecorded === 0 && row.turns !== null;
    cells = (
      <td colSpan={6} className={styles.cellNote}>
        {lost ? "Not recorded: cut off by a restart" : "Not recorded: ran before the hive counted tokens"}
      </td>
    );
  } else {
    cells = <Numbers t={modelTotals(row.models)} />;
  }
  return (
    <tr className={styles.sessionRow} data-level={level} data-running={tally.running > 0 || undefined}>
      <th scope="row">
        <div className={styles.who}>
          <span className={styles.whoTop}>
            <Link className={styles.whoName} to={feedHref(cardId, row.sessionId)}>
              {row.ride ?? roleName(row.role)}
            </Link>
            {row.running > 0 ? <Badge tone="working" size="sm">Running</Badge> : null}
          </span>
          {meta ? <span className={styles.whoMeta}>{meta}</span> : null}
        </div>
      </th>
      <ModelCell models={row.models} />
      {cells}
    </tr>
  );
}

function SubagentRow({ cardId, row, sub, level }: { cardId: string; row: TokensRow; sub: TokensSubagent; level: number }) {
  return (
    <tr className={styles.sessionRow} data-sub data-level={level}>
      <th scope="row">
        <div className={styles.who}>
          <span className={styles.whoTop}>
            <span className={styles.subMark} aria-hidden="true">↳</span>
            <Link className={styles.whoName} to={feedHref(cardId, row.sessionId)}>
              {sub.label}
            </Link>
          </span>
          <span className={styles.whoMeta}>Subagent{sub.type ? ` · ${sub.type}` : ""}</span>
        </div>
      </th>
      <ModelCell models={sub.models} />
      <Numbers t={modelTotals(sub.models)} />
    </tr>
  );
}

function PricesFold() {
  return (
    <Panel>
      <details className={styles.prices}>
        <summary>How dollars are estimated</summary>
        <p>
          The hive works out dollars from each turn&apos;s tokens and its own table of API list prices, per million tokens.
          Your subscription isn&apos;t billed per token: this is what the same work would cost on the API. The table lives in
          the hive&apos;s code and was last updated on {dayText(PRICES_UPDATED)}.
        </p>
        <table className={styles.priceTable}>
          <thead>
            <tr>
              <th>Model</th>
              <th>Input</th>
              <th>Cache write 5 min</th>
              <th>Cache write 1 h</th>
              <th>Cache read</th>
              <th>Output</th>
            </tr>
          </thead>
          <tbody>
            {PRICES.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.name} <span className={styles.muted}>{p.id}</span>
                </td>
                <td data-label="Input">{priceText(p.input)}</td>
                <td data-label="Cache write 5 min">{priceText(p.cacheWrite5m)}</td>
                <td data-label="Cache write 1 h">{priceText(p.cacheWrite1h)}</td>
                <td data-label="Cache read">{priceText(p.cacheRead)}</td>
                <td data-label="Output">{priceText(p.output)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Claude Code&apos;s calls outside the conversation, such as compaction summaries, session titles and auto mode&apos;s
          checks, aren&apos;t counted, so the figures can come out slightly low. A subagent&apos;s output tokens come out low
          too: Claude Code passes on only the start of each of its responses, so its output is counted as it stood then.
          Every Haiku call is priced at the lower of the pricing page&apos;s two Haiku rates: the higher one is for prompts
          over 100K tokens.
        </p>
        <p>
          <a href={PRICING_URL} target="_blank" rel="noreferrer">
            Copied from the pricing page
          </a>
        </p>
      </details>
    </Panel>
  );
}
