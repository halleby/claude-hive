import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router";
import {
  PROJECT_COLORS,
  PROJECT_ICONS,
  type BoardResponse,
  type ProjectColor,
  type ProjectIcon,
  type ProjectRemoval,
  type ProjectSummary,
  type Rulebook as RulebookData,
  type UpdateProjectBody,
} from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { Header } from "../components/Header";
import { useOpenProjects } from "../components/openProjects";
import { usePhoneWidth } from "../components/phone";
import { Rulebook } from "../components/Rulebook";
import { TrustWarning } from "../components/TrustWarning";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { ProjectMark } from "../components/ui/ProjectMark";
import { applyProjectEvent } from "../components/projectList";
import styles from "./Projects.module.css";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * What the confirm says once the count is in. One card reads "It has", several read "N of them have". The project's
 * chats are named whenever it has any, since they go with it.
 */
export function removalText(name: string, removal: ProjectRemoval): string {
  const { cards, unlanded, chats } = removal;
  const chatsGo = (also: string) =>
    chats === 0 ? "" : ` Its ${chats} ${plural(chats, "chat is", "chats are")} deleted${also}.`;
  if (cards === 0) return `Remove ${name}? It has no cards.${chatsGo("")} The folder stays as it is.`;
  const goes = `Its ${cards} ${plural(cards, "card is deleted with its worktree, branch", "cards are deleted with their worktrees, branches")} and history.`;
  let work: string;
  if (unlanded === 0) work = cards === 1 ? "It has no work that isn't on main." : "None has work that isn't on main.";
  else if (cards === 1) work = "It has work that isn't on main, which is lost.";
  else work = `${unlanded} of them ${plural(unlanded, "has", "have")} work that isn't on main, which is lost.`;
  return `Remove ${name}? ${goes} ${work}${chatsGo(" too")} The folder and its main stay as they are.`;
}

/** A collapsed row's word on the rulebook: "No rulebook" with no file, else how many rules it holds. */
export function rulebookSummary(view: RulebookData): string {
  const rules = view.groups.reduce((n, group) => n + group.rules.length, 0);
  if (rules === 0) return view.blob === null ? "No rulebook" : "No rules";
  return `${rules} ${plural(rules, "rule", "rules")}`;
}

/** The picker's name, on the mark that opens it and on the picker itself. */
export const pickerName = (project: string) => `Color and icon of ${project}`;

/**
 * Up and Down in the Icon grid move a whole row, as the grid draws it: the browser's own radio keys move one icon either
 * way. The row's length is read from the grid's columns, 12 on a wide window and 7 on a phone. Left, Right and the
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

type Count = { state: "counting" } | { state: "known"; removal: ProjectRemoval } | { state: "failed"; message: string };

interface RowProps {
  project: ProjectSummary;
  open: boolean;
  onToggle: () => void;
  onProject: (project: ProjectSummary) => void;
  onBoard: (board: BoardResponse) => void;
  onRemoved: (project: ProjectSummary, left: string[]) => void;
}

/**
 * One project's row: its mark, which opens the Color and Icon picker, and a disclosure with the name, the path, a
 * trust-warning cue when Claude Code doesn't trust the folder, and the rulebook in a word. Open, it shows the trust warning, the Rulebook section and Remove project. The open part stays
 * mounted while the row is closed, so an edit of the rulebook survives closing the row and the summary stays current.
 */
function ProjectRow({ project, open, onToggle, onProject, onBoard, onRemoved }: RowProps) {
  const id = useId();
  const nameId = `${id}name`;
  const pathId = `${id}path`;
  const summaryId = `${id}summary`;
  const trustId = `${id}trust`;
  const bodyId = `${id}body`;
  const pickerId = `${id}picker`;
  const phone = usePhoneWidth();
  // The swatch or icon you just pressed shows as checked while the save is under way. A failure puts the stored pick
  // back. Each fieldset has its own pending pick and its own error line.
  const [chosen, setChosen] = useState<ProjectColor | null>(null);
  const [colorError, setColorError] = useState<string | null>(null);
  const [chosenIcon, setChosenIcon] = useState<ProjectIcon | null>(null);
  const [iconError, setIconError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [rulebook, setRulebook] = useState<RulebookData | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [count, setCount] = useState<Count>({ state: "counting" });
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const checked = chosen ?? project.color;
  const checkedIcon = chosenIcon ?? project.icon;
  // The latest save per field. Arrow keys pick at every step, so several saves can be under way: only the latest one's
  // answer is shown, its failure reported, and its end clears the pending pick, so the mark never flickers back.
  const latest = useRef({ color: 0, icon: 0 });

  /** One save for both fieldsets: sends the one field, shows the pick at once, and puts the stored one back on a failure. */
  async function save<T>(
    field: "color" | "icon",
    value: T,
    stored: T,
    pending: T | null,
    setPending: (value: T | null) => void,
    setError: (message: string | null) => void,
    body: Pick<UpdateProjectBody, "color" | "icon">,
    fallback: string,
  ) {
    if (value === stored && pending === null) return;
    const n = ++latest.current[field];
    setPending(value);
    setError(null);
    try {
      const saved = await api.updateProject(project.id, body);
      if (n === latest.current[field]) onProject(saved);
    } catch (err) {
      if (n === latest.current[field]) setError(err instanceof Error ? err.message : fallback);
    } finally {
      if (n === latest.current[field]) setPending(null);
    }
  }

  const pick = (color: ProjectColor) =>
    save("color", color, project.color, chosen, setChosen, setColorError, { color }, "Could not change the color.");
  const pickIcon = (icon: ProjectIcon) =>
    save("icon", icon, project.icon, chosenIcon, setChosenIcon, setIconError, { icon }, "Could not change the icon.");

  function togglePicker() {
    if (!picking) {
      setColorError(null);
      setIconError(null);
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
  // browser that doesn't focus one on click, left the cursor on the page. An open Remove question listens for Escape on
  // the window, and must stay open.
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

  // Opened, the picker takes the cursor, on the checked color: the arrow keys pick from there, and Tab reaches Icon.
  useEffect(() => {
    if (picking) pickerRef.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, [picking]);

  function close() {
    setConfirming(false);
    setRemoveError(null);
  }

  /** Closing the row drops an open Remove question, unless the removal runs. */
  function toggle() {
    if (open && confirming && !removing) close();
    onToggle();
  }

  // The count is fetched when the confirm opens; closing it before the answer drops the answer.
  useEffect(() => {
    if (!confirming) return;
    let current = true;
    setCount({ state: "counting" });
    api
      .projectRemoval(project.id)
      .then((removal) => {
        if (current) setCount({ state: "known", removal });
      })
      .catch((err) => {
        if (current) setCount({ state: "failed", message: err instanceof Error ? err.message : "Could not count the cards." });
      });
    return () => {
      current = false;
    };
  }, [confirming, project.id]);

  useEffect(() => {
    if (!confirming || removing) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming, removing]);

  async function remove() {
    setRemoving(true);
    setRemoveError(null);
    try {
      const result = await api.removeProject(project.id);
      onRemoved(project, result.left);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Could not remove the project.");
      setRemoving(false);
    }
  }

  const question =
    count.state === "counting"
      ? "Counting the cards…"
      : count.state === "known"
        ? removalText(project.name, count.removal)
        : `Remove ${project.name}? Couldn't count its cards: ${count.message}`;

  return (
    <section className={styles.row} aria-label={project.name} data-open={open || undefined}>
      <div className={styles.head}>
        <div
          ref={wrapRef}
          className={styles.markWrap}
          // Open, the picker takes Esc first: the document listener above closes it.
          data-takes-escape={picking || undefined}
          onBlur={(event) => {
            // Tab out of the picker closes it. A click on its own padding moves the cursor nowhere, and keeps it open.
            const next = event.relatedTarget;
            if (picking && next instanceof Node && !event.currentTarget.contains(next)) setPicking(false);
          }}
        >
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
            <ProjectMark size="lg" color={checked} icon={checkedIcon} />
          </button>
          {picking && phone ? <div className={styles.scrim} data-testid="picker-scrim" onClick={() => setPicking(false)} /> : null}
          {picking ? (
            <div ref={pickerRef} id={pickerId} className={styles.picker} role="dialog" aria-label={pickerName(project.name)}>
              <fieldset className={styles.choices}>
                <legend className={styles.legend}>Color</legend>
                <div className={styles.swatches}>
                  {PROJECT_COLORS.map((color) => (
                    <label key={color.id} className={styles.target} title={color.name}>
                      <input
                        type="radio"
                        className={styles.radio}
                        name={`color-${project.id}`}
                        checked={checked === color.id}
                        onChange={() => void pick(color.id)}
                      />
                      <span className={styles.hidden}>{color.name}</span>
                      <span className={styles.swatch} data-project-color={color.id} aria-hidden="true" />
                    </label>
                  ))}
                </div>
                {colorError ? (
                  <p className={styles.error} role="alert">
                    {colorError}
                  </p>
                ) : null}
              </fieldset>
              <fieldset className={styles.choices}>
                <legend className={styles.legend}>Icon</legend>
                <div className={styles.iconGrid} onKeyDown={moveByRow}>
                  {PROJECT_ICONS.map((icon) => (
                    <label key={icon.id} className={styles.target} title={icon.name}>
                      <input
                        type="radio"
                        className={styles.radio}
                        name={`icon-${project.id}`}
                        checked={checkedIcon === icon.id}
                        onChange={() => void pickIcon(icon.id)}
                      />
                      <span className={styles.hidden}>{icon.name}</span>
                      <span
                        className={styles.iconSwatch}
                        data-project-color={checkedIcon === icon.id ? checked : undefined}
                        aria-hidden="true"
                      >
                        <Icon name={`projects.${icon.id}`} />
                      </span>
                    </label>
                  ))}
                </div>
                {iconError ? (
                  <p className={styles.error} role="alert">
                    {iconError}
                  </p>
                ) : null}
              </fieldset>
            </div>
          ) : null}
        </div>
        <h2 className={styles.heading}>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            aria-controls={bodyId}
            aria-labelledby={nameId}
            aria-describedby={[pathId, project.trustWarning ? trustId : null, summaryId].filter(Boolean).join(" ")}
            onClick={toggle}
          >
            <span id={nameId} className={styles.name}>
              {project.name}
            </span>
            <span id={pathId} className={styles.path} title={project.path}>
              {project.path}
            </span>
            {/* The trust warning, in a closed row too: the open row's warning panel shows why, with Check again. */}
            {project.trustWarning ? (
              <span id={trustId} className={styles.trust}>
                <Icon name="controls.trust-warning" size="md" />
                Trust warning
              </span>
            ) : null}
            <span id={summaryId} className={styles.summary}>
              {rulebook ? rulebookSummary(rulebook) : ""}
            </span>
            <Icon name="controls.expand" className={styles.chevron} />
          </button>
        </h2>
      </div>
      <div id={bodyId} className={styles.body} hidden={!open}>
        <TrustWarning project={project} onBoard={onBoard} />
        <Rulebook project={project} onView={setRulebook} />
        {confirming ? (
          <div className={styles.confirm} role="group" aria-label={`Remove ${project.name}`} data-takes-escape>
            <p>{question}</p>
            <div className={styles.actions}>
              {/* Remove waits for the count, or for its failure: the warning about lost work comes first. */}
              <Button compact variant="danger" disabled={removing || count.state === "counting"} onClick={() => void remove()}>
                {removing ? "Removing…" : "Remove"}
              </Button>
              <Button compact disabled={removing} onClick={close}>
                Cancel
              </Button>
            </div>
            {removeError ? (
              <p className={styles.confirmError} role="alert">
                {removeError}
              </p>
            ) : null}
          </div>
        ) : (
          <Button compact variant="danger" className={styles.remove} onClick={() => setConfirming(true)}>
            Remove project
          </Button>
        )}
      </div>
    </section>
  );
}

/**
 * The Projects page behind the ☰ menu: a row per project, collapsed until you open it
 * (docs/changelog/2026-12-06-projects-page-rows-with-a-mark-picker.md). Each row's mark opens its color and icon; an
 * open row holds its trust warning, rulebook and Remove.
 */
export function Projects() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<{ name: string; left: string[] }[]>([]);
  const rows = useOpenProjects();

  const load = useCallback(async () => {
    try {
      setProjects((await api.listProjects()).projects);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the projects.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Refetch whatever changed while the stream was down.
  useStreamOpen(() => void load());
  useHiveEvents((event) => {
    if (event.type === "project.updated" || event.type === "project.deleted" || event.type === "projects.reordered") {
      setProjects((prev) => applyProjectEvent(prev, event));
    }
  });

  const onBoard = (board: BoardResponse) =>
    setProjects((prev) => prev.map((p) => board.projects.find((b) => b.id === p.id) ?? p));

  function removed(project: ProjectSummary, left: string[]) {
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
    if (left.length > 0) setNotes((prev) => [...prev, { name: project.name, left }]);
  }

  return (
    <>
      <Header />
      <main className={styles.main}>
        <div>
          <h1 className={styles.title}>Projects</h1>
          <p className={styles.subtitle}>Every repo on the board. Add one from the Board.</p>
        </div>
        {notes.map((note) => (
          <div key={note.name} className={styles.note} role="status">
            <p>{note.name} was removed. Left behind:</p>
            <ul className={styles.left}>
              {note.left.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ))}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {projects.length > 0 ? (
          <div className={styles.list}>
            {projects.map((project) => (
              <ProjectRow
                key={project.id}
                project={project}
                open={rows.isOpen(project.id)}
                onToggle={() =>
                  rows.setOpen(
                    project.id,
                    !rows.isOpen(project.id),
                    projects.map((p) => p.id),
                  )
                }
                onProject={(next) => setProjects((prev) => applyProjectEvent(prev, { type: "project.updated", project: next }))}
                onBoard={onBoard}
                onRemoved={removed}
              />
            ))}
          </div>
        ) : null}
        {loaded && projects.length === 0 && !error ? (
          <p className={styles.empty}>
            No projects yet. Add one on the <Link to="/board">Board</Link>.
          </p>
        ) : null}
      </main>
    </>
  );
}
