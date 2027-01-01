import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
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

afterEach(() => vi.restoreAllMocks());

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

  // docs/changelog/2027-01-01-mark-picker-saves-on-save.md
  it("sends only what you changed since the picker opened, so a change made elsewhere meanwhile stays", async () => {
    const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, color: "pink", icon: "cat" });
    const { rerender } = render(<ProjectMarkPicker project={flux} />);
    await userEvent.click(button());
    // Another window changes the icon while this picker is open.
    rerender(<ProjectMarkPicker project={{ ...flux, icon: "cat" }} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pink" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(update).toHaveBeenCalledWith("p1", { color: "pink" });
  });

  it("leaves a picker opened again alone when a save from the one before it fails", async () => {
    let fail: (reason: Error) => void = () => {};
    vi.spyOn(api, "updateProject").mockImplementation(() => new Promise((_resolve, reject) => (fail = reject)));
    render(<ProjectMarkPicker project={flux} />);
    await userEvent.click(button());
    await userEvent.click(screen.getByRole("radio", { name: "Pink" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(button());
    await act(async () => fail(new Error("Pick one of the palette's colors.")));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("keeps a picker opened again open when a save from the one before it answers, and the mark shows what it stored", async () => {
    let answer: (project: ProjectSummary) => void = () => {};
    vi.spyOn(api, "updateProject").mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    render(<ProjectMarkPicker project={flux} />);
    await userEvent.click(button());
    await userEvent.click(screen.getByRole("radio", { name: "Pink" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(button());
    await act(async () => answer({ ...flux, color: "pink" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(button().querySelector("[data-project-color]")).toHaveAttribute("data-project-color", "pink");
  });
});
