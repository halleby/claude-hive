import { Link, NavLink } from "react-router";
import { APP_VERSION } from "@hive/shared";
import { useForYou } from "./forYou";
import { HeaderMenu } from "./HeaderMenu";
import { HiveMark } from "./HiveMark";
import { NewIdea } from "./NewIdea";
import { ProjectFilter } from "./ProjectFilter";
import { UsageMeter } from "./UsageMeter";
import styles from "./Header.module.css";

/**
 * The top bar, in the cockpit's order: the brand, Home and Board as tabs, Projects; on the right usage, New idea, ☰ and
 * the version. Home gives it `clear` while its comb shows behind it
 * (docs/specs/2026-12-01-home-s-comb-as-a-quiet-backdrop.md): with no fill and no bottom line, filling back in as the
 * comb fades out. Every other page gives it nothing, and it renders no data-clear.
 */
export function Header({ clear }: { clear?: boolean } = {}) {
  const { items } = useForYou();
  const waiting = items.length;
  return (
    <header className={styles.header} data-clear={clear === undefined ? undefined : String(clear)}>
      <Link to="/" className={styles.name}>
        <HiveMark />
        <span className={styles.nameText}>Claude Hive</span>
      </Link>
      <nav aria-label="Main" className={styles.nav}>
        <NavLink
          to="/"
          end
          className={styles.link}
          aria-label={waiting > 0 ? `Home, ${waiting} waiting` : undefined}
        >
          Home
          {waiting > 0 ? <span className={styles.count}>{waiting}</span> : null}
        </NavLink>
        <NavLink to="/board" className={`${styles.link} ${styles.board}`}>
          Board
        </NavLink>
      </nav>
      {/* Hidden on a phone: ☰ holds the projects, the usage and the version there. */}
      <span className={styles.wide}>
        <ProjectFilter />
      </span>
      <div className={styles.right}>
        <span className={styles.wide}>
          <UsageMeter />
        </span>
        <NewIdea />
        <HeaderMenu />
        <span className={styles.version}>{APP_VERSION}</span>
      </div>
    </header>
  );
}
