import { Link, NavLink, useLocation } from "react-router";
import { adbLabel, adbLines, APP_VERSION, phoneLinks } from "@hive/shared";
import { useAdb } from "./adb";
import { useBinCount } from "./binCount";
import { cantReach } from "./notifyProblems";
import { useNotifySettings } from "./notifySettings";
import { PhoneLinks } from "./PhoneLinks";
import { useRemote } from "./remote";
import { useRestart } from "./restart";
import { menuNote } from "./restartWords";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import styles from "./RailLinks.module.css";

/** The pages Settings links to (components/settings/MorePages.tsx): on one of them, Settings is the current row. */
const inSettings = (path: string) => /^\/(settings|roles|stats)(\/|$)/.test(path);

/**
 * The rail's last rows (docs/changelog/2027-01-02-desktop-pages-after-the-audit.md): the pages about the hive itself, each with its
 * name, so the rail needs no ☰. Settings, with the mark that says notifications can't reach you; the bin while it holds
 * a card; the computer, with the phone on adb at its row's end; and the version, with Restart and update.
 */
export function RailLinks() {
  const { pathname } = useLocation();
  const { settings } = useNotifySettings();
  // The mark is about the desktop's own notifications. A paired device's Settings shows only its own panels, so it
  // gets no mark, as in ☰ (HeaderMenu.tsx).
  const { remote } = useRemote();
  const warning = !remote && cantReach(settings);
  const inBin = useBinCount(true);
  // The phone on adb, as the top bar's item reads it: no read of its own.
  const adb = useAdb();
  const links = adb ? phoneLinks(adb) : [];
  const { info: restart, openPanel } = useRestart();
  const newCommits = restart !== null && restart.on && restart.origin.count > 0;
  const underWay = restart !== null && restart.on && restart.phase !== "idle";
  return (
    <nav aria-label="The hive" className={styles.links}>
      {/* A plain link: it is the current row on the pages behind Settings too, which NavLink can't say. */}
      <Link to="/settings" className={styles.link} aria-current={inSettings(pathname) ? "page" : undefined} data-warning={warning || undefined}>
        <Icon name="navigation.settings" />
        <span className={styles.name}>
          Settings
          {warning ? <span className={styles.hidden}> (notifications can't reach you)</span> : null}
        </span>
      </Link>
      {inBin ? (
        <NavLink to="/bin" className={styles.link}>
          <Icon name="navigation.bin" />
          <span className={styles.name}>Bin</span>
          <span className={styles.end}>
            <span className={styles.hidden}>, </span>
            <span className={styles.figure}>{inBin}</span>
            <span className={styles.hidden}> {inBin === 1 ? "card" : "cards"} to restore</span>
          </span>
        </NavLink>
      ) : null}
      <NavLink to="/computer" className={styles.link}>
        {/* Its own id, which shares the gauge's file: a computer with Pikaicons draws a monitor for it (pika.json). */}
        <Icon name="navigation.computer" />
        <span className={styles.name}>Computer</span>
        {adb && links.length > 0 ? (
          <span className={styles.end}>
            <PhoneLinks links={links} name={adbLabel(adb)} title={adbLines(adb).join("\n")} />
          </span>
        ) : null}
      </NavLink>
      <div className={styles.version}>
        <span className={styles.versionText} title={restart ? menuNote(restart) : undefined}>
          {APP_VERSION}
        </span>
        {restart ? (
          <Button
            size="sm"
            variant="ghost"
            icon={underWay ? undefined : newCommits ? "navigation.update" : "navigation.restart"}
            aria-label="Restart and update"
            data-restart-opener
            disabled={!restart.on}
            title={menuNote(restart)}
            onClick={openPanel}
          >
            {underWay ? "Show" : newCommits ? "Update" : "Restart"}
          </Button>
        ) : null}
      </div>
    </nav>
  );
}
