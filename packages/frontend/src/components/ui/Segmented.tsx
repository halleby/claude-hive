import type { HTMLAttributes, ReactNode } from "react";
import styles from "./Segmented.module.css";

interface Props extends HTMLAttributes<HTMLDivElement> {
  /** The group's name, such as "Board layout". */
  label: string;
  /** Its `Button`s, each with `aria-pressed`. */
  children: ReactNode;
}

/**
 * The cockpit's segmented control: a group of pressed buttons (By lane / By project, Settings' theme) in one hairline
 * box. The pressed one is selected, surface-3 with ink at 600: Button.module.css selects on `data-segmented`, so the
 * buttons keep their `aria-pressed`.
 */
export function Segmented({ label, children, className, ...rest }: Props) {
  return (
    <div {...rest} role="group" aria-label={label} className={[styles.segmented, className].filter(Boolean).join(" ")} data-segmented>
      {children}
    </div>
  );
}
