import type { HTMLAttributes } from "react";
import styles from "./Badge.module.css";

export type BadgeTone = "needs-you" | "working" | "stopped" | "versions" | "done" | "neutral";

interface Props extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** 20px high instead of 24px: in a tile, a mini tile or a line of text. */
  size?: "md" | "sm";
  /**
   * The mark alone, 20 × 20 (Board's Compact): the word, given as the children, becomes the pill's accessible name and
   * its tooltip, and nothing but the mark shows. An `aria-label` or `title` of the caller's wins.
   */
  markOnly?: boolean;
}

/**
 * The status pill: a mark drawn from its tone (● needs you, ▶ working, ■ stopped, ◆ versions, ○ done; none for
 * neutral), a sentence-case word and the state's tint. The mark is CSS, never text, so the word stays the pill's name.
 */
export function Badge({ tone = "neutral", size = "md", markOnly = false, children, className, ...rest }: Props) {
  const classes = [styles.badge, className].filter(Boolean).join(" ");
  if (markOnly) {
    const word = typeof children === "string" ? children : undefined;
    return <span role="img" aria-label={word} title={word} {...rest} className={classes} data-tone={tone} data-mark-only />;
  }
  return (
    <span {...rest} className={classes} data-tone={tone} data-size={size === "sm" ? "sm" : undefined}>
      {children}
    </span>
  );
}
