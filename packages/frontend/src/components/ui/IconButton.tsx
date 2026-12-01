import type { ButtonHTMLAttributes, ReactNode } from "react";
import styles from "./IconButton.module.css";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The 16px inline SVG it shows. Its accessible name comes from `aria-label`. */
  children: ReactNode;
  /** The mark that something needs you: a 7px needs-you dot on its corner, ringed in the page colour. */
  warning?: boolean;
}

/** A 32 × 32 button with an icon and no visible words, such as ☰. */
export function IconButton({ warning = false, className, type = "button", children, ...rest }: Props) {
  return (
    <button
      {...rest}
      type={type}
      className={[styles.button, className].filter(Boolean).join(" ")}
      data-warning={warning || undefined}
    >
      {children}
    </button>
  );
}

/** ☰ as three drawn lines, on a 16px grid. */
export function MenuIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
    </svg>
  );
}
