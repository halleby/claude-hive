import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { projectFolders, type ProjectFolders } from "./projectFolders";
import { applyProjectEvent } from "./projectList";

/**
 * Where this browser remembers the Projects filter (docs/specs/2026-11-28-project-filter-in-the-header.md): a JSON
 * array of the ids you've *hidden*, so a project added later is shown because nobody hid it.
 */
export const PROJECT_FILTER_KEY = "hive.projectFilter";

export interface ProjectFilterValue {
  /** Every project, in board order. */
  projects: ProjectSummary[];
  /** The project folders among them, found from their paths as on Home (`projectFolders`). */
  folders: ProjectFolders;
  isShown: (projectId: string) => boolean;
  /** At least one existing project is hidden. */
  filtered: boolean;
  /** "All projects" · a project's or folder's name · "All but clau-apps" · "3 projects" */
  label: string;
  showAll: () => void;
  /** Hides them all while all of them show and a project outside them still would; else shows them all. */
  toggle: (projectIds: string[]) => void;
  /** Shows only these projects. */
  only: (projectIds: string[]) => void;
  /** A project outside these still shows, so hiding them leaves something on the page. */
  canHide: (projectIds: string[]) => boolean;
}

const ALL_PROJECTS = "All projects";

const EVERYTHING: ProjectFilterValue = {
  projects: [],
  folders: { folders: [], folderOf: new Map() },
  isShown: () => true,
  filtered: false,
  label: ALL_PROJECTS,
  showAll: () => {},
  toggle: () => {},
  only: () => {},
  canHide: () => false,
};

/** The folder whose projects are exactly `ids`, all of them and nothing else; null for none. */
function folderExactly(folders: ProjectFolders, ids: string[]) {
  const set = new Set(ids);
  return folders.folders.find((f) => f.projectIds.length === set.size && f.projectIds.every((id) => set.has(id))) ?? null;
}

const ProjectFilterContext = createContext<ProjectFilterValue>(EVERYTHING);

/** Which projects the page shows. Outside a provider it shows everything and does nothing. */
export function useProjectFilter(): ProjectFilterValue {
  return useContext(ProjectFilterContext);
}

// Storage can be missing, refuse or hold something else: then nothing is filtered, and the filter still works for the
// visit.
function readHidden(): Set<string> {
  try {
    const raw = localStorage.getItem(PROJECT_FILTER_KEY);
    if (raw === null) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((id) => typeof id === "string")) return new Set(parsed);
  } catch {
    // No filter.
  }
  return new Set();
}

function storeHidden(ids: string[]) {
  try {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(ids));
  } catch {
    // Remembered for this visit only.
  }
}

export function ProjectFilterProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(readHidden);
  const counter = useRef(0);

  const load = useCallback(async () => {
    const mine = ++counter.current;
    try {
      const board = await api.board();
      if (mine !== counter.current) return;
      setProjects(board.projects);
      setLoaded(true);
    } catch {
      // Until a load succeeds the stored ids alone decide, and nothing is written.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useStreamOpen(() => void load());
  // A removed project leaves the list. If it was the only one shown, the rest are all hidden: the effect below turns
  // that into All projects.
  useHiveEvents((event) => {
    if (event.type === "project.updated" || event.type === "project.deleted" || event.type === "projects.reordered") {
      setProjects((prev) => applyProjectEvent(prev, event));
    }
  });

  // The hidden ids that count. Before the list has loaded that's the stored set as it is, so the board doesn't flash
  // unfiltered. After, only existing projects count, and a set that would hide every project hides none.
  const effective = useMemo(() => {
    if (!loaded) return hidden;
    const existing = new Set(projects.filter((p) => hidden.has(p.id)).map((p) => p.id));
    return existing.size === projects.length ? new Set<string>() : existing;
  }, [loaded, hidden, projects]);

  // Once the list has loaded, a hidden set that leaves no existing project shown is All projects, and is cleared for
  // good, in state and storage. Left in place, it would come back into force when a project is added, and show only
  // that one. It's reached when the last shown project is removed, here or while the page was closed.
  useEffect(() => {
    if (!loaded || hidden.size === 0) return;
    if (projects.every((p) => hidden.has(p.id))) {
      setHidden(new Set());
      storeHidden([]);
    }
  }, [loaded, hidden, projects]);

  const folders = useMemo(() => projectFolders(projects), [projects]);
  const isShown = useCallback((projectId: string) => !effective.has(projectId), [effective]);
  const filtered = loaded && effective.size > 0;

  // docs/specs/2026-12-12-folders-in-the-projects-filter.md, The label: checked in this order.
  const label = useMemo(() => {
    if (!filtered) return ALL_PROJECTS;
    const shown = projects.filter((p) => !effective.has(p.id));
    const hidden = projects.filter((p) => effective.has(p.id));
    if (shown.length === 1) return shown[0]!.name;
    const shownFolder = folderExactly(folders, shown.map((p) => p.id));
    if (shownFolder) return shownFolder.name;
    if (hidden.length === 1) return `All but ${hidden[0]!.name}`;
    const hiddenFolder = folderExactly(folders, hidden.map((p) => p.id));
    if (hiddenFolder) return `All but ${hiddenFolder.name}`;
    return `${shown.length} projects`;
  }, [filtered, projects, effective, folders]);

  // Besides the clearing above, only the actions write, and each write keeps only the ids of projects that exist.
  const commit = useCallback(
    (next: Set<string>) => {
      setHidden(next);
      storeHidden(projects.filter((p) => next.has(p.id)).map((p) => p.id));
    },
    [projects],
  );

  const showAll = useCallback(() => {
    if (loaded) commit(new Set());
  }, [loaded, commit]);

  // Each action keeps only the ids of projects that exist, and does nothing before the list has loaded.
  const existing = useCallback(
    (projectIds: string[]) => {
      const wanted = new Set(projectIds);
      return projects.filter((p) => wanted.has(p.id)).map((p) => p.id);
    },
    [projects],
  );

  const canHide = useCallback(
    (projectIds: string[]) => {
      const inside = new Set(projectIds);
      return projects.some((p) => !inside.has(p.id) && !effective.has(p.id));
    },
    [projects, effective],
  );

  // A tick means shown: hiding the last shown project is refused, and showing the last hidden one leaves the hidden
  // set empty, which is All projects. A folder that shows only some of its projects shows them all.
  const toggle = useCallback(
    (projectIds: string[]) => {
      const ids = existing(projectIds);
      if (!loaded || ids.length === 0) return;
      const next = new Set(effective);
      if (ids.every((id) => !effective.has(id))) {
        if (!canHide(ids)) return;
        for (const id of ids) next.add(id);
      } else {
        for (const id of ids) next.delete(id);
      }
      commit(next);
    },
    [loaded, existing, effective, canHide, commit],
  );

  const only = useCallback(
    (projectIds: string[]) => {
      const ids = new Set(existing(projectIds));
      if (!loaded || ids.size === 0) return;
      commit(new Set(projects.filter((p) => !ids.has(p.id)).map((p) => p.id)));
    },
    [loaded, existing, projects, commit],
  );

  // The same filter at every width: a phone sets it from Home, beside By status / By project
  // (docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md).
  const value = useMemo<ProjectFilterValue>(
    () => ({ projects, folders, isShown, filtered, label, showAll, toggle, only, canHide }),
    [projects, folders, isShown, filtered, label, showAll, toggle, only, canHide],
  );
  return <ProjectFilterContext.Provider value={value}>{children}</ProjectFilterContext.Provider>;
}
