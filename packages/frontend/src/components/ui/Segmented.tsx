import type { HTMLAttributes, ReactNode } from "react";
import styles from "./Segmented.module.css";

interface Props extends HTMLAttributes<HTMLDivElement> {
  /** The group's name, such as "Board layout". */
  label: string;
  /** Its `Button`s, each with `aria-pressed`, or each a `role="tab"` with `aria-selected` in a tab list. */
  children: ReactNode;
  /**
   * A group of pressed buttons by default. A tab list is the mockup viewer's bar of versions
   * (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md): its owner gives the tabs their roving
   * `tabIndex` and the ← → Home End keys, so the group's own toggles keep the browser's Tab order.
   */
  role?: "group" | "tablist";
}

/**
 * The cockpit's segmented control: a group of pressed buttons (By lane / By project, Settings' theme) in one hairline
 * box, or a tab list. The pressed or selected one is selected, surface-3 with ink at 600: Button.module.css selects on
 * `data-segmented`, so the buttons keep their `aria-pressed` or `aria-selected`.
 */
export function Segmented({ label, children, className, role = "group", ...rest }: Props) {
  return (
    <div {...rest} role={role} aria-label={label} className={[styles.segmented, className].filter(Boolean).join(" ")} data-segmented>
      {children}
    </div>
  );
}
