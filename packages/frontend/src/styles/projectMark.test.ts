// @vitest-environment node
// The project dot is gone, and the project mark took its place everywhere
// (docs/specs/2026-12-05-clearer-project-headings-without-the-dot.md). This keeps the dot from coming back, from a
// merge or a session that remembers it: no source imports the dot's component, nothing tags a dot card mark, and no
// stylesheet but tokens.css, which keeps it defined for upstream CSS, reads its size. Files are read through Vite's
// glob, as rules.test.ts reads them, since this package's TypeScript has no Node types. The names are built from their
// parts, so this file doesn't find itself.
import { describe, expect, it } from "vitest";

const sources = Object.entries(
  import.meta.glob<string>(["../**/*.ts", "../**/*.tsx", "!./projectMark.test.ts"], {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);
const stylesheets = Object.entries(
  import.meta.glob<string>(["../**/*.css", "!./tokens.css"], { query: "?raw", import: "default", eager: true }),
);

const DOT_COMPONENT = ["Project", "Dot"].join("");
const DOT_MARK = ["data-card-mark=", '"dot"'].join("");
const DOT_SIZE = ["--project", "dot", "size"].join("-");

describe("the project dot", () => {
  it("reads the sources it guards", () => {
    expect(sources.length).toBeGreaterThan(100);
    expect(stylesheets.length).toBeGreaterThan(20);
  });

  it("is imported by no source file", () => {
    const importing = sources.filter(([, text]) => new RegExp(`\\b${DOT_COMPONENT}\\b`).test(text)).map(([path]) => path);
    expect(importing).toEqual([]);
  });

  it("is tagged as a card mark nowhere", () => {
    const tagging = [...sources, ...stylesheets].filter(([, text]) => text.includes(DOT_MARK)).map(([path]) => path);
    expect(tagging).toEqual([]);
  });

  it("has its size read by no stylesheet but tokens.css", () => {
    const reading = stylesheets.filter(([, text]) => text.includes(DOT_SIZE)).map(([path]) => path);
    expect(reading).toEqual([]);
  });
});
