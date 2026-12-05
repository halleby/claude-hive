// The Card state and Density settings (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md): Coupon track and
// Comfortable by default, kept in this browser under hive.cardState and hive.density, always written to <html
// data-card-state> and <html data-density>, by ThemeProvider and by its twin, the pre-paint script in index.html. With
// no density stored, the Board's old Compact key decides, and the density keeps that key in step.
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CARD_STATE_KEY,
  CARD_STATES,
  DEFAULT_CARD_STATE,
  DEFAULT_DENSITY,
  DENSITIES,
  DENSITY_KEY,
  LEGACY_COMPACT_KEY,
  readCardState,
  readDensity,
  storeCardState,
  storeDensity,
  ThemeProvider,
  useDensity,
  useTheme,
} from "./theme";

const cardState = () => document.documentElement.dataset.cardState;
const density = () => document.documentElement.dataset.density;

function Probe() {
  const { cardState: style, setCardState, density: current, setDensity } = useTheme();
  return (
    <div>
      <p data-testid="card-state">{style}</p>
      <p data-testid="density">{current}</p>
      {CARD_STATES.map((entry) => (
        <button key={entry.style} onClick={() => setCardState(entry.style)}>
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
  delete document.documentElement.dataset.cardState;
  delete document.documentElement.dataset.density;
});

afterEach(() => vi.restoreAllMocks());

describe("readCardState and storeCardState", () => {
  it("lists the five card states in Settings' order, Coupon track first and the default", () => {
    expect(CARD_STATES.map((entry) => [entry.style, entry.label])).toEqual([
      ["coupon", "Coupon track"],
      ["icon", "Icon by title"],
      ["rail", "Rail and icon"],
      ["outline", "Outlined pill"],
      ["pill", "Pill, rail and icon"],
    ]);
    expect(DEFAULT_CARD_STATE).toBe("coupon");
  });

  it("reads Coupon track for a missing key, an unknown value and a storage that throws", () => {
    expect(readCardState()).toBe("coupon");
    localStorage.setItem(CARD_STATE_KEY, "badge");
    expect(readCardState()).toBe("coupon");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readCardState()).toBe("coupon");
  });

  it("reads each card state as stored, and swallows a storage that refuses", () => {
    for (const entry of CARD_STATES) {
      storeCardState(entry.style);
      expect(readCardState()).toBe(entry.style);
      expect(localStorage.getItem(CARD_STATE_KEY)).toBe(entry.style);
    }
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => storeCardState("rail")).not.toThrow();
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
  it("writes Coupon track and Comfortable on mount when nothing is stored, and the stored ones otherwise", () => {
    const { unmount } = render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(cardState()).toBe("coupon");
    expect(density()).toBe("comfortable");
    unmount();
    localStorage.setItem(CARD_STATE_KEY, "outline");
    localStorage.setItem(LEGACY_COMPACT_KEY, "on");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(cardState()).toBe("outline");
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
    theme!.setCardState("rail");
    theme!.setDensity("compact");
    expect(cardState()).toBe("rail");
    expect(density()).toBe("compact");
    expect(localStorage.getItem(CARD_STATE_KEY)).toBe("rail");
    expect(localStorage.getItem(DENSITY_KEY)).toBe("compact");
    await act(async () => {});
    await userEvent.click(screen.getByRole("button", { name: "Pill, rail and icon" }));
    await userEvent.click(screen.getByRole("button", { name: "Comfortable" }));
    expect(cardState()).toBe("pill");
    expect(density()).toBe("comfortable");
    expect(screen.getByTestId("card-state")).toHaveTextContent("pill");
  });

  it("follows another tab's picks, and goes back to the defaults when the site's storage is cleared", () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    localStorage.setItem(CARD_STATE_KEY, "icon");
    localStorage.setItem(DENSITY_KEY, "compact");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "hive.skin", newValue: "swiss" }));
    });
    expect(cardState()).toBe("coupon");
    expect(density()).toBe("comfortable");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: CARD_STATE_KEY, newValue: "icon" }));
      window.dispatchEvent(new StorageEvent("storage", { key: DENSITY_KEY, newValue: "compact" }));
    });
    expect(cardState()).toBe("icon");
    expect(density()).toBe("compact");
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(cardState()).toBe("coupon");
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

  it("writes the stored card state, and Coupon track for nothing stored or an unknown value", () => {
    run();
    expect(cardState()).toBe("coupon");
    for (const entry of CARD_STATES) {
      localStorage.setItem(CARD_STATE_KEY, entry.style);
      run();
      expect(cardState()).toBe(entry.style);
    }
    localStorage.setItem(CARD_STATE_KEY, "<script>");
    run();
    expect(cardState()).toBe("coupon");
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
    expect(cardState()).toBe("coupon");
    expect(density()).toBe("comfortable");
  });
});
