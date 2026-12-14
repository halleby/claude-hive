import { adbLabel, adbLines } from "@hive/shared";
import { useAdb } from "./adb";
import { Icon } from "./ui/Icon";
import { useRemote } from "./remote";
import styles from "./AdbItem.module.css";

/**
 * The header's quiet adb item: whether a phone or emulator is on adb. A plain span, with no state colour and nothing
 * to press. It draws nothing before adb's first answer, with no adb, or on a paired phone.
 */
export function AdbItem() {
  const status = useAdb();
  const { remote } = useRemote();
  if (remote || status === null || !status.settled || !status.found) return null;
  const lines = adbLines(status);
  return (
    <span className={styles.item} title={lines.join("\n")}>
      <Icon name="navigation.adb" />
      <span className={styles.label}>{adbLabel(status)}</span>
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
