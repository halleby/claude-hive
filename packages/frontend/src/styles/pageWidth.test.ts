// @vitest-environment node
// How wide the pages grow (docs/specs/2026-11-30-wider-pages-on-desktop-screens.md, and since
// docs/changelog/2027-01-01-three-desktop-layouts.md one frame for every page). jsdom has no layout, so this pins the CSS
// the widths come from: one cap in tokens.css, read by the card page, Home, the Board and the one frame every other page
// stands in, each centred, so every page has one left edge; the reading width of what a reading page holds; and the card
// page's even split, which stacks below 60rem.
// Files are read through Vite's glob, as styles/rules.test.ts reads them, since this package's TypeScript has no Node
// types.
import { describe, expect, it } from "vitest";

const stylesheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const tokens = stylesheets["./tokens.css"]!;
const page = (name: string) => stylesheets[`../pages/${name}.module.css`]!;
const frame = stylesheets["../components/PageFrame.module.css"]!;
/** The pages' code, for the frame each one stands in. */
const code = import.meta.glob<string>("../pages/*.tsx", { query: "?raw", import: "default", eager: true });

/** What's capped at `--page-max-width`. */
const CAPPED = ["components/PageFrame", "pages/Card"];
/** Home and the Board, in a frame no wider than reads well (docs/changelog/2026-12-25-home-that-leads.md). */
const HOME_FRAME = ["ForYou", "Board"];
/** The pages in the shared frame, from gutter to gutter, and those in its reading column. */
const FULL = ["History", "ProjectChat", "RolePrompts", "Sessions", "Stats", "Tokens"];
const READING = ["Ideas", "Projects", "Settings", "Usage"];

/** The first rule for a selector: its body, from the selector to its closing brace. */
const rule = (source: string, selector: string) => {
  const start = source.indexOf(`${selector} {`);
  return start === -1 ? "" : source.slice(start, source.indexOf("}", start));
};

/** The text inside a media query, up to the end of the file. */
const media = (source: string, query: string) => {
  const start = source.indexOf(`@media ${query}`);
  return start === -1 ? "" : source.slice(start);
};

describe("page widths", () => {
  it("reads the stylesheets as text", () => {
    expect(tokens).toContain("--page-max-width");
    for (const name of ["Card", "Board", "ForYou"]) expect(page(name)).toContain(".main {");
    expect(frame).toContain(".main {");
  });

  it("caps the pages at 100rem", () => {
    expect(tokens).toMatch(/--page-max-width:\s*100rem;/);
  });

  it("caps the card page and the frame with the token, centred", () => {
    const main = rule(page("Card"), ".main");
    expect(main).toContain("max-width: var(--page-max-width)");
    expect(main).toContain("margin: 0 auto");
    expect(rule(frame, '.main[data-width="full"]')).toContain("max-width: var(--page-max-width)");
    expect(rule(frame, ".main")).toContain("margin: 0 auto");
  });

  it("gives every other page but the board the one frame, with the same gutters and gap, and no width of its own", () => {
    expect(rule(frame, ".main")).toContain("padding: var(--page-gutter)");
    expect(rule(frame, ".main")).toContain("gap: var(--panel-gap)");
    expect(rule(media(frame, "(max-width: 40rem)"), ".main")).toContain("var(--page-gutter-phone)");
    for (const name of [...FULL, ...READING]) {
      expect(page(name), name).not.toMatch(/(^|\n)\.main\b/);
      expect(code[`../pages/${name}.tsx`], name).toMatch(
        READING.includes(name) ? /<PageFrame width="reading">/ : /<PageFrame( fill)?>/,
      );
    }
  });

  it("stands the reading pages in the same frame, with what is in them at 60rem from the shared left edge", () => {
    expect(rule(frame, '.main[data-width="reading"]')).toContain("max-width: var(--page-max-width)");
    expect(rule(frame, '.main[data-width="reading"] > *')).toContain("max-width: var(--page-reading-width)");
    expect(tokens).toMatch(/--page-reading-width:\s*60rem;/);
  });

  it("keeps the cap in one place: only those read it, and only tokens.css sets it", () => {
    const readers = Object.entries(stylesheets)
      .filter(([, source]) => source.includes("var(--page-max-width)"))
      .map(([file]) => file)
      .sort();
    // tokens.css reads it once itself: Home's and the Board's width is the page's.
    expect(readers).toEqual([...CAPPED.map((name) => `../${name}.module.css`), "./tokens.css"].sort());
    const setters = Object.entries(stylesheets)
      .filter(([, source]) => /--page-max-width\s*:/.test(source))
      .map(([file]) => file);
    expect(setters).toEqual(["./tokens.css"]);
  });

  it("gives Home the list, then the column beside it", () => {
    expect(rule(page("ForYou"), ".main")).toContain("grid-template-columns: minmax(0, 1fr) var(--progress-col-width)");
  });

  it("caps Home and the board at the page's own width, centred, with the page's gutters", () => {
    expect(tokens).toMatch(/--home-max-width:\s*var\(--page-max-width\);/);
    for (const name of HOME_FRAME) {
      const main = rule(page(name), ".main");
      expect(main, name).toContain("max-width: var(--home-max-width)");
      expect(main, name).toContain("margin: 0 auto");
      expect(main, name).toContain("padding: var(--page-gutter)");
    }
  });

  // docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md: an even split by default, and one column below 60rem,
  // the DOM's order (the lead, the bar, the chat, the work) as it stands.
  it("splits the card page evenly, and stacks its columns below 60rem", () => {
    const card = page("Card");
    expect(rule(card, ".columns")).toContain("grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)");
    const stacked = rule(media(card, "(max-width: 60rem)"), ".columns");
    expect(stacked).toContain("display: flex;");
    expect(stacked).toContain("flex-direction: column;");
  });
});
