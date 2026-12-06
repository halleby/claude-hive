// The Card state and Density settings (docs/changelog/2026-12-05-card-state-marks-you-mix.md,
// docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md): Lit track, an Outlined pill style and Comfortable by
// default, kept in this browser under hive.cardMarks, hive.cardPill and hive.density, always written to <html
// data-card-marks>, <html data-card-pill> and <html data-density>, by ThemeProvider and by its twin, the pre-paint
// script in index.html. With no marks or pill style stored, the old Card state pick (hive.cardState) decides; with no
// density stored, the Board's old Compact key decides, and the density keeps that key in step.
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CARD_MARKS,
  CARD_MARKS_KEY,
  CARD_PILL_KEY,
  DEFAULT_CARD_MARKS,
  DEFAULT_CARD_PILL,
  DEFAULT_DENSITY,
  DENSITIES,
  DENSITY_KEY,
  LEGACY_CARD_STATE_KEY,
  LEGACY_COMPACT_KEY,
  PILL_STYLES,
  STATE_MARKS,
  readCardMarks,
  readCardPill,
  readDensity,
  storeCardMarks,
  storeCardPill,
  storeDensity,
  ThemeProvider,
  useDensity,
  useTheme,
  type CardMark,
} from "./theme";

const marks = () => document.documentElement.dataset.cardMarks;
const pill = () => document.documentElement.dataset.cardPill;
const density = () => document.documentElement.dataset.density;

/** The old Card state picks and the marks and pill style each carries over as. */
const LEGACY: [string | null, string, string][] = [
  [null, "track", "outline"],
  ["coupon", "track", "outline"],
  ["badge", "track", "outline"],
  ["icon", "icon", "outline"],
  ["rail", "icon rail", "outline"],
  ["outline", "pill", "outline"],
  ["pill", "rail pill project", "filled"],
];

function Probe() {
  const { cardMarks, setCardMarks, cardPill, setCardPill, density: current, setDensity } = useTheme();
  const toggle = (mark: CardMark) =>
    setCardMarks(cardMarks.includes(mark) ? cardMarks.filter((m) => m !== mark) : [...cardMarks, mark]);
  return (
    <div>
      <p data-testid="card-marks">{cardMarks.join(" ")}</p>
      <p data-testid="card-pill">{cardPill}</p>
      <p data-testid="density">{current}</p>
      {CARD_MARKS.map((entry) => (
        <button key={entry.mark} onClick={() => toggle(entry.mark)}>
          {entry.label}
        </button>
      ))}
      {PILL_STYLES.map((entry) => (
        <button key={entry.style} onClick={() => setCardPill(entry.style)}>
          {entry.label}
        </button>
      ))}
      {DENSITIES.map((entry) => (
        <button key={entry.density} onClick={() => setDensity(entry.density)}>
          {entry.label}
        </button>
      ))}
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.cardMarks;
  delete document.documentElement.dataset.cardPill;
  delete document.documentElement.dataset.density;
});

afterEach(() => vi.restoreAllMocks());

describe("readCardMarks, readCardPill and their stores", () => {
  it("lists the five marks in Settings' order, Lit track the default and Outlined the default pill", () => {
    expect(CARD_MARKS.map((entry) => [entry.mark, entry.label])).toEqual([
      ["track", "Lit track"],
      ["icon", "Icon by title"],
      ["rail", "Rail"],
      ["pill", "Pill"],
      ["project", "Project mark"],
    ]);
    expect(STATE_MARKS).toEqual(["track", "icon", "rail", "pill"]);
    expect(DEFAULT_CARD_MARKS).toEqual(["track"]);
    expect(PILL_STYLES.map((entry) => [entry.style, entry.label])).toEqual([
      ["outline", "Outlined"],
      ["filled", "Filled"],
    ]);
    expect(DEFAULT_CARD_PILL).toBe("outline");
  });

  it("reads Lit track for a missing key, an unknown value and a storage that throws", () => {
    expect(readCardMarks()).toEqual(["track"]);
    localStorage.setItem(CARD_MARKS_KEY, "badge");
    expect(readCardMarks()).toEqual(["track"]);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readCardMarks()).toEqual(["track"]);
    expect(readCardPill()).toBe("outline");
  });

  it("reads several mixes as stored, put in Settings' order, and swallows a storage that refuses", () => {
    storeCardMarks(["track", "rail"]);
    expect(localStorage.getItem(CARD_MARKS_KEY)).toBe("track rail");
    expect(readCardMarks()).toEqual(["track", "rail"]);
    localStorage.setItem(CARD_MARKS_KEY, "project  pill\ticon pill  ");
    expect(readCardMarks()).toEqual(["icon", "pill", "project"]);
    localStorage.setItem(CARD_MARKS_KEY, "track icon rail pill project");
    expect(readCardMarks()).toEqual(["track", "icon", "rail", "pill", "project"]);
    storeCardPill("filled");
    expect(readCardPill()).toBe("filled");
    expect(localStorage.getItem(CARD_PILL_KEY)).toBe("filled");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => storeCardMarks(["rail"])).not.toThrow();
    expect(() => storeCardPill("outline")).not.toThrow();
  });

  it("adds Lit track to a mix with no state mark: Project mark alone, or nothing", () => {
    localStorage.setItem(CARD_MARKS_KEY, "project");
    expect(readCardMarks()).toEqual(["track", "project"]);
    localStorage.setItem(CARD_MARKS_KEY, "");
    expect(readCardMarks()).toEqual(["track"]);
  });

  it("carries each old Card state pick over as its marks and pill style while the new keys are missing", () => {
    for (const [old, expectedMarks, expectedPill] of LEGACY) {
      localStorage.clear();
      if (old !== null) localStorage.setItem(LEGACY_CARD_STATE_KEY, old);
      expect(readCardMarks().join(" ")).toBe(expectedMarks);
      expect(readCardPill()).toBe(expectedPill);
    }
  });

  it("reads the new keys over the old pick, each on its own, and never writes or deletes the old pick", () => {
    localStorage.setItem(LEGACY_CARD_STATE_KEY, "pill");
    localStorage.setItem(CARD_MARKS_KEY, "icon");
    expect(readCardMarks()).toEqual(["icon"]);
    expect(readCardPill()).toBe("filled");
    localStorage.setItem(CARD_PILL_KEY, "outline");
    expect(readCardPill()).toBe("outline");
    localStorage.removeItem(CARD_MARKS_KEY);
    expect(readCardMarks()).toEqual(["rail", "pill", "project"]);
    storeCardMarks(["track"]);
    storeCardPill("filled");
    expect(localStorage.getItem(LEGACY_CARD_STATE_KEY)).toBe("pill");
  });
});

describe("readDensity and storeDensity", () => {
  it("offers Comfortable, the default, then Compact", () => {
    expect(DENSITIES.map((entry) => [entry.density, entry.label])).toEqual([
      ["comfortable", "Comfortable"],
      ["compact", "Compact"],
    ]);
    expect(DEFAULT_DENSITY).toBe("comfortable");
  });

  it("reads Comfortable for nothing stored, an unknown value and a storage that throws", () => {
    expect(readDensity()).toBe("comfortable");
    localStorage.setItem(DENSITY_KEY, "cosy");
    expect(readDensity()).toBe("comfortable");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readDensity()).toBe("comfortable");
  });

  it("takes the Board's old Compact switch while no density is stored, and a stored density over it", () => {
    localStorage.setItem(LEGACY_COMPACT_KEY, "on");
    expect(readDensity()).toBe("compact");
    localStorage.setItem(LEGACY_COMPACT_KEY, "off");
    expect(readDensity()).toBe("comfortable");
    localStorage.setItem(LEGACY_COMPACT_KEY, "on");
    localStorage.setItem(DENSITY_KEY, "comfortable");
    expect(readDensity()).toBe("comfortable");
  });

  it("stores the density, and keeps the old key in step with it", () => {
    storeDensity("compact");
    expect(localStorage.getItem(DENSITY_KEY)).toBe("compact");
    expect(localStorage.getItem(LEGACY_COMPACT_KEY)).toBe("on");
    storeDensity("comfortable");
    expect(localStorage.getItem(DENSITY_KEY)).toBe("comfortable");
    expect(localStorage.getItem(LEGACY_COMPACT_KEY)).toBe("off");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => storeDensity("compact")).not.toThrow();
  });
});

describe("ThemeProvider's card state and density", () => {
  it("writes Lit track, Outlined and Comfortable on mount when nothing is stored, and the stored ones otherwise", () => {
    const { unmount } = render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(marks()).toBe("track");
    expect(pill()).toBe("outline");
    expect(density()).toBe("comfortable");
    unmount();
    localStorage.setItem(CARD_MARKS_KEY, "pill rail");
    localStorage.setItem(CARD_PILL_KEY, "filled");
    localStorage.setItem(LEGACY_COMPACT_KEY, "on");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(marks()).toBe("rail pill");
    expect(pill()).toBe("filled");
    expect(density()).toBe("compact");
    expect(screen.getByTestId("density")).toHaveTextContent("compact");
  });

  it("changes the page in the same call, and stores the pick", async () => {
    let theme: ReturnType<typeof useTheme> | null = null;
    function Grab() {
      theme = useTheme();
      return null;
    }
    render(
      <ThemeProvider>
        <Grab />
        <Probe />
      </ThemeProvider>,
    );
    // Outside act: the attributes were written by the calls themselves, before React re-rendered.
    theme!.setCardMarks(["rail"]);
    theme!.setCardPill("filled");
    theme!.setDensity("compact");
    expect(marks()).toBe("rail");
    expect(pill()).toBe("filled");
    expect(density()).toBe("compact");
    expect(localStorage.getItem(CARD_MARKS_KEY)).toBe("rail");
    expect(localStorage.getItem(CARD_PILL_KEY)).toBe("filled");
    expect(localStorage.getItem(DENSITY_KEY)).toBe("compact");
    await act(async () => {});
    await userEvent.click(screen.getByRole("button", { name: "Pill" }));
    await userEvent.click(screen.getByRole("button", { name: "Project mark" }));
    await userEvent.click(screen.getByRole("button", { name: "Outlined" }));
    await userEvent.click(screen.getByRole("button", { name: "Comfortable" }));
    expect(marks()).toBe("rail pill project");
    expect(pill()).toBe("outline");
    expect(density()).toBe("comfortable");
    expect(screen.getByTestId("card-marks")).toHaveTextContent("rail pill project");
    expect(screen.getByTestId("card-pill")).toHaveTextContent("outline");
  });

  it("puts the marks in Settings' order, and ignores a mix with no state mark", async () => {
    let theme: ReturnType<typeof useTheme> | null = null;
    function Grab() {
      theme = useTheme();
      return null;
    }
    render(
      <ThemeProvider>
        <Grab />
        <Probe />
      </ThemeProvider>,
    );
    act(() => theme!.setCardMarks(["project", "rail", "track", "rail"]));
    expect(marks()).toBe("track rail project");
    act(() => theme!.setCardMarks(["project"]));
    act(() => theme!.setCardMarks([]));
    expect(marks()).toBe("track rail project");
    expect(localStorage.getItem(CARD_MARKS_KEY)).toBe("track rail project");
    expect(screen.getByTestId("card-marks")).toHaveTextContent("track rail project");
  });

  it("follows another tab's picks, and goes back to the defaults when the site's storage is cleared", () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    localStorage.setItem(CARD_MARKS_KEY, "icon");
    localStorage.setItem(CARD_PILL_KEY, "filled");
    localStorage.setItem(DENSITY_KEY, "compact");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "hive.skin", newValue: "swiss" }));
    });
    expect(marks()).toBe("track");
    expect(pill()).toBe("outline");
    expect(density()).toBe("comfortable");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: CARD_MARKS_KEY, newValue: "icon" }));
      window.dispatchEvent(new StorageEvent("storage", { key: CARD_PILL_KEY, newValue: "filled" }));
      window.dispatchEvent(new StorageEvent("storage", { key: DENSITY_KEY, newValue: "compact" }));
    });
    expect(marks()).toBe("icon");
    expect(pill()).toBe("filled");
    expect(density()).toBe("compact");
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(marks()).toBe("track");
    expect(pill()).toBe("outline");
    expect(density()).toBe("comfortable");
  });
});

describe("useDensity", () => {
  function Switcher() {
    const { density: current, setDensity } = useDensity();
    return (
      <button onClick={() => setDensity(current === "compact" ? "comfortable" : "compact")}>{current}</button>
    );
  }

  it("reads and writes this browser's density outside a provider, as the Board's tests render it", async () => {
    localStorage.setItem(LEGACY_COMPACT_KEY, "on");
    render(<Switcher />);
    expect(screen.getByRole("button")).toHaveTextContent("compact");
    await userEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveTextContent("comfortable");
    expect(density()).toBe("comfortable");
    expect(localStorage.getItem(DENSITY_KEY)).toBe("comfortable");
  });

  it("is the provider's density inside one, so the Board's switch and Settings move together", async () => {
    render(
      <ThemeProvider>
        <Switcher />
        <Probe />
      </ThemeProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "comfortable" }));
    expect(screen.getByTestId("density")).toHaveTextContent("compact");
    expect(density()).toBe("compact");
  });
});

describe("the pre-paint script's card state and density", () => {
  const html = import.meta.glob<string>("../../index.html", { query: "?raw", import: "default", eager: true })[
    "../../index.html"
  ]!;
  const inline = new DOMParser().parseFromString(html, "text/html").head.querySelector("script")!;
  const run = () => new Function(inline.textContent ?? "")();

  it("writes the stored marks, the old pick's marks while none are stored, and Lit track for nothing stored, an unknown value and <script>", () => {
    run();
    expect(marks()).toBe("track");
    for (const [old, expectedMarks, expectedPill] of LEGACY) {
      localStorage.clear();
      if (old !== null) localStorage.setItem(LEGACY_CARD_STATE_KEY, old);
      run();
      expect(marks()).toBe(expectedMarks);
      expect(pill()).toBe(expectedPill);
    }
    localStorage.clear();
    localStorage.setItem(CARD_MARKS_KEY, "project  pill\ttrack pill");
    localStorage.setItem(CARD_PILL_KEY, "filled");
    run();
    expect(marks()).toBe("track pill project");
    expect(pill()).toBe("filled");
    localStorage.setItem(CARD_MARKS_KEY, "project");
    run();
    expect(marks()).toBe("track project");
    localStorage.setItem(CARD_MARKS_KEY, "<script>");
    localStorage.setItem(CARD_PILL_KEY, "<script>");
    run();
    expect(marks()).toBe("track");
    expect(pill()).toBe("outline");
  });

  it("reads the stored marks over the old pick, as readCardMarks does", () => {
    localStorage.setItem(LEGACY_CARD_STATE_KEY, "pill");
    localStorage.setItem(CARD_MARKS_KEY, "icon");
    run();
    expect(marks()).toBe("icon");
    expect(pill()).toBe("filled");
  });

  it("writes the stored density, else the Board's old Compact switch, else Comfortable", () => {
    run();
    expect(density()).toBe("comfortable");
    localStorage.setItem(LEGACY_COMPACT_KEY, "on");
    run();
    expect(density()).toBe("compact");
    localStorage.setItem(DENSITY_KEY, "comfortable");
    run();
    expect(density()).toBe("comfortable");
    localStorage.setItem(DENSITY_KEY, "compact");
    localStorage.setItem(LEGACY_COMPACT_KEY, "off");
    run();
    expect(density()).toBe("compact");
  });

  it("writes the defaults when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(run).not.toThrow();
    expect(marks()).toBe("track");
    expect(pill()).toBe("outline");
    expect(density()).toBe("comfortable");
  });
});
