import { useId, type MouseEvent } from "react";
import { Link } from "react-router";
import type { ForYouChat } from "@hive/shared";
import { ago } from "./ago";
import { opensEntry } from "./ForYouEntry";
import { usePhoneWidth } from "./phone";
import { Badge } from "./ui/Badge";
import { ButtonLink } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Icon } from "./ui/Icon";
import { Markdown } from "./ui/Markdown";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./ForYouEntry.module.css";

/**
 * A project chat that asks you something, as Home lists it (docs/changelog/2026-12-23-waiting-chats-on-home.md). It has a
 * card's entry's places and marks, but no track, since a chat has no lane, and nothing to answer here: open, it shows the
 * questions to read, and Open the chat is where you answer.
 */
export function ForYouChatEntry({
  chat,
  nowMs,
  open,
  onOpenChange,
  showProject = true,
}: {
  chat: ForYouChat;
  nowMs: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** On a phone, the project shows small on the top line; By project leaves it out, its heading says it. */
  showProject?: boolean;
}) {
  const phone = usePhoneWidth();
  const bodyId = useId();
  const { id, projectId, title } = chat.chat;
  const chatPath = `/projects/${projectId}/chat/${id}`;
  const projectMark = (
    <span className={styles.projectMark} data-card-mark="project">
      <ProjectMark size="sm" color={chat.projectColor} icon={chat.projectIcon} />
    </span>
  );
  const line = (
    <p className={styles.line} title={chat.text}>
      {chat.text}
    </p>
  );
  const main = (
    <div className={styles.main}>
      <ButtonLink compact to={chatPath} aria-label={`Open the chat “${title}”`}>
        Open the chat
      </ButtonLink>
    </div>
  );
  return (
    <article className={styles.entry} data-kind="chat-question" data-state="needs-you" data-open={open}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={bodyId}
        aria-label={`Details for the chat “${title}”`}
        title={open ? "Close this entry" : "Open this entry"}
        onClick={() => onOpenChange(!open)}
      />
      <div
        className={styles.head}
        onClick={(event: MouseEvent<HTMLDivElement>) => {
          if (opensEntry(event)) onOpenChange(!open);
        }}
      >
        {phone && showProject ? (
          <span className={styles.project}>
            {projectMark}
            {chat.projectName}
          </span>
        ) : null}
        <span className={styles.title}>
          {/* No track to light, as on a ready idea's entry, so the hand stands by the title. */}
          <span className={styles.stateIcon} data-card-mark="icon" data-untracked>
            <Icon name="badges.needs-you" size="md" />
          </span>
          {phone ? null : (
            <>
              {projectMark}
              {chat.projectName} ·{" "}
            </>
          )}
          <Link to={chatPath} className={styles.titleLink} title={title}>
            {title}
          </Link>
        </span>
        <span className={styles.ago}>{ago(chat.since, nowMs)}</span>
        <div className={styles.where}>
          <Badge tone="needs-you" className={styles.tag} data-card-mark="tag">
            Chat · question
          </Badge>
          {phone || open ? null : line}
        </div>
        {phone ? (
          <div className={styles.foot}>
            <div className={styles.says}>{open ? null : line}</div>
            {main}
          </div>
        ) : (
          main
        )}
      </div>
      <div id={bodyId} className={styles.body} hidden={!open}>
        <section className={styles.whatYouGet} aria-label="The chat's question">
          {chat.pending.questions.map((q) => (
            <div key={q.question} className={styles.askedItem}>
              <Chip>{q.header}</Chip>
              <div className={styles.asked}>
                <Markdown variant="inline">{q.question}</Markdown>
              </div>
              <p className={styles.askedOptions}>{[...q.options.map((o) => o.label), "or your own words"].join(" · ")}</p>
            </div>
          ))}
        </section>
      </div>
    </article>
  );
}
