import { Link } from "react-router";
import { useBinCount } from "../binCount";
import { Icon } from "../ui/Icon";
import { Panel } from "../ui/Panel";
import styles from "./MorePages.module.css";

/**
 * Settings' first panel: the pages you look at together with the settings, which ☰ no longer lists. With `rows`, in
 * Settings' side column, they stand one under the other.
 */
export function MorePages({ rows = false }: { rows?: boolean } = {}) {
  const inBin = useBinCount(true);
  const pages = [
    { to: "/roles", icon: "navigation.role-prompts", name: "Role prompts", note: "What each lane's sessions are told" },
    { to: "/stats", icon: "navigation.stats", name: "Stats", note: "What every role costs, and what the check roles catch" },
    {
      to: "/bin", icon: "navigation.bin", name: "Bin",
      note: inBin ? `${inBin} deleted ${inBin === 1 ? "card" : "cards"} you can restore` : "Deleted cards, kept for an hour",
    },
  ] as const;
  return (
    <Panel className={styles.panel} data-rows={rows || undefined}>
      {pages.map(({ to, icon, name, note }) => (
        <Link key={to} to={to} className={styles.row}>
          <Icon name={icon} className={styles.icon} />
          <span className={styles.name}>{name}</span>
          <span className={styles.note}>{note}</span>
          <Icon name="controls.open" className={styles.open} />
        </Link>
      ))}
    </Panel>
  );
}
