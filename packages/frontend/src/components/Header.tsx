import { useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { AdbItem } from "./AdbItem";
import { CatchingUpLine } from "./CatchingUpLine";
import { useCardsInProgress } from "./cardsInProgress";
import { commandMenuKeys, onMac, openCommandMenu } from "./commandMenuStore";
import { RAIL_WIDTH, useRail, useRailWidth } from "./deskLayout";
import { entryKey } from "./forYou";
import { useForYou } from "./forYou";
import { HeaderMenu } from "./HeaderMenu";
import { HiveMark } from "./HiveMark";
import { Icon } from "./ui/Icon";
import { InProgressColumn } from "./InProgressColumn";
import { NewIdea } from "./NewIdea";
import { usePhoneWidth } from "./phone";
import { ProjectFilter } from "./ProjectFilter";
import { RailLinks } from "./RailLinks";
import { useRemote } from "./remote";
import { RestartControl } from "./RestartControl";
import { RestartPanel } from "./RestartPanel";
import { UsageAccountLine, UsageMeter } from "./UsageMeter";
import styles from "./Header.module.css";

/**
 * The rail's projects (docs/changelog/2027-01-01-three-desktop-layouts.md): every project with its Chat and Ideas, and
 * under it its cards in progress. On Home a card that waits for you isn't repeated here: the page lists it. On every
 * other page the rail is where you see it, lit and first in its project
 * (docs/changelog/2027-01-02-desktop-pages-after-the-audit.md).
 */
function RailProjects({ home }: { home: boolean }) {
  const board = useCardsInProgress();
  const { entries } = useForYou();
  const waiting = useMemo(() => new Set(home ? entries.map(entryKey) : []), [entries, home]);
  return <InProgressColumn board={board} waiting={waiting} inside rail />;
}

/**
 * The way to the command menu for someone who doesn't know its key: a quiet button that looks like a field, with the
 * key at its end. Its words stay "Jump to…"; its name says what it opens.
 */
function JumpButton() {
  return (
    <button
      type="button"
      className={styles.jump}
      aria-label="Jump to: open the command menu"
      aria-keyshortcuts={onMac() ? "Meta+K" : "Control+K"}
      onClick={openCommandMenu}
    >
      <span>Jump to…</span>
      <kbd>{commandMenuKeys()}</kbd>
    </button>
  );
}

/**
 * On a phone it holds the mark (the link to Home, still named "Claude Hive"), the usage meter, Home with its count, a +
 * for New idea and ☰. While the plan's limit holds, a red note takes the meter's place and opens ☰'s sheet.
 *
 * The top bar, in the cockpit's order: the brand, Home, Board and Next as tabs, and on those three the Projects filter;
 * on the right "Jump to…", which opens the command menu (not on a phone, whose row has no room), usage, the adb item
 * (a phone or emulator on adb, desktop only), New idea and ☰, which has the version.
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
  const railWidth = useRailWidth();
  // A drag of the rail's edge: how far the pointer stands from the rail's own edge, and whether it has moved yet.
  const grabbed = useRef(0);
  const dragged = useRef(false);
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
          {phone ? null : <JumpButton />}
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
        </div>
        <NewIdea />
        <JumpButton />
        <nav aria-label="Main" className={styles.railNav}>
          {tab("/", "Home", "navigation.home")}
          {tab("/board", "Board", "navigation.board")}
          {tab("/next", "Next", "navigation.next")}
        </nav>
        {/* The list's own head, outside the box that scrolls: its name is the link to the Projects page, and the filter
            stands at the row's end, since it narrows this list on every page. */}
        <div className={styles.railListHead}>
          {/* Not lit on a project's own page, where the project's row in the list is */}
          <NavLink
            end={/^\/projects\/[^/]+\/?$/.test(pathname)}
            to="/projects"
            className={styles.railListTitle}
            title="Add a project, and each project's rulebook"
          >
            Projects
          </NavLink>
          <ProjectFilter quiet />
        </div>
        <div className={styles.railProjects} data-scrolls-column>
          <RailProjects home={pathname === "/"} />
        </div>
        {/* The foot, from what wants you to what only informs: the update's notice, usage, then the pages about the hive
            itself, which the top bar keeps behind ☰. */}
        <div className={styles.railFoot}>
          <RestartControl />
          <UsageAccountLine />
          <UsageMeter layout="rail" />
          <RailLinks />
        </div>
        {/* The rail's edge: drag it, or move it with the arrow keys; Enter or a double click takes the width back. */}
        <div
          className={styles.railEdge}
          role="separator"
          aria-orientation="vertical"
          aria-label="Rail width"
          aria-valuemin={RAIL_WIDTH.min}
          aria-valuemax={RAIL_WIDTH.max}
          aria-valuenow={railWidth.width}
          aria-valuetext={`${railWidth.width} rem`}
          title="Drag to resize. Double-click for the usual width."
          tabIndex={0}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            document.documentElement.dataset.railResizing = "";
            // The strip stands outside the rail, so the pointer is a little past its edge: keep that distance. It is
            // measured from the rail's own right edge, which is its width: the strip starts a hairline inside it.
            const rail = event.currentTarget.parentElement ?? event.currentTarget;
            grabbed.current = event.clientX - rail.getBoundingClientRect().right;
            dragged.current = false;
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            dragged.current = true;
            railWidth.drag(event.clientX - grabbed.current);
          }}
          onPointerUp={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            event.currentTarget.releasePointerCapture(event.pointerId);
            delete document.documentElement.dataset.railResizing;
            // A press that never moved keeps nothing: it would write this window's fitted width over the one you picked.
            if (dragged.current) railWidth.drop();
          }}
          onPointerCancel={() => {
            delete document.documentElement.dataset.railResizing;
            if (dragged.current) railWidth.drop();
          }}
          onDoubleClick={railWidth.reset}
          onKeyDown={(event) => {
            const moves: Record<string, () => void> = {
              ArrowLeft: () => railWidth.nudge(-RAIL_WIDTH.step),
              ArrowRight: () => railWidth.nudge(RAIL_WIDTH.step),
              Home: () => railWidth.set(RAIL_WIDTH.min),
              End: () => railWidth.set(RAIL_WIDTH.max),
              Enter: railWidth.reset,
            };
            const move = moves[event.key];
            if (!move) return;
            event.preventDefault();
            move();
          }}
        />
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
