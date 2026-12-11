import { useId, useMemo } from "react";
import type { ProjectColor, ProjectIcon } from "@hive/shared";
import { projectIconMarkup } from "../../icons/icons";
import { withUniqueIds } from "./Icon";
import styles from "./ProjectMark.module.css";

interface Props {
  color: ProjectColor;
  icon: ProjectIcon;
  /** 24px (the default), 20px or 16px. The icon fills it. */
  size?: "lg" | "md" | "sm";
  className?: string;
}

/**
 * A project's mark: its icon in two tones of its colour, with no block behind it. Decorative: the project's name is
 * always beside it, or holds it as its label. An icon this page doesn't know, such as one from a newer hive, shows as
 * a folder. `data-icon` carries the project's own id, for tests and the tester.
 */
export function ProjectMark({ color, icon, size = "lg", className }: Props) {
  const suffix = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const html = useMemo(() => ({ __html: withUniqueIds(projectIconMarkup(icon), suffix) }), [icon, suffix]);
  return (
    <span
      className={[styles.mark, className].filter(Boolean).join(" ")}
      data-project-color={color}
      data-size={size}
      aria-hidden="true"
    >
      <svg
        className={styles.icon}
        viewBox="0 0 16 16"
        focusable="false"
        data-size={size}
        data-icon={`projects.${icon}`}
        // The repo's own icon files, inlined at build time; icons.test.ts limits what they may hold
        dangerouslySetInnerHTML={html}
      />
    </span>
  );
}
