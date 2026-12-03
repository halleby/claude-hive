import { useCatchingUp } from "../api/catchingUp";
import styles from "./CatchingUpLine.module.css";

/**
 * The paired phone's "Catching up…" strip under the header: a reopened event stream has waited 2 s without opening,
 * so what the page shows may be old (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, The
 * "Catching up…" line). Still, with no status colour, since it isn't a card's state.
 */
export function CatchingUpLine() {
  const catchingUp = useCatchingUp();
  if (!catchingUp) return null;
  return (
    <p role="status" data-catching-up className={styles.line}>
      Catching up…
    </p>
  );
}
