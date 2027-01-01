import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { ProjectChatSummary } from "@hive/shared";
import { rememberChat } from "../components/lastChat";
import { PageFrame, PageHead } from "../components/PageFrame";
import { ProjectChatList } from "../components/ProjectChatList";
import { ChatFiles } from "../components/ChatFiles";
import { ProjectChatPane } from "../components/ProjectChatPane";
import { useProjectFilter } from "../components/projectFilterContext";
import { useChatFiles } from "../components/useChatFiles";
import { useProjectChatList } from "../components/useProjectChatList";
import { useProjectChatLive } from "../components/useProjectChatLive";
import { useReadWhileInView } from "../components/chatRead";
import { Button } from "../components/ui/Button";
import { MarkSlot } from "../components/ui/MarkSlot";
import { ProjectMark } from "../components/ui/ProjectMark";
import styles from "./ProjectChat.module.css";

/**
 * A chat with a project (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md): the project's chats on the
 * left, and this chat, with the idea's draft form under its log, taking the rest. Without a chat id it is a new chat, made by
 * its first message. The page's title says what the page is, "Chat", and the project's mark and name stand under it, as
 * on the project's Ideas page.
 */
export function ProjectChat() {
  const { projectId = "", chatId } = useParams();
  const navigate = useNavigate();
  const list = useProjectChatList(projectId);
  const { live, error, reload, gone } = useProjectChatLive(chatId);
  const files = useChatFiles(chatId);
  const newChatPath = `/projects/${projectId}/chat`;

  // This chat was deleted, here or in another tab: on to a new one.
  useEffect(() => {
    if (gone) navigate(newChatPath, { replace: true });
  }, [gone, navigate, newChatPath]);

  // Chat on a project's heading opens this chat next (docs/specs/2026-12-01-chat-opens-the-last-chat.md), once it has
  // loaded: a new-chat page, a gone chat and a failed load never set `live`. Keyed on the loaded ids, never on `live`,
  // which is new on every delta and refetch: a chat streaming here mustn't write itself back over one another tab just
  // opened. The id check skips the render after a chat change, where the old chat's `live` is still set.
  const loadedId = live?.detail.id;
  const loadedProject = live?.detail.projectId;
  useEffect(() => {
    if (loadedId && loadedProject && loadedId === chatId) rememberChat(loadedProject, loadedId);
  }, [loadedId, loadedProject, chatId]);

  // A reply you haven't seen is read once the chat is in front of you (docs/changelog/2026-12-12-project-chat-unread-replies.md).
  useReadWhileInView(chatId, list.chats.some((chat) => chat.id === chatId && chat.unread));

  function created(chat: ProjectChatSummary) {
    list.add(chat);
    navigate(`${newChatPath}/${chat.id}`);
  }

  function deleted(id: string) {
    list.remove(id);
    if (id === chatId) navigate(newChatPath);
  }

  const projectName = live?.detail.projectName ?? list.projectName;
  // The project's colour and icon come with the list of every project the page already holds; outside it, the name alone.
  const project = useProjectFilter().projects.find((p) => p.id === projectId);
  // The pane sees only the chat it shows: for one render after you pick another chat or press New chat, `live` still holds
  // the previous chat, whose question mustn't decide whether the new one takes the cursor.
  const shown = live && live.detail.id === chatId ? live : null;
  const loading = chatId !== undefined && !shown && !error;

  return (
    <PageFrame fill>
      <PageHead
        title="Chat"
        actions={
          <Button icon="controls.add" onClick={() => navigate(newChatPath)}>
            New chat
          </Button>
        }
      >
        {projectName ? (
          <p className={styles.project}>
            {project ? (
              <MarkSlot size="md">
                <ProjectMark size="md" color={project.color} icon={project.icon} />
              </MarkSlot>
            ) : null}
            {projectName}
          </p>
        ) : null}
      </PageHead>
      {list.error ? (
        <p className={styles.error} role="alert">
          {list.error}
        </p>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.columns}>
        <div className={styles.side}>
          <ProjectChatList projectId={projectId} chats={list.chats} currentId={chatId} onDeleted={deleted} />
          {chatId ? <ChatFiles chatId={chatId} listing={files} /> : null}
        </div>
        {loading ? (
          <p className={styles.loading}>Loading the chat…</p>
        ) : error && !shown && chatId !== undefined ? (
          <p className={styles.loading}>
            <Link to={newChatPath}>Start a new chat</Link>
          </p>
        ) : (
          <ProjectChatPane
            projectId={projectId}
            projectName={projectName ?? null}
            chatId={chatId}
            live={shown}
            files={files}
            onCreated={created}
            onChanged={() => void reload()}
          />
        )}
      </div>
    </PageFrame>
  );
}
