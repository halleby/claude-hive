import { PROJECT_ICONS, type ProjectColor, type ProjectIcon } from "@hive/shared";
import { Icon } from "./Icon";
import styles from "./ProjectMark.module.css";

interface Props {
  color: ProjectColor;
  icon: ProjectIcon;
  /** 24px with a 16px icon (the default), 20px with 14px, 16px with 12px. */
  size?: "lg" | "md" | "sm";
  className?: string;
}

const KNOWN = new Set<string>(PROJECT_ICONS.map((i) => i.id));

/**
 * A project's mark: its icon on a square block of its colour
 * (docs/specs/2026-12-05-clearer-project-headings-without-the-dot.md). Decorative: the project's name is always beside
 * it, or holds it as its label. An icon this page doesn't know, such as one from a newer hive, leaves the block plain.
 */
export function ProjectMark({ color, icon, size = "lg", className }: Props) {
  return (
    <span
      className={[styles.mark, className].filter(Boolean).join(" ")}
      data-project-color={color}
      data-size={size}
      aria-hidden="true"
    >
      {KNOWN.has(icon) ? <Icon name={`projects.${icon}`} size={size} /> : null}
    </span>
  );
}
