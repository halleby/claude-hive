import { adbLabel, adbLines, phoneLinks } from "@hive/shared";
import { useAdb } from "./adb";
import { PhoneLinks } from "./PhoneLinks";
import { useRemote } from "./remote";
import styles from "./AdbItem.module.css";

/**
 * The header's phone on adb: its icons, with the words in the tooltip and for a screen reader. A plain span with nothing
 * to press. It draws nothing while no phone is connected, before adb's first answer, or on a paired phone, whose ☰
 * shows the same icons (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md). The rail shows the same
 * icons at the end of its Computer row (RailLinks).
 */
export function AdbItem() {
  const status = useAdb();
  const { remote } = useRemote();
  const links = status ? phoneLinks(status) : [];
  if (remote || status === null || links.length === 0) return null;
  const lines = adbLines(status);
  return (
    <span className={styles.item} title={lines.join("\n")}>
      <PhoneLinks links={links} />
      <span className={styles.visuallyHidden}>{adbLabel(status)}</span>
      <span className={styles.visuallyHidden}>
        {lines.map((line, i) => (
          <span key={i} className={styles.line}>
            {line}
          </span>
        ))}
      </span>
    </span>
  );
}
