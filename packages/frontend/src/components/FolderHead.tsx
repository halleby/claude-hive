import { folderCounts } from "./FolderRow";
import { needsYouTitle, type NeedsYou } from "./homeFolder";
import { ButtonLink } from "./ui/Button";
import { FolderMark } from "./ui/FolderMark";
import styles from "./FolderHead.module.css";

interface Props {
  name: string;
  /** The id of the folder's name, the `h2` the column's label follows. */
  headingId?: string;
  /** How many of its projects the Projects filter shows, and their cards in progress. */
  projects: number;
  inProgress: number;
  /** What needs you outside the folder, which gives All projects its asking form; null for nothing. */
  outside: NeedsYou | null;
}

/**
 * The top of Home for one folder (docs/specs/2026-12-06-project-folders-on-home.md, Home for one folder): All projects,
 * back to all of Home, in its asking form while something outside the folder needs you; then the folder's mark, name
 * and counts. All projects carries `data-folder-back`, so the column can put the focus on it.
 */
export function FolderHead({ name, headingId, projects, inProgress, outside }: Props) {
  const title = outside ? needsYouTitle(outside) : undefined;
  return (
    <div className={styles.head}>
      <ButtonLink
        size="sm"
        icon="navigation.back"
        asking={outside !== null}
        to="/"
        title={title}
        data-folder-back=""
      >
        All projects
      </ButtonLink>
      <div className={styles.title}>
        <FolderMark className={styles.mark} />
        <div className={styles.text}>
          <h2 id={headingId} className={styles.name}>
            {name}
          </h2>
          <span className={styles.counts}>{folderCounts(projects, inProgress)}</span>
        </div>
      </div>
    </div>
  );
}
