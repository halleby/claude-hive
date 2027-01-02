import { Link } from "react-router";
import { adbLines } from "@hive/shared";
import { useAdb } from "./adb";
import { useMachine } from "./machine";
import { PhoneLinks } from "./PhoneLinks";
import { UsageBar } from "./UsageBar";
import styles from "./MachineItem.module.css";

/**
 * ☰'s foot: the CPU and memory of the computer the hive runs on, and the phone on adb. One link to the last hour of them
 * (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md). It draws nothing before the first answer.
 */
export function MachineItem({ onChoose }: { onChoose: () => void }) {
  const { value, stale } = useMachine();
  // The devices by name, for who points at the icons: on the desktop alone, since a paired phone gets no model or serial.
  const adb = useAdb();
  if (!value) return null;
  const figures = [
    { name: "CPU", percent: value.now?.cpu ?? null },
    { name: "RAM", percent: value.now?.memory ?? null },
  ];
  return (
    <Link to="/computer" className={styles.item} data-stale={stale || undefined} onClick={onChoose}>
      <span className={styles.head}>
        <span className={styles.title}>Computer</span>
        <PhoneLinks links={value.phoneLinks} name={value.phone ?? ""} title={adb ? adbLines(adb).join("\n") : undefined} />
      </span>
      <span className={styles.figures}>
        {figures.map(({ name, percent }) => (
          <span key={name} className={styles.figure}>
            <span>{name}</span>
            <UsageBar percent={percent ?? 0} severity="" stale={stale} />
            <span className={styles.percent}>{percent === null ? "–" : `${percent}%`}</span>
          </span>
        ))}
      </span>
      {stale ? <span className={styles.note}>The hive doesn&apos;t answer. These are the last figures.</span> : null}
    </Link>
  );
}
