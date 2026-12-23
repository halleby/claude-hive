import { YourWords } from "./YourWords";
import { Link } from "react-router";
import { LANES, type ParkRecord } from "@hive/shared";
import styles from "./IdeaView.module.css";

/** An idea, read-only: the title as a heading and the text as paragraphs. */
export function IdeaView({ title, text }: { title: string; text: string }) {
  return (
    <div className={styles.idea}>
      <h2 className={styles.title}>{title}</h2>
      <YourWords text={text} caption={{ who: "You", lane: "ideas" }}>
        {(words) => <p className={styles.text}>{words}</p>}
      </YourWords>
    </div>
  );
}

/**
 * A parked card's line above the Idea panel: where it was parked from, when, and the branch that keeps the work
 * (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md). Nothing for a card never parked.
 */
export function ParkedLine({ cardId, parks }: { cardId: string; parks: readonly ParkRecord[] | undefined }) {
  const last = parks?.at(-1);
  if (!last) return null;
  const lane = LANES.find((l) => l.id === last.lane)?.name ?? last.lane;
  const date = new Date(last.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return (
    <p className={styles.parkedLine}>
      Parked from {lane} on {date}. The work is kept on {last.branch}. Its brief and spec are in{" "}
      <Link to={`/cards/${cardId}/history`}>History</Link>.
    </p>
  );
}
