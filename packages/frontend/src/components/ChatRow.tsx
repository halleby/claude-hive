import { imagesAsWords, type ChatItem } from "@hive/shared";
import { WORKING } from "./ChatLog";
import { Icon } from "./ui/Icon";
import styles from "./ChatRow.module.css";

/**
 * What the closed chat row says after its count: what the session does now, or what it said last. A chat with no
 * session message falls back to its newest message, so the row never says "2 messages · No messages yet".
 */
export function chatRowLine({
  items,
  turnRunning,
  activity,
  paused,
}: {
  items: readonly ChatItem[];
  turnRunning: boolean;
  activity: string | null;
  paused: boolean;
}): string {
  if (turnRunning) return activity ?? WORKING;
  if (paused) return "Paused";
  const messages = items.filter((item): item is Extract<ChatItem, { kind: "message" }> => item.kind === "message");
  // The session's last words; a chat with none, such as Try it's, says its newest Hive note or your newest message.
  const session = messages.filter((item) => item.from !== "you" && item.from !== "hive");
  for (const list of [session, messages]) {
    for (let i = list.length - 1; i >= 0; i--) {
      const first = imagesAsWords(list[i]!.text).split("\n").find((line) => line.trim() !== "");
      if (first !== undefined) return first.trim();
    }
  }
  return "No messages yet";
}

/** How many messages the chat holds: yours, the sessions' and the hive's notes, not its error lines. */
export function messageCount(items: readonly ChatItem[]): number {
  return items.filter((item) => item.kind === "message").length;
}

interface Props {
  /** The chat's title: Spec writer, Developer, Your call… */
  title: string;
  open: boolean;
  onToggle: () => void;
  /** The chat's root id. */
  controls: string;
  count: number;
  line: string;
}

/**
 * The stacked page's chat, closed to one row (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Stacked,
 * below 60rem): one button with the chevron, the chat's title, then "12 messages ·" and up to two lines of what the
 * session does or said last. An empty chat has the line alone. A tap opens the chat in place.
 */
export function ChatRow({ title, open, onToggle, controls, count, line }: Props) {
  return (
    <button
      type="button"
      className={styles.row}
      aria-expanded={open}
      aria-controls={controls}
      data-open={open || undefined}
      onClick={onToggle}
    >
      <span className={styles.chevron}>
        <Icon name="controls.fold" />
      </span>
      <span className={styles.title}>{title}</span>
      <span className={styles.summary}>
        {count === 0 ? null : (
          <>
            <span className={styles.num}>{count}</span> {count === 1 ? "message" : "messages"} ·{" "}
          </>
        )}
        {line}
      </span>
    </button>
  );
}
