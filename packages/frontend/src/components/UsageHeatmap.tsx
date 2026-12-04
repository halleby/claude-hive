import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { UsageHistory } from "@hive/shared";
import { usePhoneWidth } from "./phone";
import { HEAT_DAYS, heatFoot, heatMax, heatStep, heatTip, tokenSize } from "./usageHistory";
import styles from "./UsageHeatmap.module.css";

const DAY_LABEL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const FALLBACK_W = 640;
/** The tip's least width; it grows to fit its words, up to the grid's own width. */
const TIP_W = 300;
const TIP_PAD = 12;
const TIP_H = 28;
const LABEL_ROW = 18;
const KEY_STEPS = [0, 1, 2, 3, 4, 5];

const pad = (n: number) => String(n).padStart(2, "0");

/** Busiest hours: a 7 × 24 grid of cells in one SVG, Monday first, shaded by the cost of the last 30 days. */
export function UsageHeatmap({ history, nowMs }: { history: UsageHistory; nowMs: number }) {
  const host = useRef<HTMLDivElement>(null);
  const phone = usePhoneWidth();
  const [width, setWidth] = useState(FALLBACK_W);
  const [hover, setHover] = useState<{ row: number; hour: number } | null>(null);
  const [sizes, setSizes] = useState({ label: 32, gap: 2, cell: 22 });
  const tipText = useRef<SVGTextElement>(null);
  const [tipNeed, setTipNeed] = useState(TIP_W);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
      setSizes({
        label: tokenSize(el, "--heat-label-col", 32),
        gap: tokenSize(el, phone ? "--heat-gap-phone" : "--heat-gap", phone ? 1 : 2),
        cell: tokenSize(el, phone ? "--heat-cell-height-phone" : "--heat-cell-height", phone ? 18 : 22),
      });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [phone]);

  const { label, gap, cell } = sizes;
  const cellW = Math.max(1, (width - label - 23 * gap) / 24);
  const height = 7 * cell + 6 * gap + LABEL_ROW;
  const max = heatMax(history.heat);
  const everyth = phone ? 6 : 3;
  const foot = heatFoot(history.firstDay, nowMs);
  const x = (hour: number) => label + hour * (cellW + gap);
  const y = (row: number) => row * (cell + gap);
  const shown = hover ? { weekday: HEAT_DAYS[hover.row]!, hour: hover.hour, dollars: history.heat[hover.row]?.[hover.hour] ?? 0 } : null;
  const tipWords = shown ? heatTip(shown.weekday, shown.hour, shown.dollars) : "";

  // The tip's width from its words, measured before it paints.
  useLayoutEffect(() => {
    const t = tipText.current;
    if (!t || typeof t.getComputedTextLength !== "function") return;
    const next = Math.max(TIP_W, Math.ceil(t.getComputedTextLength() + 2 * TIP_PAD));
    setTipNeed((cur) => (cur === next ? cur : next));
  }, [tipWords]);

  const tipW = Math.min(tipNeed, width);
  const tipX = hover ? Math.max(0, Math.min(width - tipW, x(hover.hour) - tipW / 2)) : 0;
  const tipY = hover ? (hover.row < 2 ? y(hover.row) + cell + 6 : y(hover.row) - TIP_H - 6) : 0;

  return (
    <div>
      <div className={styles.heat} ref={host}>
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Estimated cost by weekday and hour, last 30 days">
          {HEAT_DAYS.map((weekday, row) => (
            <g key={weekday}>
              <text x={0} y={y(row) + cell / 2 + 4} className={styles.axisText}>
                {DAY_LABEL[weekday]}
              </text>
              {HOURS.map((hour) => {
                const dollars = history.heat[row]?.[hour] ?? 0;
                return (
                  <rect
                    key={hour}
                    x={x(hour)}
                    y={y(row)}
                    width={cellW}
                    height={cell}
                    rx={2}
                    className={styles.cell}
                    data-step={heatStep(dollars, max)}
                    data-hover={hover?.row === row && hover.hour === hour ? "" : undefined}
                    onPointerEnter={() => setHover({ row, hour })}
                    onPointerLeave={() => setHover((cur) => (cur?.row === row && cur.hour === hour ? null : cur))}
                  />
                );
              })}
            </g>
          ))}
          {HOURS.filter((h) => h % everyth === 0).map((hour) => (
            <text key={hour} x={x(hour)} y={height - 4} className={styles.axisText}>
              {pad(hour)}
            </text>
          ))}
          {shown ? (
            <g transform={`translate(${tipX} ${tipY})`} className={styles.tip} role="tooltip" data-testid="heat-tip">
              <rect width={tipW} height={TIP_H} rx={6} className={styles.tipBg} />
              <text ref={tipText} x={TIP_PAD} y={18} className={styles.tipText}>
                {tipWords}
              </text>
            </g>
          ) : null}
        </svg>
      </div>
      <div className={styles.foot}>
        <span>{foot}</span>
        <span className={styles.key} aria-hidden="true">
          <span className={styles.keyText}>Less</span>
          {KEY_STEPS.map((s) => (
            <span key={s} className={styles.keyCell} data-step={s} />
          ))}
          <span className={styles.keyText}>More</span>
        </span>
      </div>
    </div>
  );
}
