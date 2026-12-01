import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { encode } from "uqr";
import { QUIET_ZONE, QrCode } from "./QrCode";

const LINK = "http://100.74.12.9:4317/pair/Hq7mK2xR9pLw";

describe("QrCode", () => {
  it("draws uqr's grid for the link as an svg, with a quiet zone", () => {
    const { container } = render(<QrCode link={LINK} />);
    const svg = container.querySelector("svg")!;
    const size = encode(LINK, { border: 0, ecc: "M" }).size;
    const full = size + 2 * QUIET_ZONE;
    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${full} ${full}`);
    expect(svg.getAttribute("role")).toBe("img");
  });

  it("paints exactly the dark modules of the grid", () => {
    const { container } = render(<QrCode link={LINK} />);
    const d = container.querySelector("path")!.getAttribute("d")!;
    const grid = encode(LINK, { border: 0, ecc: "M" }).data;
    const dark = new Set<string>();
    for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let i = 0; i < Number(m[3]); i++) dark.add(`${Number(m[1]) + i},${m[2]}`);
    }
    let expected = 0;
    grid.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) {
          expected += 1;
          expect(dark.has(`${x + QUIET_ZONE},${y + QUIET_ZONE}`)).toBe(true);
        }
      }),
    );
    expect(dark.size).toBe(expected);
  });

  it("takes its colors from classes, with no inline style and no injected markup", () => {
    const { container } = render(<QrCode link={LINK} />);
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("svg path")?.getAttribute("class")).toBeTruthy();
  });

  it("draws a different code for a different link", () => {
    const a = render(<QrCode link={LINK} />).container.querySelector("path")!.getAttribute("d");
    const b = render(<QrCode link={`${LINK}x`} />).container.querySelector("path")!.getAttribute("d");
    expect(a).not.toBe(b);
  });
});
