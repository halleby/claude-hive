// This computer's own line icons (README.md, "Pikaicons on your own computer"): pika/ is git-ignored and drawn in
// place of svg/ where it has a file. These guards hold with the folder and without it: pika.json names only files of
// svg/, the folder stays out of the repo, and scripts/pika-icons.mjs lets nothing into it that ui/Icon couldn't inline
// safely. Every drawing below is made up here: none is Pikaicons'.
import { describe, expect, it } from "vitest";
import gitignore from "../../../../.gitignore?raw";
import { clean } from "../../../../scripts/pika-icons.mjs";
import pika from "./pika.json";
import icons from "./icons.json";
import { iconMarkup, innerMarkup, pickMarkup } from "./icons";

const files = import.meta.glob<string>("./svg/*.svg", { query: "?raw", import: "default", eager: true });
const fileNames = Object.keys(files).map((path) => path.replace(/^\.\/svg\//, "").replace(/\.svg$/, ""));

const STROKE = 'stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"';
const drawing = (inside: string, root = 'viewBox="0 0 24 24"') =>
  `<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" ${root}>\n  ${inside}\n</svg>\n`;

describe("pika.json", () => {
  it("names only files of svg/, each with one well-formed Pikaicons name", () => {
    expect(typeof pika.about).toBe("string");
    for (const [file, name] of Object.entries(pika.icons)) {
      expect(fileNames, `pika.json names ${file}`).toContain(file);
      expect(name, file).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it("gives a drawing of its own only to an id of icons.json", () => {
    const groups = icons as unknown as Record<string, Record<string, string>>;
    for (const [id, name] of Object.entries(pika.ids)) {
      const dot = id.indexOf(".");
      expect(groups[id.slice(0, dot)]?.[id.slice(dot + 1)], `pika.json names ${id}`).toBeTruthy();
      expect(name, id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });
});

describe("pika/", () => {
  it("is git-ignored, so a paid drawing can't be committed by accident", () => {
    expect(gitignore.split(/\r?\n/)).toContain("packages/frontend/src/icons/pika/");
  });

  it("is never read by the tests: an icon is svg/'s, with the folder and without it", () => {
    expect(iconMarkup("lanes.build")).toBe(innerMarkup(files["./svg/hammer.svg"]!));
    expect(iconMarkup("navigation.menu")).toBe(innerMarkup(files["./svg/menu.svg"]!));
  });
});

describe("pickMarkup", () => {
  const own = new Map([["hammer", "<path d='own'/>"], ["list-ordered", "<path d='own list'/>"], ["navigation.next", "<path d='own next'/>"]]);
  const repo = new Map([["hammer", "<path d='repo'/>"], ["menu", "<path d='menu'/>"], ["list-ordered", "<path d='repo list'/>"]]);

  it("draws this computer's own file where it has one, and the repo's where it doesn't", () => {
    expect(pickMarkup("lanes.build", "hammer", own, repo)).toBe("<path d='own'/>");
    expect(pickMarkup("navigation.menu", "menu", own, repo)).toBe("<path d='menu'/>");
    expect(pickMarkup("lanes.build", "hammer", new Map(), repo)).toBe("<path d='repo'/>");
  });

  it("draws an id's own drawing before its file's, and leaves the ids that share the file alone", () => {
    expect(pickMarkup("navigation.next", "list-ordered", own, repo)).toBe("<path d='own next'/>");
    expect(pickMarkup("lanes.plan", "list-ordered", own, repo)).toBe("<path d='own list'/>");
    expect(pickMarkup("navigation.next", "list-ordered", new Map(), repo)).toBe("<path d='repo list'/>");
  });

  it("has nothing for a file neither set holds", () => {
    expect(pickMarkup("lanes.unicorn", "unicorn", own, repo)).toBeUndefined();
  });
});

describe("scripts/pika-icons.mjs clean()", () => {
  it("writes a 24 × 24 svg of the drawing's shapes, each with a fill of its own", () => {
    const out = clean(drawing(`<path ${STROKE} d="M4 12h16" />\n  <path fill="currentColor" d="M11 3h2v2h-2z"/>`));
    expect(out).toBe(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path ${STROKE} d="M4 12h16" fill="none"/>` +
        `<path fill="currentColor" d="M11 3h2v2h-2z"/></svg>\n`,
    );
    // What ui/Icon inlines is the inside, so no shape may lean on the outer svg's fill="none"
    expect(innerMarkup(out)).toContain('d="M4 12h16" fill="none"');
  });

  it("keeps a clip path and its id", () => {
    const out = clean(drawing(`<g clip-path="url(#a)"><path ${STROKE} d="M4 12h16"/></g><defs><clipPath id="a"><path fill="currentColor" d="M0 0h24v24H0z"/></clipPath></defs>`));
    expect(out).toContain('<g clip-path="url(#a)">');
    expect(out).toContain('<clipPath id="a">');
  });

  it("leaves a shape the fill of the group around it, and gives it the outer svg's where no group has one", () => {
    const grouped = clean(drawing(`<g fill="currentColor"><g><path d="M11 3h2v2h-2z"/></g></g><path ${STROKE} d="M4 12h16"/>`));
    expect(grouped).toContain('<g fill="currentColor"><g><path d="M11 3h2v2h-2z"/></g></g>');
    expect(grouped).toContain('d="M4 12h16" fill="none"/>');
    const solid = clean(`<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24"><path d="M11 3h2v2h-2z"/></svg>`);
    expect(solid).toContain('<path d="M11 3h2v2h-2z" fill="currentColor"/>');
  });

  it("refuses paint on the outer svg that the page would drop or can't draw", () => {
    const outer = (attributes: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${attributes}><path d="M4 12h16"/></svg>`;
    expect(() => clean(outer('fill="none" stroke="currentColor" stroke-width="2"'))).toThrow(/<svg> has a stroke/);
    expect(() => clean(outer('fill="#000"'))).toThrow(/<svg> has fill="#000"/);
    expect(() => clean(outer(""))).toThrow(/<path> has no fill, and neither has the <svg>/);
  });

  it.each([
    ["a script", `<script>alert(1)</script>`, /<script>/],
    ["a style sheet", `<style>path{fill:red}</style>`, /<style>/],
    ["an image", `<image href="https://example.com/a.png"/>`, /<image>/],
    ["a use", `<use href="#a"/>`, /<use>/],
    ["foreign content", `<foreignObject><p>hi</p></foreignObject>`, /<foreignObject>/],
    ["an event handler", `<path onload="alert(1)" d="M0 0"/>`, /onload/],
    ["a style attribute", `<path style="fill:red" d="M0 0"/>`, /style/],
    ["a link", `<path href="https://example.com" d="M0 0"/>`, /href/],
    ["a colour of its own", `<path stroke="#ff0000" d="M0 0"/>`, /stroke="#ff0000"/],
    ["a url() paint", `<path fill="url(https://example.com/a.svg#p)" d="M0 0"/>`, /fill=/],
    ["a clip path from elsewhere", `<g clip-path="url(https://example.com/a.svg#c)"><path d="M0 0"/></g>`, /clip-path=/],
    ["text", `<path d="M0 0"/>hello`, /text/],
    ["a comment", `<!-- hi --><path d="M0 0"/>`, /comment/],
    ["an unquoted attribute", `<path d=M0 />`, /text, or a tag/],
  ])("refuses %s", (_what, inside, reason) => {
    expect(() => clean(drawing(inside))).toThrow(reason);
  });

  it("refuses a drawing that isn't 24 × 24, two svgs, and an empty one", () => {
    expect(() => clean(drawing(`<path d="M0 0"/>`, 'viewBox="0 0 16 16"'))).toThrow(/24 × 24/);
    expect(() => clean(`${drawing(`<path d="M0 0"/>`)}<p>more</p>`)).toThrow(/not one <svg>/);
    expect(() => clean(drawing(""))).toThrow(/empty/);
  });
});
