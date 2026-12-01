import type { HTMLAttributes, ReactNode } from "react";
import styles from "./Chip.module.css";

interface Props extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode;
  /** A value, such as a tool's name or a port: in mono. Words stay in the UI font. */
  mono?: boolean;
  /** `accent` for a marker such as "Recommended": an accent hairline with the accent's ink. */
  tone?: "neutral" | "accent";
}

/** A 20px hairline chip at the smallest radius. */
export function Chip({ children, mono = false, tone = "neutral", className, ...rest }: Props) {
  return (
    <span
      {...rest}
      className={[styles.chip, className].filter(Boolean).join(" ")}
      data-mono={mono || undefined}
      data-tone={tone === "accent" ? "accent" : undefined}
    >
      {children}
    </span>
  );
}
