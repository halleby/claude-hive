import type { ChecklistItem, ChecklistStatus } from "@hive/shared";
import { Icon } from "./ui/Icon";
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
          {/* The mark: a drawn ring while waiting, the working loader in progress, the accept check when done. */}
          <span className={styles.mark} aria-hidden="true">
            {item.status === "completed" ? <Icon name="laneActions.accept" size="md" /> : null}
            {item.status === "in_progress" ? <Icon name="badges.working" size="md" /> : null}
          </span>
          <span className={styles.hidden}>{LABELS[item.status]}: </span>
          <span className={styles.text}>{item.text}</span>
        </li>
      ))}
    </ul>
  );
}
