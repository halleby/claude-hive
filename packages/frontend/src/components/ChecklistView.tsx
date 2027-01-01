import type { CardResultView, ChecklistItem, ChecklistStatus } from "@hive/shared";
import { Icon } from "./ui/Icon";
import styles from "./ChecklistView.module.css";

const LABELS: Record<ChecklistStatus, string> = {
  completed: "Done",
  in_progress: "In progress",
  pending: "Waiting",
};

/** The steps outside the repo that wait for your yes or run after the landing: what the checklist adds after its items. */
export function checklistSteps(result: CardResultView | null | undefined) {
  return (result?.steps ?? []).filter((step) => step.when === "yes" || step.when === "after");
}

/**
 * The developer's checklist, then each step outside the repo that doesn't run in Build. The steps come from the card's
 * result (`CardDetail.result`), never from the session's task list.
 *
 * `running` is whether the developer's turn runs right now. The item in progress has the working loader only then: on
 * a stopped or paused card it is where the work stands, marked with a still ring in ink, since nothing is working.
 */
export function ChecklistView({ items, result, running = true }: { items: ChecklistItem[]; result?: CardResultView | null; running?: boolean }) {
  const steps = checklistSteps(result);
  return (
    <ul className={styles.list}>
      {items.map((item, index) => (
        // A TodoWrite item has no id: keyed apart from task ids, so "1" and the item at index 1 never collide.
        <li
          key={item.id !== null ? `id:${item.id}` : `at:${index}`}
          className={styles.item}
          data-status={item.status}
          data-still={item.status === "in_progress" && !running ? "" : undefined}
        >
          {/* The mark: a drawn ring while waiting, the working loader in progress (a still ring in ink when no turn
              runs), the accept check when done. */}
          <span className={styles.mark} aria-hidden="true">
            {item.status === "completed" ? <Icon name="laneActions.accept" size="md" /> : null}
            {item.status === "in_progress" && running ? <Icon name="badges.working" size="md" /> : null}
          </span>
          <span className={styles.hidden}>{LABELS[item.status]}: </span>
          <span className={styles.text}>{item.text}</span>
        </li>
      ))}
      {steps.map((step) => (
        <li key={`step:${step.key}`} className={styles.item} data-status="step">
          <span className={styles.mark} aria-hidden="true">
            <Icon name="badges.limit-wait" size="md" />
          </span>
          <span className={styles.text}>
            {step.name}{" "}
            <span className={styles.stepNote}>
              {step.when === "yes" ? "Waits for your yes, in Try it." : "Runs after the landing, in Ship."}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
