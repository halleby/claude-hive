/**
 * The desktop's layout (docs/changelog/2027-01-01-three-desktop-layouts.md): Tightened keeps the top bar, Rail moves the
 * shell to a rail on the left with the projects in it, and Workbench is the rail with Home as a list and the picked card
 * open beside it. Picked in Settings' Look panel and kept in this browser. `<html data-desk>` carries it, and
 * index.html's script writes it before the first paint; a window of 77rem or narrower keeps the top bar in every
 * layout, and the phone's layout is its own.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

export const DESK_LAYOUT_KEY = "hive.layout";

export type DeskLayout = "tightened" | "rail" | "workbench";

/** The layouts in Settings' order. Tightened is the default. */
export const DESK_LAYOUTS: readonly { layout: DeskLayout; label: string; hint: string }[] = [
  { layout: "tightened", label: "Tightened", hint: "The top bar, with the projects beside Home's list." },
  { layout: "rail", label: "Rail", hint: "A rail on the left with your projects and their running cards, on every page." },
  { layout: "workbench", label: "Workbench", hint: "The rail, and Home as a list with the picked card open beside it." },
];

export const DEFAULT_DESK_LAYOUT: DeskLayout = "tightened";

/**
 * The rail stands in a window wider than 77rem: its own 17rem beside 60rem of page, the width below which a page
 * stacks. So no page meets its stacked width beside the rail, and Workbench's list and card have room side by side.
 */
export const RAIL_QUERY = "(min-width: 77.0625rem)";

const known = (value: string | null): value is DeskLayout => value === "tightened" || value === "rail" || value === "workbench";

export function readDeskLayout(): DeskLayout {
  try {
    const stored = localStorage.getItem(DESK_LAYOUT_KEY);
    return known(stored) ? stored : DEFAULT_DESK_LAYOUT;
  } catch {
    return DEFAULT_DESK_LAYOUT;
  }
}

function apply(next: DeskLayout) {
  document.documentElement.dataset.desk = next;
}

// Read afresh when the first reader mounts; a storage that refuses keeps the pick for this visit only.
let layout: DeskLayout | null = null;
const listeners = new Set<() => void>();
function current(): DeskLayout {
  if (layout === null) {
    layout = readDeskLayout();
    apply(layout);
  }
  return layout;
}

function publish(next: DeskLayout) {
  layout = next;
  apply(next);
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === DESK_LAYOUT_KEY || event.key === null) publish(readDeskLayout());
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
export function resetDeskLayoutForTests() {
  layout = null;
  delete document.documentElement.dataset.desk;
}

export function useDeskLayout(): { layout: DeskLayout; setLayout: (next: DeskLayout) => void } {
  const value = useSyncExternalStore(subscribe, current, current);
  const setLayout = useCallback((next: DeskLayout) => {
    try {
      localStorage.setItem(DESK_LAYOUT_KEY, next);
    } catch {
      // Kept for this visit only.
    }
    publish(next);
  }, []);
  return { layout: value, setLayout };
}

function useWide(media: string): boolean {
  const list = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(media) : null);
  const [wide, setWide] = useState(() => list()?.matches ?? false);
  useEffect(() => {
    const query = list();
    if (!query) return;
    const update = () => setWide(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media]);
  return wide;
}

/** Whether the shell is the rail right now: Rail or Workbench, in a window wide enough for it. */
export function useRail(): boolean {
  const { layout: picked } = useDeskLayout();
  const wide = useWide(RAIL_QUERY);
  return picked !== "tightened" && wide;
}

/** Whether Home is the workbench right now: the list with the picked card beside it, wherever the rail stands. */
export function useWorkbench(): boolean {
  const { layout: picked } = useDeskLayout();
  const wide = useWide(RAIL_QUERY);
  return picked === "workbench" && wide;
}
