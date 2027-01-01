import type { ReactNode } from "react";
import type { LaneActionState } from "@hive/shared";
import { Button } from "./ui/Button";
import styles from "./LaneActionButtons.module.css";

interface Props {
  actions: readonly LaneActionState[];
  press: (action: LaneActionState) => unknown;
  /** A call pressed in this place is running: every button waits for it. */
  busy: boolean;
  /** The lane bar's small buttons; next to Send they are full size. */
  compact?: boolean;
  /**
   * A question or permission waits: no button is drawn as primary, so the question is the one lit thing. They still
   * press, and an action that asks first still asks.
   */
  quiet?: boolean;
  /** The action that starts a second row, each row's buttons then as wide as each other. Left out, or first, they are one row. */
  secondRow?: LaneActionState["id"];
  /** One more control in the one row, before Pause: the lane bar's More, which holds the ways back. */
  extra?: ReactNode;
}

/** A place's lane-action buttons, in the list's order, Pause at the row's end: greyed with their reason as a tooltip, the primary one styled so. */
export function LaneActionButtons({ actions, press, busy, compact, quiet = false, secondRow, extra }: Props) {
  if (actions.length === 0) return null;
  const button = (action: LaneActionState) => (
    <Button
      key={action.id}
      compact={compact}
      className={action.id === "pause" ? styles.last : undefined}
      icon={`laneActions.${action.id}`}
      variant={action.primary && !quiet ? "primary" : undefined}
      disabled={busy || !action.enabled}
      title={action.reason ?? undefined}
      onClick={() => void press(action)}
    >
      {action.label}
    </Button>
  );
  const at = secondRow ? actions.findIndex((action) => action.id === secondRow) : -1;
  if (at < 1) {
    // Pause stays last, at the row's end, so the extra control stands before it.
    const end = actions.findIndex((action) => action.id === "pause");
    const before = end < 0 || extra === undefined ? actions : actions.slice(0, end);
    return (
      <div className={styles.buttons} data-lane-buttons="">
        {before.map(button)}
        {extra}
        {actions.slice(before.length).map(button)}
      </div>
    );
  }
  return (
    <div className={styles.rows}>
      <div className={styles.buttons} data-even>{actions.slice(0, at).map(button)}</div>
      <div className={styles.buttons} data-even>{actions.slice(at).map(button)}</div>
    </div>
  );
}

/**
 * The line under a place's buttons: why its action is greyed, then the place's own error for a refused press.
 */
export function LaneActionNote({ reason, error }: { reason: string | null; error: string | null }) {
  if (!reason && !error) return null;
  return (
    <>
      {reason ? (
        <p className={styles.reason}>
          {reason}
        </p>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
