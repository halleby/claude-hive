import { useEffect, useState } from "react";
import { canDrop, dropQuestion, type CardDetail } from "@hive/shared";
import { api } from "../api/client";
import { ConfirmRow } from "./ConfirmRow";
import styles from "./DropCard.module.css";

interface Props {
  detail: CardDetail;
  /** The question is open: the card's ⋯ opens it. */
  open: boolean;
  /** The question was dismissed: Cancel, Escape, a drop that went through, or the card leaving Refine through Ship. */
  onClose: () => void;
  /** Drop's call started (true) or settled (false): the band greys ⋯'s items meanwhile. */
  onBusy: (busy: boolean) => void;
  /** Read the card again, once it's dropped. */
  reload: () => Promise<void> | void;
}

/**
 * Drop on the card page: the question ⋯'s Drop opens in the band, as Park asks its own
 * (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop). It names the card's branch and the ideas that go with it
 * and the ideas that stay, as `dropQuestion` words it. A refusal stays under the question; an idle question closes
 * when the card leaves Refine through Ship, and one whose call runs stays, since the move to Done arrives before the
 * answer.
 */
export function DropCard({ detail, open, onClose, onBusy, reload }: Props) {
  const [dropping, setDropping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const droppable = canDrop(detail.lane);
  const chain = detail.deletedWith ?? { goes: [], stays: [] };
  const question = dropQuestion(detail.title, detail.branch, chain.goes, chain.stays);
  const stale = open && !dropping && !droppable;

  useEffect(() => {
    if (stale) onClose();
  }, [stale, onClose]);

  useEffect(() => {
    if (!open) setError(null);
  }, [open]);

  async function drop() {
    setAsked(question);
    setDropping(true);
    setError(null);
    onBusy(true);
    try {
      await api.drop(detail.id, chain.goes.map((entry) => entry.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not drop the card.");
      setDropping(false);
      onBusy(false);
      return;
    }
    setDropping(false);
    onBusy(false);
    onClose();
    await reload();
  }

  if (!open || (!dropping && !droppable)) return null;

  return (
    <div className={styles.row}>
      <ConfirmRow
        action={{ id: "drop", label: "Drop", confirm: dropping && asked ? asked : question }}
        onConfirm={() => void drop()}
        onCancel={() => {
          setError(null);
          onClose();
        }}
        busy={dropping}
        busyLabel="Dropping…"
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
