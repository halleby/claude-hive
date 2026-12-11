import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { tokenCount } from "@hive/shared";
import { dollarAxis, money, noHistoryText, tokenSize, type Row } from "./usageHistory";
import styles from "./UsageChart.module.css";

// SVG coordinates, in the chart's own units: the gutter for the dollar labels, and the room above and below the plot.
const GUTTER = 48;
const TOP = 16;
const BOTTOM = 22;
/** The tip's least width; it grows to fit its words, which a larger skin sets bigger. */
const TIP_W = 184;
const TIP_H = 62;
const TIP_PAD = 12;
const TIP_GAP = 16;
const FALLBACK = { w: 640, h: 220 };
/** A day's label ("Fri 4") needs this much room; in a narrower slot it is the weekday's letter, and the whole label is its title. */
const DAY_LABEL_ROOM = 56;
const DAY_LABEL = /^[A-Z][a-z]{2} \d+$/;

/** A bar with a rounded top, as a path. */
function barPath(x: number, yb: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  const yt = yb - h;
  return `M${x} ${yb}V${yt + r}Q${x} ${yt} ${x + r} ${yt}H${x + w - r}Q${x + w} ${yt} ${x + w} ${yt + r}V${yb}Z`;
}

interface Props {
  rows: Row[];
  period: "today" | "7d" | "30d";
  firstDay: string | null;
}

/** The cost bars of a period, in one SVG: every position is an attribute, the tip included. */
export function UsageChart({ rows, period, firstDay }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(FALLBACK);
  const [hover, setHover] = useState<number | null>(null);
  const tip = useRef<SVGGElement>(null);
  const [tipW, setTipW] = useState(TIP_W);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight || tokenSize(el, "--chart-height", FALLBACK.h);
      if (w > 0) setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { w: W, h: H } = size;
  const plotW = Math.max(1, W - GUTTER);
  const plotH = Math.max(1, H - TOP - BOTTOM);
  const axis = dollarAxis(Math.max(0, ...rows.map((r) => r.dollars)));
  const yMax = axis.top;
  const slot = plotW / Math.max(1, rows.length);
  const bw = Math.max(3, Math.min(slot - 4, slot * 0.72, 32));
  const firstHave = rows.findIndex((r) => !r.before);
  const bandEnd = firstHave === -1 ? rows.length : firstHave;
  const shown = hover !== null ? rows[hover] : undefined;

  // The tip's width from its words, measured before it paints: a label and its value side by side, or the time alone.
  useLayoutEffect(() => {
    const g = tip.current;
    if (!g) return;
    const width = (part: string) => Math.max(0, ...[...g.querySelectorAll<SVGTextElement>(`text[data-part="${part}"]`)]
      .map((t) => (typeof t.getComputedTextLength === "function" ? t.getComputedTextLength() : 0)));
    const needed = Math.max(width("label") + TIP_GAP + width("value"), width("when")) + 2 * TIP_PAD;
    const next = Math.max(TIP_W, Math.ceil(needed));
    setTipW((cur) => (cur === next ? cur : next));
  }, [shown?.key, shown?.dollars, shown?.tokens]);

  const tipX = hover === null ? 0 : Math.max(0, Math.min(W - tipW, GUTTER + slot * hover + slot / 2 - tipW / 2));
  const tipY = Math.max(0, TOP - 4);

  return (
    <div className={styles.chart} ref={host}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Estimated cost per ${period === "today" ? "hour" : "day"}`}>
        {axis.ticks.map(({ value: v, label }) => {
          const y = Math.round(TOP + plotH - (v / yMax) * plotH) + 0.5;
          return (
            <g key={v}>
              <line x1={GUTTER} x2={W} y1={y} y2={y} className={v === 0 ? styles.baseLine : styles.gridLine} />
              <text x={GUTTER - 8} y={y + 4} textAnchor="end" className={styles.axisText}>
                {label}
              </text>
            </g>
          );
        })}
        {bandEnd > 0 ? (
          <g data-testid="no-history-band">
            <rect x={GUTTER} y={TOP} width={Math.max(0, bandEnd * slot - 2)} height={plotH} rx={2} className={styles.noHistory} />
            <text x={GUTTER + (bandEnd * slot) / 2} y={TOP + plotH / 2 + 4} textAnchor="middle" className={styles.noHistoryText}>
              {noHistoryText(firstDay, bandEnd * slot > 150)}
            </text>
          </g>
        ) : null}
        {rows.map((r, i) => {
          const cx = GUTTER + slot * i + slot / 2;
          const bars = !r.before && !r.future;
          const h = Math.max(2, (r.dollars / yMax) * plotH);
          return (
            <g key={r.key} className={styles.col} data-now={r.now || undefined} data-hover={hover === i || undefined}>
              {bars && r.dollars > 0 ? <path className={styles.colBar} d={barPath(cx - bw / 2, TOP + plotH, bw, h)} /> : null}
              {r.label ? (
                <text x={cx} y={H - 4} textAnchor="middle" className={r.now ? styles.nowText : styles.axisText}>
                  {slot < DAY_LABEL_ROOM && DAY_LABEL.test(r.label) ? (
                    <>
                      <title>{r.label}</title>
                      {r.label[0]}
                    </>
                  ) : (
                    r.label
                  )}
                </text>
              ) : null}
              {bars ? (
                <rect
                  x={GUTTER + slot * i}
                  y={TOP}
                  width={slot}
                  height={plotH}
                  className={styles.colHit}
                  data-testid="chart-hit"
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover((cur) => (cur === i ? null : cur))}
                />
              ) : null}
            </g>
          );
        })}
        {shown ? (
          <g ref={tip} transform={`translate(${tipX} ${tipY})`} className={styles.tip} role="tooltip" data-testid="chart-tip">
            <rect width={tipW} height={TIP_H} rx={6} className={styles.tipBg} />
            <text x={TIP_PAD} y={18} className={styles.tipWhen} data-part="when">
              {shown.when}
            </text>
            <text x={TIP_PAD} y={36} className={styles.tipLabel} data-part="label">
              Estimated cost
            </text>
            <text x={tipW - TIP_PAD} y={36} textAnchor="end" className={styles.tipValue} data-part="value">
              {money(shown.dollars)}
            </text>
            <text x={TIP_PAD} y={54} className={styles.tipLabel} data-part="label">
              Tokens
            </text>
            <text x={tipW - TIP_PAD} y={54} textAnchor="end" className={styles.tipValue} data-part="value">
              {tokenCount(shown.tokens)}
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}
