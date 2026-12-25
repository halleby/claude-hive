// The skin choice (docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md): Andon by default, kept in
// this browser under hive.skin, always written to <html data-skin>, by ThemeProvider and by its twin, the pre-paint
// script in index.html.
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SKIN, readSkin, SKIN_KEY, SKINS, storeSkin, ThemeProvider, useTheme, type Skin } from "./theme";

const skin = () => document.documentElement.dataset.skin;

function Probe() {
  const { skin: current, setSkin } = useTheme();
  return (
    <div>
      <p data-testid="skin">{current}</p>
      {SKINS.map((entry) => (
        <button key={entry.skin} onClick={() => setSkin(entry.skin)}>
          {entry.label}
        </button>
      ))}
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.skin;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("readSkin and storeSkin", () => {
  it("lists the six skins in Settings' order, Andon first and the default", () => {
    expect(SKINS.map((entry) => [entry.skin, entry.label])).toEqual([
      ["andon", "Andon"],
      ["fluent", "Fluent calm"],
      ["swiss", "Swiss precision"],
      ["legible", "Hyperlegible"],
      ["hifi", "Hi-fi"],
      ["munich", "Munich '72"],
    ]);
    expect(DEFAULT_SKIN).toBe("andon");
  });

  it("reads Andon for a missing key, an unknown value and a storage that throws", () => {
    expect(readSkin()).toBe("andon");
    localStorage.setItem(SKIN_KEY, "instrument");
    expect(readSkin()).toBe("andon");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readSkin()).toBe("andon");
  });

  it("reads each skin as stored, and swallows a storage that refuses", () => {
    for (const entry of SKINS) {
      storeSkin(entry.skin);
      expect(readSkin()).toBe(entry.skin);
      expect(localStorage.getItem(SKIN_KEY)).toBe(entry.skin);
    }
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => storeSkin("swiss")).not.toThrow();
  });
});

describe("ThemeProvider's skin", () => {
  it("writes Andon on mount when nothing is stored, and the stored skin otherwise", () => {
    const { unmount } = render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(skin()).toBe("andon");
    expect(screen.getByTestId("skin")).toHaveTextContent("andon");
    unmount();
    localStorage.setItem(SKIN_KEY, "legible");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(skin()).toBe("legible");
  });

  it("changes the page in the same call, and stores the pick", async () => {
    let set: ((next: Skin) => void) | null = null;
    function Grab() {
      set = useTheme().setSkin;
      return null;
    }
    render(
      <ThemeProvider>
        <Grab />
        <Probe />
      </ThemeProvider>,
    );
    // Outside act: the attribute was written by the call itself, before React re-rendered.
    set!("swiss");
    expect(skin()).toBe("swiss");
    expect(localStorage.getItem(SKIN_KEY)).toBe("swiss");
    await act(async () => {});
    await userEvent.click(screen.getByRole("button", { name: "Fluent calm" }));
    expect(skin()).toBe("fluent");
    expect(screen.getByTestId("skin")).toHaveTextContent("fluent");
  });

  it("follows another tab's pick, and goes back to Andon when the site's storage is cleared", () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    localStorage.setItem(SKIN_KEY, "swiss");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "hive.theme", newValue: "dark" }));
    });
    expect(skin()).toBe("andon");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: SKIN_KEY, newValue: "swiss" }));
    });
    expect(skin()).toBe("swiss");
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(skin()).toBe("andon");
  });
});

describe("the pre-paint script's skin", () => {
  const html = import.meta.glob<string>("../../index.html", { query: "?raw", import: "default", eager: true })[
    "../../index.html"
  ]!;
  const inline = new DOMParser().parseFromString(html, "text/html").head.querySelector("script")!;
  const run = () => new Function(inline.textContent ?? "")();

  it("writes the stored skin, and Andon for nothing stored or an unknown value", () => {
    run();
    expect(skin()).toBe("andon");
    for (const entry of SKINS) {
      localStorage.setItem(SKIN_KEY, entry.skin);
      run();
      expect(skin()).toBe(entry.skin);
    }
    localStorage.setItem(SKIN_KEY, "<script>");
    run();
    expect(skin()).toBe("andon");
  });

  it("writes Andon when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(run).not.toThrow();
    expect(skin()).toBe("andon");
  });
});
