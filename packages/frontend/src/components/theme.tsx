/**
 * How the page looks, all kept in this browser. The skin (docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md)
 * is Andon, the default, Fluent calm, Swiss precision or Hyperlegible; `<html data-skin>` always carries one of them.
 * The theme (docs/specs/2026-11-29-dark-theme-chosen-in-settings.md) is Light, Dark or Match system, and `<html
 * data-theme>` always carries the resolved "light" or "dark": Match system never reaches CSS. tokens.css keys on both.
 * The card state and the density (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md) are `<html
 * data-card-state>` and `<html data-density>`: how a tile, a mini tile and a Home entry say a card's state, and
 * Comfortable or Compact. global.css, tokens.css and the tiles' stylesheets key on them.
 *
 * Its twin is the pre-paint script at the top of index.html's <head>. It repeats readSkin, readTheme, resolveTheme,
 * readCardState and readDensity so the built page's first paint is already in the stored look, before any module
 * loads. A change to how a choice is read or resolved goes in both.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

export const THEME_KEY = "hive.theme";
export const SKIN_KEY = "hive.skin";
export const CARD_STATE_KEY = "hive.cardState";
export const DENSITY_KEY = "hive.density";
/**
 * Where the Board kept its own Compact switch before Density was app-wide. Read as the density while `hive.density`
 * is missing, so nobody loses their choice, and kept in step with it, as the Board's switch always wrote it.
 */
export const LEGACY_COMPACT_KEY = "hive.boardCompact";

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export type Skin = "andon" | "fluent" | "swiss" | "legible";

/** The skins in Settings' order, with the names it shows. Andon is the default. */
export const SKINS: readonly { skin: Skin; label: string }[] = [
  { skin: "andon", label: "Andon" },
  { skin: "fluent", label: "Fluent calm" },
  { skin: "swiss", label: "Swiss precision" },
  { skin: "legible", label: "Hyperlegible" },
];

export const DEFAULT_SKIN: Skin = "andon";

const isSkin = (value: unknown): value is Skin => SKINS.some((entry) => entry.skin === value);

// Storage can be missing, refuse or hold something else: then the page is in the default skin, and a pick still works
// for the visit.
export function readSkin(): Skin {
  try {
    const stored = localStorage.getItem(SKIN_KEY);
    return isSkin(stored) ? stored : DEFAULT_SKIN;
  } catch {
    return DEFAULT_SKIN;
  }
}

export function storeSkin(skin: Skin) {
  try {
    localStorage.setItem(SKIN_KEY, skin);
  } catch {
    // Remembered for this visit only.
  }
}

function applySkin(skin: Skin) {
  document.documentElement.dataset.skin = skin;
}

/**
 * How a tile, a mini tile and a Home entry say a card's state (DESIGN-PRINCIPLES.md, Look): the coupon track's lit stub,
 * the default; an icon before the title; a rail and that icon; an outlined pill; or the filled pill with the rail and
 * the project's mark, the look before skins. The card page's track always carries the state, whatever is picked.
 */
export type CardStateStyle = "coupon" | "icon" | "rail" | "outline" | "pill";

/** The card states in Settings' order, with the names it shows. Coupon track is the default. */
export const CARD_STATES: readonly { style: CardStateStyle; label: string }[] = [
  { style: "coupon", label: "Coupon track" },
  { style: "icon", label: "Icon by title" },
  { style: "rail", label: "Rail and icon" },
  { style: "outline", label: "Outlined pill" },
  { style: "pill", label: "Pill, rail and icon" },
];

export const DEFAULT_CARD_STATE: CardStateStyle = "coupon";

const isCardState = (value: unknown): value is CardStateStyle => CARD_STATES.some((entry) => entry.style === value);

// Storage can be missing, refuse or hold something else: then cards show the coupon track, and a pick still works for
// the visit.
export function readCardState(): CardStateStyle {
  try {
    const stored = localStorage.getItem(CARD_STATE_KEY);
    return isCardState(stored) ? stored : DEFAULT_CARD_STATE;
  } catch {
    return DEFAULT_CARD_STATE;
  }
}

export function storeCardState(style: CardStateStyle) {
  try {
    localStorage.setItem(CARD_STATE_KEY, style);
  } catch {
    // Remembered for this visit only.
  }
}

function applyCardState(style: CardStateStyle) {
  document.documentElement.dataset.cardState = style;
}

/**
 * Comfortable, or Compact: Home's entries become rows, the Board fits the window and lists tighten, while what you
 * read keeps its size (CONCEPT.md, Settings).
 */
export type Density = "comfortable" | "compact";

/** The densities in Settings' order. Comfortable is the default. */
export const DENSITIES: readonly { density: Density; label: string }[] = [
  { density: "comfortable", label: "Comfortable" },
  { density: "compact", label: "Compact" },
];

export const DEFAULT_DENSITY: Density = "comfortable";

// Storage can be missing, refuse or hold something else: then the page is Comfortable, and a pick still works for the
// visit. With no density stored, the Board's old Compact switch decides.
export function readDensity(): Density {
  try {
    const stored = localStorage.getItem(DENSITY_KEY);
    if (stored === "comfortable" || stored === "compact") return stored;
    return localStorage.getItem(LEGACY_COMPACT_KEY) === "on" ? "compact" : DEFAULT_DENSITY;
  } catch {
    return DEFAULT_DENSITY;
  }
}

export function storeDensity(density: Density) {
  try {
    localStorage.setItem(DENSITY_KEY, density);
    localStorage.setItem(LEGACY_COMPACT_KEY, density === "compact" ? "on" : "off");
  } catch {
    // Remembered for this visit only.
  }
}

function applyDensity(density: Density) {
  document.documentElement.dataset.density = density;
}

// Storage can be missing, refuse or hold something else: then the page matches the system, and the choice still
// works for the visit.
export function readTheme(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

/** The system the browser runs on, named for the Theme note: Windows, macOS, else "your system". */
export function systemName(): "Windows" | "macOS" | "your system" {
  try {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = nav.userAgentData?.platform || nav.platform || "";
    // userAgentData says "Windows" or "macOS"; navigator.platform "Win32" or "MacIntel".
    if (/^win/i.test(platform)) return "Windows";
    if (/^mac/i.test(platform)) return "macOS";
  } catch {
    // Unreadable: the generic name.
  }
  return "your system";
}

export function storeTheme(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Remembered for this visit only.
  }
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): ResolvedTheme {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** macOS's appearance, or null where the browser can't tell (jsdom has no matchMedia). */
function darkQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia(DARK_QUERY);
}

function applyTheme(resolved: ResolvedTheme) {
  document.documentElement.dataset.theme = resolved;
}

export interface ThemeValue {
  /** What you picked: Light, Dark or Match system. */
  choice: ThemeChoice;
  /** What the page shows now. */
  resolved: ResolvedTheme;
  /** Whether the system is dark now, whatever the choice. */
  systemDark: boolean;
  /** The browser's system: Windows, macOS or "your system". */
  system: "Windows" | "macOS" | "your system";
  setChoice: (choice: ThemeChoice) => void;
  /** The skin the page is in. */
  skin: Skin;
  setSkin: (skin: Skin) => void;
  /** How tiles, mini tiles and Home's entries say a card's state. */
  cardState: CardStateStyle;
  setCardState: (style: CardStateStyle) => void;
  /** Comfortable or Compact. */
  density: Density;
  setDensity: (density: Density) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme is used outside a ThemeProvider");
  return value;
}

/**
 * The density and its setter, for a page that may render outside the provider (the Board, in its tests): the
 * provider's when there is one, else this browser's own, read and written the same way.
 */
export function useDensity(): { density: Density; setDensity: (density: Density) => void } {
  const value = useContext(ThemeContext);
  const [own, setOwn] = useState<Density>(readDensity);
  const setOwnDensity = useCallback((next: Density) => {
    storeDensity(next);
    applyDensity(next);
    setOwn(next);
  }, []);
  return value ? { density: value.density, setDensity: value.setDensity } : { density: own, setDensity: setOwnDensity };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readTheme);
  const [skin, setSkinState] = useState<Skin>(readSkin);
  const [cardState, setCardStateState] = useState<CardStateStyle>(readCardState);
  const [density, setDensityState] = useState<Density>(readDensity);
  const [systemDark, setSystemDark] = useState(() => darkQuery()?.matches ?? false);
  const resolved = resolveTheme(choice, systemDark);

  // Followed the whole time, so Settings can say what macOS is now under Light and Dark too.
  useEffect(() => {
    const query = darkQuery();
    if (!query) return;
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    setSystemDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  // Before paint, so a change from macOS or another tab lands in the frame React renders it.
  useLayoutEffect(() => {
    applyTheme(resolved);
  }, [resolved]);

  useLayoutEffect(() => {
    applySkin(skin);
  }, [skin]);

  useLayoutEffect(() => {
    applyCardState(cardState);
  }, [cardState]);

  useLayoutEffect(() => {
    applyDensity(density);
  }, [density]);

  // Another tab picked a theme, a skin, a card state or a density, or cleared the site's storage (key null).
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY || event.key === null) setChoiceState(readTheme());
      if (event.key === SKIN_KEY || event.key === null) setSkinState(readSkin());
      if (event.key === CARD_STATE_KEY || event.key === null) setCardStateState(readCardState());
      if (event.key === DENSITY_KEY || event.key === null) setDensityState(readDensity());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // The page changes in the click's own frame, before React re-renders.
  const setChoice = useCallback(
    (next: ThemeChoice) => {
      storeTheme(next);
      applyTheme(resolveTheme(next, systemDark));
      setChoiceState(next);
    },
    [systemDark],
  );

  // As with the theme, the page changes in the click's own frame.
  const setSkin = useCallback((next: Skin) => {
    storeSkin(next);
    applySkin(next);
    setSkinState(next);
  }, []);

  // As with the skin, the page changes in the click's own frame.
  const setCardState = useCallback((next: CardStateStyle) => {
    storeCardState(next);
    applyCardState(next);
    setCardStateState(next);
  }, []);

  const setDensity = useCallback((next: Density) => {
    storeDensity(next);
    applyDensity(next);
    setDensityState(next);
  }, []);

  const system = systemName();
  const value = useMemo(
    () => ({ choice, resolved, systemDark, system, setChoice, skin, setSkin, cardState, setCardState, density, setDensity }),
    [choice, resolved, systemDark, system, setChoice, skin, setSkin, cardState, setCardState, density, setDensity],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
