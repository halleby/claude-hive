/**
 * Which rows of the Projects page are open (docs/changelog/2026-12-06-projects-page-rows-with-a-mark-picker.md): a
 * list of project ids, kept in this browser like the theme. Every row starts collapsed until you open it. A storage
 * that refuses keeps the rows open for this visit only.
 */
import { useCallback, useState } from "react";

export const OPEN_PROJECTS_KEY = "hive.openProjects";

/** The ids stored. A missing key, a parse error, a storage that throws, or JSON that isn't a list of strings all read as none. */
export function readOpenProjects(): string[] {
  try {
    const raw = localStorage.getItem(OPEN_PROJECTS_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((id) => typeof id === "string") ? parsed : [];
  } catch {
    return [];
  }
}

export interface OpenProjects {
  isOpen: (id: string) => boolean;
  /** Opens or closes one row. `known` is every project now listed: a removed project's id is dropped as it's written. */
  setOpen: (id: string, open: boolean, known: readonly string[]) => void;
}

export function useOpenProjects(): OpenProjects {
  const [open, setOpenIds] = useState<ReadonlySet<string>>(() => new Set(readOpenProjects()));

  const isOpen = useCallback((id: string) => open.has(id), [open]);
  const setOpen = useCallback((id: string, next: boolean, known: readonly string[]) => {
    setOpenIds((prev) => {
      const listed = new Set(known);
      const ids = [...prev].filter((p) => p !== id && listed.has(p));
      if (next) ids.push(id);
      try {
        localStorage.setItem(OPEN_PROJECTS_KEY, JSON.stringify(ids));
      } catch {
        // Kept for this visit only.
      }
      return new Set(ids);
    });
  }, []);
  return { isOpen, setOpen };
}
