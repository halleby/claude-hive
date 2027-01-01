import { useEffect, useRef, useState } from "react";
import { joinImages, splitImages, type CardDetail, type WaitLink } from "@hive/shared";
import { api } from "../api/client";
import { ImageField } from "./ImageTray";
import { ideaCommands } from "./hiveCommands";
import { useImageTray, WAIT_FOR_IMAGES } from "./useImageTray";
import { Button } from "./ui/Button";
import { Panel } from "./ui/Panel";
import { TextBox } from "./ui/TextBox";
import { sameWaits, waitIds } from "./waitPicks";
import { WaitsForPicker } from "./WaitsForPicker";
import styles from "./IdeaPanel.module.css";
import { TextField } from "./ui/TextField";

interface Props {
  detail: CardDetail;
  /** The title and text as typed: the Ideas view holds them, since the lane bar's Start saves them too. */
  title: string;
  text: string;
  onTitle: (title: string) => void;
  onText: (text: string) => void;
  /** What the idea waits for as picked: the Ideas view holds it with the title and text, so Start reads it too. */
  waitsFor: readonly WaitLink[];
  onWaitsFor: (links: WaitLink[]) => void;
  /** The idea was saved: fetch the card again. */
  onChanged: () => void;
  /** An image of the idea is still uploading: the view greys Start while it is. */
  onBusy?: (busy: boolean) => void;
}

/** Whether both of an idea's fields have something in them. */
export function ideaFilled(title: string, text: string): boolean {
  return title.trim() !== "" && text.trim() !== "";
}

/** Whether the typed title or text differ from the card's saved idea. */
export function ideaChanged(detail: { ideaTitle: string; ideaText: string }, title: string, text: string): boolean {
  return title.trim() !== detail.ideaTitle || text.trim() !== detail.ideaText;
}

/** Whether the picked Waits for names other cards than the card's saved list, whatever their order. */
export function waitsForChanged(detail: { waitsFor: readonly WaitLink[] }, pick: readonly WaitLink[]): boolean {
  return !sameWaits(pick, detail.waitsFor);
}

/** The editor for a card in Ideas: its title, text and Waits for, and Save. Start is in the lane bar. */
export function IdeaPanel({ detail, title, text, onTitle, onText, waitsFor, onWaitsFor, onChanged, onBusy }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // `text` is the idea as stored, its images as marker lines: the box shows the words, the tray holds the images, and
  // each change joins them into `text` again, which Start and Save send (docs/changelog/2026-12-23-pasted-images.md).
  const [stored] = useState(() => splitImages(text));
  const tray = useImageTray({ initial: stored.ids, keep: "idea" });
  // The box keeps its own words, so a trailing space survives; `text` gets them joined with the images.
  const [words, setWords] = useState(stored.words);
  const wordsRef = useRef(words);
  wordsRef.current = words;
  // What the box last said, or was given: a `text` that differs is a change from outside, such as an edit in another tab.
  const mine = useRef(text);
  const say = (next: string) => {
    mine.current = next;
    onText(next);
  };
  const setTray = tray.set;
  useEffect(() => {
    if (text === mine.current) return;
    mine.current = text;
    const now = splitImages(text);
    setWords(now.words);
    setTray(now.ids);
  }, [text, setTray]);
  const idsKey = tray.ids.join(",");
  useEffect(() => {
    const next = joinImages(wordsRef.current, tray.ids);
    if (next !== mine.current.trim()) say(next);
    // Only a change of the tray's images joins again: the box's words join as they're typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);
  useEffect(() => {
    onBusy?.(tray.busy);
  }, [tray.busy, onBusy]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.updateIdea(detail.id, { title: title.trim(), text: text.trim(), waitsFor: waitIds(waitsFor) });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the idea.");
    } finally {
      setBusy(false);
    }
  }

  // Enter in the Idea box presses Save, the box's own action, never Start, which moves the card.
  const canSave = !busy && !tray.busy && (ideaChanged(detail, title, text) || waitsForChanged(detail, waitsFor)) && ideaFilled(title, text);
  const saveNow = () => void save();
  // Why Save is greyed, beside it. While it saves or an image uploads, the button and the images' line say it.
  const saveReason =
    canSave || busy || tray.busy ? null : ideaFilled(title, text) ? "Nothing to save yet." : "An idea needs a title and a text.";

  return (
    <Panel title="Idea" data-focus="" className={styles.panel}>
      <div className={styles.form}>
        <label className={styles.field}>
          Title
          <TextField
            className={styles.control}
            value={title}
            onChange={(event) => onTitle(event.target.value)}
          />
        </label>
        <ImageField tray={tray} label="Idea" htmlFor={`idea-text-${detail.id}`} className={styles.field} disabled={busy}>
          <TextBox
            id={`idea-text-${detail.id}`}
            keep={`${window.location.pathname}|idea`}
            className={styles.control}
            files={{ source: { cardId: detail.id }, place: "below" }}
            commands={ideaCommands({ cardId: detail.id })}
            rows={8}
            value={words}
            onSend={saveNow}
            canSend={canSave}
            onChange={(event) => {
              setWords(event.target.value);
              say(joinImages(event.target.value, tray.ids));
            }}
          />
        </ImageField>
        {tray.busy ? <p className={styles.note}>{WAIT_FOR_IMAGES}</p> : null}
        <WaitsForPicker
          projectId={detail.projectId}
          forCard={detail.id}
          value={waitsFor}
          current={detail.waitsFor}
          links
          onChange={onWaitsFor}
          disabled={busy}
        />
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button disabled={!canSave} onClick={saveNow}>
            Save
          </Button>
          {saveReason ? <p className={styles.reason}>{saveReason}</p> : null}
        </div>
      </div>
    </Panel>
  );
}
