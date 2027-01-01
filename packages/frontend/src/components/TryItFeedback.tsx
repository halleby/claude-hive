import { useId, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { splitImages, type CardDetail, type LaneActionState } from "@hive/shared";
import { api } from "../api/client";
import { useCardCommands } from "./barCommands";
import { LaneActionNote } from "./LaneActionButtons";
import { ImageField } from "./ImageTray";
import { actionOf, useLaneActionPress, type LaneActionCalls } from "./laneActions";
import type { ImageTrayState } from "./useImageTray";
import { Button } from "./ui/Button";
import { TextBox } from "./ui/TextBox";
import { YourWords } from "./YourWords";
import styles from "./TryItFeedback.module.css";

interface Props {
  detail: CardDetail;
  /** The feedback box's words: the Try it view holds them, so the box can move on a stacked page and lose nothing. */
  text: string;
  setText: Dispatch<SetStateAction<string>>;
  /** The feedback box's images: the view holds them with the words, since Send back sends both. */
  tray: ImageTrayState;
  /** The box's textarea, for the view that writes a failed bullet's line into it and focuses it. */
  boxRef?: RefObject<HTMLTextAreaElement | null>;
  /** The Try it view's one list of lane actions: the box draws only its Send back. */
  actions: LaneActionState[];
  /** The view's calls: Send back's, which sends `text`. */
  calls: LaneActionCalls;
  /** Called after an action or Edit succeeds, so the page can load the card again. */
  onMoved: () => void;
}

/**
 * Try it's feedback form, where the left column's reply box would be: your stored Send back words with Edit after a
 * failed pick, the box (or your words in its place while the spec keeper reads them), Send back, its own reason while
 * it's greyed, and your earlier feedback. Send back is the one lane action drawn here, plain, as Send stays with the
 * reply; Accept and the rest are the lane bar's (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Lane
 * actions once).
 */
export function TryItFeedback({ detail, text, setText, tray, boxRef, actions, calls, onMoved }: Props) {
  const { press, busy, error } = useLaneActionPress(detail.id, { calls, onMoved });
  const commands = useCardCommands(detail);
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const boxId = useId();
  const reading = detail.turnRunning && detail.sendBack !== null;
  const sendBack = actionOf(actions, "send-back");
  const waiting = busy || editing;
  const paused = detail.paused != null;
  const canSendBack = !waiting && !!sendBack?.enabled;
  // Feedback that started an amendment is still feedback you sent: its words are listed too.
  const earlier = detail.history.tryit.flatMap((round) =>
    round.kind === "feedback" ? [round.text] : round.kind === "amendment" ? [round.amendment.words] : []);

  function pressHere(action: LaneActionState) {
    setEditError(null);
    return press(action);
  }

  // Edit is a form control, not a lane action: it reports nothing to the page but reloads the card.
  async function edit() {
    const words = detail.sendBack?.text ?? "";
    setEditError(null);
    setEditing(true);
    try {
      await api.editSendBack(detail.id);
      // Words or images put into the box since the failed pick are kept, not replaced by the old ones. The stored
      // text holds its images as markers: the words go in the box and the images in the tray.
      const stored = splitImages(words);
      if (text.trim() === "" && tray.count === 0) {
        setText(stored.words);
        tray.set(stored.ids);
      }
      onMoved();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setEditing(false);
    }
  }

  return (
    <div className={styles.form}>
      {detail.sendBack && !reading ? (
        <div className={styles.stored}>
          <YourWords text={detail.sendBack.text} caption={{ who: "You", lane: "tryit" }}>
            {(words) => <p className={styles.feedbackText}>{words}</p>}
          </YourWords>
          <div>
            <Button compact disabled={waiting || paused || detail.waiting !== null} onClick={() => void edit()}>
              Edit
            </Button>
          </div>
        </div>
      ) : null}
      {/* While the keeper reads, your words take the box's place; the log above already says it's reading them. */}
      {reading ? (
        <YourWords text={detail.sendBack?.text ?? ""} caption={{ who: "You", lane: "tryit" }}>
          {(words) => <p className={styles.feedbackText}>{words}</p>}
        </YourWords>
      ) : (
        // The label is the box's name, in sight: a placeholder alone goes with the first word you type.
        <ImageField tray={tray} disabled={paused} label="What you found" labelClassName={styles.label} htmlFor={boxId}>
          <TextBox
            ref={boxRef}
            id={boxId}
            className={styles.feedback}
            files={{ source: { cardId: detail.id }, place: "above", className: styles.feedbackSlot }}
            commands={{ ...commands, place: "above" }}
            aria-label="What you found"
            placeholder="What you found, if anything"
            value={text}
            // Enter presses Send back through this place's own press, so it reports the lane action as a click does.
            onSend={() => {
              if (sendBack) void pressHere(sendBack);
            }}
            canSend={canSendBack && !paused}
            disabled={paused}
            onChange={(e) => setText(e.target.value)}
          />
        </ImageField>
      )}
      {paused ? <p className={styles.hint}>Resume the card to send feedback</p> : null}
      {sendBack ? (
        <div className={styles.send}>
          <Button
            icon="laneActions.send-back"
            disabled={waiting || !sendBack.enabled}
            title={sendBack.reason ?? undefined}
            onClick={() => void pressHere(sendBack)}
          >
            {sendBack.label}
          </Button>
        </div>
      ) : null}
      <LaneActionNote reason={sendBack && !sendBack.enabled ? sendBack.reason : null} error={error ?? editError} />
      {earlier.length > 0 ? (
        <details>
          <summary>Your earlier feedback</summary>
          <div className={styles.earlier}>
            {earlier.map((words, index) => (
              <div key={earlier.length - index}>
                <h4 className={styles.heading}>Feedback {earlier.length - index}</h4>
                <YourWords text={words} caption={{ who: "You", lane: "tryit" }}>
                  {(shown) => <p className={styles.feedbackText}>{shown}</p>}
                </YourWords>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
