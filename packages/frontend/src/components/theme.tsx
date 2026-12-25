/**
 * How the page looks, all kept in this browser. The skin (docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md)
 * is Andon, the default, Fluent calm, Swiss precision, Hyperlegible, Hi-fi or Munich '72; `<html data-skin>` always carries one of them.
 * The theme (docs/specs/2026-11-29-dark-theme-chosen-in-settings.md) is Light, Dark or Match system, and `<html
 * data-theme>` always carries the resolved "light" or "dark": Match system never reaches CSS. tokens.css keys on both.
 * The card state (docs/changelog/2026-12-05-card-state-marks-you-mix.md) is `<html data-card-marks>`, the ticked
 * marks as a token list, and `<html data-card-pill>`, the pill's look: which marks a tile, a mini tile and a Home entry
 * say a card's state with. The density (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md) is `<html
 * data-density>`, Comfortable or Compact. global.css, tokens.css and the tiles' stylesheets key on them.
 *
 * Its twin is the pre-paint script at the top of index.html's <head>. It repeats readSkin, readTheme, resolveTheme,
 * readCardMarks, readCardPill and readDensity so the built page's first paint is already in the stored look, before
 * any module loads. A change to how a choice is read or resolved goes in both.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

export const THEME_KEY = "hive.theme";
export const SKIN_KEY = "hive.skin";
export const CARD_MARKS_KEY = "hive.cardMarks";
export const CARD_PILL_KEY = "hive.cardPill";
/** The Card state pick before marks could be mixed. Read while the new keys are missing, and never written. */
export const LEGACY_CARD_STATE_KEY = "hive.cardState";
export const DENSITY_KEY = "hive.density";
/**
 * Where the Board kept its own Compact switch before Density was app-wide. Read as the density while `hive.density`
 * is missing, so nobody loses their choice, and kept in step with it, as the Board's switch always wrote it.
 */
export const LEGACY_COMPACT_KEY = "hive.boardCompact";

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export type Skin = "andon" | "fluent" | "swiss" | "legible" | "hifi" | "munich";

/** The skins in Settings' order, with the names it shows. Andon is the default. */
export const SKINS: readonly { skin: Skin; label: string }[] = [
  { skin: "andon", label: "Andon" },
  { skin: "fluent", label: "Fluent calm" },
  { skin: "swiss", label: "Swiss precision" },
  { skin: "legible", label: "Hyperlegible" },
  { skin: "hifi", label: "Hi-fi" },
  { skin: "munich", label: "Munich '72" },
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
 * The marks a tile, a mini tile and a Home entry can say a card's state with (DESIGN-PRINCIPLES.md, Look), ticked in
 * any mix: the track's current stub lit as a lamp, the default; the state's icon before the title; a rail on the
 * leading edge; the pill; and the project's mark by its name, its colour block and icon, which says the project, not
 * the state. The card page's track always carries the state, whatever is ticked
 * (docs/changelog/2026-12-05-card-state-marks-you-mix.md, docs/changelog/2026-12-06-project-mark-tick.md).
 */
export type CardMark = "track" | "icon" | "rail" | "pill" | "project";

/** A ticked pill's look: a thin outline of its state's ink, or the filled tint. */
export type PillStyle = "outline" | "filled";

/** The marks in Settings' order, with the names it shows. `<html data-card-marks>` lists them in this order too. */
export const CARD_MARKS: readonly { mark: CardMark; label: string }[] = [
  { mark: "track", label: "Lit track" },
  { mark: "icon", label: "Icon by title" },
  { mark: "rail", label: "Rail" },
  { mark: "pill", label: "Pill" },
  { mark: "project", label: "Project mark" },
];

/** The marks that say the state. One of them always stays ticked, so the Board never shows cards with no state. */
export const STATE_MARKS: readonly CardMark[] = ["track", "icon", "rail", "pill"];

/** The pill's looks in Settings' order. Outlined, the quieter one, is the default. */
export const PILL_STYLES: readonly { style: PillStyle; label: string }[] = [
  { style: "outline", label: "Outlined" },
  { style: "filled", label: "Filled" },
];

export const DEFAULT_CARD_MARKS: readonly CardMark[] = ["track"];
export const DEFAULT_CARD_PILL: PillStyle = "outline";

/**
 * The marks each old Card state pick meant, read while `hive.cardMarks` is missing. Coupon track, a missing pick and
 * an unknown one are Lit track alone, the default. Pill, rail and icon, stored as `pill`, is Pill (Filled), Rail and
 * Project mark.
 */
export const LEGACY_CARD_MARKS: ReadonlyMap<string, readonly CardMark[]> = new Map<string, readonly CardMark[]>([
  ["icon", ["icon"]],
  ["rail", ["icon", "rail"]],
  ["outline", ["pill"]],
  ["pill", ["rail", "pill", "project"]],
]);

/** Known marks only, each once, in Settings' order. */
export function orderCardMarks(marks: readonly string[]): CardMark[] {
  return CARD_MARKS.map((entry) => entry.mark).filter((mark) => marks.includes(mark));
}

/** Whether a mix says the state: Project mark alone doesn't. */
export const saysState = (marks: readonly CardMark[]) => marks.some((mark) => STATE_MARKS.includes(mark));

function legacyMarks(pick: string | null): CardMark[] {
  return [...((pick !== null && LEGACY_CARD_MARKS.get(pick)) || DEFAULT_CARD_MARKS)];
}

// Storage can be missing, refuse or hold something else: then cards show the lit track, and a tick still works for
// the visit. While no marks are stored, the old Card state pick decides; a mix with no state mark gets Lit track.
export function readCardMarks(): CardMark[] {
  try {
    const stored = localStorage.getItem(CARD_MARKS_KEY);
    const marks = stored === null ? legacyMarks(localStorage.getItem(LEGACY_CARD_STATE_KEY)) : orderCardMarks(stored.split(/\s+/));
    return saysState(marks) ? marks : orderCardMarks(["track", ...marks]);
  } catch {
    return [...DEFAULT_CARD_MARKS];
  }
}

// As the marks: with no pill style stored, the old pick decides, and only Pill, rail and icon was filled.
export function readCardPill(): PillStyle {
  try {
    const stored = localStorage.getItem(CARD_PILL_KEY);
    if (stored === "outline" || stored === "filled") return stored;
    return localStorage.getItem(LEGACY_CARD_STATE_KEY) === "pill" ? "filled" : DEFAULT_CARD_PILL;
  } catch {
    return DEFAULT_CARD_PILL;
  }
}

// Nothing writes or deletes the old key: an older hive, after Restart and update rolls back, still finds its pick.
export function storeCardMarks(marks: readonly CardMark[]) {
  try {
    localStorage.setItem(CARD_MARKS_KEY, marks.join(" "));
  } catch {
    // Remembered for this visit only.
  }
}

export function storeCardPill(pill: PillStyle) {
  try {
    localStorage.setItem(CARD_PILL_KEY, pill);
  } catch {
    // Remembered for this visit only.
  }
}

function applyCardMarks(marks: readonly CardMark[]) {
  document.documentElement.dataset.cardMarks = marks.join(" ");
}

function applyCardPill(pill: PillStyle) {
  document.documentElement.dataset.cardPill = pill;
}

/**
 * Comfortable, or Compact: Home's entries become rows and lists tighten, while what you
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
  /** The marks tiles, mini tiles and Home's entries say a card's state with, in Settings' order. */
  cardMarks: readonly CardMark[];
  /** Ignores a mix with no state mark. */
  setCardMarks: (marks: readonly CardMark[]) => void;
  /** A ticked pill's look. */
  cardPill: PillStyle;
  setCardPill: (pill: PillStyle) => void;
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
  const [cardMarks, setCardMarksState] = useState<readonly CardMark[]>(readCardMarks);
  const [cardPill, setCardPillState] = useState<PillStyle>(readCardPill);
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
    applyCardMarks(cardMarks);
  }, [cardMarks]);

  useLayoutEffect(() => {
    applyCardPill(cardPill);
  }, [cardPill]);

  useLayoutEffect(() => {
    applyDensity(density);
  }, [density]);

  // Another tab picked a theme, a skin, card state marks, a pill style or a density, or cleared the site's storage
  // (key null).
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY || event.key === null) setChoiceState(readTheme());
      if (event.key === SKIN_KEY || event.key === null) setSkinState(readSkin());
      if (event.key === CARD_MARKS_KEY || event.key === null) setCardMarksState(readCardMarks());
      if (event.key === CARD_PILL_KEY || event.key === null) setCardPillState(readCardPill());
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

  // As with the skin, the page changes in the click's own frame. A mix with no state mark is refused: Settings greys the
  // last one's tick, and this holds for any other caller.
  const setCardMarks = useCallback((next: readonly CardMark[]) => {
    const marks = orderCardMarks(next);
    if (!saysState(marks)) return;
    storeCardMarks(marks);
    applyCardMarks(marks);
    setCardMarksState(marks);
  }, []);

  const setCardPill = useCallback((next: PillStyle) => {
    storeCardPill(next);
    applyCardPill(next);
    setCardPillState(next);
  }, []);

  const setDensity = useCallback((next: Density) => {
    storeDensity(next);
    applyDensity(next);
    setDensityState(next);
  }, []);

  const system = systemName();
  const value = useMemo(
    () => ({
      choice,
      resolved,
      systemDark,
      system,
      setChoice,
      skin,
      setSkin,
      cardMarks,
      setCardMarks,
      cardPill,
      setCardPill,
      density,
      setDensity,
    }),
    [choice, resolved, systemDark, system, setChoice, skin, setSkin, cardMarks, setCardMarks, cardPill, setCardPill, density, setDensity],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
