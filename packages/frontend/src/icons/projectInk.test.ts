// The project icons' one size and centre (docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md):
// scripts/size-project-icons.mjs writes one transform into each file, and each id's ink edge into projectInk.json,
// which ui/ProjectMark reads. These guards see that every file carries the fix and the table has every id; the
// script's own --check measures the drawings in Chrome.
import { PROJECT_ICONS } from "@hive/shared";
import { describe, expect, it } from "vitest";
import projectInk from "./projectInk.json";

const projectFiles = import.meta.glob<string>("./projects/*.svg", { query: "?raw", import: "default", eager: true });

/** The script's wrapper: one uniform scale and an offset, as fixed decimals. */
const WRAPPER = /^matrix\((\d+\.\d{4}) 0 0 \1 (-?\d+\.\d{3}) (-?\d+\.\d{3})\)$/;

describe("projectInk.json", () => {
  it("has the ink's left edge, a number in 0–8 units, for every id in PROJECT_ICONS and no other", () => {
    const table: Record<string, number> = projectInk;
    expect(Object.keys(table).sort()).toEqual(PROJECT_ICONS.map((icon) => icon.id).sort());
    for (const [id, left] of Object.entries(table)) {
      expect(typeof left, id).toBe("number");
      expect(left, id).toBeGreaterThanOrEqual(0);
      expect(left, id).toBeLessThanOrEqual(8);
    }
  });

  it("lists its ids in order, as the script writes them", () => {
    const ids = Object.keys(projectInk);
    expect(ids).toEqual([...ids].sort());
  });
});

describe("each project icon file", () => {
  it.each(Object.entries(projectFiles))("%s holds one <g transform=\"matrix(s 0 0 s tx ty)\"> and nothing else", (_path, source) => {
    const root = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
    expect(root.localName).toBe("svg");
    const children = [...root.childNodes].filter((node) => node.nodeType !== Node.TEXT_NODE || node.textContent!.trim() !== "");
    expect(children).toHaveLength(1);
    const wrapper = children[0] as Element;
    expect(wrapper.localName).toBe("g");
    expect(wrapper.getAttributeNames()).toEqual(["transform"]);
    expect(wrapper.getAttribute("transform")).toMatch(WRAPPER);
    const scale = Number(WRAPPER.exec(wrapper.getAttribute("transform")!)![1]);
    expect(scale).toBeGreaterThan(0.5);
    expect(scale).toBeLessThan(2);
  });
});
