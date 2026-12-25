import { Icon } from "./Icon";
import styles from "./FolderMark.module.css";

/**
 * A folder's mark (docs/specs/2026-12-06-project-folders-on-home.md, The folder mark): the folder icon in secondary
 * ink, in an outline square of 13 of the large project mark's 16 units, the square the project icons' ink keeps to
 * (docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md). A project's mark has colour and no square, so it
 * never reads as one. It stands in a large `MarkSlot`, at the slot's left edge. Decorative: the folder's name is always
 * beside it. `lg` is the phone's folder card: a filled square as tall as the name and the counts, with no slot.
 */
export function FolderMark({ size = "md", className }: { size?: "lg" | "md"; className?: string }) {
  return (
    <span className={[styles.mark, className].filter(Boolean).join(" ")} data-size={size} aria-hidden="true">
      <Icon name="navigation.folder" size={size === "lg" ? "2xl" : "md"} />
    </span>
  );
}
