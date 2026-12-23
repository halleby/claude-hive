import { useRef, useState } from "react";
import type { PendingItem } from "@hive/shared";
import { useFocusOnArrival } from "./focusOnArrival";
import type { AnswerFn, PendingPlacement } from "./PendingCard";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Markdown } from "./ui/Markdown";
import { TextBox } from "./ui/TextBox";
import { Lamp } from "./PendingLamp";
// The box stands where the question card stood, in its frame, so the two can't drift apart.
import styles from "./PendingCard.module.css";

interface Props {
  item: Extract<PendingItem, { kind: "question" }>;
  onError: (message: string) => void;
  answer: AnswerFn;
  placement: PendingPlacement;
  /** The card is paused: nothing goes to the session until you resume it. */
  paused: boolean;
}

/**
 * What stands in a question's place once you pressed Chat about this where the turn must end with its report (Plan,
 * Build, Check): what was asked, with no options, and the box your words go in. The turn waits for them, so this is
 * what waits for you, and it's lit as the question was
 * (docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md).
 */
export function TalkBox({ item, onError, answer, placement, paused }: Props) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // In the entry you opened yourself, the cursor stays where you left it.
  useFocusOnArrival(boxRef, item.id, placement === "chat" && !paused);
  const canSend = text.trim() !== "" && !sending && !paused;

  async function send() {
    if (!canSend) return;
    setSending(true);
    try {
      await answer(item.id, { chat: text.trim() });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not send the message.");
      setSending(false);
    }
  }

  return (
    <div className={styles.card} data-placement={placement} data-paused={paused || undefined}>
      {item.questions.map((q, n) => (
        // Divs, since the question's Markdown may hold blocks a <p> or a <legend> can't.
        <div key={q.question} className={styles.legend}>
          {n === 0 && !paused ? <Lamp placement={placement} /> : null}
          <Chip>{q.header}</Chip>
          {n === 0 ? <span className={styles.hint}>Not answered, to talk it over</span> : null}
          <div className={`${styles.text} ${styles.questionText}`}>
            <Markdown variant="inline">{q.question}</Markdown>
          </div>
        </div>
      ))}
      <div className={styles.question}>
        <label className={styles.messageLabel} htmlFor={`talk-${item.id}`}>
          Your message
        </label>
        <TextBox
          ref={boxRef}
          id={`talk-${item.id}`}
          keep={`${window.location.pathname}|talk ${item.id}`}
          className={styles.message}
          rows={3}
          value={text}
          disabled={paused}
          onSend={() => void send()}
          canSend={canSend}
          onChange={(event) => setText(event.target.value)}
        />
        {paused ? <p className={styles.pausedNote}>You can write once you resume the card.</p> : null}
      </div>
      <div className={styles.options}>
        <Button variant="primary" disabled={!canSend} onClick={() => void send()}>
          Send
        </Button>
      </div>
    </div>
  );
}
