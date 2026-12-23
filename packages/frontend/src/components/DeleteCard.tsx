import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { CardDetail } from "@hive/shared";
import { api } from "../api/client";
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
 * Delete card on the card page: the confirm row the ☰ menu's Delete card opens, naming what goes. A clean delete goes back to the
 * board; one that left something in git says what (docs/specs/2026-11-27-delete-a-card.md).
 */
export function DeleteCard({ detail, gone, confirming, onClose, onRefresh, onBusy }: Props) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [left, setLeft] = useState<string[] | null>(null);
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

  // Deleted elsewhere: back to the board. This tab's own delete decides for itself once its answer is in, since the
  // card.deleted event usually arrives before the answer that lists what was left behind.
  useEffect(() => {
    if (gone && left === null && !deleting) navigate("/board");
  }, [gone, left, deleting, navigate]);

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
      const result = await api.deleteCard(detail.id, goes.map((entry) => entry.id));
      if (!here.current) return;
      if (result.left.length > 0) setLeft(result.left);
      else navigate("/board");
    } catch (err) {
      if (!here.current) return;
      setError(err instanceof Error ? err.message : "Could not delete the card.");
      setDeleting(false);
      onBusy?.(false);
      onRefresh?.();
    }
  }

  if (left) {
    return (
      <div className={styles.panel} role="status">
        <p>Deleted. Left behind, to clean up by hand:</p>
        <ul className={styles.left}>
          {left.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <Link to="/board">Back to the board</Link>
      </div>
    );
  }

  if (!confirming) return null;

  return (
    <div className={styles.panel} role="group" aria-label="Delete this card" data-takes-escape>
      <p>{deleteQuestion(detail, "page", goes)}</p>
      <ChainList deletedWith={deletedWith} ownProjectId={detail.projectId} />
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
