// @vitest-environment node
// tokens.css in two layers (docs/specs/2026-12-01-restyle-hive-fully-in-the-cockpit-s-inst.md): the Instrument
// primitives under the cockpit's own names and values, and hive's role names pointing at them. The dark theme
// redefines the primitives and only the few role tokens that really differ by theme. Files are read through Vite's
// glob, as styles/rules.test.ts reads them, since this package's TypeScript has no Node types.
import { describe, expect, it } from "vitest";

const tokens = import.meta.glob<string>("./tokens.css", { query: "?raw", import: "default", eager: true })["./tokens.css"]!;
const main = import.meta.glob<string>("../main.tsx", { query: "?raw", import: "default", eager: true })["../main.tsx"]!;

const PRIMITIVES_MARKER = "/* Layer 1: Instrument primitives (cockpit v0.60.0 web/styles.css) */";
const LIGHT = ":root";
const DARK = ':root[data-theme="dark"]';

const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "");

/** Every block as its selector and its declarations, in file order. */
function blocks(source: string): { selector: string; decls: Map<string, string> }[] {
  return [...stripComments(source).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]!.trim(),
    decls: new Map([...m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1]!, d[2]!.trim()])),
  }));
}

/** The value a selector's blocks give a name, the last one winning. */
function value(source: string, selector: string, name: string): string | undefined {
  let found: string | undefined;
  for (const block of blocks(source)) if (block.selector === selector && block.decls.has(name)) found = block.decls.get(name);
  return found;
}

/** The primitives: the names in the :root block right after the marker comment. */
function primitives(source: string): string[] {
  const at = source.indexOf(PRIMITIVES_MARKER);
  if (at === -1) return [];
  const block = blocks(source.slice(at + PRIMITIVES_MARKER.length))[0];
  return block && block.selector === LIGHT ? [...block.decls.keys()] : [];
}

const darkNames = () => blocks(tokens).filter((b) => b.selector === DARK).flatMap((b) => [...b.decls.keys()]);

describe("tokens.css, layer 1: the Instrument primitives", () => {
  it("is a :root block headed by its marker", () => {
    expect(tokens).toContain(PRIMITIVES_MARKER);
    expect(primitives(tokens).length).toBeGreaterThan(40);
  });

  it("carries the cockpit's names", () => {
    const names = primitives(tokens);
    for (const name of [
      "--plane", "--surface-1", "--surface-2", "--surface-3", "--border", "--border-strong",
      "--ink", "--ink-2", "--ink-muted", "--ink-faint", "--accent", "--accent-soft", "--on-accent",
      "--st-running", "--st-waiting", "--st-idle", "--st-error", "--st-ended", "--st-paused",
      "--sc-red", "--sc-blue", "--sc-green", "--sc-yellow", "--sc-purple", "--sc-orange", "--sc-pink", "--sc-cyan",
      "--group-bg", "--knob", "--knob-on", "--shadow", "--row-hover",
      "--fs-1", "--fs-5", "--fw-3", "--sp-1", "--sp-6", "--r-1", "--r-3", "--dur-1", "--dur-3",
    ]) {
      expect(names, name).toContain(name);
    }
  });

  it("leaves out the cockpit's charts, model chips and heatmap", () => {
    for (const name of ["--mc-rose", "--series-1", "--grid", "--axis", "--heat-hi", "--pop-bg", "--scrim", "--z-menu"]) {
      expect(tokens).not.toContain(`${name}:`);
    }
  });

  it("has Andon's light values in :root and its dark values in the dark block", () => {
    // Andon is the default skin (docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md): floor-grey
    // ground, light panes, graphite ink and accent, lamp amber only as a lamp.
    expect(value(tokens, LIGHT, "--plane")).toBe("#e9eae6");
    expect(value(tokens, DARK, "--plane")).toBe("#1b1e21");
    expect(value(tokens, LIGHT, "--surface-1")).toBe("#fbfbf9");
    expect(value(tokens, LIGHT, "--accent")).toBe("#2b2f33");
    expect(value(tokens, DARK, "--accent")).toBe("#e6e7e3");
    expect(value(tokens, LIGHT, "--ink")).toBe("#2b2f33");
    expect(value(tokens, DARK, "--ink")).toBe("#e6e7e3");
    expect(value(tokens, LIGHT, "--st-waiting")).toBe("#8a6500");
    expect(value(tokens, DARK, "--st-waiting")).toBe("#f2b705");
    expect(value(tokens, LIGHT, "--lamp-waiting")).toBe("#f2b705");
    expect(value(tokens, LIGHT, "--shell")).toBe("#2b2f33");
    expect(value(tokens, LIGHT, "--sc-cyan")).toBe("#0f7f8c");
    expect(value(tokens, DARK, "--sc-cyan")).toBe("#3fc7d4");
    expect(value(tokens, LIGHT, "--fs-2")).toBe("14px");
    expect(value(tokens, LIGHT, "--sp-3")).toBe("12px");
    expect(value(tokens, LIGHT, "--r-3")).toBe("4px");
    // The Instrument's own values are gone.
    for (const hex of ["#eef1f5", "#2364c8", "#141922", "#0b0e14", "#3987e5"]) expect(tokens, hex).not.toContain(hex);
  });
});

describe("tokens.css, layer 2: hive's role names", () => {
  it("points the role tokens at the primitives, as the spec's table maps them", () => {
    const mapped: [string, string][] = [
      ["--color-page", "var(--plane)"],
      ["--color-surface", "var(--surface-1)"],
      ["--color-surface-muted", "var(--surface-2)"],
      ["--color-surface-hands-off", "var(--group-bg)"],
      ["--color-border", "var(--border)"],
      ["--color-border-strong", "var(--border-strong)"],
      ["--color-text", "var(--ink)"],
      ["--color-text-secondary", "var(--ink-2)"],
      ["--color-text-muted", "var(--ink-muted)"],
      ["--color-text-subtle", "var(--ink-muted)"],
      ["--color-primary-bg", "var(--accent)"],
      ["--color-primary-text", "var(--on-accent)"],
      ["--color-focus", "var(--focus)"],
      ["--color-control-accent", "var(--accent)"],
      ["--color-selected-bg", "var(--surface-3)"],
      ["--color-selected-text", "var(--ink)"],
      ["--color-picked-bg", "var(--accent-soft)"],
      ["--color-picked-border", "var(--accent)"],
      ["--color-working", "var(--st-running)"],
      ["--color-needs-you", "var(--st-waiting)"],
      ["--color-stopped", "var(--st-error)"],
      ["--color-done", "var(--st-ended)"],
      ["--color-project-blue", "#5b8def"],
      ["--color-project-teal", "#22a99a"],
      ["--color-project-amber", "#c6891c"],
      ["--color-switch-on", "var(--accent)"],
      ["--color-switch-off", "var(--surface-3)"],
      ["--color-switch-thumb", "var(--color-text-muted)"],
      ["--color-logo", "var(--accent)"],
      ["--color-popover-bg", "var(--surface-1)"],
      ["--shadow-popover", "var(--shadow)"],
      ["--color-bubble-own-bg", "var(--accent-soft)"],
      ["--text-xs", "var(--fs-1)"],
      ["--text-base", "var(--fs-2)"],
      // Six steps a title can take (docs/changelog/2027-01-01-three-desktop-layouts.md): lg and xl stand a pixel to each
      // side of --fs-3, and a page's title has a step of its own.
      ["--text-lg", "calc(var(--fs-3) - 1px)"],
      ["--text-xl", "calc(var(--fs-3) + 1px)"],
      ["--text-2xl", "var(--fs-4)"],
      ["--text-3xl", "var(--fs-5)"],
      ["--tokens-figure-size", "var(--fs-5)"],
      ["--space-2", "var(--sp-2)"],
      ["--space-5", "var(--sp-3)"],
      ["--space-8", "var(--sp-5)"],
      ["--radius-sm", "var(--r-1)"],
      ["--radius-md", "var(--r-2)"],
      ["--radius-lg", "var(--r-3)"],
    ];
    for (const [name, expected] of mapped) expect(value(tokens, LIGHT, name), name).toBe(expected);
    // docs/specs/2026-12-24-new-app-icon-splash-and-logo-for-hive.md: the mark is one colour, so its accent token is gone.
    expect(stripComments(tokens)).not.toContain("--color-logo-accent");
  });

  it("mixes each state's tint, ink and border from its one colour", () => {
    for (const state of ["working", "needs-you", "stopped", "done"]) {
      expect(value(tokens, LIGHT, `--color-${state}-bg`)).toBe(`color-mix(in srgb, var(--color-${state}) 14%, transparent)`);
      expect(value(tokens, LIGHT, `--color-${state}-text`)).toBe(`color-mix(in srgb, var(--color-${state}) 70%, var(--ink))`);
    }
    for (const state of ["needs-you", "stopped"]) {
      expect(value(tokens, LIGHT, `--color-${state}-border`)).toBe(`color-mix(in srgb, var(--color-${state}) 55%, transparent)`);
    }
    expect(value(tokens, LIGHT, "--color-accent-text")).toBe("color-mix(in srgb, var(--accent) 70%, var(--ink))");
    expect(value(tokens, LIGHT, "--color-link")).toBe("var(--link)");
    expect(value(tokens, DARK, "--color-done-text")).toBe("color-mix(in srgb, var(--color-done) 60%, var(--ink))");
  });

  it("takes Andon's bundled fonts, and reads chats in the reading face in both themes", () => {
    expect(value(tokens, LIGHT, "--font-ui")).toBe("var(--face-ui)");
    expect(value(tokens, LIGHT, "--font-mono")).toBe("var(--face-mono)");
    expect(value(tokens, LIGHT, "--face-ui")).toMatch(/^"IBM Plex Sans", /);
    expect(value(tokens, LIGHT, "--face-label")).toMatch(/^"IBM Plex Sans", /);
    expect(value(tokens, LIGHT, "--face-head")).toMatch(/^"Barlow Semi Condensed", /);
    expect(value(tokens, LIGHT, "--face-mono")).toMatch(/^"IBM Plex Mono", /);
    expect(value(tokens, LIGHT, "--font-chat")).toBe("var(--font-ui)");
    expect(value(tokens, DARK, "--font-chat")).toBeUndefined();
  });

  it("sets the scales the spec settles", () => {
    expect(value(tokens, LIGHT, "--weight-bold")).toBe("var(--fw-3)");
    expect(value(tokens, LIGHT, "--leading-body")).toBe("1.45");
    expect(value(tokens, LIGHT, "--leading-tight")).toBe("1.25");
    expect(value(tokens, LIGHT, "--tracking-label")).toBe("0");
    expect(value(tokens, LIGHT, "--radius-pill")).toBe("999px");
    expect(value(tokens, LIGHT, "--target-min")).toBe("32px");
    expect(value(tokens, LIGHT, "--project-mark-size")).toBe("24px");
    expect(value(tokens, LIGHT, "--project-mark-size-md")).toBe("20px");
    expect(value(tokens, LIGHT, "--project-mark-size-sm")).toBe("16px");
    expect(value(tokens, LIGHT, "--project-rule-width")).toBe("2px");
    // The mark's icon stands alone, on no block: nothing is drawn on a project colour any more.
    expect(value(tokens, LIGHT, "--color-project-on")).toBeUndefined();
    expect(value(tokens, LIGHT, "--shadow-tile")).toBe("none");
    expect(value(tokens, LIGHT, "--shadow-tile-hover")).toBe("none");
  });

  it("no longer defines the recommended outline's colour, which only that outline read", () => {
    // docs/specs/2026-12-01-bring-in-martin-s-18-new-commits-in-the.md: Martin's 720153a puts "(Recommended)" in the
    // button's words and removes the name, so the restyle's accent outline goes with it. The name is built from its
    // parts, so a search of the source for it finds nothing.
    const retired = ["--color", "recommended"].join("-");
    expect(value(tokens, LIGHT, retired)).toBeUndefined();
    expect(value(tokens, DARK, retired)).toBeUndefined();
    expect(tokens).not.toContain(retired);
  });

  it("holds none of the colour values Martin's commits added", () => {
    // His comb and activity band greys; his names stay, with Instrument values.
    for (const hex of ["#efeee9", "#d4d3cc", "#e6e5df", "#1d1d1d", "#353535", "#262626", "#c4c3bb", "#f2f2f2"]) {
      expect(tokens.toLowerCase(), hex).not.toContain(hex);
    }
  });

  it("keeps the retired tokens defined for upstream CSS", () => {
    for (const name of [
      "--project-stripe-width",
      "--project-dot-size",
      "--shadow-tile",
      "--shadow-tile-hover",
      "--tracking-label",
      "--color-on-primary-code-bg",
      "--color-on-primary-border",
      "--color-on-primary-muted",
      "--color-on-primary-link",
    ]) {
      expect(value(tokens, LIGHT, name), name).toBeDefined();
    }
  });
});

describe("tokens.css, the dark theme", () => {
  it("redefines only primitives, plus the role tokens that differ by theme", () => {
    const allowed = new Set([
      ...primitives(tokens),
      "--font-chat",
      "--color-scheme",
      "--color-popover-bg",
      "--color-popover-hover",
      "--color-done-text",
      "--project-mark-shape-lightness",
      "--project-mark-tint-offset",
    ]);
    expect(darkNames().filter((name) => !allowed.has(name))).toEqual([]);
  });

  it("keeps the project colours the same in both themes: only how light their mark may be differs", () => {
    expect(value(tokens, LIGHT, "--color-project-slate")).toBe("#8796ab");
    expect(darkNames().filter((name) => name.startsWith("--color-project-"))).toEqual([]);
    expect(value(tokens, LIGHT, "--project-mark-shape-lightness")).toBe("0.49");
    expect(value(tokens, DARK, "--project-mark-shape-lightness")).toBe("0.66");
    expect(value(tokens, LIGHT, "--project-mark-tint-offset")).toBe("0.22");
    expect(value(tokens, DARK, "--project-mark-tint-offset")).toBe("-0.23");
  });

  it("raises the popovers a step in dark", () => {
    expect(value(tokens, DARK, "--color-popover-bg")).toBe("var(--surface-2)");
    expect(value(tokens, DARK, "--color-popover-hover")).toBe("var(--surface-3)");
    expect(value(tokens, LIGHT, "--color-popover-hover")).toBe("var(--surface-2)");
  });
});

describe("the fonts", () => {
  it("load from the system: main.tsx imports no Fontsource package", () => {
    expect(main).not.toMatch(/@fontsource/);
  });
});
