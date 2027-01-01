/**
 * Settings' Icon style (docs/changelog/2027-01-01-icon-style-choice.md): every icon in one of Pikaicons' five styles,
 * or Standard, the mix the page draws without the choice: the line icons in stroke and the project marks in duo solid.
 * Picked in Settings' Look panel and kept in this browser. The styles come from this computer's own
 * `pika/styles/<style>.json`, which scripts/pika-icons.mjs writes and git ignores, so a fresh clone has none and shows
 * no choice. A set is fetched when its style is first picked; until it is here, and for an icon the set leaves out,
 * the page draws the icon as Standard does.
 */
import { useCallback, useSyncExternalStore } from "react";

export const ICON_STYLE_KEY = "hive.iconStyle";

export type IconStyle = "standard" | "stroke" | "solid" | "duo-stroke" | "duo-solid" | "contrast";

/** The styles in Settings' order. Standard is the default. */
export const ICON_STYLES: readonly { style: IconStyle; label: string; hint: string }[] = [
  { style: "standard", label: "Standard", hint: "Line icons in stroke, and project marks filled in two tones." },
  { style: "stroke", label: "Stroke", hint: "Every icon as an outline, project marks too." },
  { style: "solid", label: "Solid", hint: "Every icon filled, in one tone." },
  { style: "duo-stroke", label: "Duo stroke", hint: "Outlines in two tones: part of each icon is paler." },
  { style: "duo-solid", label: "Duo solid", hint: "Filled in two tones: part of each icon is paler." },
  { style: "contrast", label: "Contrast", hint: "An outline with a pale fill inside it." },
];

export const DEFAULT_ICON_STYLE: IconStyle = "standard";

/** One style's drawings: the line icons by file or id, as pika/ names them, and the project icons with their ink edge. */
export interface IconStyleSet {
  icons: Readonly<Record<string, string>>;
  projects: Readonly<Record<string, { markup: string; left: number }>>;
}

/** What fetches a style's set, by style: only the styles this computer has. */
export type IconStyleLoaders = Partial<Record<IconStyle, () => Promise<IconStyleSet>>>;

/** What the page reads: the style picked, and its set once it is here. Standard has no set. */
export interface IconStyleState {
  style: IconStyle;
  set: IconStyleSet | null;
}

const known = (value: string | null): value is IconStyle => ICON_STYLES.some((entry) => entry.style === value);

/**
 * The store behind the choice. `loaders` says which styles there are. A style no loader has reads as Standard, so a
 * choice kept in a browser outlives the folder that offered it without breaking a page.
 */
export function createIconStyleStore(loaders: IconStyleLoaders, storage: () => Pick<Storage, "getItem" | "setItem"> | null) {
  const sets = new Map<IconStyle, IconStyleSet>();
  const listeners = new Set<() => void>();
  let state: IconStyleState | null = null;

  const read = (): IconStyle => {
    try {
      const stored = storage()?.getItem(ICON_STYLE_KEY) ?? null;
      return known(stored) && (stored === "standard" || loaders[stored]) ? stored : DEFAULT_ICON_STYLE;
    } catch {
      return DEFAULT_ICON_STYLE;
    }
  };

  function show(style: IconStyle) {
    state = { style, set: sets.get(style) ?? null };
    for (const listener of listeners) listener();
    const load = loaders[style];
    if (!load || sets.has(style)) return;
    void load().then(
      (set) => {
        sets.set(style, set);
        // Another style may have been picked while this one was on its way
        if (state?.style === style) show(style);
      },
      // A set that can't be read leaves the page as Standard draws it, under the style's name
      () => {},
    );
  }

  function current(): IconStyleState {
    if (state === null) show(read());
    return state!;
  }

  function onStorage(event: StorageEvent) {
    if (event.key === ICON_STYLE_KEY || event.key === null) show(read());
  }

  return {
    /** Standard, then each style this computer has a set for; empty when it has none, and Settings then shows no choice. */
    available: ICON_STYLES.filter((entry) => entry.style !== "standard" && loaders[entry.style]).length
      ? ICON_STYLES.filter((entry) => entry.style === "standard" || loaders[entry.style])
      : [],
    current,
    subscribe(listener: () => void): () => void {
      if (listeners.size === 0 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    },
    pick(style: IconStyle) {
      try {
        storage()?.setItem(ICON_STYLE_KEY, style);
      } catch {
        // Kept for this visit only.
      }
      show(style);
    },
    /** Forgets the style read, so the next reader reads storage again. For tests that clear storage between them. */
    reset() {
      state = null;
    },
  };
}

// This computer's own sets, each fetched when its style is first shown. The tests never read pika/, as in icons.ts.
const files =
  import.meta.env.MODE === "test" ? {} : import.meta.glob<IconStyleSet>("./pika/styles/*.json", { import: "default" });
const loaders: IconStyleLoaders = {};
for (const [path, load] of Object.entries(files)) {
  const style = path.replace(/^.*\//, "").replace(/\.json$/, "");
  if (known(style) && style !== "standard") loaders[style] = load;
}

const store = createIconStyleStore(loaders, () => (typeof localStorage === "undefined" ? null : localStorage));

/** The styles Settings offers here: empty on a computer without the sets. */
export const availableIconStyles = store.available;

/** The set of the style picked, once it is here; null for Standard, and until then. */
export function useIconStyleSet(): IconStyleSet | null {
  return useSyncExternalStore(store.subscribe, store.current, store.current).set;
}

export function useIconStyle(): { style: IconStyle; setStyle: (next: IconStyle) => void } {
  const { style } = useSyncExternalStore(store.subscribe, store.current, store.current);
  const setStyle = useCallback((next: IconStyle) => store.pick(next), []);
  return { style, setStyle };
}
