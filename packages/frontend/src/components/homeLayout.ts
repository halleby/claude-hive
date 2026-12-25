/**
 * How Home shows what waits for you (docs/changelog/2026-12-25-home-that-leads.md): every card in a list, grouped by
 * how much of your time it takes, or one card at a time. Picked in Settings' Look panel and kept in this browser, so a
 * phone can go one at a time while the desktop keeps the list.
 */
import { useCallback, useSyncExternalStore } from "react";

export const HOME_LAYOUT_KEY = "hive.homeLayout";

export type HomeLayout = "list" | "one";

/** The layouts in Settings' order. The list is the default. */
export const HOME_LAYOUTS: readonly { layout: HomeLayout; label: string }[] = [
  { layout: "list", label: "List" },
  { layout: "one", label: "One at a time" },
];

function read(): HomeLayout {
  try {
    return localStorage.getItem(HOME_LAYOUT_KEY) === "one" ? "one" : "list";
  } catch {
    return "list";
  }
}

// Read afresh when the first reader mounts; a storage that refuses keeps the pick for this visit only.
let layout: HomeLayout | null = null;
const listeners = new Set<() => void>();
const current = (): HomeLayout => (layout ??= read());

function publish(next: HomeLayout) {
  layout = next;
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === HOME_LAYOUT_KEY || event.key === null) publish(read());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** Forgets the layout read, so the next reader reads storage again. For tests that clear storage between them. */
export function resetHomeLayoutForTests() {
  layout = null;
}

export function useHomeLayout(): { layout: HomeLayout; setLayout: (next: HomeLayout) => void } {
  const value = useSyncExternalStore(subscribe, current, current);
  const setLayout = useCallback((next: HomeLayout) => {
    try {
      localStorage.setItem(HOME_LAYOUT_KEY, next);
    } catch {
      // Kept for this visit only.
    }
    publish(next);
  }, []);
  return { layout: value, setLayout };
}
