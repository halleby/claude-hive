// The hive's mark (docs/specs/2026-12-24-new-app-icon-splash-and-logo-for-hive.md, The mark in the page): the comb's
// three cells on Borealis' 192 grid, the whole comb in --color-logo and its top cell frosted, so it follows the skin
// and the theme. scripts/hive-icons/symbol.svg is the drawing's one source, which scripts/hive-icons.py turns into
// every icon file; HIVE_CELLS writes its points out, and HiveMark.test.tsx fails when the two differ.
// HiveCells is shared with the activity line's logo (docs/specs/2026-12-01-a-thinking-line-that-moves.md).
import { useId } from "react";
import styles from "./HiveMark.module.css";

/** The three cells in drawing order: top, left, right. The frosted one is the top cell. */
export const HIVE_CELLS: readonly { points: string; frost: boolean }[] = [
  { points: "96.00,45.30 117.22,57.55 117.22,82.05 96.00,94.30 74.78,82.05 74.78,57.55", frost: true },
  { points: "65.75,97.70 86.97,109.95 86.97,134.45 65.75,146.70 44.53,134.45 44.53,109.95", frost: false },
  { points: "126.25,97.70 147.47,109.95 147.47,134.45 126.25,146.70 105.03,134.45 105.03,109.95", frost: false },
];

/** The grid the cells are drawn on. */
export const HIVE_VIEWBOX = "0 0 192 192";

const STROKE = 8;

interface CellsProps {
  /** A class for each cell, in HIVE_CELLS' order, beside the mark's own paint: the activity line's turn. */
  cellClasses?: readonly (string | undefined)[];
}

/**
 * The comb's cells, to stand in an `<svg viewBox={HIVE_VIEWBOX}>`. A solid cell is a polygon, filled and stroked. A
 * frosted cell is a rect painted by the frost's gradient through a mask of the polygon, filled and stroked, so its
 * fill and its stroke carry one even frost with no stronger band where they overlap.
 */
export function HiveCells({ cellClasses = [] }: CellsProps) {
  // React's ids carry characters that don't belong in a url(#…), as ui/Icon.tsx says
  const id = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const frost = `hive-frost-${id}`;
  const mask = (i: number) => `hive-frosted-${id}-${i}`;
  return (
    <>
      <defs>
        <linearGradient id={frost} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="41" y2="151">
          <stop className={styles.frostTop} offset="0" />
          <stop className={styles.frostBottom} offset="1" />
        </linearGradient>
        {HIVE_CELLS.map((cell, i) =>
          cell.frost ? (
            <mask key={cell.points} id={mask(i)} maskUnits="userSpaceOnUse" x="0" y="0" width="192" height="192">
              {/* A mask reads light: white shows. It's no colour you see, so it takes no token. */}
              <polygon points={cell.points} fill="white" stroke="white" strokeWidth={STROKE} strokeLinejoin="round" />
            </mask>
          ) : null,
        )}
      </defs>
      {HIVE_CELLS.map((cell, i) =>
        cell.frost ? (
          <rect
            key={cell.points}
            className={cellClasses[i]}
            width="192"
            height="192"
            fill={`url(#${frost})`}
            mask={`url(#${mask(i)})`}
          />
        ) : (
          <polygon
            key={cell.points}
            className={[styles.cell, cellClasses[i]].filter(Boolean).join(" ")}
            points={cell.points}
            strokeWidth={STROKE}
            strokeLinejoin="round"
          />
        ),
      )}
    </>
  );
}

export function HiveMark() {
  return (
    <svg className={styles.mark} viewBox={HIVE_VIEWBOX} aria-hidden="true" focusable="false">
      <HiveCells />
    </svg>
  );
}
