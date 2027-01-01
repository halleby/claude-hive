import { useMemo, useState } from "react";
import type { NextIdea } from "@hive/shared";
import { Link, NavLink, useLocation } from "react-router";
import { AdbItem } from "./AdbItem";
import { CatchingUpLine } from "./CatchingUpLine";
import { useCardsInProgress } from "./cardsInProgress";
import { useRail } from "./deskLayout";
import { entryKey } from "./forYou";
import { useForYou } from "./forYou";
import { HeaderMenu } from "./HeaderMenu";
import { HiveMark } from "./HiveMark";
import { Icon } from "./ui/Icon";
import { InProgressColumn } from "./InProgressColumn";
import { NewIdea } from "./NewIdea";
import { useNext } from "./next";
import { usePhoneWidth } from "./phone";
import { ProjectFilter } from "./ProjectFilter";
import { useRemote } from "./remote";
import { RestartControl } from "./RestartControl";
import { RestartPanel } from "./RestartPanel";
import { UsageMeter } from "./UsageMeter";
import styles from "./Header.module.css";

/**
 * The rail's projects (docs/changelog/2027-01-01-three-desktop-layouts.md): every project with its Chat and Ideas, and
 * under it the cards that work on, as Home's column draws them. A card that waits for you isn't repeated here: Home
 * lists it, and Home's count says how many.
 */
function RailProjects() {
  const board = useCardsInProgress();
  const { entries } = useForYou();
  const next = useNext();
  const nextByProject = useMemo(() => {
    const first = new Map<string, NextIdea>();
    for (const idea of next.view?.ideas ?? []) if (!first.has(idea.projectId)) first.set(idea.projectId, idea);
    return first;
  }, [next.view]);
  const waiting = useMemo(() => new Set(entries.map(entryKey)), [entries]);
  return <InProgressColumn board={board} next={nextByProject} waiting={waiting} inside rail />;
}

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
  const rail = useRail();
  // Only on the pages the filter narrows.
  const filtered = pathname === "/" || pathname === "/board" || pathname === "/next";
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
      {filtered ? (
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
  // Rail and Workbench, in a window wide enough: the shell stands on the left on every page, with the projects in it.
  if (rail) {
    // An icon before each tab's word: in a column of three they mark the tabs apart from the projects under them.
    const tab = (to: string, label: string, icon: "navigation.home" | "navigation.board" | "navigation.next") => (
      <NavLink to={to} end={to === "/"} className={styles.link} aria-label={to === "/" && waiting > 0 ? `Home, ${waiting} waiting` : undefined}>
        <Icon name={icon} />
        {label}
        {to === "/" && waiting > 0 ? <span className={styles.count}>{waiting}</span> : null}
      </NavLink>
    );
    return (
      <header className={styles.rail} data-shell data-rail>
        <div className={styles.railTop}>
          <Link to="/" className={styles.name}>
            <HiveMark />
            <span className={styles.nameText}>Claude Hive</span>
          </Link>
          <HeaderMenu open={menuOpen} onOpenChange={setMenuOpen} />
        </div>
        <NewIdea />
        <nav aria-label="Main" className={styles.railNav}>
          {tab("/", "Home", "navigation.home")}
          {tab("/board", "Board", "navigation.board")}
          {tab("/next", "Next", "navigation.next")}
        </nav>
        {/* On every page here: the filter narrows the rail's own projects, so it stands over them wherever they show. */}
        <ProjectFilter />
        <div className={styles.railProjects} data-scrolls-column>
          <RailProjects />
        </div>
        <div className={styles.railFoot}>
          <RestartControl />
          <UsageMeter layout="rows" />
          <AdbItem />
        </div>
        <RestartPanel />
        {remote ? <CatchingUpLine /> : null}
      </header>
    );
  }
  // data-shell: the skin's shell. In Andon's light version it is a graphite island (tokens.css, layer 3).
  return (
    <header className={styles.header} data-shell>
      {phone ? <div className={styles.phoneRow}>{row}</div> : row}
      <RestartPanel />
      {remote ? <CatchingUpLine /> : null}
    </header>
  );
}
