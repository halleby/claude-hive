// The pairing code (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Settings: Remote access): `uqr` encodes the link
// into a grid of modules and a React SVG draws it, so no SVG string is ever injected into the page.
import { useMemo } from "react";
import { encode } from "uqr";
import styles from "./QrCode.module.css";

/** Modules of quiet zone around the code, which a phone camera needs to find its edges. */
export const QUIET_ZONE = 2;

interface Props {
  link: string;
  /** What the code opens, for screen readers. */
  label?: string;
}

export function QrCode({ link, label = "Pairing code: the one-time link" }: Props) {
  const { size, path } = useMemo(() => {
    const grid = encode(link, { border: 0, ecc: "M" }).data;
    // One path of unit squares: a run of dark modules in a row is one rectangle.
    let d = "";
    grid.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (!row[x]) {
          x += 1;
          continue;
        }
        let end = x;
        while (end < row.length && row[end]) end += 1;
        d += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${end - x}v1h${x - end}z`;
        x = end;
      }
    });
    return { size: grid.length, path: d };
  }, [link]);
  const full = size + 2 * QUIET_ZONE;
  return (
    <svg
      className={styles.code}
      viewBox={`0 0 ${full} ${full}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <rect className={styles.background} x={0} y={0} width={full} height={full} />
      <path className={styles.modules} d={path} />
    </svg>
  );
}
