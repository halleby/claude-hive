import type { FocusEvent, KeyboardEvent, PointerEvent } from "react";
import type { ProjectChatSummary, ProjectSummary } from "@hive/shared";
import { useLastChat } from "./lastChat";
import { ASKING_LABEL, chatPath } from "./ProjectHeading";
import { ButtonLink } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { ProjectMark } from "./ui/ProjectMark";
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
   * mark and the name at the UI's size, for the phone's By status Projects list.
   */
  size?: "heading" | "row";
  /** The grip that moves the project; left out while the column shows fewer than two projects. */
  grip?: HeadingGrip;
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
}

/**
 * A project's heading in Home's In progress column (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md,
 * docs/specs/2026-12-05-clearer-project-headings-without-the-dot.md): its mark and name, then Chat and Ideas as links,
 * so Cmd-click opens a new tab as the mini tiles under it do. With a `grip`, a button with the grip icon sits in the
 * gutter left of the mark and moves the project (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md,
 * Project order).
 */
export function HomeProjectHeading({ project, chats, ideas, size = "heading", grip }: Props) {
  const asking = chats.some((chat) => chat.state === "asking");
  const lastId = useLastChat(project.id);

  return (
    <div className={styles.heading}>
      {grip ? (
        <button
          type="button"
          ref={grip.ref}
          className={styles.grip}
          aria-label={`Move ${project.name}`}
          title="Drag to change the order of projects"
          aria-describedby={grip.describedBy}
          data-lifted={grip.lifted || undefined}
          onPointerDown={grip.onPointerDown}
          onKeyDown={grip.onKeyDown}
          onBlur={grip.onBlur}
        >
          <Icon name="controls.reorder" />
        </button>
      ) : null}
      <h3 className={styles.name} data-size={size}>
        <ProjectMark
          className={styles.mark}
          color={project.color}
          icon={project.icon}
          size={size === "row" ? "sm" : "lg"}
        />
        <span className={styles.nameText}>{project.name}</span>
      </h3>
      <span className={styles.actions}>
        <ButtonLink
          size="sm"
          asking={asking}
          to={chatPath(project.id, chats, lastId)}
          aria-label={asking ? ASKING_LABEL : undefined}
          title={asking ? ASKING_LABEL : undefined}
        >
          Chat
        </ButtonLink>
        <ButtonLink size="sm" to={`/projects/${project.id}/ideas`} aria-label={ideas > 0 ? `Ideas, ${ideas}` : undefined}>
          Ideas{ideas > 0 ? <span className={styles.count}>{ideas}</span> : null}
        </ButtonLink>
      </span>
    </div>
  );
}
