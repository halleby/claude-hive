import type { ReactNode } from "react";
import { Link } from "react-router";
import type { CardSummary, NextIdea } from "@hive/shared";
import { countsOf, type ProgressGroup } from "./cardsInProgress";
import { backToHomeText } from "./FolderHead";
import { folderCounts, repliedTitle } from "./FolderRow";
import { folderHref, needsYouTitle, type NeedsYou } from "./homeFolder";
import { HomeProjectHeading } from "./HomeProjectHeading";
import { MiniTile } from "./MiniTile";
import { NextIdeaLine } from "./NextIdeaLine";
import { FolderMark } from "./ui/FolderMark";
import { Icon } from "./ui/Icon";
import { UnreadDot } from "./ui/UnreadDot";
import styles from "./PhoneProjects.module.css";

// Home's By project on a phone (docs/changelog/2026-12-25-phone-projects-in-one-panel.md): a card for each folder, then
// one panel with a row for each project. PhoneHome holds the data and places these.

/** Counts that wrap only after a dot: "14 projects · 1 in progress ·" then "10 paused". */
const unbroken = (counts: string) => counts.split(" · ").map((part) => part.replace(/ /g, "\u00a0")).join("\u00a0· ");

/** A part of the view under its own title, with how many it holds: Folders, Needs you, Projects. */
export function PhoneGroup({ title, count, needsYou = false, children }: {
  title: string;
  count?: number;
  /** The title takes the hand and the needs-you ink. */
  needsYou?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.group}>
      <h2 className={styles.title} data-needs-you={needsYou || undefined}>
        {needsYou ? <Icon name="badges.needs-you" /> : null}
        {title}
        {count === undefined ? null : <span className={styles.count}>{count}</span>}
      </h2>
      {children}
    </div>
  );
}

interface FolderProps {
  name: string;
  /** What `?folder=` holds for it. */
  address: string;
  groups: ProgressGroup[];
  /**
   * What needs you in it, which lights the tag, and how many entries that is; null for nothing. An asking chat lights
   * it from the board before Home's entries load again, so `waiting` can still be 0: the tag then has no number.
   */
  needsYou: NeedsYou | null;
  waiting: number;
  /** Its projects whose chat has a reply you haven't seen: the dot stands in the tag's place while nothing lights it. */
  replied: string[];
}

/** A folder: one card that is one link, and opens Home for the folder alone. The tag says how many entries wait in it. */
export function PhoneFolder({ name, address, groups, needsYou, waiting, replied }: FolderProps) {
  const counts = folderCounts(groups.length, countsOf(groups), "");
  const newReply = !needsYou && replied.length > 0 ? repliedTitle(replied) : null;
  const needs = waiting === 0 ? "needs you" : `${waiting} ${waiting === 1 ? "needs" : "need"} you`;
  const says = needsYou ? `, ${needs}` : newReply ? ", a chat replied" : "";
  return (
    <section aria-label={name}>
      <Link to={folderHref(address)} className={styles.folder} aria-label={`Open ${name}: ${counts}${says}`}>
        <FolderMark size="lg" />
        <span className={styles.folderText}>
          <span className={styles.folderName}>{name}</span>
          <span className={styles.folderCounts}>{unbroken(counts)}</span>
        </span>
        {needsYou ? (
          <span className={styles.lamp} title={needsYouTitle(needsYou)} data-lamp="">
            <Icon name="badges.needs-you" size="xl" />
            {waiting > 0 ? waiting : null}
          </span>
        ) : newReply ? (
          <span className={styles.replied} title={newReply}>
            <UnreadDot />
          </span>
        ) : null}
        <Icon name="controls.open" className={styles.open} />
      </Link>
    </section>
  );
}

/** The top of the view inside a folder: the way back, then the folder as its card shows it. */
export function PhoneFolderHead({ name, groups, outside }: { name: string; groups: ProgressGroup[]; outside: NeedsYou | null }) {
  return (
    <div className={styles.head}>
      <Link to="/" className={styles.back} title={outside ? needsYouTitle(outside) : undefined}>
        <Icon name="navigation.back" />
        {backToHomeText(outside)}
      </Link>
      <div className={styles.headRow}>
        <FolderMark size="lg" />
        <div className={styles.folderText}>
          <h2 className={styles.folderName}>{name}</h2>
          <span className={styles.folderCounts}>{unbroken(folderCounts(groups.length, countsOf(groups), ""))}</span>
        </div>
      </div>
    </div>
  );
}

/** The one panel the projects' rows stand in. */
export function PhoneProjectPanel({ children }: { children: ReactNode }) {
  return <div className={styles.panel}>{children}</div>;
}

interface ProjectProps {
  group: ProgressGroup;
  /** Its first idea in Next; left out when that idea already waits as an entry. */
  next?: NextIdea;
  /** Its cards in progress, without the ones that wait as entries. */
  cards: CardSummary[];
  /** Its entries, when they stand here and not in the folder's Needs you. */
  entries?: ReactNode;
}

/**
 * A project's row: its mark, name, Chat and Ideas. Under it, only when there is some, what is going on in it: the next
 * idea, what waits, and its cards in progress as flat rows, since the panel is the box.
 */
export function PhoneProject({ group: { project, chats, ideas }, next, cards, entries }: ProjectProps) {
  return (
    <section className={styles.project} aria-label={project.name}>
      <HomeProjectHeading project={project} chats={chats} ideas={ideas} icons />
      {next ? (
        <div className={styles.next}>
          <NextIdeaLine idea={next} />
        </div>
      ) : null}
      {entries ? <div className={styles.entries}>{entries}</div> : null}
      {cards.length > 0 ? (
        <ul className={styles.cards}>
          {cards.map((card) => (
            <li key={card.id}>
              <MiniTile card={card} showProject={false} row />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
