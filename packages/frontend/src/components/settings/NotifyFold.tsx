import { useId, type ReactNode } from "react";
import { useOpenFolds } from "../openFolds";
import { Icon } from "../ui/Icon";
import styles from "./NotifyFold.module.css";

interface Props {
  /** The key the open state is kept under, with the card page's folds (`useOpenFolds`). */
  id: string;
  title: string;
  /** One line that says how the fold stands while it is closed, and open. */
  summary: ReactNode;
  /** Open until you close it. The store holds open keys only, so a fold like this keeps a `:closed` key instead. */
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * A fold inside the Notifications panel: a hairline above it and a head that is one button: the title in the names'
 * column, a one-line summary on the controls' line, and a chevron at the row's end (right closed, down open). Whether
 * it is open is kept in this browser, like `FoldPanel`'s. The body is gone while it is closed, so what you typed in it
 * must live in the page that draws the fold.
 */
export function NotifyFold({ id, title, summary, defaultOpen = false, children }: Props) {
  const { isOpen, toggle } = useOpenFolds();
  const bodyId = useId();
  const key = defaultOpen ? `${id}:closed` : id;
  const open = defaultOpen ? !isOpen(key) : isOpen(key);
  return (
    <section className={styles.fold} data-open={open ? "" : undefined}>
      <button type="button" className={styles.head} aria-expanded={open} aria-controls={bodyId} onClick={() => toggle(key)}>
        <span className={styles.title}>{title}</span>
        <span className={styles.summary}>{summary}</span>
        <span className={styles.chevron} data-open={open ? "true" : "false"}>
          <Icon name="controls.fold" />
        </span>
      </button>
      <div id={bodyId} className={styles.body} hidden={!open}>
        {open ? children : null}
      </div>
    </section>
  );
}
