import type { FocusEvent, KeyboardEvent, PointerEvent } from "react";
import { NavLink } from "react-router";
import type { ProjectChatSummary, ProjectSummary } from "@hive/shared";
import { useLastChat } from "./lastChat";
import { chatButtonState, chatPath } from "./ProjectHeading";
import { Button, ButtonLink } from "./ui/Button";
import { ProjectMarkPicker } from "./ProjectMarkPicker";
import { MarkSlot } from "./ui/MarkSlot";
import { ProjectMark } from "./ui/ProjectMark";
import { Icon } from "./ui/Icon";
import { UnreadDot } from "./ui/UnreadDot";
import styles from "./HomeProjectHeading.module.css";

interface Props {
  project: ProjectSummary;
  /**
   * The project's chats: Chat shows its asking form while one asks, and opens the chat that asks or the one last opened
   * (see chatPath).
   */
  chats: ProjectChatSummary[];
  /** How many of the project's cards are in Ideas. */
  ideas: number;
  /**
   * `heading`, the default: the large mark and the name in the heading face, opening a project's group. `row`: the small
   * mark and the name at the UI's size, for the phone's By status Projects list. `lead`: the name a step larger, with
   * buttons of the usual size, for a quiet Home, where the projects are the page.
   */
  size?: "heading" | "row" | "lead";
  /**
   * The phone's By project: Chat and Ideas are their icons alone, each in a filled box at one place on every row
   * (docs/changelog/2026-12-26-phone-chat-and-ideas-boxes.md). Their words stay their names, and a chat that asks is the
   * box in the needs-you colours, with no hand.
   */
  icons?: boolean;
  /** In the rail, which stands before the page's own title: the name is no heading there. */
  plain?: boolean;
  /** The grip that moves the project; left out while the column shows fewer than two projects. */
  grip?: HeadingGrip;
  /** The toggle that folds the project's cards away under the heading; left out where Home lists no cards under it. */
  fold?: HeadingFold;
}

/**
 * What a heading's fold toggle needs (docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md):
 * whether the project is folded, the press, and the id of what it folds.
 */
export interface HeadingFold {
  folded: boolean;
  onToggle: () => void;
  controls?: string;
  /** Nothing stands under the heading, so there is no chevron: its place stays empty, and Chat and Ideas line up. */
  nothing?: boolean;
}

/** What the column hands the heading's grip (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Project order). */
export interface HeadingGrip {
  ref?: (element: HTMLButtonElement | null) => void;
  onPointerDown?: (event: PointerEvent<HTMLButtonElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onBlur?: (event: FocusEvent<HTMLButtonElement>) => void;
  /** The id of the line that says how to move a project with the keys. */
  describedBy?: string;
  /** The project is picked up or dragged: the grip stays shown. */
  lifted?: boolean;
  /** The grip's name, "Move <project>" when left out. */
  label?: string;
  /** The grip's tooltip, "Drag to change the order of projects" when left out. */
  title?: string;
}

/**
 * A project's heading in Home's In progress column (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md,
 * docs/specs/2026-12-05-clearer-project-headings-without-the-dot.md): its mark, which opens the project's Color and
 * Icon picker as on Projects (docs/changelog/2026-12-06-home-headings-open-the-mark-picker.md), and name, which opens the
 * project's own page (docs/changelog/2027-01-02-project-page.md), then Chat and Ideas as links,
 * so Cmd-click opens a new tab as the mini tiles under it do. With a `fold`, a chevron after Ideas folds the project's
 * cards away and back, so the name stays in line with the tiles under it. With a `grip`, a button with the grip icon sits in the
 * gutter left of the mark and moves the project (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md,
 * Project order).
 */
export function HomeProjectHeading({ project, chats, ideas, size = "heading", icons = false, plain = false, grip, fold }: Props) {
  const { asking, replied, label } = chatButtonState(chats);
  const lastId = useLastChat(project.id);
  const buttons = size === "lead" ? "md" : "sm";
  const page = `/projects/${project.id}`;

  return (
    <div className={styles.heading} data-size={size} data-icons={icons || undefined} data-plain={plain || undefined}>
      {grip ? (
        <button
          type="button"
          ref={grip.ref}
          className={styles.grip}
          aria-label={grip.label ?? `Move ${project.name}`}
          title={grip.title ?? "Drag to change the order of projects"}
          aria-describedby={grip.describedBy}
          data-lifted={grip.lifted || undefined}
          onPointerDown={grip.onPointerDown}
          onKeyDown={grip.onKeyDown}
          onBlur={grip.onBlur}
        >
          <Icon name="controls.reorder" />
        </button>
      ) : null}
      {/* The mark opens the project's Color and Icon picker, beside the name and outside the h3, so the heading's
          name is the project's name alone. */}
      <div className={styles.title} data-size={size}>
        {/* In the rail the mark only says the project: its picker is on Home and on Projects, where the project is the
            page's subject, so a press here never opens a form over the page you are on. */}
        {plain ? (
          <NavLink end to={page} className={styles.open} data-row="">
            <MarkSlot size="lg">
              <ProjectMark size="lg" color={project.color} icon={project.icon} />
            </MarkSlot>
            <span className={styles.name}>{project.name}</span>
          </NavLink>
        ) : (
          <ProjectMarkPicker project={project} size={size === "row" ? "sm" : "lg"} />
        )}
        {plain ? null : (
          <h3 className={styles.name}>
            <NavLink end to={page} className={styles.open}>
              {project.name}
            </NavLink>
          </h3>
        )}
      </div>
      <span className={styles.actions}>
        <ButtonLink
          size={buttons}
          variant={icons ? "ghost" : undefined}
          className={styles.link}
          asking={asking}
          hand={!icons}
          to={chatPath(project.id, chats, lastId)}
          aria-label={label ?? (icons ? "Chat" : undefined)}
          title={label ?? (icons ? "Chat" : undefined)}
        >
          {icons ? <Icon name="navigation.chat" size={plain ? undefined : "xl"} /> : "Chat"}
          {replied ? <UnreadDot /> : null}
        </ButtonLink>
        <ButtonLink
          size={buttons}
          variant={icons ? "ghost" : undefined}
          className={styles.link}
          to={`/projects/${project.id}/ideas`}
          aria-label={ideas > 0 ? `Ideas, ${ideas}` : icons ? "Ideas" : undefined}
          title={icons ? "Ideas" : undefined}
        >
          {icons ? <Icon name="navigation.ideas" size={plain ? undefined : "xl"} /> : "Ideas"}
          {/* By status's row keeps a slot for the figure, so Chat doesn't move with the count */}
          {ideas > 0 || size === "row" ? <span className={styles.count}>{ideas > 0 ? ideas : null}</span> : null}
        </ButtonLink>
        {fold?.nothing ? (
          <span className={styles.noFold} data-no-fold="" />
        ) : fold ? (
          <Button
            size="sm"
            variant="ghost"
            icon="controls.fold"
            className={styles.fold}
            aria-expanded={!fold.folded}
            aria-controls={fold.controls}
            aria-label={`${fold.folded ? "Unfold" : "Fold"} ${project.name}`}
            title={fold.folded ? "Show this project's cards" : "Put this project's cards away"}
            onClick={fold.onToggle}
          />
        ) : null}
      </span>
    </div>
  );
}
