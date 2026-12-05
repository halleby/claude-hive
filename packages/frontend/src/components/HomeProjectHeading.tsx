import type { ProjectChatSummary, ProjectSummary } from "@hive/shared";
import { useLastChat } from "./lastChat";
import { ASKING_LABEL, chatPath } from "./ProjectHeading";
import { ButtonLink } from "./ui/Button";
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
}

/**
 * A project's heading in Home's In progress column (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md,
 * docs/specs/2026-12-05-clearer-project-headings-without-the-dot.md): its mark and name, then Chat and Ideas as links,
 * so Cmd-click opens a new tab as the mini tiles under it do.
 */
export function HomeProjectHeading({ project, chats, ideas, size = "heading" }: Props) {
  const asking = chats.some((chat) => chat.state === "asking");
  const lastId = useLastChat(project.id);

  return (
    <div className={styles.heading}>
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
