import { useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { Link, useNavigationType } from "react-router";
import type { CardDetail, ProjectSummary } from "@hive/shared";
import { Header } from "./Header";
import { Icon } from "./ui/Icon";
import { MarkSlot } from "./ui/MarkSlot";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./PageFrame.module.css";

interface FrameProps {
  /** `full` runs from gutter to gutter; `reading` is one centred column, the same on every reading page. */
  width?: "full" | "reading";
  /** The page is as tall as the window, and what's in it scrolls on its own: a project chat. */
  fill?: boolean;
  children: ReactNode;
}

/**
 * The frame every page but Home, the Board and the card page stands in: the header, then one column with the same
 * gutters, the same top edge and the same gap between panels.
 */
export function PageFrame({ width = "full", fill = false, children }: FrameProps) {
  return (
    <div className={styles.page} data-fill={fill || undefined}>
      <Header />
      <main className={styles.main} data-width={width}>
        {children}
      </main>
    </div>
  );
}

/**
 * A reading page's panels, with a side column beside them in a window with the room (`useSideColumn`,
 * docs/changelog/2027-01-02-command-menu-time-fold-and-side-column.md). The page hands `side` the panels it already
 * has that can stand there, and leaves them out of `children`, so the right third of a wide window isn't empty. It
 * stands under the page's head.
 *
 * A page that may have a side column hands `side` in every window, `null` where there is no room. Its panels then
 * stand in the same two boxes with a side and without one, so React keeps them, and what you typed in them, when the
 * side column comes or goes with the window's or the rail's width. The column alone is as wide as the reading width,
 * so the page looks as it did. Only with no `side` at all does it add no box.
 */
export function PageColumns({ side, sideLabel, children }: { side?: ReactNode; sideLabel: string; children: ReactNode }) {
  if (side === undefined) return <>{children}</>;
  return (
    <div className={styles.body}>
      <div className={styles.column}>{children}</div>
      {side ? (
        <aside className={styles.side} aria-label={sideLabel}>
          {side}
        </aside>
      ) : null}
    </div>
  );
}

interface HeadProps {
  title: ReactNode;
  /** The title, where the focus goes when what had it on the page is gone. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** Before the title, on its line: a project's mark, on its own page. */
  mark?: ReactNode;
  /** Beside the title, such as a count. */
  meta?: ReactNode;
  /** The page's own actions, at the right end of the title's row: Refresh, or a stacked page's way back to its list. */
  actions?: ReactNode;
  /** What stands under the title: the card's or the project's band, and the page's note. */
  children?: ReactNode;
}

/** A page's head: its title, first on every page, so it stands at the same height on all of them. */
export function PageHead({ title, titleRef, mark, meta, actions, children }: HeadProps) {
  return (
    <div className={styles.head}>
      <div className={styles.titleRow}>
        {mark}
        <h1 ref={titleRef} className={styles.title} tabIndex={titleRef ? -1 : undefined}>{title}</h1>
        {meta}
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

/** A line or two under a page's title: what the page holds. */
export function PageNote({ children }: { children: ReactNode }) {
  return <p className={styles.note}>{children}</p>;
}

/** The band of a card's own pages (History, Sessions, Tokens): the card's mark and title, back to the card. */
export function CardBand({
  cardId,
  card,
}: {
  cardId: string | undefined;
  card: Pick<CardDetail, "title" | "projectColor" | "projectIcon"> | null;
}) {
  return (
    <Link className={styles.back} to={`/cards/${cardId}`}>
      <Icon name="navigation.back" className={styles.backIcon} />
      {card ? (
        <MarkSlot size="md">
          <ProjectMark size="md" color={card.projectColor} icon={card.projectIcon} />
        </MarkSlot>
      ) : null}
      <span className={styles.backTitle}>{card?.title ?? "Back to the card"}</span>
    </Link>
  );
}

/** The band of a project's own pages (Chat, Ideas): the project's mark and name, back to the project's page. */
export function ProjectBand({ project }: { project: Pick<ProjectSummary, "id" | "name"> & Partial<Pick<ProjectSummary, "color" | "icon">> }) {
  return (
    <Link className={styles.back} to={`/projects/${project.id}`}>
      <Icon name="navigation.back" className={styles.backIcon} />
      {project.color && project.icon ? (
        <MarkSlot size="md">
          <ProjectMark size="md" color={project.color} icon={project.icon} />
        </MarkSlot>
      ) : null}
      {project.name}
    </Link>
  );
}

/** A list beside the item picked from it; one or the other, across the width, on a stacked page. */
export function ListAndItem({ children }: { children: ReactNode }) {
  return <div className={styles.listAndItem}>{children}</div>;
}

/**
 * On a stacked page the list and the item are two screens at two addresses, so going from one to the other starts at
 * the window's top. Going back doesn't: the browser puts the list where you left it.
 */
export function useTopOnPick(item: string | undefined, stacked: boolean): void {
  const before = useRef(item);
  const how = useNavigationType();
  useLayoutEffect(() => {
    if (before.current === item) return;
    before.current = item;
    if (stacked && how !== "POP") window.scrollTo(0, 0);
  }, [item, stacked, how]);
}
