// @vitest-environment node
// The rail's width and where it shows (docs/changelog/2027-01-01-three-desktop-layouts.md). jsdom has no layout, so this
// pins the CSS: the rail's own width token, which must never take the 3px status rail's name, the one window width the
// stylesheets and components/deskLayout.ts share, and the page moved aside only where a rail is drawn.
import { describe, expect, it } from "vitest";
import { RAIL_QUERY } from "../components/deskLayout";

const stylesheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const tokens = stylesheets["./tokens.css"]!;
const global = stylesheets["./global.css"]!;

describe("the desktop's rail in the stylesheets", () => {
  it("has a width of its own, and leaves the status rail's 3px alone", () => {
    expect(tokens).toMatch(/--desk-rail-width:\s*17rem;/);
    // One declaration each: a second --rail-width would win over the first, and widen every status rail.
    expect(tokens.match(/(^|\n)\s*--rail-width\s*:/g)).toHaveLength(1);
    expect(tokens).toMatch(/--rail-width:\s*3px;/);
    expect(stylesheets["../components/Header.module.css"]).toContain("width: var(--desk-rail-width)");
  });

  it("moves the page aside only in the rail's layouts, at the rail's window width, and only where a rail is drawn", () => {
    const width = /min-width: ([\d.]+rem)/.exec(RAIL_QUERY)![1]!;
    const at = global.indexOf(`@media (min-width: ${width})`);
    expect(at).toBeGreaterThan(-1);
    const rule = global.slice(at);
    expect(rule).toContain(':root:is([data-desk="rail"], [data-desk="workbench"]) body:has(header[data-rail])');
    expect(rule).toContain("padding-left: var(--desk-rail-width)");
  });

  // docs/changelog/2027-01-02-quiet-projects-and-pages-beside-the-rail.md
  it("starts every page at the rail, one gutter in, instead of centring it in a wide window", () => {
    const at = global.indexOf(':is(main, [data-page-frame]) {');
    expect(at).toBeGreaterThan(global.indexOf("@media (min-width: 77.0625rem)"));
    expect(global.slice(at, global.indexOf("}", at))).toContain("margin-left: 0");
    // Home's one card at a time and what stands over it are frames inside a bare <main>.
    const code = import.meta.glob<string>(["../pages/ForYou.tsx", "../components/OneAtATime.tsx"], { query: "?raw", import: "default", eager: true });
    for (const [file, source] of Object.entries(code)) expect(source, file).toContain("data-page-frame");
  });

  it("starts Workbench's two panes and Rail's lone list at the same window width", () => {
    const width = /min-width: ([\d.]+rem)/.exec(RAIL_QUERY)![1]!;
    for (const file of ["../components/OneAtATime.module.css", "../pages/ForYou.module.css"]) {
      expect(stylesheets[file], file).toContain(`@media (min-width: ${width})`);
    }
  });
});
