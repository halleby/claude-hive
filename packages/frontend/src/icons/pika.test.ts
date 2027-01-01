// This computer's own line icons (README.md, "Pikaicons on your own computer"): pika/ is git-ignored and drawn in
// place of svg/ where it has a file. These guards hold with the folder and without it: pika.json names only files of
// svg/, the folder stays out of the repo, and scripts/pika-icons.mjs lets nothing into it that ui/Icon couldn't inline
// safely. Every drawing below is made up here: none is Pikaicons'.
import { describe, expect, it } from "vitest";
import gitignore from "../../../../.gitignore?raw";
import { PROJECT_ICONS } from "@hive/shared";
import { clean, layerAlone, lineBody, projectBody, projectPick, styleFile, STYLES, twoTone } from "../../../../scripts/pika-icons.mjs";
import pika from "./pika.json";
import icons from "./icons.json";
import projectInk from "./projectInk.json";
import { iconMarkup, innerMarkup, pickMarkup, pickProjectIcon, projectChoices, projectIcon, projectIconChoices, type ProjectIconSet } from "./icons";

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

describe("pika.json's project icons", () => {
  const ids = PROJECT_ICONS.map((icon) => icon.id) as string[];

  it("names only ids of PROJECT_ICONS, each with one Pikaicons name and a two-tone style", () => {
    for (const [id, pick] of Object.entries(pika.projects)) {
      expect(ids, `pika.json names ${id}`).toContain(id);
      const { name, style, file } = projectPick(pick);
      expect(name, id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(["duo-solid", "duo-stroke"], id).toContain(style);
      expect(file, id).toBe(`${name}-${style}`);
    }
  });

  it("gives no two project icons the same drawing", () => {
    const picks = Object.values(pika.projects);
    expect(new Set(picks).size).toBe(picks.length);
  });

  it("keeps only ids of PROJECT_ICONS as the repo draws them, and none that also has a drawing", () => {
    for (const id of pika.keptProjects) {
      expect(ids, `pika.json keeps ${id}`).toContain(id);
      expect(Object.keys(pika.projects), id).not.toContain(id);
    }
  });

  it("has a folder, which an id no file has shows on a computer that has the drawings", () => {
    expect(Object.keys(pika.projects)).toContain("folder");
  });

  it("refuses a pick that is no name, or names a style with one tone", () => {
    expect(projectPick("rocket-ship")).toEqual({ name: "rocket-ship", style: "duo-solid", file: "rocket-ship-duo-solid", show: "rocket-ship:duo-solid" });
    expect(projectPick("atom:duo-stroke").file).toBe("atom-duo-stroke");
    expect(() => projectPick("atom:stroke")).toThrow(/no two tones/);
    expect(() => projectPick("atom:duo-solid:more")).toThrow(/not a name/);
    expect(() => projectPick("atom; rm -rf")).toThrow(/not a name/);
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

describe("the project icons with drawings of this computer's own", () => {
  const repo: ProjectIconSet = {
    markup: new Map([["folder", "<path d='repo folder'/>"], ["bee", "<path d='repo bee'/>"], ["cat", "<path d='repo cat'/>"]]),
    ink: { folder: 1, bee: 2, cat: 3 },
  };
  const own: ProjectIconSet = {
    markup: new Map([["folder", "<path d='own folder'/>"], ["cat", "<path d='own cat'/>"]]),
    ink: { folder: 0.5, cat: 0.25 },
  };
  const none: ProjectIconSet = { markup: new Map(), ink: {} };

  it("draws the repo's file, and its folder for an id no file has, on a computer without them", () => {
    expect(pickProjectIcon("bee", none, repo)).toEqual({ markup: "<path d='repo bee'/>", left: 2 });
    expect(pickProjectIcon("unicorn", none, repo)).toEqual({ markup: "<path d='repo folder'/>", left: 1 });
  });

  it("draws its own drawing with its own ink edge, never the other set's", () => {
    expect(pickProjectIcon("cat", own, repo)).toEqual({ markup: "<path d='own cat'/>", left: 0.25 });
  });

  it("keeps the repo's file for an id it has no drawing for, with the repo's edge, so two such projects differ", () => {
    expect(pickProjectIcon("bee", own, repo)).toEqual({ markup: "<path d='repo bee'/>", left: 2 });
  });

  it("shows its own folder for an id no file has, and the repo's when it has no folder either", () => {
    expect(pickProjectIcon("unicorn", own, repo)).toEqual({ markup: "<path d='own folder'/>", left: 0.5 });
    const noFolder: ProjectIconSet = { markup: new Map([["cat", "<path d='own cat'/>"]]), ink: {} };
    expect(pickProjectIcon("unicorn", noFolder, repo)).toEqual({ markup: "<path d='repo folder'/>", left: 1 });
    expect(pickProjectIcon("cat", noFolder, repo)).toEqual({ markup: "<path d='own cat'/>", left: 0 });
  });

  it("offers every icon without drawings of its own, and only the ones it draws with them, in PROJECT_ICONS' order", () => {
    expect(projectChoices(none)).toEqual(PROJECT_ICONS);
    const set: ProjectIconSet = { markup: new Map([["folder", ""], ["cat", ""], ["anchor", ""]]), ink: {} };
    expect(projectChoices(set).map((choice) => choice.id)).toEqual(["anchor", "cat", "folder"]);
  });

  it("is never read by the tests: a project icon is projects/'s, and the picker offers them all", () => {
    expect(projectIconChoices).toEqual(PROJECT_ICONS);
    expect(projectIcon("anchor").left).toBe(projectInk.anchor);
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

describe("scripts/pika-icons.mjs twoTone()", () => {
  const DETAIL = "var(--icon-detail, currentColor)";
  // A pale square under a line, as Pikaicons' duo solid style writes it: the pale layer is marked by its opacity
  const square = `<path fill="currentColor" d="M2 2h20v20H2z" opacity=".28"/>`;
  const line = `<path ${STROKE} d="M5 12h14"/>`;

  it("draws the pale layer as the shape and the rest as its details, or the other way round, and drops the opacity", () => {
    expect(twoTone(drawing(`${square}\n  ${line}`), true)).toBe(
      `<path fill="currentColor" d="M2 2h20v20H2z"/><path stroke="${DETAIL}" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 12h14" fill="none"/>`,
    );
    const other = twoTone(drawing(`${square}\n  ${line}`), false);
    expect(other).toContain(`<path fill="${DETAIL}" d="M2 2h20v20H2z"/>`);
    expect(other).toContain(`<path stroke="currentColor"`);
    expect(other).not.toContain("opacity");
  });

  it("draws the pale layer first, wherever the file has it: there it is see-through, and here it would hide the rest", () => {
    const out = twoTone(drawing(`${line}\n  ${square}`), true);
    expect(out.indexOf("M2 2h20v20H2z")).toBeLessThan(out.indexOf("M5 12h14"));
  });

  it("takes a group's opacity for the shapes inside it, and leaves no empty group behind", () => {
    const out = twoTone(drawing(`<g fill="currentColor" opacity=".28"><path d="M2 2h9v9H2z"/><path d="M13 13h9v9h-9z"/></g>${line}`), false);
    expect(out).toBe(
      `<g fill="${DETAIL}"><path d="M2 2h9v9H2z"/><path d="M13 13h9v9h-9z"/></g>` +
        `<path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 12h14" fill="none"/>`,
    );
  });

  it("writes a pale shape's own tone on it where a group that is not pale sets the paint", () => {
    // The group's currentColor is the other layer's tone: left to it, both layers would be drawn in one tone
    const out = twoTone(drawing(`<g fill="currentColor"><path d="M2 2h20v20H2z" opacity=".28"/><path d="M5 11h14v2H5z"/></g>`), false);
    expect(out).toBe(
      `<g fill="currentColor"><path d="M2 2h20v20H2z" fill="${DETAIL}"/></g><g fill="currentColor"><path d="M5 11h14v2H5z"/></g>`,
    );
  });

  it("gives one layer alone, in black, to measure its ink", () => {
    expect(layerAlone(drawing(`${square}\n  ${line}`), true)).toBe(`<path fill="#000" d="M2 2h20v20H2z"/>`);
    expect(layerAlone(drawing(`${square}\n  ${line}`), false)).toBe(
      `<path stroke="#000" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 12h14" fill="none"/>`,
    );
  });

  it("refuses a drawing with one layer, and one that holds a clip path", () => {
    expect(() => twoTone(drawing(line), true)).toThrow(/not two layers/);
    expect(() => twoTone(drawing(square), true)).toThrow(/not two layers/);
    expect(() => twoTone(drawing(`<g clip-path="url(#a)">${square}${line}</g><defs><clipPath id="a"><path fill="currentColor" d="M0 0h24v24H0z"/></clipPath></defs>`), true)).toThrow(/clip path/);
  });

  it("refuses what clean() refuses", () => {
    expect(() => twoTone(drawing(`${square}<script>alert(1)</script>`), true)).toThrow(/<script>/);
    expect(() => twoTone(drawing(`${square}<path stroke="#ff0000" d="M0 0"/>`), true)).toThrow(/stroke="#ff0000"/);
    expect(() => twoTone(drawing(`${square}<path onload="alert(1)" d="M0 0"/>`), true)).toThrow(/onload/);
  });
});

describe("scripts/pika-icons.mjs in Pikaicons' five styles", () => {
  const DETAIL = "var(--icon-detail, currentColor)";
  const fill = `<path fill="currentColor" d="M2 2h20v20H2z" opacity=".28"/>`;
  const outline = `<path ${STROKE} d="M2 2h20v20H2z"/>`;

  it("names a drawing's file by its style: the stroke style has the bare name", () => {
    expect(STYLES).toEqual(["stroke", "solid", "duo-stroke", "duo-solid", "contrast"]);
    expect(styleFile("hammer", "stroke")).toBe("hammer");
    expect(styleFile("hammer", "duo-solid")).toBe("hammer-duo-solid");
  });

  it("keeps a line icon's second tone as Pikaicons' own opacity, since ui/Icon draws it in the text's colour", () => {
    expect(lineBody(drawing(`${fill}\n  ${outline}`))).toBe(
      `<path fill="currentColor" d="M2 2h20v20H2z" opacity=".28"/><path ${STROKE} d="M2 2h20v20H2z" fill="none"/>`,
    );
  });

  it("draws a project icon in one tone in stroke and solid", () => {
    const out = projectBody(drawing(outline), "stroke", false);
    expect(out).toBe(`<path ${STROKE} d="M2 2h20v20H2z" fill="none"/>`);
    expect(projectBody(drawing(`<path fill="currentColor" d="M2 2h20v20H2z"/>`), "solid", true)).not.toContain(DETAIL);
  });

  it("keeps the outline as the shape in contrast, whichever layer has more ink", () => {
    const out = projectBody(drawing(`${fill}\n  ${outline}`), "contrast", true);
    expect(out).toContain(`<path fill="${DETAIL}" d="M2 2h20v20H2z"/>`);
    expect(out).toContain(`<path stroke="currentColor"`);
  });

  it("makes the layer with more ink the shape in the duo styles", () => {
    expect(projectBody(drawing(`${fill}\n  ${outline}`), "duo-solid", true)).toContain(`<path fill="currentColor" d="M2 2h20v20H2z"/>`);
    expect(projectBody(drawing(`${fill}\n  ${outline}`), "duo-stroke", false)).toContain(`<path fill="${DETAIL}" d="M2 2h20v20H2z"/>`);
  });
});
