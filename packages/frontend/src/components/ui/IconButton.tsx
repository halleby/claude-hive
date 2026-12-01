import type { ButtonHTMLAttributes, ReactNode } from "react";
import styles from "./IconButton.module.css";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The icon it shows, such as `<Icon name="navigation.menu" />`. Its accessible name comes from `aria-label`. */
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
