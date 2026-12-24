import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { BinEntry } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { showBinned, useBinned } from "./binned";
import { binnedWords } from "./binText";
import { clockTime } from "./usageTime";
import { Button } from "./ui/Button";
import styles from "./BinnedLine.module.css";

let leaving: ReturnType<typeof setTimeout> | undefined;

/**
 * After a Delete, on the Board and on Ideas: where the card is and until when, with Undo. It stays until you close it or
 * leave the page, or the card is out of the bin (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md).
 */
export function BinnedLine() {
  const entry = useBinned();
  useEffect(() => {
    clearTimeout(leaving);
    // A moment later, since React mounts a page twice while developing.
    return () => {
      leaving = setTimeout(() => showBinned(null), 0);
    };
  }, []);
  return entry ? <Line key={entry.card.id + entry.binnedAt} entry={entry} /> : null;
}

function Line({ entry }: { entry: BinEntry }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = () => {
    api.bin().then((entries) => {
      if (!entries.some((e) => e.card.id === entry.card.id)) showBinned(null);
    }, () => {});
  };
  // Restored or gone for good, here or in another tab.
  useHiveEvents((event) => {
    if (event.type !== "bin.updated") return;
    if (event.count === 0) return showBinned(null);
    check();
  });
  // Its hour may have run out while the stream was down.
  useStreamOpen(check);

  async function undo() {
    setBusy(true);
    setError(null);
    try {
      await api.restoreFromBin(entry.card.id);
      showBinned(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore it.");
      setBusy(false);
    }
  }

  return (
    <div className={styles.line}>
      <p className={styles.words} role="status">
        {binnedWords(entry)} in the bin until <span className={styles.time}>{clockTime(entry.goesAt)}</span>.
      </p>
      <div className={styles.actions}>
        <Button compact disabled={busy} onClick={() => void undo()}>
          {busy ? "Restoring…" : "Undo"}
        </Button>
        <Link to="/bin" className={styles.link}>
          Open the bin
        </Link>
        <Button compact variant="ghost" className={styles.close} disabled={busy} onClick={() => showBinned(null)}>
          Close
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
