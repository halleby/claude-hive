import type { ChecklistItem, ChecklistStatus } from "@hive/shared";
import styles from "./ChecklistView.module.css";

const LABELS: Record<ChecklistStatus, string> = {
  completed: "Done",
  in_progress: "In progress",
  pending: "Waiting",
};

export function ChecklistView({ items }: { items: ChecklistItem[] }) {
  return (
    <ul className={styles.list}>
      {items.map((item, index) => (
        // A TodoWrite item has no id: keyed apart from task ids, so "1" and the item at index 1 never collide.
        <li key={item.id !== null ? `id:${item.id}` : `at:${index}`} className={styles.item} data-status={item.status}>
          {/* The mark is drawn in CSS from data-status: a ring, a pulsing dot, a filled circle with a check. */}
          <span className={styles.mark} aria-hidden="true" data-pulse={item.status === "in_progress" ? "" : undefined} />
          <span className={styles.hidden}>{LABELS[item.status]}: </span>
          <span className={styles.text}>{item.text}</span>
        </li>
      ))}
    </ul>
  );
}
