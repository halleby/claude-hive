import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ProjectSummary } from "@hive/shared";
import { ProjectMarkPicker } from "./ProjectMarkPicker";

// docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md, On the name: ui/MarkSlot.

const flux: ProjectSummary = { id: "p1", name: "flux", path: "/r/flux", trustWarning: false, notify: true, color: "teal", icon: "anchor" };

/** A CSS module's text, read as the styling rules test reads it. */
const source = Object.entries(
  import.meta.glob<string>("./ProjectMarkPicker.module.css", { query: "?raw", import: "default", eager: true }),
)[0]![1].replaceAll("\r\n", "\n");

/** The first rule whose selector starts a line, up to its closing brace. */
const rule = (selector: string) => {
  const start = source.indexOf(`\n${selector} {`);
  return start === -1 ? "" : source.slice(start, source.indexOf("}", start));
};

const button = () => screen.getByRole("button", { name: "Color and icon of flux" });

describe("ProjectMarkPicker", () => {
  it("stands its button in a mark slot of the picker's size", () => {
    const { rerender } = render(<ProjectMarkPicker project={flux} />);
    expect(button().closest("[data-mark-slot]")).toHaveAttribute("data-size", "lg");
    expect(button().parentElement).toHaveAttribute("data-mark-slot");
    rerender(<ProjectMarkPicker project={flux} size="sm" />);
    expect(button().closest("[data-mark-slot]")).toHaveAttribute("data-size", "sm");
  });

  it("rings the button with an inset shadow on hover and while open, never with a border", () => {
    const base = rule(".markButton");
    expect(base).toContain("border: 0");
    const borders = [...base.matchAll(/^\s*(border(?:-color)?):\s*(.+);$/gm)].map((match) => `${match[1]}: ${match[2]}`);
    expect(borders).toEqual(["border: 0"]);
    const ring = source.slice(source.indexOf(".markButton:hover"), source.indexOf("}", source.indexOf(".markButton:hover")));
    expect(ring).toContain("box-shadow: inset 0 0 0 var(--border-width) var(--color-border-strong)");
    expect(ring).not.toMatch(/^\s*border/m);
  });

  it("draws the icon grid's choices centred, and its own mark with the ink at the left edge", async () => {
    render(<ProjectMarkPicker project={flux} />);
    const own = button().querySelector("svg")!;
    expect(own.querySelector(':scope > g[transform^="translate("]')).not.toBeNull();
    await userEvent.click(button());
    const grid = screen.getByRole("dialog", { name: "Color and icon of flux" }).querySelectorAll("svg");
    expect(grid.length).toBeGreaterThan(100);
    for (const svg of grid) expect(svg.querySelector(':scope > g[transform^="translate("]')).toBeNull();
  });
});
