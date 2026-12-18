import { DROP_KEEP_DAYS, LANES, type CardDetail } from "@hive/shared";
import { Panel } from "./ui/Panel";
import styles from "./DroppedPanel.module.css";

/** "16 Dec", the page's short date: the day and the month's short name, as Park's line writes it. */
const shortDate = (at: Date): string => at.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** The day the sweep deletes a Dropped card's branches: `DROP_KEEP_DAYS` after the Drop. */
export function keptUntil(droppedAt: string): Date {
  const until = new Date(droppedAt);
  until.setDate(until.getDate() + DROP_KEEP_DAYS);
  return until;
}

/**
 * What a Dropped card shows in Done's side column where a landed card shows its commit
 * (docs/specs/2026-12-16-way-out-for-stopped-cards.md, How a Dropped card shows): the lane it was dropped from and the
 * day, then how long its branch is kept, or the day the sweep deleted its branches. The hive's notes in Done's chat
 * follow, such as Drop's "couldn't remove the folder" note: Done's view draws no chat of its own.
 */
export function DroppedPanel({ detail }: { detail: Pick<CardDetail, "dropped" | "branch" | "chat"> }) {
  const dropped = detail.dropped;
  if (!dropped) return null;
  const notes = detail.chat.flatMap((item) => (item.kind === "message" && item.from === "hive" ? [item] : []));
  const lane = LANES.find((entry) => entry.id === dropped.from)?.name ?? dropped.from;
  const kept = detail.branch ? `Its branch ${detail.branch}` : "Its branch";
  return (
    <Panel title="Done">
      <div className={styles.section}>
        <p>
          Dropped from {lane} on {shortDate(new Date(dropped.at))}
        </p>
        <p>
          {dropped.branchesGone
            ? `Its branches were deleted on ${shortDate(new Date(dropped.branchesGone))}.`
            : `${kept} is kept until ${shortDate(keptUntil(dropped.at))}, then deleted.`}
        </p>
        {notes.map((note) => <p key={note.id}>{note.text}</p>)}
      </div>
    </Panel>
  );
}
