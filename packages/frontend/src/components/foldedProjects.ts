/**
 * Which projects Home shows folded (docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md):
 * a list of project ids, kept in this browser like the theme. A folded project keeps its heading on Home, in the
 * desktop's In progress column and in the phone's By project list, and puts its cards away. One store for the page,
 * so every heading follows a fold at once, and other tabs follow it through `storage` events. A storage that refuses
 * keeps the folds for this visit only.
 */
import { useCallback, useSyncExternalStore } from "react";

export const FOLDED_PROJECTS_KEY = "hive.foldedProjects";

/** The ids stored. A missing key, a parse error, a storage that throws, or JSON that isn't a list of strings all read as none. */
function readStored(): readonly string[] {
  try {
    const raw = localStorage.getItem(FOLDED_PROJECTS_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((id) => typeof id === "string") ? parsed : [];
  } catch {
    return [];
  }
}

let folded: readonly string[] | null = null;
const listeners = new Set<() => void>();

function current(): readonly string[] {
  if (folded === null) folded = readStored();
  return folded;
}

function publish(next: readonly string[]) {
  folded = next;
  for (const listener of listeners) listener();
}

// Another tab folded a project, or cleared the site's storage (key null). One listener for the page, however many
// headings read the store, so each change is read and published once.
function onStorage(event: StorageEvent) {
  if (event.key === FOLDED_PROJECTS_KEY || event.key === null) publish(readStored());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** Folds or unfolds one project, and keeps the list in this browser. */
export function setFolded(projectId: string, fold: boolean) {
  const ids = current().filter((id) => id !== projectId);
  if (fold) ids.push(projectId);
  try {
    localStorage.setItem(FOLDED_PROJECTS_KEY, JSON.stringify(ids));
  } catch {
    // Kept for this visit only.
  }
  publish(ids);
}

/** Forgets what this module read, so the next reader reads storage again. For tests that clear storage between them. */
export function resetFoldedProjects() {
  folded = null;
}

export interface FoldedProjects {
  isFolded: (projectId: string) => boolean;
  toggle: (projectId: string) => void;
}

export function useFoldedProjects(): FoldedProjects {
  const ids = useSyncExternalStore(subscribe, current, current);
  const isFolded = useCallback((projectId: string) => ids.includes(projectId), [ids]);
  const toggle = useCallback((projectId: string) => setFolded(projectId, !current().includes(projectId)), []);
  return { isFolded, toggle };
}
