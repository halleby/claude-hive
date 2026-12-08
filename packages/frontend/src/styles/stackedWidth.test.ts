// @vitest-environment node
// The card page's stacked layout (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Stacked, below 60rem).
// jsdom has no layout, so this pins the stylesheet as text: Card.module.css stacks under the one written-out 60rem
// query that STACKED_QUERY names, so the page's CSS and useStackedWidth() switch at the same width. Files are read
// through Vite's glob, as styles/phoneWidth.test.ts reads them.
import { describe, expect, it } from "vitest";
import { STACKED_QUERY } from "../components/phone";

const card = import.meta.glob<string>("../pages/Card.module.css", { query: "?raw", import: "default", eager: true })[
  "../pages/Card.module.css"
]!;

describe("the card page's stacked breakpoint", () => {
  it("is written out as (max-width: 60rem) in STACKED_QUERY", () => {
    expect(STACKED_QUERY).toBe("(max-width: 60rem)");
  });

  it("is the media query Card.module.css stacks under, written exactly", () => {
    expect(card).toContain(`@media ${STACKED_QUERY} {`);
    const queries = [...card.matchAll(/@media[^{]*60rem[^{]*/g)].map((m) => m[0].trim());
    expect(queries.length).toBeGreaterThan(0);
    for (const q of queries) expect(q).toBe(`@media ${STACKED_QUERY}`);
  });
});
