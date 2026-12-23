import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { AdbItem } from "./AdbItem";
import { CatchingUpLine } from "./CatchingUpLine";
import { useForYou } from "./forYou";
import { HeaderMenu } from "./HeaderMenu";
import { HiveMark } from "./HiveMark";
import { NewIdea } from "./NewIdea";
import { usePhoneWidth } from "./phone";
import { ProjectFilter } from "./ProjectFilter";
import { useRemote } from "./remote";
import { RestartControl } from "./RestartControl";
import { RestartPanel } from "./RestartPanel";
import { UsageMeter } from "./UsageMeter";
import styles from "./Header.module.css";

/**
 * On a phone it holds the mark (the link to Home, still named "Claude Hive"), the usage meter, Home with its count, a +
 * for New idea and ☰. While the plan's limit holds, a red note takes the meter's place and opens ☰'s sheet.
 *
 * The top bar, in the cockpit's order: the brand, Home, Board and Next as tabs, and on those three the Projects filter;
 * on the right usage, the adb item (a phone or emulator on adb, desktop only), New idea and ☰, which has the version.
 * Next has no count: Home's is the one count of what waits for you (docs/specs/2026-12-12-next-on-its-own-page.md). In the paired phone app, a "Catching up…" line under the row while
 * a reopened stream waits.
 */
export function Header() {
  const { entries } = useForYou();
  const { remote } = useRemote();
  const waiting = entries.length;
  const { pathname } = useLocation();
  const phone = usePhoneWidth();
  // ☰'s open state lives here, so the phone's red limit note can open it.
  const [menuOpen, setMenuOpen] = useState(false);
  // On a phone the row is a box of its own, so a "Catching up…" line under it can never wrap Home, + and ☰ onto a
  // second line; on a wide window it adds no box, and the header lays out as before.
  const row = (
    <>
      {/* On a phone the mark stands alone, still named "Claude Hive", so the usage meter has the room. */}
      <Link to="/" className={styles.name} aria-label={phone ? "Claude Hive" : undefined}>
        <HiveMark />
        {phone ? null : <span className={styles.nameText}>Claude Hive</span>}
      </Link>
      {phone ? <UsageMeter layout="stacked" onOpenMenu={() => setMenuOpen(true)} menuOpen={menuOpen} /> : null}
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
        {/* Board's class: below 40rem it hides as Board's tab does, and ☰ holds it. */}
        <NavLink to="/next" className={`${styles.link} ${styles.board}`}>
          Next
        </NavLink>
      </nav>
      {/* Only on the pages it narrows. Hidden on a phone, where Home has it. */}
      {pathname === "/" || pathname === "/board" || pathname === "/next" ? (
        <span className={styles.wide}>
          <ProjectFilter />
        </span>
      ) : null}
      <div className={styles.right}>
        <span className={styles.wide}>
          <RestartControl />
          {phone ? null : <UsageMeter />}
          <AdbItem />
        </span>
        <NewIdea />
        <HeaderMenu open={menuOpen} onOpenChange={setMenuOpen} />
      </div>
    </>
  );
  // data-shell: the skin's shell. In Andon's light version it is a graphite island (tokens.css, layer 3).
  return (
    <header className={styles.header} data-shell>
      {phone ? <div className={styles.phoneRow}>{row}</div> : row}
      <RestartPanel />
      {remote ? <CatchingUpLine /> : null}
    </header>
  );
}
