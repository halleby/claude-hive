import styles from "./UnreadDot.module.css";

interface Props {
  /** Its name, when it stands alone; left out where the control it sits in already says it, as Chat's label does. */
  label?: string;
  className?: string;
}

/**
 * The new-reply dot (docs/changelog/2026-12-12-project-chat-unread-replies.md): a project chat replied, and you haven't
 * had it in view since. Quiet by rule: a dot in the skin's accent, never a lamp, never a status colour. A chat that asks
 * shows the needs-you hand instead.
 */
export function UnreadDot({ label, className }: Props) {
  const classes = [styles.dot, className].filter(Boolean).join(" ");
  return label ? (
    <span className={classes} role="img" aria-label={label} title={label} />
  ) : (
    <span className={classes} aria-hidden="true" />
  );
}
