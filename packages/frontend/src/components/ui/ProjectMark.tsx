import { useId, useMemo } from "react";
import type { ProjectColor, ProjectIcon } from "@hive/shared";
import { styledProjectIcon } from "../../icons/icons";
import { useIconStyleSet, type IconStyleSet } from "../../icons/iconStyle";
import { withUniqueIds } from "./Icon";
import styles from "./ProjectMark.module.css";

interface Props {
  color: ProjectColor;
  icon: ProjectIcon;
  /** 24px (the default), 20px or 16px. The icon fills it. */
  size?: "lg" | "md" | "sm";
  /**
   * Where the drawing sits in its box: `"start"` (the default) moves its ink to the box's left edge, so the mark lines
   * up with the column it starts; `"centre"` keeps it centred, as the picker's icon grid draws it.
   */
  ink?: "start" | "centre";
  className?: string;
}

/**
 * The icon's drawing, moved left by its ink edge for `"start"`: the edge scripts/size-project-icons.mjs measured, in
 * the 16 units of its file. An icon this page doesn't know takes the folder's edge, as it takes its drawing.
 */
function placedMarkup(icon: string, ink: "start" | "centre", set: IconStyleSet | null): string {
  const { markup, left } = styledProjectIcon(icon, set);
  if (ink === "centre") return markup;
  return `<g transform="translate(${-left} 0)">${markup}</g>`;
}

/**
 * A project's mark: its icon in two tones of its colour, with no block behind it. Decorative: the project's name is
 * always beside it, or holds it as its label. An icon this page doesn't know, such as one from a newer hive, shows as
 * a folder. `data-icon` carries the project's own id, for tests and the tester. The box keeps its size whatever `ink`
 * says, so the name beside it stays where it is.
 */
export function ProjectMark({ color, icon, size = "lg", ink = "start", className }: Props) {
  const suffix = useId().replace(/[^A-Za-z0-9_-]/g, "");
  // The style Settings' Icon style picked, where this computer has its set: else the icon as it always was
  const set = useIconStyleSet();
  const html = useMemo(() => ({ __html: withUniqueIds(placedMarkup(icon, ink, set), suffix) }), [icon, ink, set, suffix]);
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
        // The repo's own icon files, or this computer's own drawings of them, inlined at build time; icons.test.ts
        // and scripts/pika-icons.mjs limit what they may hold
        dangerouslySetInnerHTML={html}
      />
    </span>
  );
}
