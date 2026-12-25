// @vitest-environment node
// How the page answers a finger (docs/DESIGN-PRINCIPLES.md, Phone width): a hover colour never outlives a tap, and a
// press shows at once. The hover half happens as the CSS is built, so this runs Vite's own CSS step.
import { preprocessCSS, resolveConfig } from "vite";
import { describe, expect, it } from "vitest";
import { hoverOnlyWithMouse } from "../../hoverOnlyWithMouse";

const global = import.meta.glob<string>("./global.css", { query: "?raw", import: "default", eager: true })["./global.css"]!;
const GATE = "@media (hover: hover) and (pointer: fine)";

async function built(css: string): Promise<string> {
  const config = await resolveConfig({ configFile: false, css: { postcss: { plugins: hoverOnlyWithMouse } } }, "build");
  const { code } = await preprocessCSS(css, "/a.css", config);
  return code.replace(/\s*([{}])\s*/g, " $1 ").replace(/\s+/g, " ").trim();
}

describe("hover on touch", () => {
  it("puts a hover's look behind a mouse", async () => {
    expect(await built(".a:hover { color: red; }")).toBe(`${GATE} { .a:hover { color: red; } }`);
  });

  it("keeps the other states of a shared rule for everyone, and the hover's place after them", async () => {
    expect(await built(".a:hover, .a:focus-visible { color: red; } .b { color: blue; }")).toBe(
      `.a:focus-visible { color: red; } ${GATE} { .a:hover { color: red; } } .b { color: blue; }`,
    );
  });

  it("gates a hover inside another media query", async () => {
    expect(await built("@media (max-width: 40rem) { .a:hover { color: red; } }")).toBe(
      `@media (max-width: 40rem) { ${GATE} { .a:hover { color: red; } } }`,
    );
  });

  it.each(["display: block", "visibility: visible", "opacity: 1"])("lets a tap open what a hover opens: %s", async (open) => {
    expect(await built(`.a:hover .box { ${open}; }`)).toBe(`.a:hover .box { ${open}; }`);
  });
});

describe("a press", () => {
  it("dims what you press, and never something greyed or being dragged", () => {
    expect(global).toMatch(/button:active:not\(:disabled, \[data-lifted\]\)[^}]*opacity: var\(--press-opacity\)/);
  });

  it("turns off the browser's grey flash", () => {
    expect(global).toMatch(/html \{\s*-webkit-tap-highlight-color: transparent;/);
  });
});
