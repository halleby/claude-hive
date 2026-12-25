import { Link } from "react-router";
import { useMachine } from "./machine";
import { Icon } from "./ui/Icon";
import { UsageBar } from "./UsageBar";
import styles from "./MachineItem.module.css";

/**
 * ☰'s foot: the CPU and memory of the computer the hive runs on, and the phone on adb. One link to the last hour of them
 * (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md). It draws nothing before the first answer.
 */
export function MachineItem({ onChoose }: { onChoose: () => void }) {
  const { value, stale } = useMachine();
  if (!value) return null;
  const figures = [
    { name: "CPU", percent: value.now?.cpu ?? null },
    { name: "RAM", percent: value.now?.memory ?? null },
  ];
  return (
    <Link to="/computer" className={styles.item} data-stale={stale || undefined} onClick={onChoose}>
      <span className={styles.head}>
        <span className={styles.title}>Computer</span>
        {value.phoneLinks.length > 0 ? (
          <span className={styles.note}>
            <Icon name="navigation.adb" size="md" />
            {value.phone}
          </span>
        ) : null}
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
