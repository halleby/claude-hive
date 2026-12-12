/**
 * Whether Next is folded at the top of Home (docs/changelog/2026-12-12-next-suggests-missing-work.md): open until you
 * fold it, kept in this browser like the project folds. One store for the page, so the desktop's and the phone's Home
 * agree, and other tabs follow it through `storage` events. A storage that refuses keeps the fold for this visit only.
 */
import { useCallback, useSyncExternalStore } from "react";

export const NEXT_FOLDED_KEY = "hive.nextFolded";

/** Folded only when the stored value is "true": a missing key, another value or a storage that throws read as open. */
function readStored(): boolean {
  try {
    return localStorage.getItem(NEXT_FOLDED_KEY) === "true";
  } catch {
    return false;
  }
}

let folded: boolean | null = null;
const listeners = new Set<() => void>();

function current(): boolean {
  if (folded === null) folded = readStored();
  return folded;
}

function publish(next: boolean) {
  folded = next;
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === NEXT_FOLDED_KEY || event.key === null) publish(readStored());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

function setFolded(fold: boolean) {
  try {
    localStorage.setItem(NEXT_FOLDED_KEY, String(fold));
  } catch {
    // Kept for this visit only.
  }
  publish(fold);
}

/** Forgets what this module read, so the next reader reads storage again. For tests that clear storage between them. */
export function resetNextFoldedForTests() {
  folded = null;
}

export function useNextFolded(): { folded: boolean; toggle: () => void } {
  const value = useSyncExternalStore(subscribe, current, current);
  const toggle = useCallback(() => setFolded(!current()), []);
  return { folded: value, toggle };
}
