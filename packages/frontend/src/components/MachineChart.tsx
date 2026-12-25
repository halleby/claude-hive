import { useEffect, useRef, useState } from "react";
import { MACHINE_KEPT_MS } from "@hive/shared";
import { runsOf, type Point } from "./machine";
import { tokenSize } from "./usageHistory";
import { clockTime } from "./usageTime";
import styles from "./MachineChart.module.css";

// SVG coordinates, in the chart's own units: the gutter for "100%", and the room above and below the plot.
const GUTTER = 44;
const TOP = 8;
const BOTTOM = 22;
const RIGHT = 6;
const QUARTER = 15 * 60_000;
const FALLBACK = { w: 640, h: 140 };

const clock = (at: number) => clockTime(new Date(at).toISOString());

interface Props {
  name: string;
  points: readonly Point[];
  now: number;
  /** The point under the pointer or the finger, for the figure above the chart; null when it leaves. */
  onPoint: (point: Point | null) => void;
}

/** One figure over the last hour, from 0 to 100%, in one SVG. A gap in the log is a gap in the line. */
export function MachineChart({ name, points, now, onPoint }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(FALLBACK);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight || tokenSize(el, "--chart-height-sm", FALLBACK.h);
      if (w > 0) setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { w: W, h: H } = size;
  const plotW = Math.max(1, W - GUTTER - RIGHT);
  const plotH = Math.max(1, H - TOP - BOTTOM);
  const start = now - MACHINE_KEPT_MS;
  const x = (ms: number) => GUTTER + (Math.max(0, ms - start) / MACHINE_KEPT_MS) * plotW;
  const y = (percent: number) => TOP + plotH - (percent / 100) * plotH;
  const quarters: number[] = [];
  for (let t = Math.ceil(start / QUARTER) * QUARTER; t <= now; t += QUARTER) quarters.push(t);
  const picked = at === null ? undefined : points.find((p) => p.at === at);

  function pick(clientX: number | null) {
    let next: Point | null = null;
    if (clientX !== null && host.current) {
      const ms = start + ((clientX - host.current.getBoundingClientRect().left - GUTTER) / plotW) * MACHINE_KEPT_MS;
      for (const p of points) if (!next || Math.abs(p.at - ms) < Math.abs(next.at - ms)) next = p;
    }
    setAt(next?.at ?? null);
    onPoint(next);
  }

  return (
    <div
      className={styles.chart}
      ref={host}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerLeave={() => pick(null)}
      onPointerCancel={() => pick(null)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name} over the last hour`}>
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={GUTTER} x2={W - RIGHT} y1={y(v)} y2={y(v)} className={v === 0 ? styles.baseLine : styles.gridLine} />
            <text x={GUTTER - 8} y={y(v) + 4} textAnchor="end" className={styles.axisText}>
              {v}%
            </text>
          </g>
        ))}
        {quarters
          // A label too near an edge would be cut off.
          .filter((t) => x(t) > GUTTER + 16 && x(t) < W - 20)
          .map((t) => (
            <text key={t} x={x(t)} y={H - 4} textAnchor="middle" className={styles.axisText}>
              {clock(t)}
            </text>
          ))}
        {runsOf(points).map((run) =>
          run.length === 1 ? (
            <circle key={run[0]!.at} cx={x(run[0]!.at)} cy={y(run[0]!.percent)} r={2} className={styles.dot} />
          ) : (
            <polyline key={run[0]!.at} points={run.map((p) => `${x(p.at)},${y(p.percent)}`).join(" ")} className={styles.line} />
          ),
        )}
        {picked ? (
          <g data-testid="picked-point">
            <line x1={x(picked.at)} x2={x(picked.at)} y1={TOP} y2={TOP + plotH} className={styles.pickedLine} />
            <circle cx={x(picked.at)} cy={y(picked.percent)} r={4} className={styles.dot} />
          </g>
        ) : null}
      </svg>
    </div>
  );
}
