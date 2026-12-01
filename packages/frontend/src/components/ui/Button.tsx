import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import type { IconName } from "../../icons/icons";
import { Icon } from "./Icon";
import styles from "./Button.module.css";

interface Look {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  /** 28px high instead of 32px. */
  compact?: boolean;
  /** 24px high, in 11px text: a tile's Start, a heading's Chat. */
  size?: "md" | "sm";
  /** A question's recommended option: the accent outline with accent words, kept when it's picked. */
  recommended?: boolean;
  /** Chat while one of the project's chats asks: the needs-you tint, with the hand in front of the words. */
  asking?: boolean;
  /** A line icon in front of the words: 16px, or 14px at size sm. The words stay the button's name. */
  icon?: IconName;
}

/** The data attributes Button.module.css selects on. */
function lookAttributes({ variant = "secondary", compact = false, size = "md", recommended = false, asking = false }: Look) {
  return {
    "data-variant": variant,
    "data-compact": compact || undefined,
    "data-size": size === "sm" ? "sm" : undefined,
    "data-recommended": recommended || undefined,
    "data-asking": asking || undefined,
  };
}

/** The words, with the icon in front of them: asking's hand while the Chat asks, else the caller's icon. */
function withIcon({ icon, asking, size }: Look, children: ReactNode) {
  const name = asking ? "badges.needs-you" : icon;
  if (!name) return children;
  return (
    <>
      <Icon name={name} size={size === "sm" ? "md" : "lg"} />
      {children}
    </>
  );
}

interface Props extends Look, ButtonHTMLAttributes<HTMLButtonElement> {}

/**
 * A button. Pressed (`aria-pressed`) and alone, it's picked: the accent tint and border. Pressed inside a
 * `Segmented` group, it's selected: surface-3 with ink at 600, its neighbours making it readable.
 */
export function Button({ variant, compact, size, recommended, asking, icon, className, type = "button", children, ...rest }: Props) {
  const classes = [styles.button, className].filter(Boolean).join(" ");
  return (
    <button {...rest} type={type} className={classes} {...lookAttributes({ variant, compact, size, recommended, asking })}>
      {withIcon({ icon, asking, size }, children)}
    </button>
  );
}

interface LinkButtonProps extends Look, LinkProps {}

/** A link drawn as a Button, for what opens a page: Cmd-click still opens a new tab. */
export function ButtonLink({ variant, compact, size, recommended, asking, icon, className, children, ...rest }: LinkButtonProps) {
  const classes = [styles.button, className].filter(Boolean).join(" ");
  return (
    <Link {...rest} className={classes} {...lookAttributes({ variant, compact, size, recommended, asking })}>
      {withIcon({ icon, asking, size }, children)}
    </Link>
  );
}
