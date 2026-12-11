import { useEffect, useRef, useState } from "react";
import type { IdeaDraft, WaitLink } from "@hive/shared";
import { api } from "../api/client";
import { useKeepFieldInView } from "./keepFieldInView";
import { waitIds } from "./waitPicks";
import { WaitsForPicker } from "./WaitsForPicker";
import { Button } from "./ui/Button";
import { TextBox } from "./ui/TextBox";
import styles from "./IdeaDraftForm.module.css";
import { TextField } from "./ui/TextField";

/** The draft form, in the chat column under the log: Title, Idea, Add and Cancel. Its text is local; a ready draft fills it, a failed one leaves it empty. */
export function IdeaDraftForm({ projectId, chatId, draft, onChanged }: { projectId: string; chatId: string; draft: IdeaDraft; onChanged: () => void }) {
  const formRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(draft.status === "ready" || draft.status === "start-failed" ? draft.title : "");
  const [text, setText] = useState(draft.status === "ready" || draft.status === "start-failed" ? draft.text : "");
  // The cards the idea waits for: Add & start is greyed while any is picked, since an idea that waits can't start.
  const [waitsFor, setWaitsFor] = useState<WaitLink[]>([]);
  const [busy, setBusy] = useState(false);
  // Add & start shows Starting… for its whole request, whatever a refetch says.
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A failed Start's own reason, shown in place of the draft's.
  const [startError, setStartError] = useState<string | null>(null);
  const drafting = draft.status === "drafting";
  const startFailed = draft.status === "start-failed";
  const underWay = startFailed && draft.reason === "";

  // The draft turn finished: its words fill the fields. A refetch with the same words leaves your edits alone. Done
  // while rendering, not in an effect: an effect's first run could land after an edit made before it, and undo it
  // (docs/changelog/2026-12-10-upstream-through-013e445.md).
  const words = JSON.stringify([draft.status, draft.title, draft.text]);
  const [filledFrom, setFilledFrom] = useState(words);
  if (filledFrom !== words) {
    setFilledFrom(words);
    const filled = draft.status === "ready" || draft.status === "start-failed";
    setTitle(filled ? draft.title : "");
    setText(filled ? draft.text : "");
  }

  // Another card's form: a failed Start's reason, or a failed add's error, was about something before it.
  useEffect(() => {
    setStartError(null);
    if (draft.cardId) setError(null);
  }, [draft.cardId]);

  /** `adds`: the action adds the idea, so a failure refetches the chat, which may say the idea was added already. */
  async function run(action: () => Promise<unknown>, failure: string, adds = false) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
      // A lost answer, or the hive's "Start or close the idea first": the chat's form may wait on a card already.
      if (adds) onChanged();
    } finally {
      setBusy(false);
    }
  }

  const filled = title.trim() !== "" && text.trim() !== "";
  const canAdd = !busy && !drafting && !startFailed && filled;
  const add = () =>
    void run(
      () => api.newCard({ projectId, title: title.trim(), text: text.trim(), chatId, ...(waitsFor.length > 0 ? { waitsFor: waitIds(waitsFor) } : {}) }),
      "Could not add the idea.",
      true,
    );
  async function addAndStart() {
    setStarting(true);
    try {
      await run(
        () => api.newCard({ projectId, title: title.trim(), text: text.trim(), chatId, start: true }),
        "Could not add the idea.",
        true,
      );
    } finally {
      setStarting(false);
    }
  }
  async function startAdded() {
    if (!draft.cardId) return;
    const cardId = draft.cardId;
    setBusy(true);
    setStarting(true);
    setError(null);
    setStartError(null);
    try {
      await api.moveCard(cardId, { lane: "refine" });
      onChanged();
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Could not start the idea.");
    } finally {
      setBusy(false);
      setStarting(false);
    }
  }
  const locked = drafting || startFailed;

  useKeepFieldInView(formRef);

  return (
    <div ref={formRef} className={styles.form}>
      <div className={styles.fields}>
        {drafting ? <p className={styles.drafting}>Drafting…</p> : null}
        {underWay ? <p className={styles.drafting}>Starting…</p> : null}
        {draft.status === "failed" ? (
          <p className={styles.error} role="alert">
            {draft.reason}
          </p>
        ) : null}
        {startFailed && !underWay ? (
          <p className={styles.error} role="alert">
            Added to Ideas, but it didn't start: {startError ?? draft.reason}
          </p>
        ) : null}
        <label className={styles.field}>
          Title
          <TextField className={styles.control} value={title} disabled={locked} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className={`${styles.field} ${styles.grow}`}>
          Idea
          <TextBox
            className={styles.control}
            rows={4}
            value={text}
            disabled={locked}
            onSend={add}
            canSend={canAdd}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {!startFailed ? (
          <WaitsForPicker projectId={projectId} value={waitsFor} disabled={busy || drafting} onChange={setWaitsFor} />
        ) : null}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div className={styles.actions}>
        {startFailed ? (
          <>
            <Button variant="primary" icon="laneActions.start" disabled={busy || underWay || !draft.cardId} onClick={() => void startAdded()}>
              {starting || underWay ? "Starting…" : "Start"}
            </Button>
            <Button disabled={busy || underWay} onClick={() => void run(() => api.closeDraft(chatId), "Could not close the form.")}>
              Close
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" disabled={!canAdd} onClick={add}>
              Add
            </Button>
            <Button icon="laneActions.start" disabled={!canAdd || waitsFor.length > 0} onClick={() => void addAndStart()}>
              {starting ? "Starting…" : "Add & start"}
            </Button>
            <Button disabled={busy} onClick={() => void run(() => api.closeDraft(chatId), "Could not close the form.")}>
              Cancel
            </Button>
          </>
        )}
      </div>
      {!startFailed && waitsFor.length > 0 ? <p className={styles.note}>Add & start is greyed until then.</p> : null}
    </div>
  );
}
