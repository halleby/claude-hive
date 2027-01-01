import { useEffect, useState } from "react";
import { Link } from "react-router";
import { joinImages, splitImages, type CardSummary, type ProjectIdea, type ProjectSummary, type WaitLink } from "@hive/shared";
import { api } from "../api/client";
import { cardBadge, STATE_ICON } from "./cardBadge";
import { showBinned } from "./binned";
import { backFromBin } from "./binText";
import { deleteQuestion } from "./deleteText";
import { ideaChanged, ideaFilled } from "./IdeaPanel";
import { ImageField } from "./ImageTray";
import { ideaCommands } from "./hiveCommands";
import { usePhoneWidth } from "./phone";
import { useImageTray, WAIT_FOR_IMAGES } from "./useImageTray";
import { pickedStartReason, sameWaits, waitIds } from "./waitPicks";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { TextBox } from "./ui/TextBox";
import { ChainList, WaitsForLine } from "./WaitsForLine";
import { WaitsForPicker } from "./WaitsForPicker";
import { YourWords } from "./YourWords";
import styles from "./IdeaItem.module.css";
import { TextField } from "./ui/TextField";

export type IdeaMode = "view" | "edit" | "delete";

interface Props {
  idea: ProjectIdea;
  project: ProjectSummary;
  /** Which of Edit and Delete is open: the page holds it, so one idea at a time is. */
  mode: IdeaMode;
  onMode: (mode: IdeaMode) => void;
  /** The idea moved to Refine. */
  onStarted: (card: CardSummary) => void;
  onDeleted: (cardId: string) => void;
}

/**
 * One idea on a project's Ideas page (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md): its title,
 * whole text and the chat it came from, with Start, Edit and Delete in place. The typed draft lives here, so an open
 * editor keeps what you typed while the list reloads.
 */
export function IdeaItem({ idea, project, mode, onMode, onStarted, onDeleted }: Props) {
  const { card, text, fromChat } = idea;
  // What Delete does to the ideas that wait for this one; missing reads as none.
  const deletedWith = idea.deletedWith ?? { goes: [], stays: [] };
  const [title, setTitle] = useState(card.title);
  // The draft holds the idea's words; its images are the tray's, filled from the stored markers.
  const [draft, setDraft] = useState(() => splitImages(text).words);
  // Kept over a reload only while Edit is open, as the box's words are: a cancelled edit's images aren't unsent.
  const tray = useImageTray({ initial: splitImages(text).ids, ...(mode === "edit" ? { keep: `idea ${card.id}` } : {}) });
  // Until you touch the picks, they follow the live list: a card that lands while Edit is open reads on main.
  const [picked, setPicked] = useState<WaitLink[] | null>(null);
  const pick = picked ?? card.waitsFor;
  const [starting, setStarting] = useState(false);
  // On the desktop Start leads the row: Edit and Delete are ghost buttons beside it. A phone keeps its three alike.
  const quiet = usePhoneWidth() ? undefined : "ghost";
  const [startError, setStartError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Escape closes Edit or Delete with nothing done, wherever the focus is.
  useEffect(() => {
    if (mode === "view" || deleting || saving) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onMode("view");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, deleting, saving, onMode]);

  // A form opened again starts from the saved idea, not from words typed before Cancel.
  function open(next: IdeaMode) {
    setSaveError(null);
    setDeleteError(null);
    if (next === "edit") {
      setTitle(card.title);
      const stored = splitImages(text);
      setDraft(stored.words);
      tray.set(stored.ids);
      setPicked(null);
    }
    onMode(next);
  }

  async function start() {
    setStarting(true);
    setStartError(null);
    try {
      const moved = await api.moveCard(card.id, { lane: "refine" });
      onStarted(moved && typeof moved === "object" && "id" in moved ? moved : { ...card, lane: "refine" });
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Could not start the idea.");
    } finally {
      setStarting(false);
    }
  }

  const joined = joinImages(draft, tray.ids);

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      await api.updateIdea(card.id, { title: title.trim(), text: joined, waitsFor: waitIds(pick) });
      onMode("view");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save the idea.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const { entry } = await api.deleteCard(card.id, deletedWith.goes.map((idea) => idea.id));
      showBinned(entry);
      onDeleted(card.id);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete the idea.");
      setDeleting(false);
    }
  }

  const pickChanged = !sameWaits(pick, card.waitsFor);
  const canSave =
    !saving &&
    !tray.busy &&
    (ideaChanged({ ideaTitle: card.title, ideaText: text }, title, joined) || pickChanged) &&
    ideaFilled(title, joined);
  const waitReason = pickedStartReason(card.waitsFor);
  const waits = waitReason !== null;
  const badge = cardBadge(card);
  const stateIcon = badge ? STATE_ICON[badge.tone] : undefined;
  const saveNow = () => void save();
  const error = startError ?? card.moveError;

  return (
    <li className={styles.idea} data-project-color={project.color} data-takes-escape={mode !== "view" || undefined}>
      {mode === "edit" ? (
        <form
          className={styles.form}
          aria-label="Edit this idea"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSave) saveNow();
          }}
        >
          <label className={styles.field}>
            Title
            <TextField
              className={styles.control}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <ImageField tray={tray} label="Idea" htmlFor={`idea-text-${card.id}`} className={styles.field} disabled={saving}>
            <TextBox
              id={`idea-text-${card.id}`}
              keep={`${window.location.pathname}|idea ${card.id}`}
              className={styles.control}
              files={{ source: { cardId: card.id }, place: "below" }}
              commands={ideaCommands({ cardId: card.id })}
              rows={4}
              value={draft}
              onSend={saveNow}
              canSend={canSave}
              onChange={(event) => setDraft(event.target.value)}
            />
          </ImageField>
          {tray.busy ? <p className={styles.reason}>{WAIT_FOR_IMAGES}</p> : null}
          <WaitsForPicker
            projectId={project.id} forCard={card.id} value={pick} current={card.waitsFor} onChange={setPicked}
            disabled={saving}
          />
          {saveError ? (
            <p className={styles.error} role="alert">
              {saveError}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button compact variant="primary" disabled={!canSave} onClick={saveNow}>
              Save
            </Button>
            <Button compact disabled={saving} onClick={() => onMode("view")}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className={styles.head}>
            {/* The state follows Settings' Card state, as a tile with no track does: the lit hand before the title under
                Lit track or Icon by title, the pill under Pill. The pill's word stays for screen readers (global.css). */}
            {stateIcon ? (
              <span className={styles.stateIcon} data-state={badge?.tone} data-card-mark="icon" data-untracked>
                <Icon name={stateIcon} size="md" />
              </span>
            ) : null}
            <Link to={`/cards/${card.id}`} className={styles.title}>
              {card.title}
            </Link>
            {badge ? (
              <Badge tone={badge.tone} data-card-mark="pill">
                {badge.label}
              </Badge>
            ) : null}
          </div>
          <WaitsForLine links={card.waitsFor} ownProjectId={project.id} />
          <YourWords text={text} caption={{ who: "You", lane: "ideas" }}>
            {(words) => <p className={styles.text}>{words}</p>}
          </YourWords>
          {fromChat ? (
            <p className={styles.from}>
              From the chat <Link to={`/projects/${project.id}/chat/${fromChat.id}`}>{fromChat.title}</Link>
            </p>
          ) : null}
          {mode === "delete" ? (
            <div className={styles.confirm} role="group" aria-label="Delete this idea">
              <p className={styles.question}>{deleteQuestion(card, "tile", deletedWith.goes)}</p>
              <ChainList deletedWith={deletedWith} ownProjectId={project.id} />
              <p className={styles.question}>{backFromBin(deletedWith.goes.length)}</p>
              <div className={styles.actions}>
                <Button compact variant="danger" disabled={deleting} onClick={() => void remove()}>
                  {deleting ? "Deleting…" : "Delete"}
                </Button>
                <Button compact disabled={deleting} onClick={() => onMode("view")}>
                  Cancel
                </Button>
              </div>
              {deleteError ? (
                <p className={styles.error} role="alert">
                  {deleteError}
                </p>
              ) : null}
            </div>
          ) : (
            <div className={styles.actions}>
              <Button compact icon="laneActions.start" disabled={starting || waits} title={waitReason ?? undefined} onClick={() => void start()}>
                Start
              </Button>
              <Button compact variant={quiet} disabled={starting} onClick={() => open("edit")}>
                Edit
              </Button>
              <Button compact variant={quiet} className={styles.delete} onClick={() => open("delete")}>
                Delete
              </Button>
            </div>
          )}
          {mode !== "delete" && waitReason ? <p className={styles.reason}>{waitReason}</p> : null}
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
        </>
      )}
    </li>
  );
}
