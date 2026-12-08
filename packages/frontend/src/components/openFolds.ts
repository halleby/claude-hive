/**
 * Which folded panels on the card page are open (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Folds):
 * a list of `<lane>:<panel>` keys, kept in this browser like the theme. One store for the page, so two folds never
 * overwrite each other's writes, and other tabs follow through `storage` events. A storage that refuses keeps the
 * folds for this visit only.
 */
import { useCallback, useSyncExternalStore } from "react";

export const OPEN_FOLDS_KEY = "hive.openFolds";

/** The keys stored. A missing key, a parse error, a storage that throws, or JSON that isn't a list of strings all read as none. */
function readStored(): readonly string[] {
  try {
    const raw = localStorage.getItem(OPEN_FOLDS_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((id) => typeof id === "string") ? parsed : [];
  } catch {
    return [];
  }
}

let open: readonly string[] | null = null;
const listeners = new Set<() => void>();

function current(): readonly string[] {
  if (open === null) open = readStored();
  return open;
}

function publish(next: readonly string[]) {
  open = next;
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === OPEN_FOLDS_KEY || event.key === null) publish(readStored());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

function setOpen(id: string, next: boolean) {
  const ids = current().filter((k) => k !== id);
  if (next) ids.push(id);
  try {
    localStorage.setItem(OPEN_FOLDS_KEY, JSON.stringify(ids));
  } catch {
    // Kept for this visit only.
  }
  publish(ids);
}

/** Forgets what this module read, so the next reader reads storage again. For tests that clear storage between them. */
export function resetOpenFoldsForTests() {
  open = null;
}

export interface OpenFolds {
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
}

export function useOpenFolds(): OpenFolds {
  const ids = useSyncExternalStore(subscribe, current, current);
  const isOpen = useCallback((id: string) => ids.includes(id), [ids]);
  const toggle = useCallback((id: string) => setOpen(id, !current().includes(id)), []);
  return { isOpen, toggle };
}
