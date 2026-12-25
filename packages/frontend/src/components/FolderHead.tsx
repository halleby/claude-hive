import { folderCounts } from "./FolderRow";
import { needsYouTitle, type NeedsYou } from "./homeFolder";
import { Link } from "react-router";
import { Icon } from "./ui/Icon";
import { FolderMark } from "./ui/FolderMark";
import { MarkSlot } from "./ui/MarkSlot";
import styles from "./FolderHead.module.css";

/** "Back to Home", or "Back to Home · 2 waiting" while cards or chats outside the folder wait for you: plain words. */
export function backToHomeText(outside: NeedsYou | null): string {
  const waiting = outside ? outside.cards.length + outside.chats.length : 0;
  return waiting > 0 ? `Back to Home · ${waiting} waiting` : "Back to Home";
}

interface Props {
  name: string;
  /** The id of the folder's name, the `h2` the column's label follows. */
  headingId?: string;
  /** How many of its projects the Projects filter shows, and their cards in progress. */
  projects: number;
  inProgress: number;
  /** Its cards you paused, which `inProgress` leaves out. */
  paused?: number;
  /** What needs you outside the folder, which gives Back to Home its asking form; null for nothing. */
  outside: NeedsYou | null;
}

/**
 * The top of Home for one folder (docs/specs/2026-12-06-project-folders-on-home.md, Home for one folder): Back to Home,
 * a plain link to all of Home with a count of what waits outside the folder, never lit; then the folder's mark, name
 * and counts. The link carries `data-folder-back`, so the column can put the focus on it.
 */
export function FolderHead({ name, headingId, projects, inProgress, paused = 0, outside }: Props) {
  const title = outside ? needsYouTitle(outside) : undefined;
  return (
    <div className={styles.head}>
      <Link to="/" className={styles.back} title={title} data-folder-back="">
        <Icon name="navigation.back" size="md" />
        {backToHomeText(outside)}
      </Link>
      <div className={styles.title}>
        <MarkSlot size="lg" className={styles.mark}>
          <FolderMark />
        </MarkSlot>
        <div className={styles.text}>
          <h2 id={headingId} className={styles.name}>
            {name}
          </h2>
          <span className={styles.counts}>{folderCounts(projects, { inProgress, paused })}</span>
        </div>
      </div>
    </div>
  );
}
