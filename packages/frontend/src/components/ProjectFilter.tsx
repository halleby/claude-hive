import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { usePhoneWidth } from "./phone";
import { useProjectFilter } from "./projectFilterContext";
import { foldersFirst, homeUnits } from "./projectFolders";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { FolderMark } from "./ui/FolderMark";
import { MarkSlot } from "./ui/MarkSlot";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./ProjectFilter.module.css";

const LAST_SHOWN = "The last project shown can't be hidden.";

/** A checkbox that can show mixed: React has no `indeterminate` prop, so the ref sets it after every render. */
function Box({ mixed = false, ...rest }: { mixed?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  const ref = useRef<HTMLInputElement>(null);
  // Every render, not only when `mixed` changes: a click clears the property in the browser itself.
  useLayoutEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  });
  return <input ref={ref} type="checkbox" {...rest} />;
}

interface RowProps {
  key: string;
  /** The projects the row shows or hides: one, or a folder's. */
  ids: string[];
  name: string;
  mark: ReactNode;
}

/**
 * The Projects dropdown in the header (docs/specs/2026-11-28-project-filter-in-the-header.md): All projects, then a
 * row per project, with each project folder as a row and its projects under it, folders first and then the loose
 * projects, each in board order (docs/specs/2026-12-12-folders-in-the-projects-filter.md,
 * docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md). A tick means shown, and Only shows just that row. It's a
 * disclosure like ☰, and stays open while you tick. With one project there's nothing to narrow, so it isn't shown. On
 * a phone it sits on Home beside By status / By project, and opens as a sheet across the width over a scrim, as ☰ does
 * (docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md). `quiet`, in the rail, it is a small
 * ghost button at the end of the Projects row, which says "All" while it hides nothing.
 */
export function ProjectFilter({ quiet = false }: { quiet?: boolean } = {}) {
  const panelId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const phone = usePhoneWidth();
  const { projects, folders, isShown, filtered, label, showAll, toggle, only, canHide } = useProjectFilter();
  const units = useMemo(() => foldersFirst(homeUnits(projects, folders, isShown)), [projects, folders, isShown]);
  const byId = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);

  // A click anywhere outside closes it.
  useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (projects.length < 2) return null;

  // Ticked when every project of the row shows, mixed when some do. Its box is greyed when a click would hide every
  // project, and a mixed box's click shows them all.
  function row({ key, ids, name, mark }: RowProps) {
    const shown = ids.filter(isShown).length;
    const all = shown === ids.length;
    const last = all && !canHide(ids);
    return (
      <div key={key} className={styles.row} title={last ? LAST_SHOWN : undefined}>
        <label className={styles.pick}>
          <Box checked={all} mixed={shown > 0 && !all} disabled={last} onChange={() => toggle(ids)} />
          {mark}
          <span className={styles.name}>{name}</span>
        </label>
        <Button compact variant="ghost" className={styles.only} aria-label={`Only ${name}`} onClick={() => only(ids)}>
          Only
        </Button>
      </div>
    );
  }

  function projectRow(id: string) {
    const project = byId.get(id)!;
    const mark = (
      <MarkSlot size="sm">
        <ProjectMark size="sm" color={project.color} icon={project.icon} />
      </MarkSlot>
    );
    return row({ key: id, ids: [id], name: project.name, mark });
  }

  return (
    <div
      ref={wrapRef}
      className={styles.wrap}
      // Open, it takes Esc before the chat does (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md).
      data-takes-escape={open || undefined}
      // Tab out of it closes it too: a menu left open covers what you tab to.
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        // Handled here only: an open Delete question listens for Escape on the window, and must stay open.
        event.stopPropagation();
        setOpen(false);
        wrapRef.current?.querySelector("button")?.focus();
      }}
    >
      <Button
        compact={!quiet}
        size={quiet ? "sm" : undefined}
        variant={quiet ? "ghost" : undefined}
        icon="navigation.projects-filter"
        className={styles.button}
        data-quiet={quiet || undefined}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Projects: ${label}`}
        title={label}
        data-filtered={filtered || undefined}
        onClick={() => setOpen(!open)}
      >
        {/* Quiet, at the end of the rail's Projects row, "All projects" is "All": the row's name says projects. */}
        <span className={styles.label}>{quiet && !filtered ? "All" : label}</span>
        <Icon name="controls.expand" size="sm" className={styles.caret} />
      </Button>
      {open && phone ? <div className={styles.scrim} data-testid="filter-scrim" onClick={() => setOpen(false)} /> : null}
      {open && (
        <fieldset id={panelId} className={styles.panel}>
          <legend className={styles.hidden}>Show projects</legend>
          <div className={styles.row}>
            <label className={styles.pick}>
              <input
                type="checkbox"
                checked={!filtered}
                // Unticking All projects means nothing: untick a project or a folder instead.
                onChange={(event) => {
                  if (event.target.checked) showAll();
                }}
              />
              All projects
            </label>
          </div>
          <hr className={styles.divider} />
          {units.map((unit) =>
            unit.kind === "project" ? (
              projectRow(unit.key)
            ) : (
              <div key={unit.key}>
                {row({ key: unit.key, ids: unit.projectIds, name: unit.folder.name, mark: (
                    <MarkSlot size="lg">
                      <FolderMark />
                    </MarkSlot>
                  ),
                })}
                <div role="group" aria-label={unit.folder.name} className={styles.folder}>
                  {unit.projectIds.map((id) => projectRow(id))}
                </div>
              </div>
            ),
          )}
        </fieldset>
      )}
    </div>
  );
}
