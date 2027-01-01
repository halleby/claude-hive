import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { PROJECT_COLORS, type ProjectColor, type ProjectIcon, type ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { projectIconChoices } from "../icons/icons";
import { usePhoneWidth } from "./phone";
import { Button } from "./ui/Button";
import { MarkSlot } from "./ui/MarkSlot";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./ProjectMarkPicker.module.css";

/** The picker's name, on the mark that opens it and on the picker itself. */
export const pickerName = (project: string) => `Color and icon of ${project}`;

/**
 * Whether the browser has the popover API. Only then does the picker carry `popover`: a browser without it, jsdom
 * among them, hides every `[popover]` element, and would never show the picker.
 */
const hasPopover = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

/**
 * Up and Down in the Icon grid move a whole row, as the grid draws it: the browser's own radio keys move one icon either
 * way. The row's length is read from the grid's columns, 14 on a wide window and 7 on a phone. Left, Right and the
 * Color rows keep the browser's keys.
 */
function moveByRow(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  const grid = event.currentTarget;
  const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
  if (columns < 2) return;
  const radios = [...grid.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const at = radios.indexOf(event.target as HTMLInputElement);
  if (at === -1) return;
  event.preventDefault();
  const next = radios[at + (event.key === "ArrowDown" ? columns : -columns)];
  if (!next) return;
  next.focus();
  // A click checks it and fires its change, as the browser's own arrow keys do.
  next.click();
}

/** A mark as the picker holds it while you choose: nothing of it is saved until Save. */
interface Draft {
  color: ProjectColor;
  icon: ProjectIcon;
}

interface Props {
  project: ProjectSummary;
  /** The project as the hive saved it, for a caller that keeps its own list: the pick then settles at once. */
  onProject?: (project: ProjectSummary) => void;
  /** The mark's size: `lg` (24px), the default, or `sm` (16px), as `ProjectMark` draws it. */
  size?: "lg" | "sm";
  /** On the wrap around the mark's slot: where the caller places it, and the name's font the slot resolves its centre in. */
  className?: string;
}

/**
 * A project's mark as a button that opens its Color and Icon picker (docs/changelog/2026-12-06-projects-page-rows-with-a-mark-picker.md,
 * docs/changelog/2026-12-06-home-headings-open-the-mark-picker.md). The picker is a non-modal dialog in the top layer
 * (`popover="manual"`), so no scrolling column clips it, anchored under the mark; on a phone it is a sheet at the foot
 * of the screen, over a scrim. A pick changes the picker's own draft, which its head shows as the mark beside the
 * project's name; nothing is saved until Save, which sends what changed in one call and closes the picker
 * (docs/changelog/2027-01-01-mark-picker-saves-on-save.md). Cancel, Esc, a click outside and Tab out of it close it
 * and drop the draft; Esc and the buttons give the cursor back to the mark. Enter in it presses Save.
 */
export function ProjectMarkPicker({ project, onProject, size = "lg", className }: Props) {
  const pickerId = `${useId()}picker`;
  const phone = usePhoneWidth();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What Save stored, shown on the mark until the project the caller hands in carries it: at once where the caller
  // takes the saved project (`onProject`), else when the hive's `project.updated` reaches the caller's list, so the
  // mark never flickers back to what it was.
  const [saved, setSaved] = useState<Draft | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  // What the picker opened with: Save sends what you changed from it, so a field you left alone keeps a change made
  // elsewhere meanwhile.
  const opened = useRef<Draft | null>(null);
  // Counts the picker's closings: a save that answers after its picker closed leaves a picker opened since alone.
  const closings = useRef(0);
  const picking = draft !== null;
  const shown: Draft = saved ?? { color: project.color, icon: project.icon };

  // The project changed, by this save or from elsewhere: the mark follows it from here on.
  useEffect(() => setSaved(null), [project.color, project.icon]);

  function close() {
    closings.current += 1;
    setDraft(null);
    setError(null);
  }

  function togglePicker() {
    if (picking) {
      close();
      return;
    }
    opened.current = shown;
    setError(null);
    setDraft(shown);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;
    const mine = closings.current;
    const from = opened.current ?? shown;
    const changes: Partial<Draft> = {};
    if (draft.color !== from.color) changes.color = draft.color;
    if (draft.icon !== from.icon) changes.icon = draft.icon;
    if (Object.keys(changes).length > 0) {
      setSaving(true);
      setError(null);
      try {
        const stored = await api.updateProject(project.id, changes);
        setSaved({ color: stored.color, icon: stored.icon });
        onProject?.(stored);
      } catch (err) {
        // Closed meanwhile: the error belongs to no picker that is open now.
        if (mine === closings.current) setError(err instanceof Error ? err.message : "Could not save the color and icon.");
        return;
      } finally {
        setSaving(false);
      }
    }
    // Closed meanwhile, by Esc or a click outside: the cursor stays where you put it, and a picker opened since stays open.
    if (mine !== closings.current) return;
    close();
    markRef.current?.focus();
  }

  // A failed save leaves the picker open. Save was greyed while it ran, and the browser took the cursor off it: Save
  // takes it back, so Enter and Tab go on from the picker.
  useEffect(() => {
    if (error && !wrapRef.current?.contains(document.activeElement)) saveRef.current?.focus();
  }, [error]);

  // A click anywhere outside closes the picker. On a phone the scrim, inside the wrap, closes it by its own click.
  useEffect(() => {
    if (!picking) return;
    function onDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) close();
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [picking]);

  // Open, the picker takes Esc first (docs/DESIGN-PRINCIPLES.md, Keys), and gives the cursor back to the mark. Caught on
  // the document before anything else, so Esc closes the picker even when a click on its padding, or on a radio in a
  // browser that doesn't focus one on click, left the cursor on the page. An open Remove question on Projects listens for
  // Escape on the window, and must stay open.
  useEffect(() => {
    if (!picking) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
      markRef.current?.focus();
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [picking]);

  // Opened, the picker goes to the top layer, then takes the cursor, on the checked color: the arrow keys pick from
  // there, and Tab reaches Icon. A browser without the popover API leaves it where it is.
  useEffect(() => {
    if (!picking) return;
    const picker = pickerRef.current;
    try {
      picker?.showPopover?.();
    } catch {
      // Already open.
    }
    picker?.querySelector<HTMLInputElement>("input:checked")?.focus();
    // The icons scroll inside the picker: it opens with the picked one in view, about the middle.
    const grid = gridRef.current;
    const picked = grid?.querySelector("input:checked")?.parentElement;
    if (grid && picked) grid.scrollTop = picked.offsetTop - (grid.clientHeight - picked.offsetHeight) / 2;
  }, [picking]);

  return (
    <div
      ref={wrapRef}
      className={[styles.wrap, className].filter(Boolean).join(" ")}
      data-size={size}
      // Open, the picker takes Esc first: the document listener above closes it.
      data-takes-escape={picking || undefined}
      onBlur={(event) => {
        // Tab out of the picker closes it. A click on its own padding moves the cursor nowhere, and keeps it open.
        const next = event.relatedTarget;
        if (picking && next instanceof Node && !event.currentTarget.contains(next)) close();
      }}
    >
      <MarkSlot size={size}>
        <button
          ref={markRef}
          type="button"
          className={styles.markButton}
          aria-label={pickerName(project.name)}
          title={pickerName(project.name)}
          aria-haspopup="dialog"
          aria-expanded={picking}
          aria-controls={picking ? pickerId : undefined}
          onClick={togglePicker}
        >
          <ProjectMark size={size} color={shown.color} icon={shown.icon} />
        </button>
      </MarkSlot>
      {draft && phone ? <div className={styles.scrim} data-testid="picker-scrim" onClick={close} /> : null}
      {draft ? (
        <div
          ref={pickerRef}
          id={pickerId}
          popover={hasPopover ? "manual" : undefined}
          className={styles.picker}
          role="dialog"
          aria-label={pickerName(project.name)}
        >
          <form className={styles.form} onSubmit={(event) => void save(event)}>
            {/* The mark as it will be, beside the name it stands by: what Save stores. */}
            <p className={styles.preview} data-testid="picker-preview">
              <ProjectMark color={draft.color} icon={draft.icon} ink="centre" />
              <span className={styles.previewName}>{project.name}</span>
            </p>
            <div className={styles.fields}>
              <fieldset className={styles.choices}>
                <legend className={styles.legend}>Color</legend>
                <div className={styles.swatches}>
                  {PROJECT_COLORS.map((choice) => (
                    <label key={choice.id} className={styles.target} title={choice.name}>
                      <input
                        type="radio"
                        className={styles.radio}
                        name={`color-${project.id}`}
                        checked={draft.color === choice.id}
                        onChange={() => setDraft({ ...draft, color: choice.id })}
                      />
                      <span className={styles.hidden}>{choice.name}</span>
                      <span className={styles.swatch} data-project-color={choice.id} aria-hidden="true" />
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className={styles.choices}>
                <legend className={styles.legend}>Icon</legend>
                <div ref={gridRef} className={styles.iconGrid} onKeyDown={moveByRow}>
                  {projectIconChoices.map((choice) => (
                    <label key={choice.id} className={styles.target} title={choice.name}>
                      <input
                        type="radio"
                        className={styles.radio}
                        name={`icon-${project.id}`}
                        checked={draft.icon === choice.id}
                        onChange={() => setDraft({ ...draft, icon: choice.id })}
                      />
                      <span className={styles.hidden}>{choice.name}</span>
                      <span className={styles.iconSwatch}>
                        <ProjectMark size="md" color={draft.color} icon={choice.id} ink="centre" />
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
            <div className={styles.actions}>
              <Button ref={saveRef} type="submit" variant="primary" compact disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
              <Button
                compact
                disabled={saving}
                onClick={() => {
                  close();
                  markRef.current?.focus();
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
