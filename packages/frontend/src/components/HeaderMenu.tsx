import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { APP_VERSION, type UsageWindow } from "@hive/shared";
import { useBinCount } from "./binCount";
import { MachineItem } from "./MachineItem";
import { cantReach } from "./notifyProblems";
import { usePhoneWidth, useStandalone } from "./phone";
import { useInstallOffer } from "./phoneApp";
import { useRemote } from "./remote";
import { useRestart } from "./restart";
import { menuNote } from "./restartWords";
import { useUsage } from "./usage";
import { UsageMeter } from "./UsageMeter";
import { useNotifySettings } from "./notifySettings";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { IconButton } from "./ui/IconButton";
import styles from "./HeaderMenu.module.css";

/** A window in a word, as the header's meter names it. */
function windowName(w: UsageWindow): string {
  if (w.kind === "session") return "Session";
  if (w.kind === "weekly_all") return "Week";
  return w.model ?? w.label;
}

/** The phone-only section of ☰: the link to Usage with each window's figure at the row's end, as the header's meter is cut short. */
function PhoneUsage({ onChoose }: { onChoose: () => void }) {
  const usage = useUsage();
  const words: Partial<Record<typeof usage.status, string>> = {
    reading: "Reading usage…", "no-limits": "No plan limits", failed: "Usage unavailable",
  };
  const windows = usage.status === "reading" || usage.status === "no-limits" ? [] : usage.windows;
  return (
    <>
      {/* While the limit holds: the full line and Retry all come first. They sit outside the link below, since a
          button doesn't belong inside one, and the line's own link closes the sheet as it opens Usage. */}
      {usage.limit ? (
        <div className={styles.usageLimit} onClick={(event) => (event.target as Element).closest("a") && onChoose()}>
          <UsageMeter layout="rows" />
        </div>
      ) : null}
      <Link to="/usage" className={styles.item} onClick={onChoose}>
        <Icon name="navigation.usage" className={styles.itemIcon} />
        <span className={styles.itemName}>Usage</span>
        <span className={styles.itemEnd}>
          {windows.length > 0
            ? windows.map((w, i) => (
                <span key={`${w.kind}-${w.label}`} className={styles.window} data-severity={w.severity}>
                  {i > 0 ? " · " : ""}
                  {windowName(w)} <span className={styles.figure}>{w.percent}%</span>
                </span>
              ))
            : words[usage.status]}
        </span>
        {/* The figures are then an earlier read's, so they never stand there as if they were fresh. */}
        {usage.status === "failed" && windows.length > 0 ? <span className={styles.itemNote}>The last read failed.</span> : null}
      </Link>
    </>
  );
}

interface MenuState {
  /** The open state, when the header holds it (so the phone's red limit note can open ☰). Left out, the menu keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const TILES = [
  { to: "/board", icon: "navigation.board", name: "Board" },
  { to: "/next", icon: "navigation.next", name: "Next" },
  { to: "/projects", icon: "navigation.projects", name: "Projects" },
] as const;

/** The pages Settings links to (components/settings/MorePages.tsx): on one of them, Settings is the current item. */
const inSettings = (path: string) => /^\/(settings|roles|stats|bin)(\/|$)/.test(path);

/**
 * The ☰ disclosure at the end of the header (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md): the
 * version with Restart and update, the pages, Settings, and the computer's CPU and memory at its foot. Role prompts,
 * Stats and Bin are behind Settings; the bin has an item here only while it holds a card. On a phone Board, Next and
 * Projects are tiles, since the header has no tabs there, and Usage has its figures.
 * It's a disclosure with links in it, not an ARIA menu. The button looks current while a page behind it is open.
 */
export function HeaderMenu({ open: controlledOpen, onOpenChange }: MenuState = {}) {
  const phone = usePhoneWidth();
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const { pathname } = useLocation();
  const onSettings = inSettings(pathname);
  const inBin = useBinCount(open);
  const current = onSettings || pathname === "/projects" || pathname === "/computer";
  const { settings } = useNotifySettings();
  const { remote } = useRemote();
  // The mark is about the desktop's own notifications (terminal-notifier, Windows toasts). A paired phone's Settings
  // shows only the phone's panels, so on a remote page there's nothing there to explain or fix it: no mark. The
  // phone's own problem shows in its Notifications on this phone panel
  // (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The phone's screens).
  const warning = !remote && cantReach(settings);
  const standalone = useStandalone();
  const { canInstall, install } = useInstallOffer();
  const { info: restart, openPanel } = useRestart();
  const newCommits = restart !== null && restart.on && restart.origin.count > 0;
  // While it checks or waits, the button only opens the panel, where Restart now and Cancel are.
  const underWay = restart !== null && restart.on && restart.phase !== "idle";

  // Opened from outside the wrap (the phone's red limit note), focus moves to the first item, so Escape, which the wrap
  // handles, closes it and a keyboard user lands in it: on a page, not on Restart.
  useEffect(() => {
    if (!open) return;
    const wrap = wrapRef.current;
    if (!wrap || wrap.contains(document.activeElement)) return;
    wrap.querySelector<HTMLElement>("ul a")?.focus();
  }, [open]);

  // A click anywhere outside closes it. On a phone the scrim, inside the wrap, closes it by its own click.
  useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div
      ref={wrapRef}
      className={styles.wrap}
      // Open, it takes Esc before the chat does (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md).
      data-takes-escape={open || undefined}
      // Tab out of it closes it too: a menu left open covers what you tab to.
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        wrapRef.current?.querySelector("button")?.focus();
      }}
    >
      <IconButton
        aria-label={warning ? "More: notifications can't reach you" : "More"}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-current={current || undefined}
        warning={warning}
        onClick={() => setOpen(!open)}
      >
        <Icon name="navigation.menu" />
      </IconButton>
      {open && phone ? <div className={styles.scrim} data-testid="menu-scrim" onClick={() => setOpen(false)} /> : null}
      {open && (
        <ul id={listId} className={styles.list}>
          <li className={styles.top}>
            <span className={styles.state}>
              {restart ? <span>{menuNote(restart)}</span> : null}
              <span className={styles.versionText}>{APP_VERSION}</span>
            </span>
            {restart ? (
              <Button
                compact
                icon={underWay ? undefined : newCommits ? "navigation.update" : "navigation.restart"}
                aria-label="Restart and update"
                data-restart-opener
                disabled={!restart.on}
                onClick={() => {
                  setOpen(false);
                  openPanel();
                }}
              >
                {underWay ? "Show" : newCommits ? "Update" : "Restart"}
              </Button>
            ) : null}
          </li>
          {phone ? (
            <li className={styles.tiles}>
              {TILES.map(({ to, icon, name }) => (
                <Link key={to} to={to} className={styles.tile} data-current={pathname === to || undefined} onClick={() => setOpen(false)}>
                  <Icon name={icon} size="xl" className={styles.itemIcon} />
                  <span>{name}</span>
                </Link>
              ))}
            </li>
          ) : (
            <li>
              <Link to="/projects" className={styles.item} data-current={pathname === "/projects" || undefined} onClick={() => setOpen(false)}>
                <Icon name="navigation.projects" className={styles.itemIcon} />
                <span className={styles.itemName}>Projects</span>
              </Link>
            </li>
          )}
          {phone ? (
            <li>
              <PhoneUsage onChoose={() => setOpen(false)} />
            </li>
          ) : null}
          <li>
            <Link to="/settings" className={styles.item} data-current={onSettings || undefined} data-warning={warning || undefined} onClick={() => setOpen(false)}>
              <Icon name="navigation.settings" className={styles.itemIcon} />
              <span className={styles.itemName}>
                Settings
                {warning ? <span className={styles.hidden}> (notifications can't reach you)</span> : null}
              </span>
            </Link>
          </li>
          {inBin ? (
            <li>
              <Link to="/bin" className={styles.item} onClick={() => setOpen(false)}>
                <Icon name="navigation.bin" className={styles.itemIcon} />
                <span className={styles.itemName}>Bin</span>
                <span className={styles.itemEnd}>
                  <span className={styles.figure}>{inBin}</span> {inBin === 1 ? "card" : "cards"} to restore
                </span>
              </Link>
            </li>
          ) : null}
          {phone && canInstall && !standalone ? (
            <li>
              <button
                type="button"
                className={`${styles.item} ${styles.itemButton}`}
                onClick={() => {
                  setOpen(false);
                  void install();
                }}
              >
                <Icon name="navigation.update" className={styles.itemIcon} />
                <span className={styles.itemName}>Install as an app</span>
                <span className={styles.itemNote}>Its own icon, full screen, and notifications</span>
              </button>
            </li>
          ) : null}
          <li className={styles.foot}>
            <MachineItem onChoose={() => setOpen(false)} />
          </li>
        </ul>
      )}
    </div>
  );
}
