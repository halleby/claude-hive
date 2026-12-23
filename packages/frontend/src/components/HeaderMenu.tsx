import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { APP_VERSION, type UsageWindow } from "@hive/shared";
import { useBinCount } from "./binCount";
import { cantReach } from "./notifyProblems";
import { usePhoneWidth, useStandalone } from "./phone";
import { useInstallOffer } from "./phoneApp";
import { useRemote } from "./remote";
import { useRestart } from "./restart";
import { menuNote } from "./restartWords";
import { useUsage } from "./usage";
import { UsageMeter } from "./UsageMeter";
import { useNotifySettings } from "./notifySettings";
import { Icon } from "./ui/Icon";
import { IconButton } from "./ui/IconButton";
import styles from "./HeaderMenu.module.css";

/** A window in a word, as the header's meter names it. */
function windowName(w: UsageWindow): string {
  if (w.kind === "session") return "Session";
  if (w.kind === "weekly_all") return "Week";
  return w.model ?? w.label;
}

/** The phone-only section of ☰: the link to Usage with each window's figure on one line, as the header's meter is cut short. */
function PhoneUsage({ onChoose }: { onChoose: () => void }) {
  const usage = useUsage();
  const account = usage.account;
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
        {usage.status === "reading" ? <span className={styles.itemNote}>Reading usage…</span> : null}
        {usage.status === "no-limits" ? <span className={styles.itemNote}>No plan limits</span> : null}
        {usage.status === "failed" ? <span className={styles.itemNote}>Usage unavailable</span> : null}
        {usage.windows.length > 0 && usage.status !== "reading" && usage.status !== "no-limits" ? (
          <span className={styles.itemNote}>
            {usage.windows.map((w, i) => (
              <span key={`${w.kind}-${w.label}`} className={styles.window} data-severity={w.severity}>
                {i > 0 ? " · " : ""}
                {windowName(w)} <span className={styles.figure}>{w.percent}%</span>
              </span>
            ))}
          </span>
        ) : null}
      </Link>
      {account ? (
        <p className={styles.account}>
          Signed in to <b className={styles.accountName}>{account.name}</b>
          {account.plan ? ` · ${account.plan}` : ""}
        </p>
      ) : null}
    </>
  );
}

interface MenuState {
  /** The open state, when the header holds it (so the phone's red limit note can open ☰). Left out, the menu keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * The ☰ disclosure at the end of the header (docs/specs/2026-11-27-role-prompts-page.md): links to Projects, Role
 * prompts, Stats, Bin and Settings, each with its icon, and the version at its foot. On a phone it opens with Board, Next
 * (docs/specs/2026-12-12-next-on-its-own-page.md) and Usage.
 * It's a disclosure with a link in it, not an ARIA menu. The button looks current while a page behind it is open.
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
  const onRoles = pathname === "/roles" || pathname.startsWith("/roles/");
  const onProjects = pathname === "/projects";
  const onSettings = pathname === "/settings";
  const onStats = pathname === "/stats";
  const onBin = pathname === "/bin";
  const inBin = useBinCount(open);
  const onNext = pathname === "/next";
  const current = onRoles || onProjects || onStats || onBin || onSettings;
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

  // Opened from outside the wrap (the phone's red limit note), focus moves to the first item, so Escape, which the wrap
  // handles, closes it and a keyboard user lands in it.
  useEffect(() => {
    if (!open) return;
    const wrap = wrapRef.current;
    if (!wrap || wrap.contains(document.activeElement)) return;
    wrap.querySelector<HTMLElement>("ul a, ul button")?.focus();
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
          {phone ? (
            <>
              <li>
                <Link to="/board" className={styles.item} onClick={() => setOpen(false)}>
                  <Icon name="navigation.board" className={styles.itemIcon} />
                  <span className={styles.itemName}>Board</span>
                </Link>
              </li>
              <li>
                <Link to="/next" className={styles.item} data-current={onNext || undefined} onClick={() => setOpen(false)}>
                  <Icon name="navigation.next" className={styles.itemIcon} />
                  <span className={styles.itemName}>Next</span>
                  <span className={styles.itemNote}>The ideas to start next, and work your repos list</span>
                </Link>
              </li>
              <li>
                <PhoneUsage onChoose={() => setOpen(false)} />
              </li>
              {canInstall && !standalone ? (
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
            </>
          ) : null}
          <li>
            <Link to="/projects" className={styles.item} data-current={onProjects || undefined} onClick={() => setOpen(false)}>
              <Icon name="navigation.projects" className={styles.itemIcon} />
              <span className={styles.itemName}>Projects</span>
              <span className={styles.itemNote}>Colors, rulebooks, trust and removing a project</span>
            </Link>
          </li>
          <li>
            <Link to="/roles" className={styles.item} data-current={onRoles || undefined} onClick={() => setOpen(false)}>
              <Icon name="navigation.role-prompts" className={styles.itemIcon} />
              <span className={styles.itemName}>Role prompts</span>
              <span className={styles.itemNote}>What each lane's sessions are told</span>
            </Link>
          </li>
          <li>
            <Link to="/stats" className={styles.item} data-current={onStats || undefined} onClick={() => setOpen(false)}>
              <Icon name="navigation.stats" className={styles.itemIcon} />
              <span className={styles.itemName}>Stats</span>
              <span className={styles.itemNote}>What every role costs, and what the check roles catch</span>
            </Link>
          </li>
          <li>
            <Link to="/bin" className={styles.item} data-current={onBin || undefined} onClick={() => setOpen(false)}>
              <Icon name="navigation.bin" className={styles.itemIcon} />
              <span className={styles.itemName}>Bin</span>
              <span className={styles.itemNote}>
                {inBin ? (
                  <>
                    <span className={styles.figure}>{inBin}</span> deleted {inBin === 1 ? "card" : "cards"} you can restore
                  </>
                ) : (
                  "Deleted cards, kept for an hour"
                )}
              </span>
            </Link>
          </li>
          <li>
            <Link to="/settings" className={styles.item} data-current={onSettings || undefined} data-warning={warning || undefined} onClick={() => setOpen(false)}>
              <Icon name="navigation.settings" className={styles.itemIcon} />
              <span className={styles.itemName}>
                Settings
                {warning ? <span className={styles.hidden}> (notifications can't reach you)</span> : null}
              </span>
              <span className={styles.itemNote}>
                {remote ? "Look and this phone's notifications" : "Look, notifications and remote access"}
              </span>
            </Link>
          </li>
          {restart && !phone ? (
            <>
              <li className={styles.separator} role="separator" />
              <li>
                <button
                  type="button"
                  className={`${styles.item} ${styles.itemButton}`}
                  data-restart-opener
                  disabled={!restart.on}
                  onClick={() => {
                    setOpen(false);
                    openPanel();
                  }}
                >
                  <Icon name="navigation.restart" className={styles.itemIcon} />
                  <span className={styles.itemName}>Restart and update</span>
                  <span className={styles.itemNote}>{menuNote(restart)}</span>
                </button>
              </li>
            </>
          ) : null}
          <li className={styles.version}>
            <span className={styles.versionText}>{APP_VERSION}</span>
          </li>
        </ul>
      )}
    </div>
  );
}
