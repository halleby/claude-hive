import { useEffect, useId, useRef, useState } from "react";
import { usePhoneWidth } from "./phone";
import { useProjectFilter } from "./projectFilterContext";
import { Button } from "./ui/Button";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./ProjectFilter.module.css";

/**
 * The Projects dropdown in the header (docs/specs/2026-11-28-project-filter-in-the-header.md): All projects and a
 * checkbox per project. It's a disclosure like ☰, and stays open while you tick. With one project there's nothing to
 * narrow, so it isn't shown. On a phone it sits on Home beside By status / By project, and opens as a sheet across the
 * width over a scrim, as ☰ does (docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md).
 */
export function ProjectFilter() {
  const panelId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const phone = usePhoneWidth();
  const { projects, isShown, filtered, label, showAll, toggle } = useProjectFilter();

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
        compact
        icon="navigation.projects-filter"
        className={styles.button}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Projects: ${label}`}
        title={label}
        data-filtered={filtered || undefined}
        onClick={() => setOpen(!open)}
      >
        <span className={styles.label}>{label}</span>
        <svg className={styles.caret} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M4.5 6.5 8 10l3.5-3.5" />
        </svg>
      </Button>
      {open && phone ? <div className={styles.scrim} data-testid="filter-scrim" onClick={() => setOpen(false)} /> : null}
      {open && (
        <fieldset id={panelId} className={styles.panel}>
          <legend className={styles.hidden}>Show projects</legend>
          <label className={styles.row}>
            <input
              type="checkbox"
              checked={!filtered}
              // Unticking All projects means nothing: pick a project instead.
              onChange={(event) => {
                if (event.target.checked) showAll();
              }}
            />
            All projects
          </label>
          <hr className={styles.divider} />
          {projects.map((project) => (
            <label key={project.id} className={styles.row}>
              <input type="checkbox" checked={filtered && isShown(project.id)} onChange={() => toggle(project.id)} />
              <ProjectMark size="sm" color={project.color} icon={project.icon} />
              <span className={styles.name}>{project.name}</span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
