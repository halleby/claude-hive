// @vitest-environment node
// The phone's forms end on the keyboard (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, The phone):
// the viewport meta lets the page resize when the keyboard opens, and the two phone panels size to the dynamic
// viewport. jsdom has no layout, so this pins the files as text.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

describe("phone keyboard", () => {
  it("lets the viewport resize its content when the keyboard opens, and keeps its other values", () => {
    const meta = html.match(/<meta name="viewport" content="([^"]*)"/)?.[1] ?? "";
    expect(meta).toContain("interactive-widget=resizes-content");
    expect(meta).toContain("width=device-width");
    expect(meta).toContain("initial-scale=1.0");
  });

  it("sizes New idea's and ☰'s phone panels with 100dvh, and leaves no 100vh in them", () => {
    for (const path of ["../components/NewIdea.module.css", "../components/HeaderMenu.module.css"]) {
      const source = stylesheets[path]!;
      expect(source, path).toMatch(/max-height:\s*calc\(100dvh/);
      expect(source, path).not.toContain("100vh");
    }
  });

  it("scrolls the fields above the buttons on a phone, and gives the box no layout of its own above 40rem", () => {
    for (const path of ["NewIdea", "PhaseListForm"]) {
      const source = stylesheets[`../components/${path}.module.css`]!;
      expect(source, path).toMatch(/\.fields\s*\{\s*display:\s*contents/);
      const phone = source.slice(source.indexOf("@media (max-width: 40rem)"));
      expect(phone, path).toMatch(/\.fields\s*\{[^}]*overflow-y:\s*auto/);
      expect(phone, path).toMatch(/\.fields\s*\{[^}]*min-height:\s*0/);
      expect(phone, path).toMatch(/\.actions\s*\{[^}]*flex-shrink:\s*0/);
    }
  });

  // The chat's column caps the form's height, so its fields can be taller than the form in a wide window too.
  it("scrolls the idea form's fields above the buttons at every width", () => {
    const source = stylesheets["../components/IdeaDraftForm.module.css"]!;
    expect(source).toMatch(/\.fields\s*\{[^}]*min-height:\s*0;\s*overflow-y:\s*auto/);
    expect(source).toMatch(/\.fields > \*\s*\{\s*flex-shrink:\s*0/);
    expect(source).toMatch(/\.actions\s*\{[^}]*flex-shrink:\s*0/);
  });

  // The global focus ring stands outside each field; a scrolling box with no padding clips it on every tap.
  it("pads the scrolling fields box by the focus ring, where the fields sit straight in it", () => {
    // The idea form's fields scroll at every width, so its rules stand outside the phone's block.
    for (const path of ["NewIdea", "IdeaDraftForm"]) {
      const source = stylesheets[`../components/${path}.module.css`]!;
      const phone = path === "NewIdea" ? source.slice(source.indexOf("@media (max-width: 40rem)")) : source;
      expect(phone, path).toMatch(/\.fields\s*\{[^}]*padding:\s*calc\(var\(--focus-width\) \+ var\(--focus-offset\)\)/);
      expect(phone, path).toMatch(/\.fields\s*\{[^}]*margin-inline:\s*calc\(-1 \* \(var\(--focus-width\) \+ var\(--focus-offset\)\)\)/);
    }
  });
});
