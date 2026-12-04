import { useEffect, useRef } from "react";
import type { LaneActionState } from "@hive/shared";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import styles from "./ConfirmRow.module.css";

interface Props {
  /** The action waiting for your say: its `confirm` line is asked, its label is the button that does it. */
  action: LaneActionState;
  onConfirm: () => void;
  onCancel: () => void;
  /** A call is running: both buttons wait, and Escape does nothing. */
  busy?: boolean;
  /**
   * The row takes focus when it appears, so the Enter that opened it presses nothing more: Home's collapsed row opens
   * it from its own button (docs/specs/2026-12-04-collapsed-entries-on-home.md, The main action).
   */
  takeFocus?: boolean;
}

/**
 * The confirm row for a lane action its session says to wait on (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md,
 * The confirmation): the hand and the line from `laneActions`, the action's own label (with its icon) as the primary
 * button, and Cancel. Escape cancels. The card page and Home draw the same row.
 */
export function ConfirmRow({ action, onConfirm, onCancel, busy = false, takeFocus = false }: Props) {
  const row = useRef<HTMLDivElement>(null);
  // Only when the row appears: a later change of the prop moves nothing.
  const focusNow = useRef(takeFocus);
  useEffect(() => {
    if (focusNow.current) row.current?.focus();
  }, []);

  useEffect(() => {
    if (busy) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div
      ref={row}
      className={styles.row}
      role="group"
      aria-label={`Confirm ${action.label}`}
      tabIndex={takeFocus ? -1 : undefined}
      data-takes-escape
    >
      <p className={styles.line}>
        <Icon name="badges.needs-you" size="md" className={styles.hand} />
        <span>{action.confirm}</span>
      </p>
      <div className={styles.actions}>
        <Button compact variant="primary" icon={`laneActions.${action.id}`} disabled={busy} onClick={onConfirm}>
          {action.label}
        </Button>
        <Button compact disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
