import { Icon } from "./Icon";
import styles from "./FolderMark.module.css";

/**
 * A folder's mark on Home (docs/specs/2026-12-06-project-folders-on-home.md, The folder mark): the folder icon in
 * secondary ink, in an outline square the size of the large project mark. A project's mark has colour and no square, so
 * it never reads as one. Decorative: the folder's name is always beside it.
 */
export function FolderMark({ className }: { className?: string }) {
  return (
    <span className={[styles.mark, className].filter(Boolean).join(" ")} aria-hidden="true">
      <Icon name="navigation.folder" />
    </span>
  );
}
