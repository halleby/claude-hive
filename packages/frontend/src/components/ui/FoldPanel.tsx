import { Fragment, useId, type ReactNode } from "react";
import { type SummaryPart } from "../foldSummaries";
import { useOpenFolds } from "../openFolds";
import { Icon } from "./Icon";
import styles from "./FoldPanel.module.css";

export type { SummaryPart };

interface Props {
  /** The `<lane>:<panel>` key the open state is kept under. */
  id: string;
  title: string;
  summary: SummaryPart[];
  children: ReactNode;
}

/**
 * A panel folded to one line (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Folds): the head is one
 * button holding a chevron, the title and a one-line summary; open, the body shows under it. Whether it is open is
 * kept in this browser, per key.
 */
export function FoldPanel({ id, title, summary, children }: Props) {
  const { isOpen, toggle } = useOpenFolds();
  const open = isOpen(id);
  const bodyId = useId();
  return (
    <section className={styles.fold} data-open={open ? "" : undefined}>
      <button
        type="button"
        className={styles.head}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => toggle(id)}
      >
        <span className={styles.chevron} data-open={open ? "true" : "false"}>
          <Icon name="controls.fold" />
        </span>
        <span className={styles.title}>{title}</span>
        {summary.length > 0 ? (
          <span className={styles.summary}>
            {summary.map((part, i) => (
              <Fragment key={i}>
                {i > 0 ? " · " : null}
                {part.map((piece, j) =>
                  typeof piece === "number" ? (
                    <span key={j} className={styles.num}>
                      {piece}
                    </span>
                  ) : (
                    <Fragment key={j}>{piece}</Fragment>
                  ),
                )}
              </Fragment>
            ))}
          </span>
        ) : null}
      </button>
      <div id={bodyId} className={styles.body} hidden={!open}>
        {open ? children : null}
      </div>
    </section>
  );
}
