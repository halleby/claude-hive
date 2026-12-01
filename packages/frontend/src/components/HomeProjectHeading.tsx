import type { ProjectChatSummary, ProjectSummary } from "@hive/shared";
import { ASKING_LABEL, chatPath } from "./ProjectHeading";
import { ButtonLink } from "./ui/Button";
import { ProjectDot } from "./ui/ProjectDot";
import styles from "./HomeProjectHeading.module.css";

interface Props {
  project: ProjectSummary;
  /** The project's chats: Chat shows its asking form and opens the one that asks, while one does. */
  chats: ProjectChatSummary[];
  /** How many of the project's cards are in Ideas. */
  ideas: number;
}

/**
 * A project's heading in Home's In progress column (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md):
 * its dot and name, then Chat and Ideas as links, so Cmd-click opens a new tab as the mini tiles under it do.
 */
export function HomeProjectHeading({ project, chats, ideas }: Props) {
  const asking = chats.some((chat) => chat.state === "asking");

  return (
    <div className={styles.heading}>
      <h3 className={styles.name}>
        <ProjectDot color={project.color} className={styles.dot} />
        <span>{project.name}</span>
      </h3>
      <ButtonLink
        size="sm"
        asking={asking}
        to={chatPath(project.id, chats)}
        aria-label={asking ? ASKING_LABEL : undefined}
        title={asking ? ASKING_LABEL : undefined}
      >
        Chat
      </ButtonLink>
      <ButtonLink size="sm" to={`/projects/${project.id}/ideas`} aria-label={ideas > 0 ? `Ideas, ${ideas}` : undefined}>
        Ideas{ideas > 0 ? <span className={styles.count}>{ideas}</span> : null}
      </ButtonLink>
    </div>
  );
}
