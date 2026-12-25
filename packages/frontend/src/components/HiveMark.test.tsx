// The hive's mark (docs/specs/2026-12-24-new-app-icon-splash-and-logo-for-hive.md, The mark in the page): the comb
// of scripts/hive-icons/symbol.svg, in one token, its top cell frosted through a mask.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HIVE_CELLS, HIVE_VIEWBOX, HiveMark } from "./HiveMark";

const LIGHT = ":root";
const DARK = ':root[data-theme="dark"]';
const SHELL = ':root:is(:not([data-skin]), [data-skin="andon"], [data-skin="hifi"]):not([data-theme="dark"]) [data-shell]';
const raw = (files: Record<string, string>) => Object.values(files)[0]!;
const tokens = raw(import.meta.glob<string>("../styles/tokens.css", { query: "?raw", import: "default", eager: true }));
const css = raw(import.meta.glob<string>("./HiveMark.module.css", { query: "?raw", import: "default", eager: true }));

/** The symbol source, the drawing every icon file is made from. */
const symbol = new DOMParser().parseFromString(
  readFileSync(resolve(__dirname, "../../../../scripts/hive-icons/symbol.svg"), "utf8"),
  "image/svg+xml",
);

/** The value each block with exactly this selector gives a custom property, in file order. */
function tokenValues(source: string, selector: string, name: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.trim() === selector)
    .flatMap((m) => [...m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)])
    .filter((d) => d[1] === name)
    .map((d) => d[2]!.trim());
}

/** The declarations of the rule whose selector is exactly `selector`, comments left out. */
function declarations(source: string, selector: string): Record<string, string> | undefined {
  const plain = source.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1]!.trim() === selector);
  if (!rule) return undefined;
  return Object.fromEntries([...rule[2]!.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

/** The element a `url(#…)` attribute points at, which must be in the same svg. */
function target(svg: SVGSVGElement, value: string | null): Element {
  const id = /^url\(#([^)]+)\)$/.exec(value ?? "")?.[1];
  expect(id, value ?? "no url").toBeTruthy();
  const found = svg.querySelector(`[id="${id}"]`);
  expect(found, `#${id} in its own mark`).not.toBeNull();
  return found!;
}

const attrs = (el: Element, names: string[]) => Object.fromEntries(names.map((n) => [n, el.getAttribute(n)]));
const GRADIENT = ["gradientUnits", "x1", "x2", "y1", "y2"];

describe("HiveMark", () => {
  it("writes out symbol.svg's cells, in its order: the frosted top, then the solid left and right", () => {
    const polygons = [...symbol.querySelectorAll("polygon")];
    expect(polygons).toHaveLength(3);
    expect(
      polygons.map((p) => ({ points: p.getAttribute("points"), frost: p.closest("mask")!.getAttribute("id") === "frosted" })),
    ).toEqual(HIVE_CELLS.map((c) => ({ points: c.points, frost: c.frost })));
    for (const p of polygons) expect(attrs(p, ["stroke-width", "stroke-linejoin"])).toEqual({ "stroke-width": "8", "stroke-linejoin": "round" });
  });

  it("draws the comb on the 192 grid, stroke 8 with round joins, hidden from screen readers (the shape)", () => {
    const { container } = render(<HiveMark />);
    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(1);
    const svg = svgs[0]!;
    expect(HIVE_VIEWBOX).toBe(symbol.documentElement.getAttribute("viewBox"));
    expect(svg.getAttribute("viewBox")).toBe("0 0 192 192");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");

    // Every cell, the frosted one in its mask, in HIVE_CELLS' order
    const polygons = [...svg.querySelectorAll("polygon")];
    expect(polygons.map((p) => p.getAttribute("points"))).toEqual(HIVE_CELLS.map((c) => c.points));
    for (const polygon of polygons) {
      expect(attrs(polygon, ["stroke-width", "stroke-linejoin"])).toEqual({ "stroke-width": "8", "stroke-linejoin": "round" });
      expect(polygon.getAttribute("style")).toBeNull();
    }
    const [top, left, right] = polygons;
    // The two lower cells: solid, in the mark's paint
    expect(left!.closest("mask")).toBeNull();
    expect(right!.closest("mask")).toBeNull();
    expect(left!.getAttribute("class")).toMatch(/cell/);
    expect(right!.getAttribute("class")).toMatch(/cell/);
    // The top cell: filled and stroked in a mask, over a rect the frost paints
    const mask = top!.closest("mask")!;
    expect(mask).not.toBeNull();
    expect(attrs(mask, ["maskUnits", "x", "y", "width", "height"])).toEqual({ maskUnits: "userSpaceOnUse", x: "0", y: "0", width: "192", height: "192" });
    expect(attrs(top!, ["fill", "stroke"])).toEqual({ fill: "white", stroke: "white" });
    const rects = [...svg.querySelectorAll("rect")];
    expect(rects).toHaveLength(1);
    const rect = rects[0]!;
    expect(attrs(rect, ["width", "height", "style"])).toEqual({ width: "192", height: "192", style: null });
    expect(target(svg, rect.getAttribute("mask"))).toBe(mask);
    const gradient = target(svg, rect.getAttribute("fill"));
    expect(gradient.tagName.toLowerCase()).toBe("lineargradient");
    expect(attrs(gradient, GRADIENT)).toEqual(attrs(symbol.querySelector("linearGradient")!, GRADIENT));
    expect(attrs(gradient, GRADIENT)).toEqual({ gradientUnits: "userSpaceOnUse", x1: "0", x2: "0", y1: "41", y2: "151" });
    const stops = [...gradient.querySelectorAll("stop")];
    expect(stops.map((s) => s.getAttribute("offset"))).toEqual(["0", "1"]);
    expect(stops[0]!.getAttribute("class")).toMatch(/frostTop/);
    expect(stops[1]!.getAttribute("class")).toMatch(/frostBottom/);
  });

  it("gives two marks on one page their own ids, and each url(#…) points into its own mark", () => {
    const { container } = render(
      <>
        <HiveMark />
        <HiveMark />
      </>,
    );
    const svgs = [...container.querySelectorAll("svg")];
    expect(svgs).toHaveLength(2);
    const ids = svgs.map((svg) => [...svg.querySelectorAll("[id]")].map((el) => el.id));
    expect(ids[0]).toHaveLength(2);
    expect(new Set([...ids[0]!, ...ids[1]!]).size).toBe(4);
    for (const svg of svgs) {
      for (const id of [...svg.querySelectorAll("[id]")].map((el) => el.id)) expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
      const rect = svg.querySelector("rect")!;
      expect(svg.contains(target(svg, rect.getAttribute("mask")))).toBe(true);
      expect(svg.contains(target(svg, rect.getAttribute("fill")))).toBe(true);
    }
  });

  it("paints the solid cells and the frost's stops in --color-logo, the frost's strengths from their tokens", () => {
    expect(declarations(css, ".cell")).toEqual({ fill: "var(--color-logo)", stroke: "var(--color-logo)" });
    expect(declarations(css, ".frostTop")).toEqual({ "stop-color": "var(--color-logo)", "stop-opacity": "var(--logo-frost-top)" });
    expect(declarations(css, ".frostBottom")).toEqual({
      "stop-color": "var(--color-logo)",
      "stop-opacity": "var(--logo-frost-bottom)",
    });
    expect(declarations(css, ".accent")).toBeUndefined();
    expect(css).not.toMatch(/style=|#[0-9a-f]{3,8}\b/i);
  });

  it("takes its colour from --color-logo: the skin's accent, and the shell's ink in Andon light's and Hi-fi light's header", () => {
    expect(tokenValues(tokens, LIGHT, "--color-logo")).toEqual(["var(--accent)"]);
    expect(tokenValues(tokens, SHELL, "--color-logo")).toEqual(["var(--on-shell)"]);
    expect(tokenValues(tokens, LIGHT, "--logo-size")).toEqual(["20px"]);
    // It follows the accent, which the dark block and the skins already redefine.
    expect(tokenValues(tokens, DARK, "--color-logo")).toEqual([]);
    expect(tokens.replace(/\/\*[\s\S]*?\*\//g, "")).not.toContain("--color-logo-accent");
  });

  it("frosts from symbol.svg's stop opacities: 0.5 at the top and 0.88 at the bottom", () => {
    const opacities = [...symbol.querySelectorAll("linearGradient stop")].map((s) => Number(s.getAttribute("stop-opacity")));
    expect(opacities).toEqual([0.5, 0.88]);
    expect(tokenValues(tokens, LIGHT, "--logo-frost-top")).toEqual(["0.5"]);
    expect(tokenValues(tokens, LIGHT, "--logo-frost-bottom")).toEqual(["0.88"]);
    expect(["--logo-frost-top", "--logo-frost-bottom"].map((name) => Number(tokenValues(tokens, LIGHT, name)[0]))).toEqual(opacities);
  });
});
