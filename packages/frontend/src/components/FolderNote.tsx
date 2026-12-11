import { Link } from "react-router";
import styles from "./FolderNote.module.css";

/**
 * The line over Home's list inside a folder, on the desktop and on a phone's By status: it says the list is only that
 * folder's, how many entries wait in other projects, and the way back (docs/specs/2026-12-06-project-folders-on-home.md).
 */
export function FolderNote({
  name,
  outsideEntries,
  empty,
  className,
}: {
  name: string;
  /** How many of Home's entries are in the other shown projects. */
  outsideEntries: number;
  /** Nothing in the folder waits for you. */
  empty: boolean;
  className?: string;
}) {
  return (
    <div className={[styles.note, className].filter(Boolean).join(" ")}>
      <p>
        Only {name}.{" "}
        {outsideEntries > 0 ? (
          <>
            <span className={styles.more}>{outsideEntries} more</span> {outsideEntries === 1 ? "waits" : "wait"} for you in
            other projects.{" "}
          </>
        ) : null}
        <Link to="/" className={styles.back}>
          Back to Home
        </Link>
      </p>
      {empty ? <p>Nothing in {name} waits for you.</p> : null}
    </div>
  );
}
