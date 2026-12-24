// The activity line that moves (docs/specs/2026-12-01-a-thinking-line-that-moves.md). jsdom can't run CSS animations, so
// the motion itself is checked through the module's and the tokens' source.
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActivityLine } from "./ActivityLine";
import { HIVE_CELLS, HIVE_VIEWBOX, HiveMark } from "./HiveMark";
import markStyles from "./HiveMark.module.css";

const REDUCED = "(prefers-reduced-motion: reduce)";
const LIGHT = ":root";
const DARK = ':root[data-theme="dark"]';
const raw = (files: Record<string, string>) => Object.values(files)[0]!;
const tokens = raw(import.meta.glob<string>("../styles/tokens.css", { query: "?raw", import: "default", eager: true }));
const css = raw(import.meta.glob<string>("./ActivityLine.module.css", { query: "?raw", import: "default", eager: true }));

/** Every rule outside the @keyframes, as its selector and its declarations, comments left out. */
function rules(source: string): { selector: string; decls: Record<string, string> }[] {
  const plain = source
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@keyframes\s+[\w-]+\s*\{[\s\S]*?\n\}/g, "");
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]!.trim(),
    decls: Object.fromEntries([...m[2]!.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1]!, d[2]!.trim()])),
  }));
}

/** The element a `url(#…)` attribute points at, inside `root`. */
function target(root: Element, value: string | null): Element | null {
  const id = /^url\(#([^)]+)\)$/.exec(value ?? "")?.[1];
  return id ? root.querySelector(`[id="${id}"]`) : null;
}

/** The declarations of the first rule whose selector is exactly `selector`, comments left out. */
function declarations(source: string, selector: string): Record<string, string> {
  const plain = source.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const start = plain.indexOf(`${selector} {`);
  if (start === -1) return {};
  const body = plain.slice(start + selector.length + 2, plain.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

function tokenValues(selector: string, name: string): string[] {
  const withoutComments = tokens.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.trim() === selector)
    .flatMap((m) => [...m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)])
    .filter((d) => d[1] === name)
    .map((d) => d[2]!.trim());
}

/** A token's value in a theme, following var() references (dark falls back to light). */
function resolve(theme: "light" | "dark", name: string): string {
  const own = theme === "dark" ? tokenValues(DARK, name) : [];
  const value = (own.length ? own : tokenValues(LIGHT, name)).at(-1)!;
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  return ref ? resolve(theme, ref[1]!) : value;
}

function fakeMotion(reduced: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const query = {
    matches: reduced,
    media: REDUCED,
    addEventListener: (_t: string, l: (event: MediaQueryListEvent) => void) => listeners.add(l),
    removeEventListener: (_t: string, l: (event: MediaQueryListEvent) => void) => listeners.delete(l),
  };
  Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: vi.fn(() => query) });
  return {
    set(next: boolean) {
      query.matches = next;
      act(() => listeners.forEach((l) => l({ matches: next, media: REDUCED } as MediaQueryListEvent)));
    },
  };
}

afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
  localStorage.clear();
});

describe("ActivityLine", () => {
  it("working: one hidden logo of the hive's three cells, then the words in one span", () => {
    const { container } = render(<ActivityLine text="Thinking…" working />);
    const p = container.querySelector("p")!;
    expect(p.hasAttribute("data-working")).toBe(true);
    expect(p.hasAttribute("data-still")).toBe(false);
    const svgs = p.querySelectorAll("svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0]!.getAttribute("aria-hidden")).toBe("true");
    expect(svgs[0]!.getAttribute("focusable")).toBe("false");
    const svg = svgs[0]!;
    expect(svg.getAttribute("viewBox")).toBe(HIVE_VIEWBOX);
    expect([...svg.querySelectorAll("polygon")].map((x) => x.getAttribute("points"))).toEqual(HIVE_CELLS.map((c) => c.points));
    // The two lower cells are solid polygons; the top one lights through the frost's mask, on its rect.
    const solid = [...svg.querySelectorAll("polygon")].filter((x) => !x.closest("mask"));
    expect(solid.map((x) => x.getAttribute("points"))).toEqual([HIVE_CELLS[1]!.points, HIVE_CELLS[2]!.points]);
    expect(solid[0]!.getAttribute("class")).toMatch(/left/);
    expect(solid[1]!.getAttribute("class")).toMatch(/right/);
    const rect = svg.querySelector("rect")!;
    expect(rect.getAttribute("class")).toMatch(/top/);
    expect(target(svg, rect.getAttribute("mask"))!.querySelector("polygon")!.getAttribute("points")).toBe(HIVE_CELLS[0]!.points);
    expect(target(svg, rect.getAttribute("fill"))!.tagName.toLowerCase()).toBe("lineargradient");
    expect(p.querySelectorAll("span")).toHaveLength(1);
    expect(p.lastElementChild!.tagName).toBe("SPAN");
  });

  it("keeps the same elements while its words change, so the band doesn't restart", () => {
    const { container, rerender } = render(<ActivityLine text="Thinking…" working />);
    const p = container.querySelector("p");
    const svg = container.querySelector("svg");
    const span = container.querySelector("span");
    for (const text of ["reading src/x.ts…", "Thinking…"]) {
      rerender(<ActivityLine text={text} working />);
      expect(container.querySelector("p")).toBe(p);
      expect(container.querySelector("svg")).toBe(svg);
      expect(container.querySelector("span")).toBe(span);
      expect(span!.textContent).toBe(text);
    }
  });

  it("not working and not a wait: only the words, with no logo, no icon and no data-working", () => {
    const { container } = render(<ActivityLine text="reading src/x.ts…" working={false} />);
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("p")!.hasAttribute("data-working")).toBe(false);
    expect(container.querySelector("p")!.hasAttribute("data-wait")).toBe(false);
    expect(screen.getByText("reading src/x.ts…")).toBeTruthy();
  });

  it("a wait: the hourglass in front, no logo, the time in mono, and standing still", () => {
    const { container } = render(<ActivityLine text="Waiting for the limit · resets 15:50" working={false} wait />);
    const p = container.querySelector("p")!;
    expect(p.hasAttribute("data-wait")).toBe(true);
    expect(p.hasAttribute("data-working")).toBe(false);
    const svgs = p.querySelectorAll("svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0]!.getAttribute("data-icon")).toBe("badges.limit-wait");
    expect(svgs[0]!.querySelector("polygon")).toBeNull();
    expect(p).toHaveTextContent("Waiting for the limit · resets 15:50");
    expect(screen.getByText("15:50").className).toMatch(/time/);
    expect(css).toMatch(/\.time\s*\{[^}]*font-family:\s*var\(--font-mono\)[^}]*tabular-nums/);
  });

  it("a retry countdown sets its figures in mono too", () => {
    render(<ActivityLine text="Trying again in 24 s" working={false} wait />);
    expect(screen.getByText("24 s").className).toMatch(/time/);
  });

  it("reads as its words only", () => {
    const { container } = render(<ActivityLine text="Thinking…" working />);
    expect(container.querySelector("p")!.textContent).toBe("Thinking…");
    expect(screen.getByText("Thinking…").tagName).toBe("SPAN");
  });

  it("under reduced motion it carries data-still and keeps its logo, flipping live without remounting", () => {
    const motion = fakeMotion(true);
    const { container } = render(<ActivityLine text="Thinking…" working />);
    const p = container.querySelector("p")!;
    expect(p.hasAttribute("data-still")).toBe(true);
    expect(container.querySelector("svg")).not.toBeNull();
    motion.set(false);
    expect(p.hasAttribute("data-still")).toBe(false);
    motion.set(true);
    expect(p.hasAttribute("data-still")).toBe(true);
    expect(container.querySelector("p")).toBe(p);
  });

  it("draws HiveMark's own cells, with HiveMark's paint", () => {
    const mark = render(<HiveMark />).container.querySelector("svg")!;
    const line = render(<ActivityLine text="Thinking…" working />).container.querySelector("p svg")!;
    for (const svg of [mark, line]) {
      expect([...svg.querySelectorAll("polygon")].map((x) => x.getAttribute("points"))).toEqual(HIVE_CELLS.map((c) => c.points));
      for (const cell of [...svg.querySelectorAll("polygon")].filter((x) => !x.closest("mask"))) {
        expect(cell.classList.contains(markStyles.cell!)).toBe(true);
      }
      const stops = [...svg.querySelectorAll("linearGradient stop")];
      expect(stops).toHaveLength(2);
      expect(stops[0]!.classList.contains(markStyles.frostTop!)).toBe(true);
      expect(stops[1]!.classList.contains(markStyles.frostBottom!)).toBe(true);
    }
  });
});

describe("ActivityLine's style", () => {
  it("leaves the cells' paint to HiveMark: no fill or stroke of its own", () => {
    // docs/specs/2026-12-24-new-app-icon-splash-and-logo-for-hive.md: the activity line's logo is the header's mark,
    // in its paint, so the two can't drift apart.
    for (const rule of rules(css)) {
      expect(rule.decls, rule.selector).not.toHaveProperty("fill");
      expect(rule.decls, rule.selector).not.toHaveProperty("stroke");
    }
    expect(css).not.toMatch(/color-logo/);
  });

  it("sets no opacity on a cell outside the keyframes, so the still logo stands at full strength", () => {
    const cellRules = rules(css).filter((r) => /\.(?:top|left|right)\b/.test(r.selector));
    expect(cellRules.length).toBeGreaterThan(0);
    for (const rule of cellRules) expect(rule.decls, rule.selector).not.toHaveProperty("opacity");
    expect(declarations(css, ".top,\n.left,\n.right")).toEqual({
      animation: "cell-turn var(--activity-logo-turn) ease-in-out infinite",
    });
  });

  it("has two keyframes, on opacity and on background-position", () => {
    const frames = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\n\})/g)];
    expect(frames).toHaveLength(2);
    expect(frames[0]![2]).toMatch(/opacity/);
    expect(frames[0]![2]).not.toMatch(/background-position/);
    expect(frames[1]![2]).toMatch(/background-position/);
    expect(frames[1]![2]).not.toMatch(/opacity/);
  });

  it("offsets right and left by negative thirds of a turn", () => {
    expect(css).toMatch(/\.right\s*\{\s*animation-delay:\s*calc\(var\(--activity-logo-turn\) \* -2 \/ 3\)/);
    expect(css).toMatch(/\.left\s*\{\s*animation-delay:\s*calc\(var\(--activity-logo-turn\) \/ -3\)/);
  });

  it("paints the words with a muted gradient and the band, clipped to the text", () => {
    expect(css).toMatch(/linear-gradient[\s\S]*var\(--color-text-muted\)[\s\S]*var\(--color-activity-band\)[\s\S]*var\(--color-text-muted\)/);
    expect(css).toMatch(/background-clip:\s*text/);
    expect(css).toMatch(/-webkit-background-clip:\s*text/);
  });

  it("stills both animations and drops the gradient for plain muted words under data-still", () => {
    expect(css).toMatch(/\[data-still\] \.top,[\s\S]*\[data-still\] \.right\s*\{\s*animation:\s*none/);
    expect(css).toMatch(/\[data-still\] \.words\s*\{\s*animation:\s*none;\s*background:\s*none;\s*color:\s*var\(--color-text-muted\)/);
  });
});

describe("ActivityLine's tokens", () => {
  it("light holds the five, in Instrument values, and dark holds none of its own", () => {
    expect(tokenValues(LIGHT, "--color-activity-band")).toEqual(["var(--ink)"]);
    expect(tokenValues(LIGHT, "--activity-logo-size")).toEqual(["16px"]);
    expect(tokenValues(LIGHT, "--activity-logo-dim")).toEqual(["0.3"]);
    expect(tokenValues(LIGHT, "--activity-logo-turn")).toEqual(["2400ms"]);
    expect(tokenValues(LIGHT, "--activity-sweep")).toEqual(["2600ms"]);
    for (const name of ["--color-activity-band", "--activity-logo-size", "--activity-logo-dim", "--activity-logo-turn", "--activity-sweep"]) {
      expect(tokenValues(DARK, name), name).toEqual([]);
    }
  });

  it("the band is ink, so it stands apart from the muted words in both themes", () => {
    for (const theme of ["light", "dark"] as const) {
      expect(resolve(theme, "--color-activity-band")).toBe(resolve(theme, "--ink"));
      expect(resolve(theme, "--color-activity-band")).not.toBe(resolve(theme, "--color-text-muted"));
    }
  });
});
