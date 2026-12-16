import type { ReactNode } from "react";
import styles from "./MarkSlot.module.css";

interface Props {
  /** The mark's size, which sets the slot's width: 24px (`lg`), 20px (`md`) or 16px (`sm`). */
  size: "lg" | "md" | "sm";
  /** The caller's class: it gives the slot the name's font, when the slot doesn't inherit it. */
  className?: string;
  /** The one mark: a `ProjectMark`, a `FolderMark` or the picker's button. */
  children: ReactNode;
}

/**
 * Where a mark stands by a name (docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md): a box of no height,
 * as wide as the mark, on the name's baseline and raised to the name's centre, `--project-mark-name-centre`, worked out
 * in the slot's own font. The mark hangs from it, its centre on that line whatever its height, so the slot never sets
 * the row's height. The row around it puts the name on the baseline too: `align-items: baseline` on a flex row, or
 * `align-self: baseline` on the name in a grid. A name that wraps keeps the mark on its first line.
 */
export function MarkSlot({ size, className, children }: Props) {
  return (
    <span className={[styles.slot, className].filter(Boolean).join(" ")} data-mark-slot="" data-size={size}>
      {children}
    </span>
  );
}
