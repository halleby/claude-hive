import { Icon } from "./Icon";
import styles from "./FolderMark.module.css";

/**
 * A folder's mark (docs/specs/2026-12-06-project-folders-on-home.md, The folder mark): the folder icon in secondary
 * ink, in an outline square of 13 of the large project mark's 16 units, the square the project icons' ink keeps to
 * (docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md). A project's mark has colour and no square, so it
 * never reads as one. It stands in a large `MarkSlot`, at the slot's left edge. Decorative: the folder's name is always
 * beside it.
 */
export function FolderMark({ className }: { className?: string }) {
  return (
    <span className={[styles.mark, className].filter(Boolean).join(" ")} aria-hidden="true">
      <Icon name="navigation.folder" size="md" />
    </span>
  );
}
