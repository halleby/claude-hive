import { useEffect, useId, useState } from "react";
import { joinImages } from "@hive/shared";
import { api } from "../api/client";
import { Button } from "./ui/Button";
import { TextBox } from "./ui/TextBox";
import { ImageField } from "./ImageTray";
import { useLaneActionDone } from "./laneActions";
import { useImageTray, WAIT_FOR_IMAGES } from "./useImageTray";
import styles from "./NarrowRow.module.css";

interface Props {
  cardId: string;
  /** Read the card again, once the server took the words. */
  onMoved: () => void;
  onCancel: () => void;
}

/**
 * Narrow the scope's box, in the lane bar's confirm row's place (docs/specs/2026-12-16-way-out-for-stopped-cards.md,
 * Lane actions): what to cut, in your words, which the spec writer applies. Send is greyed while the box is empty,
 * whitespace counting as empty; images alone fill it. A refusal shows under the box and keeps what you wrote.
 */
export function NarrowRow({ cardId, onMoved, onCancel }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const laneActionDone = useLaneActionDone();
  const id = useId();
  const tray = useImageTray({ keep: "narrow" });
  const said = joinImages(text, tray.ids);
  const canSend = said !== "" && !busy && !tray.busy;

  useEffect(() => {
    if (busy) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  async function send() {
    if (!canSend) return;
    setBusy(true);
    setError(null);
    try {
      await api.narrow(cardId, said);
      onMoved();
      laneActionDone("narrow");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.row} role="group" aria-label="Narrow the scope" data-takes-escape>
      <ImageField tray={tray} label="What to cut" htmlFor={id} className={styles.field} disabled={busy}>
        <TextBox
          id={id}
          keep={`${window.location.pathname}|narrow`}
          className={styles.control}
          files={{ source: { cardId }, place: "below" }}
          rows={3}
          value={text}
          disabled={busy}
          onSend={() => void send()}
          canSend={canSend}
          onChange={(event) => setText(event.target.value)}
        />
      </ImageField>
      {tray.busy ? <p className={styles.note}>{WAIT_FOR_IMAGES}</p> : null}
      <div className={styles.actions}>
        <Button compact variant="primary" icon="laneActions.narrow" disabled={!canSend} onClick={() => void send()}>
          Narrow the scope
        </Button>
        <Button compact disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
