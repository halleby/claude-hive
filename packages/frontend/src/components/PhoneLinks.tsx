import type { PhoneLink } from "@hive/shared";
import { Icon } from "./ui/Icon";
import styles from "./PhoneLinks.module.css";

interface Props {
  links: PhoneLink[];
  /** The words the icons stand for, "Phone · USB"; left out where those words stand beside them. */
  name?: string;
  /** What you read when you point at the icons: every device adb lists, a line each. */
  title?: string;
}

/**
 * The phone on adb as icons: a phone, then a green Wi-Fi or USB icon for each way it is connected. It draws nothing
 * while no phone is (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md).
 */
export function PhoneLinks({ links, name, title }: Props) {
  if (links.length === 0) return null;
  return (
    <span className={styles.links} role={name ? "img" : undefined} aria-label={name || undefined} title={title || undefined}>
      <Icon name="navigation.adb" />
      {links.map((link) => (
        <span key={link} className={styles.link}>
          <Icon name={`navigation.adb-${link}`} />
        </span>
      ))}
    </span>
  );
}
