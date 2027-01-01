// @vitest-environment node
// The skins (docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md): six skins, each with a light
// and a dark version, that change token values only. This pins their shape in tokens.css (every skin sets the same
// primitives, a dark block only what its light block sets, nothing outside tokens.css knows a skin), their bundled fonts
// (served from public/fonts with each family's licence, nothing from the network), and the contrast every skin and theme
// must hold: text at 4.5:1, a focus ring and a field's edge at 3:1. Files are read through Vite's glob, as
// styles/rules.test.ts reads them, since this package's TypeScript has no Node types.
import { describe, expect, it } from "vitest";
import { PROJECT_COLORS } from "@hive/shared";

const stylesheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const tokens = stylesheets["./tokens.css"]!;
const globalCss = stylesheets["./global.css"]!;
const indexHtml = import.meta.glob<string>("../../index.html", { query: "?raw", import: "default", eager: true })[
  "../../index.html"
]!;
const fontFiles = Object.keys(import.meta.glob("../../public/fonts/**/*.woff2"));
const licences = import.meta.glob<string>("../../public/fonts/**/OFL.txt", { query: "?raw", import: "default", eager: true });

const SKINS = ["andon", "fluent", "swiss", "legible", "hifi", "munich"] as const;
type Skin = (typeof SKINS)[number];
const MARKER = "/* Layer 1: Instrument primitives (cockpit v0.60.0 web/styles.css) */";
/** The names that are the same in a skin's light and dark versions: its faces, weights, sizes and corners. */
const THEME_FREE = /^--(face-|fw-|fs-|lh-|r-\d)/;

const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "");

/** Every block as its selector and its custom properties, in file order. */
function blocks(source: string): { selector: string; decls: Map<string, string> }[] {
  return [...stripComments(source).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]!.trim(),
    decls: new Map([...m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1]!, d[2]!.trim()])),
  }));
}

const all = blocks(tokens);
const block = (selector: string) => {
  const found = all.filter((b) => b.selector === selector);
  return new Map(found.flatMap((b) => [...b.decls]));
};
/** The marker's :root block: the primitives, with Andon's light values. */
const markerBlock = () => blocks(tokens.slice(tokens.indexOf(MARKER) + MARKER.length))[0]!.decls;
/** Andon's dark primitives: the first :root[data-theme="dark"] block. */
const darkPrimitives = () => all.find((b) => b.selector === ':root[data-theme="dark"]')!.decls;
const OTHERS = ["fluent", "swiss", "legible", "hifi", "munich"] as const;
/** A skin's light values: Andon's are layer 1 itself; the others' are their own blocks. */
const light = (skin: Skin) => (skin === "andon" ? markerBlock() : block(`:root[data-skin="${skin}"]`));
/** A skin's dark values: Andon's are layer 1's dark block, less the shared session colours; the others' their own. */
const dark = (skin: Skin) =>
  skin === "andon"
    ? new Map([...darkPrimitives()].filter(([name]) => !name.startsWith("--sc-")))
    : block(`:root[data-skin="${skin}"][data-theme="dark"]`);

function primitives(): Set<string> {
  return new Set(markerBlock().keys());
}

// --- colours, enough of CSS to read the skins' values ---

type RGBA = [number, number, number, number];

function parseColor(text: string): RGBA {
  const hex = /^#([0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba?\(([^)]+)\)$/.exec(text);
  if (rgba) {
    const [r, g, b, a = "1"] = rgba[1]!.split(",").map((p) => p.trim());
    return [Number(r), Number(g), Number(b), Number(a)];
  }
  if (text === "transparent") return [0, 0, 0, 0];
  throw new Error(`Can't read the colour ${text}`);
}

/** A name's colour in a skin and theme: its value, with var() and color-mix(in srgb, …) worked out. */
function colorOf(values: Map<string, string>, value: string, depth = 0): RGBA {
  if (depth > 20) throw new Error(`Too deep: ${value}`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref) {
    const next = values.get(ref[1]!);
    if (next === undefined) throw new Error(`No value for ${ref[1]}`);
    return colorOf(values, next, depth + 1);
  }
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%,\s*(.+)\)$/.exec(value);
  if (mix) {
    const a = colorOf(values, mix[1]!, depth + 1);
    const b = colorOf(values, mix[3]!, depth + 1);
    const p = Number(mix[2]) / 100;
    // Premultiplied, as CSS mixes: a colour mixed with transparent keeps its hue and takes the share as its alpha.
    const alpha = a[3] * p + b[3] * (1 - p);
    if (alpha === 0) return [0, 0, 0, 0];
    const channel = (i: number) => (a[i]! * a[3] * p + b[i]! * b[3] * (1 - p)) / alpha;
    return [channel(0), channel(1), channel(2), alpha];
  }
  return parseColor(value);
}

/** `top` laid over the opaque `under`. */
const over = (top: RGBA, under: RGBA): RGBA => [
  top[0] * top[3] + under[0] * (1 - top[3]),
  top[1] * top[3] + under[1] * (1 - top[3]),
  top[2] * top[3] + under[2] * (1 - top[3]),
  1,
];

const luminance = ([r, g, b]: RGBA) => {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

/** A colour in OKLab: its lightness L, and its a and b, whose length is its OKLCH chroma. */
function oklab([r, g, b]: RGBA): [number, number, number] {
  const lin = [r, g, b].map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  const cone = (x: number, y: number, z: number) => Math.cbrt(x * lin[0]! + y * lin[1]! + z * lin[2]!);
  const l = cone(0.4122214708, 0.5363325363, 0.0514459008);
  const m = cone(0.2119034982, 0.6806995451, 0.1073969566);
  const s = cone(0.0883024619, 0.2817188376, 0.6299787005);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/**
 * CSS's `oklch(from colour L calc(c * k) h)`: the colour at the OKLCH lightness L, with its chroma times k and its hue
 * kept, clipped to sRGB channel by channel.
 */
function withLightness(color: RGBA, L: number, k = 1): RGBA {
  const [, a, b] = oklab(color);
  const [A, B] = [a * k, b * k];
  const [l3, m3, s3] = [
    (L + 0.3963377774 * A + 0.2158037573 * B) ** 3,
    (L - 0.1055613458 * A - 0.0638541728 * B) ** 3,
    (L - 0.0894841775 * A - 1.291485548 * B) ** 3,
  ];
  const out = [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ].map((c) => {
    const clipped = Math.min(1, Math.max(0, c));
    return 255 * (clipped <= 0.0031308 ? 12.92 * clipped : 1.055 * clipped ** (1 / 2.4) - 0.055);
  });
  return [out[0]!, out[1]!, out[2]!, 1];
}

/**
 * A project colour's two tones, as tokens.css's [data-project-color] rule makes them: the shape, the colour's own
 * lightness mapped from the palette's range into the theme's band, and the tint, a fixed step from it with less chroma.
 */
function markTones(values: Map<string, string>, id: string): { mark: RGBA; tint: RGBA } {
  const number = (name: string) => Number(values.get(name));
  const color = colorOf(values, `var(--color-project-${id})`);
  const shape =
    number("--project-mark-shape-lightness") +
    ((oklab(color)[0] - number("--project-palette-lightness-min")) * number("--project-mark-shape-band")) /
      number("--project-palette-lightness-span");
  return {
    mark: withLightness(color, shape),
    tint: withLightness(color, shape + number("--project-mark-tint-offset"), number("--project-mark-tint-chroma")),
  };
}

/** How far apart two colours are in OKLab: about 0.02 is one step you can see. */
const distance = (x: RGBA, y: RGBA) => Math.hypot(...oklab(x).map((v, i) => v - oklab(y)[i]!));

/** The nearest two marks of the 28, as "a and b: 0.033". */
function nearestMarks(values: Map<string, string>): { gap: number; pair: string } {
  const marks = PROJECT_COLORS.map(({ id }) => ({ id, mark: markTones(values, id).mark }));
  let nearest = { gap: Infinity, pair: "" };
  for (const [i, x] of marks.entries()) {
    for (const y of marks.slice(i + 1)) {
      const gap = distance(x.mark, y.mark);
      if (gap < nearest.gap) nearest = { gap, pair: `${x.id} and ${y.id}` };
    }
  }
  return nearest;
}

const contrast = (a: RGBA, b: RGBA) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** What a skin's theme resolves to: Andon's values (layers 1 and 2), then the skin's light values, then its dark ones. */
function resolved(skin: Skin, theme: "light" | "dark"): Map<string, string> {
  const values = new Map([...block(":root")]);
  if (theme === "dark") for (const [k, v] of block(':root[data-theme="dark"]')) values.set(k, v);
  if (skin !== "andon") {
    for (const [k, v] of light(skin)) values.set(k, v);
    if (theme === "dark") for (const [k, v] of dark(skin)) values.set(k, v);
  }
  return values;
}

const CASES = SKINS.flatMap((skin) => (["light", "dark"] as const).map((theme) => [skin, theme] as const));

describe("the skins in tokens.css", () => {
  it("has a light and a dark block for each of the six skins", () => {
    for (const skin of SKINS) {
      expect(light(skin).size, skin).toBeGreaterThan(40);
      expect(dark(skin).size, skin).toBeGreaterThan(30);
    }
  });

  it("sets the same names in every other skin, and only primitives Andon sets too, so a skin changes token values and nothing else", () => {
    const names = [...light("fluent").keys()].sort();
    const known = primitives();
    for (const skin of OTHERS) {
      expect([...light(skin).keys()].sort(), skin).toEqual(names);
      expect(names.filter((name) => !known.has(name)), skin).toEqual([]);
    }
  });

  it("gives each skin's dark version every themed name its light version sets, and nothing else", () => {
    for (const skin of OTHERS) {
      const themed = [...light(skin).keys()].filter((name) => !THEME_FREE.test(name)).sort();
      expect([...dark(skin).keys()].sort(), skin).toEqual(themed);
    }
    // Andon's dark block covers every themed name the other skins set, so none falls back to a light value in dark.
    const andonDark = new Set(dark("andon").keys());
    const themed = [...light("fluent").keys()].filter((name) => !THEME_FREE.test(name));
    expect(themed.filter((name) => !andonDark.has(name))).toEqual([]);
  });

  it("keeps no skin block for Andon: it is layer 1", () => {
    expect(tokens).not.toContain(':root[data-skin="andon"] {');
    expect(tokens).not.toContain(':root[data-skin="andon"][data-theme="dark"] {');
  });

  it("points links and the focus ring at each skin's own primitives in the role layer, with no skin-wide block", () => {
    expect(tokens).not.toContain(":root[data-skin] {");
    const roles = block(":root");
    expect(roles.get("--color-link")).toBe("var(--link)");
    expect(roles.get("--color-link-hover")).toBe("var(--link)");
    expect(roles.get("--color-focus")).toBe("var(--focus)");
    for (const skin of SKINS) {
      expect(light(skin).has("--link"), skin).toBe(true);
      expect(light(skin).has("--focus"), skin).toBe(true);
    }
  });

  it("keeps data-skin out of every stylesheet but tokens.css", () => {
    const found = Object.entries(stylesheets)
      .filter(([path, source]) => path !== "./tokens.css" && source.includes("data-skin"))
      .map(([path]) => path);
    expect(found).toEqual([]);
  });

  it("keeps working quiet: its colour is half the skin's green and half its secondary ink, in every skin and theme", () => {
    // Each skin's green, which tokens.css names in the comment above its literal --st-running.
    const GREENS: Record<Skin, { light: string; dark: string }> = {
      andon: { light: "#2e9e4f", dark: "#4cc46f" },
      fluent: { light: "#0e700e", dark: "#54b054" },
      swiss: { light: "#15803d", dark: "#22c55e" },
      legible: { light: "#11713a", dark: "#5dd58b" },
      hifi: { light: "#3f7a3a", dark: "#8fc07a" },
      munich: { light: "#1f8a4c", dark: "#4fd08a" },
    };
    for (const skin of SKINS) {
      for (const [theme, values] of [["light", light(skin)], ["dark", dark(skin)]] as const) {
        const running = values.get("--st-running")!;
        expect(running, `${skin} ${theme}`).toMatch(/^#[0-9a-f]{6}$/);
        expect(tokens).toContain(`green (${GREENS[skin][theme]}) and its secondary ink (${values.get("--ink-2")})`);
        const half = colorOf(values, `color-mix(in srgb, ${GREENS[skin][theme]} 50%, ${values.get("--ink-2")})`);
        const literal = parseColor(running);
        // A half step rounds either way: within one level of the exact mix on every channel.
        for (const i of [0, 1, 2]) expect(Math.abs(literal[i]! - half[i]!), `${skin} ${theme} channel ${i}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("the skins' fonts", () => {
  const faces = [...tokens.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]!);
  const sources = faces.map((face) => /src:\s*url\("([^"]+)"\)/.exec(face)![1]!);

  it("are bundled: every @font-face points at a woff2 file in public/fonts", () => {
    expect(faces.length).toBeGreaterThan(10);
    const files = new Set(fontFiles.map((file) => file.replace("../../public", "")));
    for (const src of sources) {
      expect(src, src).toMatch(/^\/fonts\/[\w-]+\/[\w-]+\.woff2$/);
      expect(files.has(src), src).toBe(true);
    }
  });

  it("each come with their family's SIL Open Font License", () => {
    const folders = new Set(sources.map((src) => src.split("/")[2]));
    expect([...folders].sort()).toEqual([
      "archivo",
      "atkinson-hyperlegible-mono",
      "atkinson-hyperlegible-next",
      "barlow-semi-condensed",
      "caprasimo",
      "dm-mono",
      "geist-mono",
      "ibm-plex-mono",
      "ibm-plex-sans",
      "jost",
      "work-sans",
    ]);
    for (const folder of folders) {
      const licence = licences[`../../public/fonts/${folder}/OFL.txt`];
      expect(licence, folder).toContain("SIL OPEN FONT LICENSE");
    }
  });

  it("load nothing from the network: no stylesheet or the page names an outside address", () => {
    for (const [path, source] of Object.entries(stylesheets)) expect(source, path).not.toMatch(/url\(\s*["']?(https?:)?\/\//);
    expect(indexHtml).not.toMatch(/(href|src)=["']https?:/);
    expect(tokens).not.toMatch(/@import/);
  });

  it("sets each skin in its own faces: Andon's headings in Barlow Semi Condensed, its labels and reading in IBM Plex Sans and its figures in Plex Mono, Swiss's headings and figures in Geist Mono, Hyperlegible in Atkinson, Fluent calm in the system's", () => {
    // Andon's labels left the condensed face (docs/changelog/2027-01-01-three-desktop-layouts.md): its headings keep it.
    expect(light("andon").get("--face-head")).toMatch(/^"Barlow Semi Condensed"/);
    expect(light("andon").get("--face-label")).toMatch(/^"IBM Plex Sans"/);
    expect(light("andon").get("--face-ui")).toMatch(/^"IBM Plex Sans"/);
    expect(light("andon").get("--face-mono")).toMatch(/^"IBM Plex Mono"/);
    expect(light("swiss").get("--face-ui")).toMatch(/^"IBM Plex Sans"/);
    expect(light("swiss").get("--face-head")).toMatch(/^"Geist Mono"/);
    expect(light("swiss").get("--face-mono")).toMatch(/^"Geist Mono"/);
    expect(tokens).not.toContain("JetBrains");
    expect(light("legible").get("--face-ui")).toMatch(/^"Atkinson Hyperlegible Next"/);
    expect(light("legible").get("--face-mono")).toMatch(/^"Atkinson Hyperlegible Mono"/);
    expect(light("fluent").get("--face-ui")).toMatch(/^"Segoe UI Variable Text"/);
    expect(light("fluent").get("--face-mono")).toMatch(/^"Cascadia Mono"/);
  });

  it("reads at 15px or more in every skin, at a leading of about 1.5", () => {
    for (const skin of SKINS) {
      expect(parseFloat(light(skin).get("--fs-read")!), skin).toBeGreaterThanOrEqual(15);
      expect(Number(light(skin).get("--lh-read")), skin).toBeGreaterThanOrEqual(1.45);
      expect(Number(light(skin).get("--lh-read")), skin).toBeLessThanOrEqual(1.6);
    }
  });
});

describe.each(CASES)("contrast in %s, %s", (skin, theme) => {
  const values = resolved(skin, theme);
  const c = (name: string) => colorOf(values, `var(${name})`);
  const grounds = ["--plane", "--surface-1", "--surface-2", "--surface-3"];

  it("holds 4.5:1 for every ink on every ground", () => {
    for (const ink of ["--ink", "--ink-2", "--ink-muted"]) {
      for (const ground of grounds) expect(contrast(c(ink), c(ground)), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("holds 4.5:1 for links, and for the words on the accent and on each lamp", () => {
    for (const ground of ["--plane", "--surface-1", "--surface-2"]) {
      expect(contrast(c("--link"), c(ground)), `link on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(c("--on-accent"), c("--accent")), "on the accent").toBeGreaterThanOrEqual(4.5);
    expect(contrast(c("--on-lamp-waiting"), c("--lamp-waiting")), "on the needs-you lamp").toBeGreaterThanOrEqual(4.5);
    expect(contrast(c("--on-lamp-error"), c("--lamp-error")), "on the stopped lamp").toBeGreaterThanOrEqual(4.5);
  });

  it("holds 4.5:1 for each state's words, on the panes and on its own tint", () => {
    const share = (state: string) => (theme === "dark" && state === "--st-ended" ? 60 : 70);
    for (const state of ["--st-running", "--st-waiting", "--st-error", "--st-paused", "--st-ended"]) {
      const ink = colorOf(values, `color-mix(in srgb, var(${state}) ${share(state)}%, var(--ink))`);
      for (const ground of ["--plane", "--surface-1", "--surface-2"]) {
        const tint = over(colorOf(values, `color-mix(in srgb, var(${state}) 14%, transparent)`), c(ground));
        expect(contrast(ink, c(ground)), `${state} on ${ground}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(ink, tint), `${state} on its tint over ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("holds 3:1 for the focus ring, a field's edge and the picked edge", () => {
    for (const ground of ["--plane", "--surface-1", "--surface-3"]) {
      expect(contrast(c("--focus"), c(ground)), `focus on ${ground}`).toBeGreaterThanOrEqual(3);
    }
    for (const ground of ["--plane", "--surface-1"]) {
      expect(contrast(c("--border-strong"), c(ground)), `field edge on ${ground}`).toBeGreaterThanOrEqual(3);
      expect(contrast(c("--accent"), c(ground)), `picked edge on ${ground}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("holds 3:1 for every project colour's mark on the grounds it stands on, and 2:1 between its two tones", () => {
    // The mark is its icon alone: its shape, the stronger tone, has to read on the page itself. A popover's ground is
    // surface-1, or surface-2 in dark.
    const marks = PROJECT_COLORS.map(({ id }) => {
      const { mark, tint } = markTones(values, id);
      for (const ground of ["--plane", "--surface-1", "--surface-2"]) {
        expect(contrast(mark, c(ground)), `${id}'s mark on ${ground}`).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(mark, tint), `${id}'s mark on its tint`).toBeGreaterThanOrEqual(2);
      return mark.slice(0, 3).map(Math.round).join(",");
    });
    expect(new Set(marks).size, "no two project colours share a mark").toBe(PROJECT_COLORS.length);
  });

  it("holds 1.5:1 for every project colour's tint on the grounds a mark stands on, so its details read", () => {
    for (const { id } of PROJECT_COLORS) {
      const { tint } = markTones(values, id);
      for (const ground of ["--plane", "--surface-1", "--surface-2"]) {
        expect(contrast(tint, c(ground)), `${id}'s tint on ${ground}`).toBeGreaterThanOrEqual(1.5);
      }
    }
  });

  it("keeps every project colour's mark its own: no two nearer than 0.03 in OKLab", () => {
    const { gap, pair } = nearestMarks(values);
    expect(gap, pair).toBeGreaterThanOrEqual(0.03);
  });

  it("holds 4.5:1 in the header, the skin's shell", () => {
    for (const ground of ["--shell", "--shell-2"]) {
      for (const ink of ["--on-shell", "--on-shell-2"]) {
        expect(contrast(c(ink), c(ground)), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(c("--shell-link"), c("--shell")), "a link in the shell").toBeGreaterThanOrEqual(4.5);
  });
});

describe("the 28 project colours", () => {
  it("each have a role token in layer 2 and a data-project-color mapping in global.css", () => {
    const roles = block(":root");
    for (const { id } of PROJECT_COLORS) {
      expect(roles.has(`--color-project-${id}`), id).toBe(true);
      expect(globalCss, id).toMatch(
        new RegExp(`\\[data-project-color="${id}"\\]\\s*\\{\\s*--project-color:\\s*var\\(--color-project-${id}\\);\\s*\\}`),
      );
    }
  });

  it("are one set for every skin and theme, each a value of its own", () => {
    const roles = block(":root");
    const colors = PROJECT_COLORS.map(({ id }) => roles.get(`--color-project-${id}`)!);
    expect(colors).toHaveLength(28);
    for (const color of colors) expect(color).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(colors).size).toBe(28);
    for (const { selector, decls } of all) {
      if (selector === ":root") continue;
      for (const name of decls.keys()) expect(name, selector).not.toMatch(/^--color-project-/);
    }
  });

  it("become the mark's two tones in one rule: the colour's lightness mapped into a band, and its tint a step from it", () => {
    const rule = block("[data-project-color]");
    expect(rule.get("--project-mark-shape-l")!.replace(/\s+/g, " ")).toBe(
      "calc(var(--project-mark-shape-lightness) + (l - var(--project-palette-lightness-min)) * var(--project-mark-shape-band) / var(--project-palette-lightness-span))",
    );
    expect(rule.get("--project-mark-color")).toBe("oklch(from var(--project-color) var(--project-mark-shape-l) c h)");
    expect(rule.get("--project-mark-tint")!.replace(/\s+/g, " ")).toBe(
      "oklch(from var(--project-color) calc(var(--project-mark-shape-l) + var(--project-mark-tint-offset)) calc(c * var(--project-mark-tint-chroma)) h)",
    );
  });

  it("map their real OKLCH lightness range onto the band: the palette's lightness tokens are its darkest and its span", () => {
    const values = resolved("andon", "light");
    const lightness = PROJECT_COLORS.map(({ id }) => oklab(colorOf(values, `var(--color-project-${id})`))[0]);
    const [darkest, lightest] = [Math.min(...lightness), Math.max(...lightness)];
    expect(Number(values.get("--project-palette-lightness-min"))).toBeCloseTo(darkest, 3);
    expect(Number(values.get("--project-palette-lightness-span"))).toBeCloseTo(lightest - darkest, 3);
  });
});

describe("Andon's graphite island, in its light version", () => {
  const values = resolved("andon", "light");
  const island = block(':root:is(:not([data-skin]), [data-skin="andon"], [data-skin="hifi"]):not([data-theme="dark"]) [data-shell]');
  const c = (value: string) => colorOf(values, value);

  it("turns the role colours inside the header to the shell's", () => {
    expect(island.get("--color-text")).toBe("var(--on-shell)");
    expect(island.get("--color-scheme")).toBe("dark");
    expect(island.get("--color-popover-bg")).toBe("var(--shell-2)");
  });

  it("holds 3:1 for a project's mark, in its popovers too", () => {
    const inside = new Map([...values, ...island]);
    for (const { id } of PROJECT_COLORS) {
      const { mark, tint } = markTones(inside, id);
      expect(contrast(mark, tint), `${id}'s mark on its tint`).toBeGreaterThanOrEqual(2);
      for (const ground of ["var(--shell)", "var(--shell-2)"]) {
        expect(contrast(mark, c(ground)), `${id} on ${ground}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("holds 1.5:1 for a project's tint on the shell, and keeps every mark its own there", () => {
    const inside = new Map([...values, ...island]);
    for (const { id } of PROJECT_COLORS) {
      const { tint } = markTones(inside, id);
      for (const ground of ["var(--shell)", "var(--shell-2)"]) {
        expect(contrast(tint, c(ground)), `${id}'s tint on ${ground}`).toBeGreaterThanOrEqual(1.5);
      }
    }
    const { gap, pair } = nearestMarks(inside);
    expect(gap, pair).toBeGreaterThanOrEqual(0.03);
  });

  it("holds 4.5:1 for its words and 3:1 for its focus ring", () => {
    for (const name of ["--color-text", "--color-text-secondary", "--color-needs-you-text", "--color-stopped-text", "--color-working-text", "--color-link", "--color-usage-critical-text"]) {
      for (const ground of ["var(--shell)", "var(--shell-2)"]) {
        expect(contrast(c(island.get(name)!), c(ground)), `${name} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(c(island.get("--color-focus")!), c("var(--shell)"))).toBeGreaterThanOrEqual(3);
    expect(contrast(c(island.get("--color-primary-text")!), c(island.get("--color-primary-bg")!))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the connected phone's green", () => {
  const shells = {
    page: "",
    graphite: ':root:is(:not([data-skin]), [data-skin="andon"], [data-skin="hifi"]):not([data-theme="dark"]) [data-shell]',
    sky: ':root[data-skin="munich"]:not([data-theme="dark"]) [data-shell]',
  };
  /** What `oklch(from var(--st-running) L C h)` gives in these values. */
  const green = (values: Map<string, string>): RGBA => {
    const [, L, C] = /^oklch\(from var\(--st-running\) ([\d.]+) ([\d.]+) h\)$/.exec(
      values.get("--color-connected")!.replace("var(--connected-lightness)", values.get("--connected-lightness")!),
    )!;
    const base = colorOf(values, "var(--st-running)");
    const [, a, b] = oklab(base);
    return withLightness(base, Number(L), Number(C) / Math.hypot(a, b));
  };

  it("holds 3:1 in the header and in ☰, in every skin and theme", () => {
    for (const [skin, theme] of CASES) {
      const shell = theme === "dark" ? shells.page : skin === "munich" ? shells.sky : ["andon", "hifi"].includes(skin) ? shells.graphite : shells.page;
      const values = shell ? new Map([...resolved(skin, theme), ...block(shell)]) : resolved(skin, theme);
      for (const ground of ["var(--shell)", "var(--color-popover-bg)", "var(--color-popover-hover)", "var(--color-surface)"]) {
        expect(contrast(green(values), colorOf(values, ground)), `${skin} ${theme} on ${ground}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
