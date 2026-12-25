import type { ForYouChat } from "@hive/shared";
import { EntryShell, type PaneFoot } from "./EntryShell";
import { ButtonLink } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Markdown } from "./ui/Markdown";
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
  pane,
}: {
  chat: ForYouChat;
  nowMs: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Left out in the phone's By project, whose heading says it. */
  showProject?: boolean;
  pane?: PaneFoot;
}) {
  const { id, projectId, title } = chat.chat;
  const chatPath = `/projects/${projectId}/chat/${id}`;
  const shown = open || pane !== undefined;
  return (
    <EntryShell
      kind="chat-question"
      state="needs-you"
      project={{ name: chat.projectName, color: chat.projectColor, icon: chat.projectIcon }}
      showProject={showProject}
      tag="Chat · question"
      title={title}
      to={chatPath}
      since={chat.since}
      nowMs={nowMs}
      // Open, the question is there in full.
      line={shown ? null : chat.text}
      track={null}
      open={open}
      onOpenChange={onOpenChange}
      toggleName={`Details for the chat “${title}”`}
      action={
        <ButtonLink
          compact
          variant={shown ? "primary" : "secondary"}
          data-main={shown || undefined}
          to={chatPath}
          aria-label={`Open the chat “${title}”`}
        >
          Open the chat
        </ButtonLink>
      }
      pane={pane}
    >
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
    </EntryShell>
  );
}
