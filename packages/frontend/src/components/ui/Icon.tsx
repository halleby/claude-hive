import { useId, useMemo } from "react";
import { styledIconMarkup, type IconName } from "../../icons/icons";
import { useIconStyleSet } from "../../icons/iconStyle";
import styles from "./Icon.module.css";

interface Props {
  /** Hive's id for the icon: `lanes.build`, `laneActions.retry`, `badges.needs-you`. */
  name: IconName;
  /** 16px beside 13px words (the default), 14px beside 11px words, 12px in a small pill, 20px alone in a phone's button, 26px in a phone's
   *  folder mark. */
  size?: "2xl" | "xl" | "lg" | "md" | "sm";
  className?: string;
}

/**
 * Gives each `id` in an icon's markup, and each `url(#…)` that points at one, the suffix, so two copies of the same
 * icon on a page (coins.svg's mask, a project icon's) never share an id.
 */
export function withUniqueIds(markup: string, suffix: string): string {
  if (!markup.includes("id=")) return markup;
  return markup
    .replace(/(\s)id="([^"]*)"/g, `$1id="$2-${suffix}"`)
    .replace(/url\(#([^)]*)\)/g, `url(#$1-${suffix})`);
}

/**
 * One line icon from the set in `src/icons/`, or this computer's own drawing of it, drawn in the text colour around it. It's decorative: the words beside
 * it, or the `aria-label` of what holds it, stay the name. `data-icon` carries hive's id, for tests and the tester.
 */
export function Icon({ name, size = "lg", className }: Props) {
  // React's ids carry characters that don't belong in a url(#…)
  const suffix = useId().replace(/[^A-Za-z0-9_-]/g, "");
  // The style Settings' Icon style picked, where this computer has its set: else the icon as it always was
  const set = useIconStyleSet();
  const html = useMemo(() => ({ __html: withUniqueIds(styledIconMarkup(name, set), suffix) }), [name, set, suffix]);
  return (
    <svg
      className={[styles.icon, className].filter(Boolean).join(" ")}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-size={size}
      data-icon={name}
      // The repo's own icon files, inlined at build time; icons.test.ts limits what they may hold. Where this computer
      // has a drawing of its own in icons/pika/, that is inlined instead; scripts/pika-icons.mjs checks it the same
      // way, and the sets of icons/pika/styles/ too
      dangerouslySetInnerHTML={html}
    />
  );
}
