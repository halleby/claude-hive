import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { CardDetail } from "@hive/shared";
import { api } from "../api/client";
import { showBinned } from "./binned";
import { backFromBin } from "./binText";
import { deleteQuestion } from "./deleteText";
import { ChainList } from "./WaitsForLine";
import { Button } from "./ui/Button";
import styles from "./DeleteCard.module.css";

interface Props {
  detail: CardDetail;
  /** The card was deleted, here or in another tab. */
  gone: boolean;
  /** The confirm row is open: the card's ☰ menu opens it. */
  confirming: boolean;
  /** The confirm row was dismissed: Cancel, Escape, or a delete that failed and was backed out of. */
  onClose: () => void;
  /**
   * Fetch the card again after a refused delete: the server refuses one whose ideas changed since the question was
   * drawn, and the question must then name them as they are now.
   */
  onRefresh?: () => void;
  /** The delete call started (true) or settled (false): the band greys ☰'s Park and Delete card meanwhile. */
  onBusy?: (busy: boolean) => void;
}

/**
 * Delete card on the card page: the confirm row the ☰ menu's Delete card opens, naming what goes
 * (docs/specs/2026-11-27-delete-a-card.md). The card goes to the bin for an hour, and you to the board, where a line
 * offers Undo (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md).
 */
export function DeleteCard({ detail, gone, confirming, onClose, onRefresh, onBusy }: Props) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The page may show another card by the time the answer is in: it then takes you nowhere.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  // What Delete does to the ideas that wait for this card: `goes` go with it, `stays` only lose the wait.
  const deletedWith = detail.deletedWith ?? { goes: [], stays: [] };
  const { goes } = deletedWith;

  // Deleted elsewhere: back to the board. This tab's own delete goes there once its answer is in, since the card.deleted
  // event usually arrives before the answer the board's Undo line is made from.
  useEffect(() => {
    if (gone && !deleting) navigate("/board");
  }, [gone, deleting, navigate]);

  function close() {
    setError(null);
    onClose();
  }

  useEffect(() => {
    if (!confirming || deleting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming, deleting, onClose]);

  async function remove() {
    setDeleting(true);
    setError(null);
    onBusy?.(true);
    try {
      const { entry } = await api.deleteCard(detail.id, goes.map((idea) => idea.id));
      if (!here.current) return;
      showBinned(entry);
      navigate("/board");
    } catch (err) {
      if (!here.current) return;
      setError(err instanceof Error ? err.message : "Could not delete the card.");
      setDeleting(false);
      onBusy?.(false);
      onRefresh?.();
    }
  }

  if (!confirming) return null;

  return (
    <div className={styles.panel} role="group" aria-label="Delete this card" data-takes-escape>
      <p>{deleteQuestion(detail, "page", goes)}</p>
      <ChainList deletedWith={deletedWith} ownProjectId={detail.projectId} />
      <p>{backFromBin(goes.length)}</p>
      <div className={styles.actions}>
        <Button compact variant="danger" disabled={deleting} onClick={() => void remove()}>
          {deleting ? "Deleting…" : "Delete"}
        </Button>
        <Button compact disabled={deleting} onClick={close}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
