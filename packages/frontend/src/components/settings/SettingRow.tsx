import type { ReactNode } from "react";
import styles from "./SettingRow.module.css";

/**
 * Settings' rows (docs/changelog/2027-01-02-settings-on-one-grid.md): a panel's settings, one under the other between
 * hairlines that run across the panel. Every name stands in one column and every control on one line beside it, the
 * same in every panel, and under each other where the panel is narrow. A `Switch` with `setting` keeps the same columns.
 */
export function SettingRows({ children }: { children: ReactNode }) {
  return <div className={styles.rows}>{children}</div>;
}

/** One row between two hairlines: a setting with a layout of its own, such as a `Switch` and what stands under it. */
export function SettingBlock({ children }: { children: ReactNode }) {
  return <div className={styles.block}>{children}</div>;
}

interface Props {
  /** The setting's name. Left out, what stands here belongs to the name above it, in a `SettingBlock`. */
  name?: string;
  /** The name's id, for the control it labels. */
  nameId?: string;
  /** The name is a heading: a panel's part rather than one setting. */
  heading?: boolean;
  /** What the control does, under it. */
  hint?: ReactNode;
  hintId?: string;
  /** Hidden on a stacked page and a phone. */
  deskOnly?: boolean;
  /** The control. */
  children: ReactNode;
}

export function SettingRow({ name, nameId, heading = false, hint, hintId, deskOnly = false, children }: Props) {
  const Name = heading ? "h3" : "span";
  return (
    <div className={name ? `${styles.block} ${styles.row}` : styles.row} data-desk-only={deskOnly || undefined}>
      {name ? (
        <Name id={nameId} className={styles.name}>
          {name}
        </Name>
      ) : null}
      <div className={styles.control} data-nameless={name ? undefined : ""}>
        {children}
        {hint ? (
          <p id={hintId} className={styles.hint}>
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}
