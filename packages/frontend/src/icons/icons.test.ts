// The icon set's guards (docs/specs/2026-12-01-line-icons-folded-into-the-restyle.md): icons.json and svg/ name each
// other, every lane and lane action has an icon, and the files hold only plain drawing in currentColor, since Icon
// inlines them with dangerouslySetInnerHTML. No component imports an SVG of its own.
import { LANES, LANE_ACTION_LABEL, PROJECT_ICONS, type LaneActionId } from "@hive/shared";
import { describe, expect, it } from "vitest";
import icons from "./icons.json";
import { iconMarkup, innerMarkup, laneActionIcons, laneIcons, projectIconMarkup, type IconName, type LaneActionIcons, type LaneIcons } from "./icons";

const files = import.meta.glob<string>("./svg/*.svg", { query: "?raw", import: "default", eager: true });
const projectFiles = import.meta.glob<string>("./projects/*.svg", { query: "?raw", import: "default", eager: true });
const fileNames = Object.keys(files).map((path) => path.replace(/^\.\/svg\//, "").replace(/\.svg$/, ""));

const sources = import.meta.glob<string>(["../**/*.ts", "../**/*.tsx"], { query: "?raw", import: "default", eager: true });

const GROUPS = ["lanes", "laneActions", "cardControls", "navigation", "badges", "usage", "controls"] as const;
const names = GROUPS.flatMap((group) => Object.keys(icons[group]).map((key) => `${group}.${key}` as IconName));

/** The elements a line icon's file may hold, and a project icon's, which clips its details to its shape too. */
const ALLOWED = new Set(["path", "g", "defs", "mask", "rect"]);
const ALLOWED_PROJECT = new Set([...ALLOWED, "clipPath"]);

function parse(source: string): Document {
  return new DOMParser().parseFromString(source, "image/svg+xml");
}

describe("icons.json and svg/", () => {
  it("name each other: every value is a file in svg/, and every file is named by an id", () => {
    const values = GROUPS.flatMap((group) => Object.values(icons[group] as Record<string, string>));
    expect(fileNames).toHaveLength(57);
    for (const value of values) expect(fileNames, `icons.json names ${value}`).toContain(value);
    for (const file of fileNames) expect(values, `svg/${file}.svg is named`).toContain(file);
  });

  it("keeps its description, which is not a group", () => {
    expect(typeof icons.about).toBe("string");
    expect(Object.keys(icons).sort()).toEqual(["about", ...GROUPS].sort());
  });

  it("has an icon for every lane and every lane action", () => {
    for (const lane of LANES) expect(laneIcons[lane.id], lane.id).toBeTruthy();
    for (const action of Object.keys(LANE_ACTION_LABEL) as LaneActionId[]) {
      expect(laneActionIcons[action], action).toBeTruthy();
    }
  });

  it("refuses, in typecheck, a map that misses a lane or a lane action", () => {
    const { done: _done, ...lanesWithoutDone } = icons.lanes;
    const { stop: _stop, ...actionsWithoutStop } = icons.laneActions;
    // @ts-expect-error A map without Done's icon isn't every lane's: icons.ts would refuse icons.json like this
    const lanes: LaneIcons = lanesWithoutDone;
    // @ts-expect-error A map without Stop's icon isn't every lane action's
    const actions: LaneActionIcons = actionsWithoutStop;
    expect(Object.keys(lanes)).not.toContain("done");
    expect(Object.keys(actions)).not.toContain("stop");
  });
});

describe("each icon file", () => {
  it.each(Object.entries(files))("%s is one 24 × 24 svg holding only path, g, defs, mask and rect", (_path, source) => {
    const doc = parse(source);
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    const root = doc.documentElement;
    expect(root.localName).toBe("svg");
    expect(root.getAttribute("viewBox")).toBe("0 0 24 24");
    const inside = [...root.querySelectorAll("*")];
    expect(inside.length).toBeGreaterThan(0);
    for (const element of inside) expect(ALLOWED, `<${element.localName}>`).toContain(element.localName);
  });

  it.each(Object.entries(files))("%s has no script, style, on… attribute or href", (_path, source) => {
    expect(source).not.toMatch(/<\s*(script|style)\b/i);
    expect(source).not.toMatch(/\shref\s*=|xlink:/i);
    expect(source).not.toMatch(/\son[a-z]+\s*=/i);
    expect(source).not.toMatch(/\sstyle\s*=/i);
    for (const element of [parse(source).documentElement, ...parse(source).documentElement.querySelectorAll("*")]) {
      for (const attribute of element.getAttributeNames()) {
        expect(attribute, `<${element.localName} ${attribute}>`).not.toMatch(/^(on|style$|href$|xlink:)/i);
      }
    }
  });

  it.each(Object.entries(files))("%s strokes and fills in currentColor or none, outside a mask", (_path, source) => {
    const root = parse(source).documentElement;
    for (const element of [root, ...root.querySelectorAll("*")]) {
      if (element.closest("mask")) continue;
      for (const paint of ["fill", "stroke"]) {
        const value = element.getAttribute(paint);
        if (value !== null) expect(value, `<${element.localName} ${paint}>`).toMatch(/^(currentColor|none)$/);
      }
    }
  });
});

describe("the project icons", () => {
  const DETAIL = "var(--icon-detail, currentColor)";

  it("are one file in projects/ for every id in PROJECT_ICONS, and no other", () => {
    expect(Object.keys(projectFiles).sort()).toEqual(PROJECT_ICONS.map((i) => `./projects/${i.id}.svg`).sort());
  });

  it.each(Object.entries(projectFiles))("%s is one 16 × 16 svg of plain shapes, with no script, style, on… or href", (_path, source) => {
    const doc = parse(source);
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    const root = doc.documentElement;
    expect(root.localName).toBe("svg");
    expect(root.getAttribute("viewBox")).toBe("0 0 16 16");
    for (const element of [root, ...root.querySelectorAll("*")]) {
      if (element !== root) expect(ALLOWED_PROJECT, `<${element.localName}>`).toContain(element.localName);
      for (const attribute of element.getAttributeNames()) {
        expect(attribute, `<${element.localName} ${attribute}>`).not.toMatch(/^(on|style$|href$|xlink:)/i);
      }
    }
  });

  it.each(Object.entries(projectFiles))("%s is two-tone: its shape in currentColor and its details in --icon-detail, outside a mask", (_path, source) => {
    const root = parse(source).documentElement;
    const paints = new Set<string>();
    for (const element of root.querySelectorAll("*")) {
      if (element.closest("mask")) continue;
      for (const paint of ["fill", "stroke"]) {
        const value = element.getAttribute(paint);
        if (value === null || value === "none") continue;
        expect([DETAIL, "currentColor"], `<${element.localName} ${paint}>`).toContain(value);
        paints.add(value);
      }
    }
    expect([...paints].sort()).toEqual(["currentColor", DETAIL].sort());
  });

  it("give an id no file has a folder", () => {
    expect(projectIconMarkup("bee")).toBe(innerMarkup(projectFiles["./projects/bee.svg"]!));
    expect(projectIconMarkup("unicorn")).toBe(projectIconMarkup("folder"));
  });
});

describe("iconMarkup", () => {
  it("gives every id its file's inner markup, without the outer svg", () => {
    for (const name of names) {
      const inner = iconMarkup(name);
      expect(inner, name).not.toMatch(/<\/?svg\b/);
      expect(inner.trim(), name).not.toBe("");
    }
    expect(iconMarkup("lanes.build")).toBe(innerMarkup(files["./svg/hammer.svg"]!));
  });

  it("draws each id the screens added: history, rulebook, make-phases, back, next, limit-wait, waits-for and the controls group", () => {
    const added = [
      "navigation.history",
      "navigation.rulebook",
      "navigation.make-phases",
      "navigation.back",
      "navigation.next",
      "badges.limit-wait",
      "badges.waits-for",
      "controls.earlier",
      "controls.later",
      "controls.move-up",
      "controls.move-down",
      "controls.add",
      "controls.remove",
    ] as const satisfies readonly IconName[];
    expect(added).toHaveLength(13);
    for (const name of added) {
      const inner = iconMarkup(name);
      expect(inner, name).not.toMatch(/<\/?svg\b/);
      expect(inner.trim(), name).not.toBe("");
    }
  });

  it("strips the outer svg from a checkout with CRLF and a trailing newline", () => {
    expect(innerMarkup('<svg viewBox="0 0 24 24" width="24">\r\n<path d="M1 1"/>\r\n</svg>\r\n')).toBe('\r\n<path d="M1 1"/>\r\n');
  });
});

describe("SVG imports", () => {
  it("are made only in src/icons/: a component asks Icon for an icon by hive's id", () => {
    const importsSvg =
      /(?:\bfrom\s*|\bimport\s*\(?\s*|import\.meta\.glob\s*(?:<[^>]*>)?\s*\(\s*\[?\s*)["'`][^"'`]*\.svg(?:\?[^"'`]*)?["'`]/;
    const outside = Object.entries(sources).filter(([path]) => !/^(?:\.\/|\.\.\/icons\/)/.test(path));
    expect(outside.length).toBeGreaterThan(50);
    expect(outside.some(([path]) => path.endsWith("components/ui/Button.tsx"))).toBe(true);
    expect(outside.filter(([, source]) => importsSvg.test(source)).map(([path]) => path)).toEqual([]);
    // The guard sees an import when there is one
    expect(importsSvg.test('import menu from "../icons/svg/menu.svg?raw";')).toBe(true);
    expect(importsSvg.test('import.meta.glob<string>(["./a/*.svg"], {})')).toBe(true);
    expect(importsSvg.test("// same as public/favicon.svg's")).toBe(false);
  });
});
