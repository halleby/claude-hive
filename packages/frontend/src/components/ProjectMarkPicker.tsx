import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { PROJECT_COLORS, PROJECT_ICONS, type ProjectColor, type ProjectIcon, type ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { usePhoneWidth } from "./phone";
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
  // A click checks it and fires its change, as the browser's own arrow keys do: the pick saves at once.
  next.click();
}

/**
 * One field's pick (color or icon). What you pressed shows at once while the save is under way, and stays shown until
 * the project the caller hands in carries it: at once where the caller takes the saved project (`onProject`), else when
 * the hive's `project.updated` reaches the caller's list, so the mark never flickers back. Arrow keys pick at every step,
 * so several saves can be under way: only the latest one's answer counts. A failed latest save puts the stored value
 * back, with an error line. A change made elsewhere after the latest save answered shows at once.
 */
function usePick<T extends string>(
  stored: T,
  send: (value: T) => Promise<ProjectSummary>,
  onProject: ((project: ProjectSummary) => void) | undefined,
  fallback: string,
) {
  const [pending, setPending] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answered, setAnswered] = useState(true);
  const latest = useRef(0);
  const lastStored = useRef(stored);

  useEffect(() => {
    if (pending !== null && answered && pending === stored) setPending(null);
  }, [pending, answered, stored]);

  useEffect(() => {
    if (lastStored.current === stored) return;
    lastStored.current = stored;
    if (answered) setPending(null);
  }, [stored, answered]);

  async function pick(value: T) {
    if (value === stored && pending === null) return;
    const n = ++latest.current;
    setPending(value);
    setError(null);
    setAnswered(false);
    try {
      const saved = await send(value);
      if (n === latest.current) onProject?.(saved);
    } catch (err) {
      if (n === latest.current) {
        setError(err instanceof Error ? err.message : fallback);
        setPending(null);
      }
    } finally {
      if (n === latest.current) setAnswered(true);
    }
  }

  return { shown: pending ?? stored, error, clearError: () => setError(null), pick };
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
 * of the screen, over a scrim. A pick saves at once and keeps the picker open. Esc closes it and gives the cursor back to
 * the mark; a click outside, or Tab out of it, closes it.
 */
export function ProjectMarkPicker({ project, onProject, size = "lg", className }: Props) {
  const pickerId = `${useId()}picker`;
  const phone = usePhoneWidth();
  const [picking, setPicking] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const color = usePick<ProjectColor>(
    project.color,
    (value) => api.updateProject(project.id, { color: value }),
    onProject,
    "Could not change the color.",
  );
  const icon = usePick<ProjectIcon>(
    project.icon,
    (value) => api.updateProject(project.id, { icon: value }),
    onProject,
    "Could not change the icon.",
  );

  function togglePicker() {
    if (!picking) {
      color.clearError();
      icon.clearError();
    }
    setPicking(!picking);
  }

  // A click anywhere outside closes the picker. On a phone the scrim, inside the wrap, closes it by its own click.
  useEffect(() => {
    if (!picking) return;
    function onDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setPicking(false);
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
      setPicking(false);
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
        if (picking && next instanceof Node && !event.currentTarget.contains(next)) setPicking(false);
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
          <ProjectMark size={size} color={color.shown} icon={icon.shown} />
        </button>
      </MarkSlot>
      {picking && phone ? <div className={styles.scrim} data-testid="picker-scrim" onClick={() => setPicking(false)} /> : null}
      {picking ? (
        <div
          ref={pickerRef}
          id={pickerId}
          popover={hasPopover ? "manual" : undefined}
          className={styles.picker}
          role="dialog"
          aria-label={pickerName(project.name)}
        >
          <fieldset className={styles.choices}>
            <legend className={styles.legend}>Color</legend>
            <div className={styles.swatches}>
              {PROJECT_COLORS.map((choice) => (
                <label key={choice.id} className={styles.target} title={choice.name}>
                  <input
                    type="radio"
                    className={styles.radio}
                    name={`color-${project.id}`}
                    checked={color.shown === choice.id}
                    onChange={() => void color.pick(choice.id)}
                  />
                  <span className={styles.hidden}>{choice.name}</span>
                  <span className={styles.swatch} data-project-color={choice.id} aria-hidden="true" />
                </label>
              ))}
            </div>
            {color.error ? (
              <p className={styles.error} role="alert">
                {color.error}
              </p>
            ) : null}
          </fieldset>
          <fieldset className={styles.choices}>
            <legend className={styles.legend}>Icon</legend>
            <div ref={gridRef} className={styles.iconGrid} onKeyDown={moveByRow}>
              {PROJECT_ICONS.map((choice) => (
                <label key={choice.id} className={styles.target} title={choice.name}>
                  <input
                    type="radio"
                    className={styles.radio}
                    name={`icon-${project.id}`}
                    checked={icon.shown === choice.id}
                    onChange={() => void icon.pick(choice.id)}
                  />
                  <span className={styles.hidden}>{choice.name}</span>
                  <span className={styles.iconSwatch}>
                    <ProjectMark size="md" color={color.shown} icon={choice.id} ink="centre" />
                  </span>
                </label>
              ))}
            </div>
            {icon.error ? (
              <p className={styles.error} role="alert">
                {icon.error}
              </p>
            ) : null}
          </fieldset>
        </div>
      ) : null}
    </div>
  );
}
