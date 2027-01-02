import { useCallback, useEffect, useId, useState } from "react";
import { type BoardResponse, type ProjectRemoval, type ProjectSummary, type Rulebook as RulebookData } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { useOpenProjects } from "../components/openProjects";
import { PageColumns, PageFrame, PageHead, PageNote } from "../components/PageFrame";
import { usePhoneWidth } from "../components/phone";
import { ProjectPathInput } from "../components/ProjectPathInput";
import { useSideColumn } from "../components/sideColumn";
import { ProjectMarkPicker } from "../components/ProjectMarkPicker";
import { Rulebook } from "../components/Rulebook";
import { TrustWarning } from "../components/TrustWarning";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Panel } from "../components/ui/Panel";
import { Switch } from "../components/ui/Switch";
import { applyProjectEvent } from "../components/projectList";
import styles from "./Projects.module.css";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * What the confirm says once the count is in. One card reads "It has", several read "N of them have". The project's
 * chats are named whenever it has any, since they go with it.
 */
export function removalText(name: string, removal: ProjectRemoval): string {
  const { cards, unlanded, chats, chatFiles = 0 } = removal;
  const files = chatFiles === 0 ? "" : `, with the ${chatFiles === 1 ? "file" : `${chatFiles} files`} made there`;
  const chatsGo = (also: string) =>
    chats === 0 ? "" : ` Its ${chats} ${plural(chats, "chat is", "chats are")} deleted${also}${files}.`;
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

export { pickerName } from "../components/ProjectMarkPicker";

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
  const [rulebook, setRulebook] = useState<RulebookData | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [count, setCount] = useState<Count>({ state: "counting" });
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [landError, setLandError] = useState<string | null>(null);
  const [savingLand, setSavingLand] = useState(false);

  async function setLandByItself(landByItself: boolean) {
    setSavingLand(true);
    setLandError(null);
    try {
      onProject(await api.updateProject(project.id, { landByItself }));
    } catch (err) {
      setLandError(err instanceof Error ? err.message : "Could not change the switch.");
    } finally {
      setSavingLand(false);
    }
  }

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
        <ProjectMarkPicker className={styles.markFont} project={project} onProject={onProject} />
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
              <bdi dir="ltr" title={project.path}>{project.path}</bdi>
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
        <div className={styles.landing}>
          <Switch
            label="Land by itself"
            description="A card you accept, or one that skips Try it, lands on main without Land on main. In a repo with a remote it also pushes. Anything Land on main would ask first still waits for you."
            checked={project.landByItself === true}
            disabled={savingLand}
            onChange={(on) => void setLandByItself(on)}
          />
          {landError ? (
            <p className={styles.confirmError} role="alert">
              {landError}
            </p>
          ) : null}
        </div>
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
          <div className={styles.removeBar}>
            <Button compact onClick={() => setConfirming(true)}>
              Remove project
            </Button>
          </div>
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
  const phone = usePhoneWidth();
  // Add project: the path typed, the question about a folder that doesn't exist yet, and a refusal.
  const [path, setPath] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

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

  async function addProject(create = false) {
    const value = path.trim();
    if (!value) return;
    setAddError(null);
    if (create) setCreating(true);
    try {
      const answer = await api.addProject({ path: value, create });
      if ("missing" in answer) {
        setMissing(answer.missing);
      } else {
        setProjects(answer.projects);
        setPath("");
        setMissing(null);
      }
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Could not add the project.");
      setMissing(null);
    } finally {
      setCreating(false);
    }
  }

  // Escape cancels the confirm row, unless the folder list took it first (it calls preventDefault).
  useEffect(() => {
    if (missing === null) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") setMissing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [missing]);

  const side = useSideColumn();
  const addForm = (
    <form
      className={styles.addProject}
      data-stacked={side || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        void addProject();
      }}
    >
      <label className={styles.addLabel} htmlFor="project-path">
        Project path
      </label>
      <div className={styles.addField}>
        <ProjectPathInput
          id="project-path"
          value={path}
          placeholder="~/path/to/a/repo or an empty folder"
          onChange={(value) => {
            setPath(value);
            setMissing(null);
          }}
        />
      </div>
      <Button type="submit" disabled={!path.trim()}>
        Add project
      </Button>
    </form>
  );

  function removed(project: ProjectSummary, left: string[]) {
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
    if (left.length > 0) setNotes((prev) => [...prev, { name: project.name, left }]);
  }

  // What the form says back: the question for a folder that isn't there, or why the add failed.
  const addAnswer =
    missing !== null ? (
        <div className={styles.addConfirm} role="group" aria-label="Create this folder" data-takes-escape>
          <p>{missing} doesn't exist. Create it and make it a git repo?</p>
          <div className={styles.actions}>
            <Button compact variant="primary" disabled={creating} onClick={() => void addProject(true)}>
              Create folder
            </Button>
            <Button compact onClick={() => setMissing(null)}>
              Cancel
            </Button>
          </div>
        </div>
    ) : addError ? (
        <p className={styles.error} role="alert">
          {addError}
        </p>
    ) : null;

  return (
    <PageFrame width="reading">
      {/* The form at the right end of the title's row; on a phone, under the title and across the width; in a window
          with the room, in a panel of its own beside the projects, with what it says back under it. */}
      <PageHead title="Projects" actions={phone || side ? undefined : addForm}>
        <PageNote>Every repo on the board.</PageNote>
        {phone ? addForm : null}
      </PageHead>
      <PageColumns
        sideLabel="Add a project"
        side={
          side ? (
            <Panel title="Add a project" className={styles.addPanel}>
              {addForm}
              {addAnswer}
            </Panel>
          ) : null
        }
      >
      {side ? null : addAnswer}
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
          No projects yet. Add one with its path, above.
        </p>
      ) : null}
      </PageColumns>
    </PageFrame>
  );
}
