import type { ReactNode } from "react";
import styles from "./PanelHead.module.css";

interface Props {
  title: ReactNode;
  /** Beside the title: chips, a note, or the panel's own buttons. */
  children?: ReactNode;
  className?: string;
}

/** A panel's head with more in it than a title: `Panel`'s own head (the face, the height, the hairline), and what stands beside the title. */
export function PanelHead({ title, children, className }: Props) {
  return (
    <div className={[styles.head, className].filter(Boolean).join(" ")}>
      <h2 className={styles.title}>{title}</h2>
      {children}
    </div>
  );
}
