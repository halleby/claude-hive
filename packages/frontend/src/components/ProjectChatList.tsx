import { useEffect, useId, useState } from "react";
import { Link } from "react-router";
import type { ProjectChatSummary } from "@hive/shared";
import { api } from "../api/client";
import { ago } from "./ago";
import { useStackedWidth } from "./phone";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { Panel } from "./ui/Panel";
import { UnreadDot } from "./ui/UnreadDot";
import styles from "./ProjectChatList.module.css";

interface Props {
  projectId: string;
  chats: ProjectChatSummary[];
  /** The open chat; undefined on the new-chat page. */
  currentId: string | undefined;
  /** A chat was deleted from here. */
  onDeleted: (id: string) => void;
}

/** The new-reply dot's name in the list (docs/changelog/2026-12-12-project-chat-unread-replies.md). */
const REPLIED = "A new reply";

/** The needs-you hand by a chat that asks. */
function AskingMark() {
  return (
    <span className={styles.dot} role="img" aria-label="A question waits" title="A question waits">
      <Icon name="badges.needs-you" size="md" />
    </span>
  );
}

/** One chat in the list: its title, with how long ago it was active under it, a needs-you hand when it asks, and Delete, which confirms under them. */
function ChatRow({ projectId, chat, current, onDeleted }: { projectId: string; chat: ProjectChatSummary; current: boolean; onDeleted: (id: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Its reply you haven't seen: the dot, and its title in bold. Not on the chat you have open, which reads it.
  const replied = chat.unread === true && !current;
  const [error, setError] = useState<string | null>(null);

  function cancel() {
    setConfirming(false);
    setError(null);
  }

  // Escape cancels the question with nothing done, wherever the focus is, as on the card page's Delete card
  // (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md). While the delete runs, it does nothing.
  useEffect(() => {
    if (!confirming || deleting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming, deleting]);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await api.deleteChat(chat.id);
      onDeleted(chat.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the chat.");
      setDeleting(false);
    }
  }

  return (
    <li className={styles.item} data-current={current || undefined}>
      <div className={styles.line}>
        <Link to={`/projects/${projectId}/chat/${chat.id}`} className={styles.link} aria-current={current ? "page" : undefined}>
          <span className={styles.title} title={chat.title} data-unread={replied || undefined}>
            {chat.title}
          </span>
          <span className={styles.ago}>{ago(chat.updatedAt, Date.now())}</span>
        </Link>
        {chat.state === "asking" ? <AskingMark /> : null}
        {replied ? <UnreadDot className={styles.unread} label={REPLIED} /> : null}
        {confirming ? null : (
          <Button size="sm" variant="ghost" className={styles.delete} aria-label={`Delete ${chat.title}`} onClick={() => setConfirming(true)}>
            Delete
          </Button>
        )}
      </div>
      {confirming ? (
        <div className={styles.confirm} role="group" aria-label="Delete this chat" data-takes-escape>
          <p>Delete this chat? Ideas made from it keep their copy.</p>
          <div className={styles.actions}>
            <Button compact variant="danger" disabled={deleting} onClick={() => void remove()}>
              {deleting ? "Deleting…" : "Delete"}
            </Button>
            <Button compact disabled={deleting} onClick={cancel}>
              Cancel
            </Button>
          </div>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * The page's left column: the project's chats, newest first. On a stacked page it's one row above the chat, closed until
 * you open it, and closed again once you've picked a chat: the chat is what the page is for.
 */
export function ProjectChatList({ projectId, chats, currentId, onDeleted }: Props) {
  const stacked = useStackedWidth();
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  useEffect(() => setOpen(false), [currentId]);

  const list =
    chats.length > 0 ? (
      <ul className={styles.list}>
        {chats.map((chat) => (
          <ChatRow key={chat.id} projectId={projectId} chat={chat} current={chat.id === currentId} onDeleted={onDeleted} />
        ))}
      </ul>
    ) : (
      <p className={styles.empty}>No chats yet.</p>
    );
  if (!stacked) {
    return <Panel title="Chats">{list}</Panel>;
  }
  return (
    <Panel className={styles.fold}>
      <h2 className={styles.foldTitle}>
        <button
          type="button"
          className={styles.foldHead}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((was) => !was)}
        >
          <Icon name="controls.fold" className={styles.chevron} />
          Chats
          <span className={styles.foldSummary}>{chats.find((chat) => chat.id === currentId)?.title ?? "New chat"}</span>
          {chats.some((chat) => chat.state === "asking") ? (
            <AskingMark />
          ) : chats.some((chat) => chat.unread && chat.id !== currentId) ? (
            <UnreadDot className={styles.unread} label={REPLIED} />
          ) : null}
          <span className={styles.foldCount}>{chats.length}</span>
        </button>
      </h2>
      <div id={bodyId} className={styles.foldBody} hidden={!open}>
        {open ? list : null}
      </div>
    </Panel>
  );
}
