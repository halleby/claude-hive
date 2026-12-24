import type { PendingPlacement } from "./PendingCard";
import { Icon } from "./ui/Icon";
import styles from "./PendingCard.module.css";

/**
 * The lamp in front of what waits for you, in a chat: the hand on the needs-you lamp, the one lit thing on the card page
 * while a question waits. Decorative: the question's own words say what it is. A Home entry has its own.
 */
export function Lamp({ placement }: { placement: PendingPlacement }) {
  if (placement !== "chat") return null;
  return (
    <span className={styles.lamp} aria-hidden="true">
      <Icon name="badges.needs-you" />
    </span>
  );
}
