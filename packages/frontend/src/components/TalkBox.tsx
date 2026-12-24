import { useRef, useState } from "react";
import { COMMAND_WITHOUT_IMAGES, commandWord, joinImages, type FileSource, type PendingItem } from "@hive/shared";
import type { BoxCommands } from "./barCommands";
import { useFocusOnArrival } from "./focusOnArrival";
import { ImageField } from "./ImageTray";
import type { AnswerFn, PendingPlacement } from "./PendingCard";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Markdown } from "./ui/Markdown";
import { TextBox } from "./ui/TextBox";
import { Lamp } from "./PendingLamp";
import { useImageTray, WAIT_FOR_IMAGES } from "./useImageTray";
// The box stands where the question card stood, in its frame, so the two can't drift apart.
import styles from "./PendingCard.module.css";

interface Props {
  item: Extract<PendingItem, { kind: "question" }>;
  onError: (message: string) => void;
  answer: AnswerFn;
  placement: PendingPlacement;
  /** The files the box lists after @; left out, it lists none. */
  files?: FileSource;
  /** What the box lists after `/`; left out, it lists nothing. */
  commands?: BoxCommands;
  /** The card is paused: nothing goes to the session until you resume it. */
  paused: boolean;
}

/**
 * What stands in a question's place once you pressed Chat about this where the turn must end with its report (Plan,
 * Build, Check): what was asked, with no options, and the box your words go in. The turn waits for them, so this is
 * what waits for you, and it's lit as the question was
 * (docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md).
 */
export function TalkBox({ item, onError, answer, placement, files, commands, paused }: Props) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const tray = useImageTray({ keep: `talk ${item.id}` });
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // In the entry you opened yourself, the cursor stays where you left it.
  useFocusOnArrival(boxRef, item.id, placement === "chat" && !paused);
  const commandImages = commandWord(text) !== null && tray.count > 0;
  const canSend = (text.trim() !== "" || tray.ids.length > 0) && !tray.busy && !commandImages && !sending && !paused;

  async function send() {
    if (!canSend) return;
    setSending(true);
    try {
      await answer(item.id, { chat: joinImages(text, tray.ids) });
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
        <ImageField tray={tray} label="Your message" labelClassName={styles.messageLabel} htmlFor={`talk-${item.id}`} disabled={paused}>
          <TextBox
            ref={boxRef}
            id={`talk-${item.id}`}
            keep={`${window.location.pathname}|talk ${item.id}`}
            className={styles.message}
            // The box may sit in a chat log's own scroll box, which would cut a list above it off at its top edge.
            files={files && { source: files, place: "below" }}
            commands={commands && { ...commands, place: "below" }}
            rows={3}
            value={text}
            disabled={paused}
            onSend={() => void send()}
            canSend={canSend}
            onChange={(event) => setText(event.target.value)}
          />
        </ImageField>
        {commandImages || tray.busy ? (
          <p className={styles.hint}>{commandImages ? COMMAND_WITHOUT_IMAGES : WAIT_FOR_IMAGES}</p>
        ) : null}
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
