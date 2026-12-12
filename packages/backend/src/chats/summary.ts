// A project chat's summary, as the board and the chat list show it. Pure, and free of hive.ts, so hive.ts can import it
// while chats/index.ts imports hive.ts (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md).
import type { ProjectChatSummary } from "@hive/shared";
import type { ChatRow } from "../db";

/**
 * asking while a question waits, working while a turn runs, otherwise idle. Unread while idle after a reply you haven't
 * had in view since (docs/changelog/2026-12-12-project-chat-unread-replies.md).
 */
export function chatSummary(row: ChatRow): ProjectChatSummary {
  const state = row.pending ? "asking" : row.turnRunning ? "working" : "idle";
  const unread = state === "idle" && row.repliedAt !== null && (row.readAt === null || row.readAt < row.repliedAt);
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    state,
    ...(unread ? { unread: true as const } : {}),
    updatedAt: row.updatedAt,
  };
}
