// @vitest-environment node
// Home's comb as a quiet backdrop (docs/specs/2026-12-01-home-s-comb-as-a-quiet-backdrop.md). jsdom has no layout and
// no cascade, so this pins the CSS it comes from: the comb's faint ink-over-plane colors in both themes, the fixed box under Home's
// content with nothing between it and the body that would pin it to an element, and Home's header clearing over it.
// Files are read through Vite's glob, as styles/rules.test.ts and styles/pageWidth.test.ts read them.
import { describe, expect, it } from "vitest";

const stylesheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const tokens = stylesheets["./tokens.css"]!;
const global = stylesheets["./global.css"]!;
const home = stylesheets["../pages/ForYou.module.css"]!;
const comb = stylesheets["../components/Comb.module.css"]!;
const header = stylesheets["../components/Header.module.css"]!;

const LIGHT = ":root";
const DARK = ':root[data-theme="dark"]';

const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "");

/** The body of every rule whose selector is exactly `selector`, joined: later declarations come last. */
function rules(source: string, selector: string): string {
  return [...withoutComments(source).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.trim() === selector)
    .map((m) => m[2]!)
    .join(";");
}

/** A declaration's value in the rules for `selector`, the last one winning, or undefined. */
function value(source: string, selector: string, property: string): string | undefined {
  const found = [...rules(source, selector).matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].filter((m) => m[1] === property);
  return found.at(-1)?.[2]!.trim();
}

/** The share of ink in an `color-mix(in srgb, var(--ink) N%, var(--plane))` token, or undefined for any other value. */
function inkShare(token: string | undefined): number | undefined {
  const m = /^color-mix\(in srgb, var\(--ink\) ([\d.]+)%, var\(--plane\)\)$/.exec(token ?? "");
  return m ? Number(m[1]) : undefined;
}

describe("the comb's colors", () => {
  it("are ink over the plane, at the spec's shares in Light and in Dark", () => {
    expect(value(tokens, LIGHT, "--color-comb-cell")).toBe("color-mix(in srgb, var(--ink) 3%, var(--plane))");
    expect(value(tokens, LIGHT, "--color-comb-new")).toBe("color-mix(in srgb, var(--ink) 13%, var(--plane))");
    expect(value(tokens, LIGHT, "--color-comb-old")).toBe("color-mix(in srgb, var(--ink) 6%, var(--plane))");
    expect(value(tokens, DARK, "--color-comb-cell")).toBe("color-mix(in srgb, var(--ink) 3.5%, var(--plane))");
    expect(value(tokens, DARK, "--color-comb-new")).toBe("color-mix(in srgb, var(--ink) 15%, var(--plane))");
    expect(value(tokens, DARK, "--color-comb-old")).toBe("color-mix(in srgb, var(--ink) 7%, var(--plane))");
  });

  it("give a newborn cell no more than 15% ink, so it stays a quiet backdrop", () => {
    for (const theme of [LIGHT, DARK]) expect(inkShare(value(tokens, theme, "--color-comb-new"))!, theme).toBeLessThanOrEqual(15);
  });

  it("fade a cell toward the empty comb as it ages, in both themes", () => {
    for (const theme of [LIGHT, DARK]) {
      const [fresh, old, cell] = ["new", "old", "cell"].map((k) => inkShare(value(tokens, theme, `--color-comb-${k}`)));
      expect(fresh, theme).toBeGreaterThan(old!);
      expect(old, theme).toBeGreaterThan(cell!);
    }
  });

  it("are resolved through a probe in the comb's own module, one class for each color", () => {
    for (const [cls, token] of [["probeCell", "cell"], ["probeNew", "new"], ["probeOld", "old"]] as const) {
      expect(value(comb, `.${cls}`, "color"), cls).toBe(`var(--color-comb-${token})`);
    }
    expect(value(comb, ".probe", "visibility")).toBe("hidden");
  });

  it("has no minimum height any more", () => {
    for (const source of Object.values(stylesheets)) expect(source).not.toContain("--comb-min-height");
  });
});

describe("Home's header over the comb", () => {
  it("has no fill and no bottom line while clear", () => {
    expect(value(header, '.header[data-clear="true"]', "background-color")).toBe("transparent");
    expect(value(header, '.header[data-clear="true"]', "border-bottom-color")).toBe("transparent");
  });

  it("fills back in, and clears, over --comb-leave, only where Home gives it the prop", () => {
    const transition = value(header, ".header[data-clear]", "transition") ?? "";
    expect(transition).toMatch(/background-color var\(--comb-leave\)/);
    expect(transition).toMatch(/border-color var\(--comb-leave\)/);
    expect(value(header, ".header", "transition")).toBeUndefined();
  });
});

describe("the comb's place on Home", () => {
  it("is a box fixed to the window, under Home's content, taking no clicks", () => {
    expect(value(home, ".combBox", "position")).toBe("fixed");
    expect(value(home, ".combBox", "inset")).toBe("0");
    expect(value(home, ".combBox", "z-index")).toBe("-1");
    expect(value(home, ".combBox", "pointer-events")).toBe("none");
  });

  it("fades the box out over --comb-leave while it leaves", () => {
    expect(value(home, ".combBox[data-leaving]", "opacity")).toBe("0");
    expect(value(home, ".combBox[data-leaving]", "transition")).toBe("opacity var(--comb-leave)");
  });

  it("paints it under Home's content, with the page reaching the window's bottom", () => {
    expect(value(home, ".page", "isolation")).toBe("isolate");
    expect(value(home, ".page", "min-height")).toBe("100dvh");
    expect(value(home, ".main", "flex")).toBe("1");
  });

  it("lets nothing between the box and the body pin it to an element", () => {
    for (const [source, selector] of [
      [home, ".page"],
      [global, "body"],
      [global, "html"],
      [global, "#root"],
    ] as const) {
      for (const property of ["transform", "filter", "backdrop-filter", "contain", "will-change"]) {
        expect(value(source, selector, property), `${selector} ${property}`).toBeUndefined();
      }
    }
  });

  it("has nothing left of the slot in the list", () => {
    expect(home).not.toContain(".combSlot");
    expect(home).not.toContain(".lineCopy");
    expect(home).not.toContain("data-comb");
  });

  it("keeps the edge fade on the comb's own box, with no cursor, flex or minimum height", () => {
    const own = rules(comb, ".comb");
    expect(value(comb, ".comb", "position")).toBe("absolute");
    expect(value(comb, ".comb", "inset")).toBe("0");
    expect(value(comb, ".comb", "mask-composite")).toBe("intersect");
    const masks = (value(comb, ".comb", "mask-image") ?? "").match(/linear-gradient\(/g) ?? [];
    expect(masks).toHaveLength(2);
    expect(own.match(/var\(--comb-fade\)/g)?.length).toBe(4);
    expect(withoutComments(comb)).not.toMatch(/cursor\s*:/);
    expect(own).not.toMatch(/(^|[;\s])flex\s*:/);
    expect(own).not.toMatch(/min-height\s*:/);
  });
});
