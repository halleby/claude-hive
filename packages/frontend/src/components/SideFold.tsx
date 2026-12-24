import { useEffect, useId, useState, type ReactNode } from "react";
import { Icon } from "./ui/Icon";
import { Panel } from "./ui/Panel";
import styles from "./SideFold.module.css";

interface Props {
  title: string;
  /** What the closed row says after the title. */
  summary?: ReactNode;
  /** A mark before the count, such as the needs-you hand. */
  mark?: ReactNode;
  count: number;
  /** The row closes when this changes, such as the open chat. */
  closeOn: string | undefined;
  children: ReactNode;
}

/** A list of the project chat's side column on a stacked page: one row above the chat, closed until you open it. */
export function SideFold({ title, summary, mark, count, closeOn, children }: Props) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  useEffect(() => setOpen(false), [closeOn]);
  return (
    <Panel className={styles.fold}>
      <h2 className={styles.foldTitle}>
        <button type="button" className={styles.foldHead} aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((was) => !was)}>
          <Icon name="controls.fold" className={styles.chevron} />
          {title}
          <span className={styles.foldSummary}>{summary}</span>
          {mark}
          <span className={styles.foldCount}>{count}</span>
        </button>
      </h2>
      <div id={bodyId} className={styles.foldBody} hidden={!open}>
        {open ? children : null}
      </div>
    </Panel>
  );
}
