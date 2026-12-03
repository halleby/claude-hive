import { Link, NavLink } from "react-router";
import { APP_VERSION } from "@hive/shared";
import { CatchingUpLine } from "./CatchingUpLine";
import { useForYou } from "./forYou";
import { HeaderMenu } from "./HeaderMenu";
import { useHeaderCrowded } from "./headerCrowded";
import { HiveMark } from "./HiveMark";
import { NewIdea } from "./NewIdea";
import { ProjectFilter } from "./ProjectFilter";
import { useRemote } from "./remote";
import { RestartControl } from "./RestartControl";
import { RestartPanel } from "./RestartPanel";
import { UsageMeter } from "./UsageMeter";
import styles from "./Header.module.css";

/**
 * The top bar, in the cockpit's order: the brand, Home and Board as tabs, Projects; on the right usage, New idea, ☰ and
 * the version. In the paired phone app, a "Catching up…" line under the row while a reopened stream waits.
 */
export function Header() {
  const { items } = useForYou();
  const { remote } = useRemote();
  const waiting = items.length;
  const crowded = useHeaderCrowded();
  // data-shell: the skin's shell. In Andon's light version it is a graphite island (tokens.css, layer 3).
  return (
    <header className={styles.header} data-shell data-crowded={crowded || undefined}>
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
          <RestartControl />
          <UsageMeter />
        </span>
        <NewIdea />
        <HeaderMenu />
        <span className={styles.version}>{APP_VERSION}</span>
      </div>
      <RestartPanel />
      {remote ? <CatchingUpLine /> : null}
    </header>
  );
}
