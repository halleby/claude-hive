import { Link } from "react-router";
import type { HeadingGrip } from "./HomeProjectHeading";
import { folderHref, needsYouTitle, type NeedsYou } from "./homeFolder";
import { FolderMark } from "./ui/FolderMark";
import { Icon } from "./ui/Icon";
import styles from "./FolderRow.module.css";

/** "13 projects · 4 in progress", "1 project · nothing in progress". */
export function folderCounts(projects: number, inProgress: number): string {
  const many = `${projects} ${projects === 1 ? "project" : "projects"}`;
  return `${many} · ${inProgress === 0 ? "nothing in progress" : `${inProgress} in progress`}`;
}

interface Props {
  name: string;
  /** What `?folder=` holds for it. */
  address: string;
  /** Its key, so the column finds the row to focus when you come out of the folder. */
  folderKey: string;
  /** How many of its projects the Projects filter shows, and their cards in progress. */
  projects: number;
  inProgress: number;
  /** What needs you in it, which lights the lamp; null for nothing. */
  needsYou: NeedsYou | null;
  /** The grip that moves the folder with all its projects; left out on the phone, and with fewer than two units. */
  grip?: HeadingGrip;
}

/**
 * A folder of projects at Home's top level (docs/specs/2026-12-06-project-folders-on-home.md, The column at `/`): the
 * grip in the gutter, as a project heading's, then one link that is the whole row and opens Home for the folder alone.
 * The lamp lights while something in it needs you. It has no Chat, Ideas or fold.
 */
export function FolderRow({ name, address, folderKey, projects, inProgress, needsYou, grip }: Props) {
  const counts = folderCounts(projects, inProgress);
  return (
    <div className={styles.row}>
      {grip ? (
        <button
          type="button"
          ref={grip.ref}
          className={styles.grip}
          aria-label={grip.label ?? `Move the ${name} folder`}
          title={grip.title ?? "Drag to move the folder and all its projects"}
          aria-describedby={grip.describedBy}
          data-lifted={grip.lifted || undefined}
          onPointerDown={grip.onPointerDown}
          onKeyDown={grip.onKeyDown}
          onBlur={grip.onBlur}
        >
          <Icon name="controls.reorder" />
        </button>
      ) : null}
      <Link
        to={folderHref(address)}
        className={styles.link}
        data-folder-key={folderKey}
        aria-label={`Open ${name}: ${counts}${needsYou ? ", needs you" : ""}`}
      >
        <FolderMark className={styles.mark} />
        <span className={styles.text}>
          <span className={styles.name}>{name}</span>
          <span className={styles.counts}>{counts}</span>
        </span>
        {needsYou ? (
          <span className={styles.lamp} title={needsYouTitle(needsYou)} data-lamp="">
            <Icon name="badges.needs-you" size="md" />
          </span>
        ) : null}
        <span className={styles.open}>
          <Icon name="controls.open" />
        </span>
      </Link>
    </div>
  );
}
