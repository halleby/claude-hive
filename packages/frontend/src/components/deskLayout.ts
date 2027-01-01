/**
 * The desktop's layout (docs/changelog/2027-01-01-three-desktop-layouts.md): Tightened keeps the top bar, Rail moves the
 * shell to a rail on the left with the projects in it, and Workbench is the rail with Home as a list and the picked card
 * open beside it. Picked in Settings' Look panel and kept in this browser. `<html data-desk>` carries it, and
 * index.html's script writes it before the first paint; a window of 77rem or narrower keeps the top bar in every
 * layout, and the phone's layout is its own.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export const DESK_LAYOUT_KEY = "hive.layout";

export type DeskLayout = "tightened" | "rail" | "workbench";

/** The layouts in Settings' order. Tightened is the default. */
export const DESK_LAYOUTS: readonly { layout: DeskLayout; label: string; hint: string }[] = [
  { layout: "tightened", label: "Top bar", hint: "The top bar, with the projects beside Home's list." },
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

/**
 * The rail's width (docs/changelog/2027-01-01-rail-you-resize.md): dragged at the rail's edge, or moved with the arrow
 * keys, and kept in this browser as rems. `<html>` carries it as `--desk-rail-width`, over tokens.css's own 17rem;
 * index.html's script writes it before the first paint. It never leaves the page less than 60rem beside it.
 */
export const RAIL_WIDTH_KEY = "hive.railWidth";
export const RAIL_WIDTH = { min: 14, start: 17, max: 26, step: 1 } as const;
/** What the page keeps beside the rail, in rems: the width below which a page stacks. */
const PAGE_ROOM = 60;

const rootRem = (): number => {
  const size = typeof window === "undefined" ? NaN : parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(size) && size > 0 ? size : 16;
};

/** A width the rail may take in this window, in rems: inside its limits, and leaving the page its room. */
export function fitRailWidth(rems: number, windowPx = typeof window === "undefined" ? Infinity : window.innerWidth): number {
  const room = windowPx / rootRem() - PAGE_ROOM;
  const most = Math.max(RAIL_WIDTH.min, Math.min(RAIL_WIDTH.max, room));
  return Math.round(Math.min(most, Math.max(RAIL_WIDTH.min, rems)) * 100) / 100;
}

/** The width kept in this browser, or null while the rail has tokens.css's own. */
export function readRailWidth(): number | null {
  try {
    const stored = Number(localStorage.getItem(RAIL_WIDTH_KEY));
    return Number.isFinite(stored) && stored >= RAIL_WIDTH.min && stored <= RAIL_WIDTH.max ? stored : null;
  } catch {
    return null;
  }
}

/** Writes the width on `<html>`, fitted to the window; null takes tokens.css's own back. */
export function applyRailWidth(rems: number | null) {
  const root = document.documentElement;
  if (rems === null) root.style.removeProperty("--desk-rail-width");
  else root.style.setProperty("--desk-rail-width", `${fitRailWidth(rems)}rem`);
}

/** Keeps a width for this browser, or forgets it with null. A storage that refuses keeps it for this visit only. */
export function storeRailWidth(rems: number | null) {
  try {
    if (rems === null) localStorage.removeItem(RAIL_WIDTH_KEY);
    else localStorage.setItem(RAIL_WIDTH_KEY, String(fitRailWidth(rems, Infinity)));
  } catch {
    // Kept for this visit only.
  }
}

/**
 * The rail's width for its resize handle: the width now, in rems, and the ways to change it. `drag` follows the
 * pointer without a render, `drop` keeps where it ended, `nudge` moves it a step, and `reset` takes the start width back.
 */
export function useRailWidth(): {
  width: number;
  drag: (px: number) => void;
  drop: () => void;
  nudge: (by: number) => void;
  set: (rems: number) => void;
  reset: () => void;
} {
  const [width, setWidth] = useState<number>(() => fitRailWidth(readRailWidth() ?? RAIL_WIDTH.start));
  const live = useRef(width);
  // The kept width, on the way in and as the window changes: a narrower window takes some of it back.
  useEffect(() => {
    const fit = () => {
      const kept = readRailWidth();
      applyRailWidth(kept);
      const next = fitRailWidth(kept ?? RAIL_WIDTH.start);
      live.current = next;
      setWidth(next);
    };
    fit();
    window.addEventListener("resize", fit);
    const onStorage = (event: StorageEvent) => {
      if (event.key === RAIL_WIDTH_KEY || event.key === null) fit();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const drag = useCallback((px: number) => {
    live.current = fitRailWidth(px / rootRem());
    document.documentElement.style.setProperty("--desk-rail-width", `${live.current}rem`);
  }, []);
  const set = useCallback((rems: number) => {
    const next = fitRailWidth(rems);
    live.current = next;
    storeRailWidth(next);
    applyRailWidth(next);
    setWidth(next);
  }, []);
  const drop = useCallback(() => set(live.current), [set]);
  const nudge = useCallback((by: number) => set(live.current + by), [set]);
  const reset = useCallback(() => {
    storeRailWidth(null);
    applyRailWidth(null);
    const next = fitRailWidth(RAIL_WIDTH.start);
    live.current = next;
    setWidth(next);
  }, []);
  return { width, drag, drop, nudge, set, reset };
}
