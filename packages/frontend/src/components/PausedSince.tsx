import { pausedTime } from "./waitWords";
import styles from "./PausedSince.module.css";

/** "Paused since 14:02", the time in mono (docs/specs/2026-12-04-pause-a-card.md). Reads as one line to screen readers. */
export function PausedSince({ since, className }: { since: string; className?: string }) {
  return (
    <span className={[styles.line, className].filter(Boolean).join(" ")}>
      Paused since <span className={styles.time}>{pausedTime(since)}</span>
    </span>
  );
}
