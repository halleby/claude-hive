import { useEffect } from "react";
import type { CardDetail } from "@hive/shared";
import { ConfirmRow } from "./ConfirmRow";
import { LaneActionNote } from "./LaneActionButtons";
import { actionOf, laneActionsFor, useLaneActionPress, useStillAsking } from "./laneActions";
import styles from "./ParkCard.module.css";

interface Props {
  detail: CardDetail;
  /** Pause was chosen in the card's ☰. */
  asked: boolean;
  /** The choice has been taken up: ☰ can choose again. */
  onClose: () => void;
  onMoved: () => void;
}

/**
 * Pause from the card's ☰, on a phone: the lane bar there holds only the buttons that move the card. It presses at
 * once, as the bar's Pause does, and asks first only on a queued card, in the band, where Park asks.
 */
export function PauseCard({ detail, asked, onClose, onMoved }: Props) {
  const { press, busy, error, confirming, confirm, cancel } = useLaneActionPress(detail.id, { onMoved });
  const actions = laneActionsFor(detail);
  const asking = useStillAsking(actions, confirming, cancel);
  const pause = actionOf(actions, "pause");

  useEffect(() => {
    if (!asked) return;
    onClose();
    if (pause?.enabled) void press(pause);
    // Only a new choice presses: the card's live updates change `pause` and `press` on every render.
  }, [asked]);

  if (!asking && !error) return null;
  return (
    <div className={styles.row}>
      {asking ? <ConfirmRow action={asking} busy={busy} onConfirm={() => void confirm()} onCancel={cancel} /> : null}
      <LaneActionNote reason={null} error={error} />
    </div>
  );
}
