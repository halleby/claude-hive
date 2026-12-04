import type { HTMLAttributes } from "react";
import type { IconName } from "../../icons/icons";
import { Icon } from "./Icon";
import styles from "./Badge.module.css";

export type BadgeTone = "needs-you" | "working" | "stopped" | "versions" | "paused" | "done" | "neutral";

/** Each state's icon. The set has no Done badge, so Done takes the Done lane's circle check; neutral has none. */
const TONE_ICON: Record<BadgeTone, IconName | undefined> = {
  "needs-you": "badges.needs-you",
  working: "badges.working",
  stopped: "badges.stopped",
  versions: "badges.versions",
  paused: "badges.paused",
  done: "lanes.done",
  neutral: undefined,
};

interface Props extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** 20px high instead of 24px: in a tile, a mini tile or a line of text. */
  size?: "md" | "sm";
  /**
   * The icon alone, 20 × 20 (Board's Compact): the word, given as the children, becomes the pill's accessible name and
   * its tooltip, and nothing but the icon shows. An `aria-label` or `title` of the caller's wins.
   */
  markOnly?: boolean;
}

/**
 * The status pill: its tone's icon (a hand for needs you, a loader for working, an octagon for stopped, two branches
 * for versions, a circle check for done; none for neutral), a sentence-case word and the state's tint. The icon is
 * decorative and takes the pill's ink, so the word stays the pill's name.
 */
export function Badge({ tone = "neutral", size = "md", markOnly = false, children, className, ...rest }: Props) {
  const classes = [styles.badge, className].filter(Boolean).join(" ");
  const icon = TONE_ICON[tone];
  if (markOnly) {
    const word = typeof children === "string" ? children : undefined;
    return (
      <span role="img" aria-label={word} title={word} {...rest} className={classes} data-tone={tone} data-mark-only>
        {icon && <Icon name={icon} size="md" />}
      </span>
    );
  }
  return (
    <span {...rest} className={classes} data-tone={tone} data-size={size === "sm" ? "sm" : undefined}>
      {icon && <Icon name={icon} size={size === "sm" ? "sm" : "md"} />}
      {children}
    </span>
  );
}
