import { Link } from "react-router";
import type { ProgressCounts } from "./cardsInProgress";
import type { HeadingGrip } from "./HomeProjectHeading";
import { folderHref, needsYouTitle, type NeedsYou } from "./homeFolder";
import { FolderMark } from "./ui/FolderMark";
import { MarkSlot } from "./ui/MarkSlot";
import { Icon } from "./ui/Icon";
import { UnreadDot } from "./ui/UnreadDot";
import styles from "./FolderRow.module.css";

/** "New reply in claufocus's chat", "New replies in flux's and claufocus's chats", for the new-reply dot's title. */
export function repliedTitle(projects: readonly string[]): string {
  if (projects.length === 1) return `New reply in ${projects[0]}'s chat`;
  const names = projects.map((project) => `${project}'s`);
  return `New replies in ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} chats`;
}

/**
 * "13 projects · 4 in progress · 2 paused". With neither, it ends in `nothing`: the column says "nothing in progress",
 * and the phone says no more than the projects.
 */
export function folderCounts(projects: number, { inProgress, paused }: ProgressCounts, nothing = "nothing in progress"): string {
  return [
    `${projects} ${projects === 1 ? "project" : "projects"}`,
    inProgress > 0 ? `${inProgress} in progress` : null,
    paused > 0 ? `${paused} paused` : null,
    inProgress + paused === 0 ? nothing : null,
  ].filter(Boolean).join(" · ");
}

interface Props {
  name: string;
  /** What `?folder=` holds for it. */
  address: string;
  /** Its key, so the column finds the row to focus when you come out of the folder. */
  folderKey: string;
  /** How many of its projects the Projects filter shows, and their cards in progress. */
  projects: number;
  inProgress: number;
  /** Its cards you paused, which `inProgress` leaves out. */
  paused?: number;
  /** What needs you in it, which lights the lamp; null for nothing. */
  needsYou: NeedsYou | null;
  /**
   * Its projects whose chat has a reply you haven't seen: the new-reply dot, where the lamp stands, while nothing lights
   * the lamp (docs/changelog/2026-12-12-project-chat-unread-replies.md).
   */
  replied?: string[];
  /** The grip that moves the folder with all its projects; left out on the phone, and with fewer than two units. */
  grip?: HeadingGrip;
  /** On a quiet Home, where the projects are the page: the name a step larger, as a project's is there. */
  lead?: boolean;
}

/**
 * A folder of projects at Home's top level (docs/specs/2026-12-06-project-folders-on-home.md, The column at `/`): the
 * grip in the gutter, as a project heading's, then one link that is the whole row and opens Home for the folder alone.
 * The lamp lights while something in it needs you. It has no Chat, Ideas or fold.
 */
export function FolderRow({ name, address, folderKey, projects, inProgress, paused = 0, needsYou, replied = [], grip, lead = false }: Props) {
  const counts = folderCounts(projects, { inProgress, paused });
  const newReply = !needsYou && replied.length > 0 ? repliedTitle(replied) : null;
  return (
    <div className={styles.row} data-lead={lead || undefined}>
      {grip ? (
        <button
          type="button"
          ref={grip.ref}
          className={styles.grip}
          aria-label={grip.label ?? `Move the ${name} folder`}
          title={grip.title ?? "Drag to move the folder and all its projects"}
          aria-describedby={grip.describedBy}
          data-lifted={grip.lifted || undefined}
          onPointerDown={grip.onPointerDown}
          onKeyDown={grip.onKeyDown}
          onBlur={grip.onBlur}
        >
          <Icon name="controls.reorder" />
        </button>
      ) : null}
      <Link
        to={folderHref(address)}
        className={styles.link}
        data-folder-key={folderKey}
        aria-label={`Open ${name}: ${counts}${needsYou ? ", needs you" : newReply ? ", a chat replied" : ""}`}
      >
        <MarkSlot size="lg" className={styles.mark}>
          <FolderMark />
        </MarkSlot>
        <span className={styles.text}>
          <span className={styles.name}>{name}</span>
          <span className={styles.counts}>{counts}</span>
        </span>
        {needsYou ? (
          <span className={styles.lamp} title={needsYouTitle(needsYou)} data-lamp="">
            <Icon name="badges.needs-you" size="md" />
          </span>
        ) : newReply ? (
          <span className={styles.replied} title={newReply}>
            <UnreadDot />
          </span>
        ) : null}
        <span className={styles.open}>
          <Icon name="controls.open" />
        </span>
      </Link>
    </div>
  );
}
