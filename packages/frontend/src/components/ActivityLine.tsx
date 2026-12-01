// The activity line under a chat or a session's feed (docs/specs/2026-12-01-a-thinking-line-that-moves.md): "Thinking…"
// or a tool's line. While a session works it has the hive's logo in front, its cells lighting up in turn, and a band of
// ink sweeping the muted words; a wait's line has the hourglass instead and stands still, its times in mono figures.
// CSS animation only. The system's reduced-motion setting sets `data-still` through the hook, so the CSS stops both.
// Settings' Animation switch is the comb's alone and isn't read here.
import { HIVE_CELLS } from "./HiveMark";
import { useReducedMotion } from "./animation";
import { Icon } from "./ui/Icon";
import styles from "./ActivityLine.module.css";

const CELL_CLASSES = [styles.top, styles.left, styles.right];

/** A clock time ("15:50") or a countdown ("24 s", "2 min"): the figures a wait's line sets in mono. */
const TIME = /(\d{1,2}:\d{2}|\d+[\s\xa0](?:s|min)\b)/;

/** A wait's words with their times in mono tabular figures: "Waiting for the limit · resets 15:50". */
export function WaitText({ text }: { text: string }) {
  return (
    <>
      {text.split(TIME).map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className={styles.time}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

interface Props {
  text: string;
  working: boolean;
  /** A wait (the plan's limit, a retry): the hourglass in front, standing still. */
  wait?: boolean;
}

export function ActivityLine({ text, working, wait = false }: Props) {
  const still = useReducedMotion();
  return (
    <p
      className={styles.line}
      data-working={working || undefined}
      data-wait={wait || undefined}
      data-still={still || undefined}
    >
      {wait ? <Icon name="badges.limit-wait" size="md" className={styles.hourglass} /> : null}
      {working ? (
        <svg className={styles.logo} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
          {HIVE_CELLS.map((cell, i) => (
            <polygon
              key={cell.points}
              className={CELL_CLASSES[i]}
              points={cell.points}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          ))}
        </svg>
      ) : null}
      <span className={styles.words}>{wait ? <WaitText text={text} /> : text}</span>
    </p>
  );
}
