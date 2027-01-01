import { useId, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router";
import type { Lane, ProjectColor, ProjectIcon } from "@hive/shared";
import { ago } from "./ago";
import { STATE_ICON } from "./cardBadge";
import { LaneSteps } from "./LaneSteps";
import { usePhoneWidth } from "./phone";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { PhoneHeld } from "./PhoneHeld";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./ForYouEntry.module.css";

/** What a click inside these doesn't open or close the entry for: they do something of their own. */
const OWN_CLICK = "a, button, input, textarea, select, label";

/**
 * Whether a click on an entry's head opens or closes it: anywhere on it, but not one meant for a link or a button in it,
 * and not the end of a text selection.
 */
export function opensEntry(event: MouseEvent<HTMLDivElement>): boolean {
  if (event.target instanceof Element && event.target.closest(OWN_CLICK)) return false;
  const selection = window.getSelection();
  return !(selection && !selection.isCollapsed && selection.toString() !== "");
}

/** One card at a time (Settings' Home): the entry fills the pane, always open, and its foot offers Later. */
export interface PaneFoot {
  /** Null when no other card waits. */
  onLater: (() => void) | null;
  /** The keys that work here, on the desktop. */
  keys?: ReactNode;
  /** Workbench's sheet: the journey is the card page's ruler, with every lane's name, in the slim bar's place. */
  ruler?: boolean;
}

interface Props {
  kind: string;
  state: "needs-you" | "stopped";
  project: { name: string; color: ProjectColor; icon: ProjectIcon };
  /** Left out in the phone's By project, whose heading says it. */
  showProject?: boolean;
  /** Where it is and what it wants there: "Refine · question". */
  tag: string;
  title: string;
  to: string;
  linkState?: unknown;
  since: string;
  nowMs: number;
  /** The one line of what the entry wants; null when the open entry asks it itself. */
  line: string | null;
  /** What the main action goes ahead with, such as the lanes a route leaves out. */
  notes?: string[];
  /** The card's journey; null for a chat and an idea, which have none. */
  track: { lane: Lane; skipped: Lane[] } | null;
  /** A session of the card holds the phone. */
  holdsPhone?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The toggle's name: "Details for “Printer font size”". */
  toggleName: string;
  /** The entry's buttons: the closed entry's one, or the open entry's main one. */
  action: ReactNode;
  /** A question the main action asks first: it stands in the buttons' place. */
  asking?: ReactNode;
  pane?: PaneFoot;
  children: ReactNode;
}

/**
 * The frame every Home entry shares, a card's and a project chat's (docs/changelog/2026-12-25-home-that-leads.md).
 * Closed: where it is, its title, what it wants, its journey, then Details and one button. Open, the body follows, and
 * on a phone the buttons stay under your thumb at the entry's foot. In the pane it is always open.
 */
export function EntryShell({
  kind, state, project, showProject = true, tag, title, to, linkState, since, nowMs, line, notes = [], track, holdsPhone = false, open,
  onOpenChange, toggleName, action, asking, pane, children,
}: Props) {
  const phone = usePhoneWidth();
  const bodyId = useId();
  const shown = open || pane !== undefined;
  // Under the thumb on a phone and in the pane; beside the title in the desktop's list.
  const below = phone || pane !== undefined;
  const foot = asking ? (
    <div className={styles.asking}>{asking}</div>
  ) : (
    <div className={styles.foot}>
      {pane ? (
        <>
          {pane.keys ? <p className={styles.keys}>{pane.keys}</p> : null}
          {pane.onLater ? (
            <Button variant="ghost" className={styles.later} onClick={pane.onLater}>
              Later
            </Button>
          ) : null}
        </>
      ) : (
        // One name open and closed: aria-expanded and the chevron say which.
        <Button
          compact
          variant="ghost"
          className={styles.toggle}
          data-entry-toggle
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={toggleName}
          onClick={() => onOpenChange(!open)}
        >
          <Icon name="controls.fold" size="md" className={styles.chevron} />
          Details
        </Button>
      )}
      <div className={styles.do}>{action}</div>
    </div>
  );
  return (
    <article
      className={styles.entry}
      data-kind={kind}
      data-state={state}
      data-open={shown}
      data-pane={pane ? "" : undefined}
      aria-label={pane ? title : undefined}
    >
      <div className={styles.head} onClick={(event) => (!pane && opensEntry(event) ? onOpenChange(!open) : undefined)}>
        <div className={styles.meta}>
          {showProject ? (
            <span className={styles.project}>
              {/* The project's mark by its name: when Card state ticks Project mark (global.css, data-card-mark). */}
              <span className={styles.projectMark} data-card-mark="project">
                <ProjectMark size="sm" color={project.color} icon={project.icon} />
              </span>
              {project.name}
            </span>
          ) : null}
          <Badge tone={state} className={styles.tag} data-card-mark="tag">
            {tag}
          </Badge>
          {holdsPhone ? <PhoneHeld /> : null}
          <span className={styles.ago}>{ago(since, nowMs)}</span>
        </div>
        <h3 className={styles.title} tabIndex={pane ? -1 : undefined} data-entry-title={pane ? "" : undefined}>
          {/* Icon by title (Settings' Card state); under Lit track too for an entry with no track to light. */}
          <span className={styles.stateIcon} data-card-mark="icon" data-untracked={track === null || undefined}>
            <Icon name={STATE_ICON[state]!} size="md" />
          </span>
          {/* On a phone a tap on the title opens the entry, as the rest of the head does: Open the card is in it. */}
          {phone && !pane ? (
            title
          ) : (
            <Link to={to} state={linkState} className={styles.titleLink} title={title}>
              {title}
            </Link>
          )}
        </h3>
        {line === null ? null : <p className={styles.line}>{line}</p>}
        {notes.length > 0 ? (
          <div className={styles.notes}>
            {notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        ) : null}
        {track ? (
          <div className={styles.track} data-ruler={pane?.ruler || undefined}>
            {pane?.ruler ? (
              <LaneSteps current={track.lane} state={state} skipped={track.skipped} />
            ) : (
              <LaneSteps current={track.lane} compact slim state={state} skipped={track.skipped} />
            )}
          </div>
        ) : null}
      </div>
      {below ? null : foot}
      {/* Kept mounted while closed, so a picked answer or words typed into a question survive a close. */}
      <div id={bodyId} className={styles.body} hidden={!shown}>
        {children}
      </div>
      {below ? foot : null}
    </article>
  );
}
