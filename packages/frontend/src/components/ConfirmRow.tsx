import { useCallback, useEffect, useRef } from "react";
import type { LaneActionState } from "@hive/shared";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { useFocusGivenBack } from "./focusGivenBack";
import styles from "./ConfirmRow.module.css";

interface Props {
  /**
   * What waits for your say: its `confirm` line is asked, its label is the button that does it. A lane action passes
   * itself; Park from ☰ passes `{ id: "park", label: "Park", confirm }` (docs/specs/2026-12-03-park-moves-into-the-card-s-menu.md).
   */
  action: Pick<LaneActionState, "label" | "confirm"> & { id?: LaneActionState["id"] };
  onConfirm: () => void;
  onCancel: () => void;
  /** A call is running: both buttons wait, and Escape does nothing. */
  busy?: boolean;
  /** What the button reads while `busy`, such as "Parking…"; left out, it keeps its label. */
  busyLabel?: string;
  /**
   * The row takes focus when it appears, so the Enter that opened it presses nothing more: Home's collapsed row opens
   * it from its own button (docs/specs/2026-12-04-collapsed-entries-on-home.md, The main action). Cancel gives it back.
   */
  takeFocus?: boolean;
}

/**
 * The confirm row for a lane action its session says to wait on (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md,
 * The confirmation): the hand and the line from `laneActions`, the action's own label (with its icon) as the primary
 * button, and Cancel. Escape cancels. The card page and Home draw the same row.
 */
export function ConfirmRow({ action, onConfirm, onCancel, busy = false, busyLabel, takeFocus = false }: Props) {
  const row = useRef<HTMLDivElement>(null);
  // Only when the row appears: a later change of the prop moves nothing.
  const focusNow = useRef(takeFocus);
  const giveBack = useFocusGivenBack();
  useEffect(() => {
    if (focusNow.current) row.current?.focus();
  }, []);

  const cancel = useCallback(() => {
    onCancel();
    if (focusNow.current) giveBack();
  }, [onCancel, giveBack]);

  useEffect(() => {
    if (busy) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, cancel]);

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
        <Button compact variant="primary" icon={action.id ? `laneActions.${action.id}` : undefined} disabled={busy} onClick={onConfirm}>
          {busy && busyLabel ? busyLabel : action.label}
        </Button>
        <Button compact disabled={busy} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
