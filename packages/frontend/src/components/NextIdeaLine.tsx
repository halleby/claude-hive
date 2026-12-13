import { Link, useLocation } from "react-router";
import type { NextIdea } from "@hive/shared";
import { fromHome } from "./fromForYou";
import styles from "./NextIdeaLine.module.css";

/**
 * A project's next idea in Next, under its heading on Home (docs/changelog/2026-12-12-up-next.md,
 * docs/specs/2026-12-12-next-on-its-own-page.md): "Next:" in quiet words, then the idea's title, which opens its card
 * and goes back to Home after a lane action. The reason is the link's title. The desktop's column and the phone's By
 * project headings both draw it.
 */
export function NextIdeaLine({ idea }: { idea: NextIdea }) {
  const { pathname, search } = useLocation();
  return (
    <p className={styles.next}>
      <span className={styles.label}>Next:</span>{" "}
      <Link
        to={`/cards/${idea.cardId}`}
        state={fromHome(pathname + search)}
        className={styles.link}
        title={idea.reason ?? undefined}
      >
        {idea.title}
      </Link>
    </p>
  );
}
