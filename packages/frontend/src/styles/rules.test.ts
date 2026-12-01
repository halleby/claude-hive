// @vitest-environment node
// The styling rules from docs/DESIGN-PRINCIPLES.md (Look), checked over the whole tree so that no session has to
// remember to search its diff: nothing is styled inline, and no raw color, pixel size or font name appears outside
// tokens.css. The theme is token values only: the dark block redefines names the light set has, and no other
// stylesheet knows which theme is on. Files are read through Vite's glob, since this package's TypeScript has no Node
// types.
import { describe, expect, it } from "vitest";

const read = (files: Record<string, string>) => Object.entries(files);

const cssFiles = read(
  import.meta.glob<string>(["../**/*.css", "!./tokens.css"], { query: "?raw", import: "default", eager: true }),
);
const componentFiles = read(
  import.meta.glob<string>(["../**/*.tsx", "!../**/*.test.tsx"], { query: "?raw", import: "default", eager: true }),
);
const tokens = import.meta.glob<string>("./tokens.css", { query: "?raw", import: "default", eager: true })["./tokens.css"];

/** Every `property: value` declaration in a stylesheet. Selectors such as `a:hover {` are not declarations. */
function declarations(source: string): [string, string][] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...withoutComments.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/g)].map((m) => [m[1]!, m[2]!.trim()]);
}

/** The raw values in a stylesheet that belong in tokens.css, as `property: value`. */
export function rawValues(source: string): string[] {
  return declarations(source)
    .filter(([property, value]) => {
      if (/#[0-9a-f]{3,8}\b/i.test(value)) return true;
      if (/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i.test(value)) return true;
      if ((property === "font-size" || property === "font") && /\d(?:\.\d+)?px\b/.test(value)) return true;
      if (property === "font-family" && !/^(?:var\(|inherit$|initial$|unset$|revert$)/.test(value)) return true;
      return false;
    })
    .map(([property, value]) => `${property}: ${value}`);
}

/**
 * The pixel sizes in a stylesheet that belong in tokens.css, as `property: value`: any `px` in a value. The one
 * exception is the visually hidden pattern's `width: 1px` and `height: 1px`.
 */
export function pixelSizes(source: string): string[] {
  return declarations(source)
    .filter(
      ([property, value]) =>
        /\d(?:\.\d+)?px\b/.test(value) && !((property === "width" || property === "height") && value === "1px"),
    )
    .map(([property, value]) => `${property}: ${value}`);
}

export const LIGHT = ":root";
export const DARK = ':root[data-theme="dark"]';

/** The custom properties defined in the blocks whose selector is exactly `selector`, such as `:root`. */
export function tokenNames(source: string, selector: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.trim() === selector)
    .flatMap((m) => [...m[2]!.matchAll(/(--[\w-]+)\s*:/g)].map((d) => d[1]!));
}

/** The names the dark block defines that no light block does. */
function darkOnly(source: string): string[] {
  const light = new Set(tokenNames(source, LIGHT));
  return tokenNames(source, DARK).filter((name) => !light.has(name));
}

/** Whether a stylesheet knows about the theme: only tokens.css may. */
export function mentionsTheme(source: string): boolean {
  return source.includes("data-theme");
}

/** Inline styles in a component: a `style` prop or a style object. */
export function inlineStyles(source: string): string[] {
  return [...source.matchAll(/\sstyle=\{|\bCSSProperties\b/g)].map((m) => m[0].trim());
}

/** The comment that heads tokens.css's first layer, the Instrument primitives. */
export const PRIMITIVES_MARKER = "/* Layer 1: Instrument primitives (cockpit v0.60.0 web/styles.css) */";

/**
 * The primitives' names: the custom properties of the `:root` block right after the marker. Read from tokens.css
 * itself, so a primitive copied over from the cockpit later is guarded too.
 */
export function primitiveNames(source: string): string[] {
  const at = source.indexOf(PRIMITIVES_MARKER);
  if (at === -1) return [];
  const block = /^\s*:root\s*\{([^{}]*)\}/.exec(source.slice(at + PRIMITIVES_MARKER.length));
  if (!block) return [];
  return [...block[1]!.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:/g)].map((d) => d[1]!);
}

/** The primitives a stylesheet reads, by whole name: `var(--border-width)` isn't `var(--border)`. */
export function primitiveReads(source: string, primitives: string[]): string[] {
  const names = new Set(primitives);
  return [...source.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/var\(\s*(--[\w-]+)/g)]
    .map((m) => m[1]!)
    .filter((name) => names.has(name));
}

/** Uppercase labels and tracked letters, as `property: value`. Labels are sentence case, with no letter-spacing. */
export function caseAndTracking(source: string): string[] {
  return declarations(source)
    .filter(
      ([property, value]) =>
        (property === "text-transform" && /\buppercase\b/i.test(value)) ||
        (property === "letter-spacing" && !/^(?:0(?:px|em|rem)?|normal)$/.test(value)),
    )
    .map(([property, value]) => `${property}: ${value}`);
}

describe("styling rules", () => {
  it("finds what it is meant to find", () => {
    expect(rawValues(".a { color: #fff; } .b:hover { background: rgb(0 0 0); }")).toEqual([
      "color: #fff",
      "background: rgb(0 0 0)",
    ]);
    expect(rawValues(".a { font-size: 13px; font-family: Inter, sans-serif; }")).toHaveLength(2);
    expect(rawValues(".a:hover { color: var(--color-text); font-family: var(--font-ui); }")).toEqual([]);
    expect(rawValues(".a { font-family: inherit; }")).toEqual([]);
    expect(pixelSizes(".a { min-height: 40px; left: 3.5px; border-top: 2px solid var(--color-border); } .b { gap: calc(var(--space-2) + 1px); }")).toEqual([
      "min-height: 40px",
      "left: 3.5px",
      "border-top: 2px solid var(--color-border)",
      "gap: calc(var(--space-2) + 1px)",
    ]);
    expect(pixelSizes(".hidden { width: 1px; height: 1px; } .a { width: var(--tick-size); /* 12px */ }")).toEqual([]);
    expect(inlineStyles('<div style={{ color: "red" }} />')).toEqual(["style={"]);
    expect(inlineStyles("<div className={styles.box} />")).toEqual([]);
    const themed = ':root { --a: 1px; /* --c: 0 */ } :root { --b: 2px; } :root[data-theme="dark"] { --a: 3px; --d: 4px; }';
    expect(tokenNames(themed, LIGHT)).toEqual(["--a", "--b"]);
    expect(tokenNames(themed, DARK)).toEqual(["--a", "--d"]);
    expect(darkOnly(themed)).toEqual(["--d"]);
    expect(mentionsTheme('[data-theme="dark"] .x {}')).toBe(true);
    expect(mentionsTheme(".x { color: var(--color-text); }")).toBe(false);
    const sample = `${PRIMITIVES_MARKER}\n:root { --surface-1: #fff; --border: #000; /* --gone: 0 */ --shadow: none; --sp-2: 8px; }\n:root { --border-width: 1px; --shadow-tile: none; --color-accent-text: red; }`;
    expect(primitiveNames(sample)).toEqual(["--surface-1", "--border", "--shadow", "--sp-2"]);
    expect(primitiveNames(":root { --surface-1: #fff; }")).toEqual([]);
    const primitives = primitiveNames(sample);
    expect(primitiveReads(".a { background: var(--surface-1); border: 1px solid var(--border); gap: var(--sp-2); }", primitives)).toEqual([
      "--surface-1",
      "--border",
      "--sp-2",
    ]);
    expect(primitiveReads(".a { box-shadow: var(--shadow); }", primitives)).toEqual(["--shadow"]);
    expect(
      primitiveReads(
        ".a { border: var(--border-width) solid var(--color-border); box-shadow: var(--shadow-tile); color: var(--color-accent-text); }",
        primitives,
      ),
    ).toEqual([]);
    expect(caseAndTracking(".a { text-transform: uppercase; letter-spacing: 0.04em; }")).toEqual([
      "text-transform: uppercase",
      "letter-spacing: 0.04em",
    ]);
    expect(caseAndTracking(".a { letter-spacing: var(--tracking-label); }")).toEqual(["letter-spacing: var(--tracking-label)"]);
    expect(caseAndTracking(".a { letter-spacing: 0; } .b { letter-spacing: normal; text-transform: none; }")).toEqual([]);
  });

  it("reads the stylesheets as text", () => {
    expect(tokens).toContain("--color-");
    expect(cssFiles.length).toBeGreaterThan(0);
    expect(componentFiles.length).toBeGreaterThan(0);
  });

  it("keeps raw values in tokens.css", () => {
    const found = cssFiles.flatMap(([file, source]) => rawValues(source).map((value) => `${file}: ${value}`));
    expect(found).toEqual([]);
  });

  it("keeps pixel sizes in tokens.css: a module sizes things with tokens", () => {
    const found = cssFiles.flatMap(([file, source]) => pixelSizes(source).map((value) => `${file}: ${value}`));
    expect(found).toEqual([]);
  });

  it("has a dark block that redefines only names the light set has", () => {
    expect(tokenNames(tokens!, DARK).length).toBeGreaterThan(0);
    expect(darkOnly(tokens!)).toEqual([]);
  });

  it("defines the theme's role tokens in the light set", () => {
    const light = tokenNames(tokens!, LIGHT);
    for (const name of [
      "--font-chat",
      "--color-recommended",
      "--color-scheme",
      "--decoration-link",
      "--color-selected-bg",
      "--color-selected-text",
      "--color-control-accent",
    ]) {
      expect(light).toContain(name);
    }
  });

  it("reads the primitives only in tokens.css: every other stylesheet uses role names", () => {
    const primitives = primitiveNames(tokens!);
    expect(primitives.length).toBeGreaterThan(0);
    const found = cssFiles.flatMap(([file, source]) => primitiveReads(source, primitives).map((name) => `${file}: ${name}`));
    expect(found).toEqual([]);
  });

  it("writes labels in sentence case: no uppercase and no letter-spacing", () => {
    const found = cssFiles.flatMap(([file, source]) => caseAndTracking(source).map((hit) => `${file}: ${hit}`));
    expect(found).toEqual([]);
  });

  it("keeps data-theme out of every stylesheet but tokens.css", () => {
    expect(cssFiles.filter(([, source]) => mentionsTheme(source)).map(([file]) => file)).toEqual([]);
  });

  it("styles nothing inline", () => {
    const found = componentFiles.flatMap(([file, source]) => inlineStyles(source).map((hit) => `${file}: ${hit}`));
    expect(found).toEqual([]);
  });
});
