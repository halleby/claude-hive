import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ProjectIcon } from "@hive/shared";
import projectInk from "../../icons/projectInk.json";
import { ProjectMark } from "./ProjectMark";

const css = import.meta.glob<string>("./ProjectMark.module.css", { query: "?raw", import: "default", eager: true })["./ProjectMark.module.css"]!;

/** The body of the first rule whose selector is exactly `selector`. */
const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf("}", css.indexOf(`${selector} {`)));

describe("ProjectMark", () => {
  it("is a decorative span carrying its colour's key and its size, large by default", () => {
    const { container } = render(<ProjectMark color="purple" icon="bee" />);
    const mark = container.querySelector("span")!;
    expect(mark).toHaveAttribute("data-project-color", "purple");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("data-size", "lg");
  });

  it.each(["lg", "md", "sm"] as const)("draws the project's icon, which fills the mark, at %s", (size) => {
    const { container } = render(<ProjectMark color="teal" icon="sticky-note" size={size} />);
    const mark = container.querySelector("span")!;
    expect(mark).toHaveAttribute("data-size", size);
    const icon = mark.querySelector("svg")!;
    expect(icon).toHaveAttribute("data-icon", "projects.sticky-note");
    expect(icon).toHaveAttribute("data-size", size);
    expect(icon).toHaveAttribute("viewBox", "0 0 16 16");
    expect(rule(".icon")).toContain("width: 100%");
    expect(rule(".icon")).toContain("height: 100%");
  });

  it("is the icon's two tones alone, with no block behind it", () => {
    expect(rule(".mark")).toContain("color: var(--project-mark-color)");
    expect(rule(".mark")).toContain("--icon-detail: var(--project-mark-tint)");
    expect(css).not.toMatch(/(^|[\s;{])(background|border|box-shadow)/);
  });

  it("gives two copies of an icon their own mask ids", () => {
    const { container } = render(
      <>
        <ProjectMark color="teal" icon="bee" />
        <ProjectMark color="pink" icon="bee" />
      </>,
    );
    const ids = [...container.querySelectorAll("svg")].map((svg) => svg.querySelector("mask")!.id);
    expect(ids[0]).not.toBe(ids[1]);
    expect(container.querySelectorAll("svg")[1]!.innerHTML).toContain(`url(#${ids[1]})`);
  });

  it("draws a folder for an icon it doesn't know, and never throws", () => {
    const { container } = render(
      <>
        <ProjectMark color="blue" icon={"unicorn" as ProjectIcon} size="sm" />
        <ProjectMark color="blue" icon="folder" size="sm" />
      </>,
    );
    const [unknown, folder] = container.querySelectorAll("svg");
    expect(container.querySelector("span")).toHaveAttribute("data-project-color", "blue");
    // The same drawing, but for each copy's own mask ids.
    const shapes = (svg: Element) => [...svg.querySelectorAll("path")].map((path) => path.getAttribute("d"));
    expect(shapes(unknown!).length).toBeGreaterThan(0);
    expect(shapes(unknown!)).toEqual(shapes(folder!));
  });
});

describe("ProjectMark's ink edge", () => {
  /** The drawing's outer group, which the mark adds around the file's own markup. */
  const outer = (container: HTMLElement) => container.querySelector("svg")!.firstElementChild!;

  it("moves the drawing left by its ink edge by default, so the ink starts at the box's edge", () => {
    const { container } = render(<ProjectMark color="teal" icon="anchor" />);
    expect(projectInk.anchor).toBeGreaterThan(0);
    expect(outer(container).localName).toBe("g");
    expect(outer(container)).toHaveAttribute("transform", `translate(${-projectInk.anchor} 0)`);
    // The file's own markup, with its one sizing wrapper, sits inside it unchanged.
    expect(outer(container).firstElementChild!.getAttribute("transform")).toMatch(/^matrix\(/);
  });

  it("does the same with ink=\"start\" at every size, and keeps the box's size", () => {
    for (const size of ["lg", "md", "sm"] as const) {
      const { container } = render(<ProjectMark color="teal" icon="coffee" size={size} ink="start" />);
      expect(outer(container)).toHaveAttribute("transform", `translate(${-projectInk.coffee} 0)`);
      expect(container.querySelector("span")).toHaveAttribute("data-size", size);
      expect(container.querySelector("svg")).toHaveAttribute("viewBox", "0 0 16 16");
    }
  });

  it("keeps the drawing centred with ink=\"centre\", as the picker's grid draws it", () => {
    const { container } = render(<ProjectMark color="teal" icon="anchor" ink="centre" />);
    expect(container.querySelector("svg")!.querySelector('g[transform^="translate("]')).toBeNull();
    expect(outer(container).getAttribute("transform")).toMatch(/^matrix\(/);
  });

  it("gives an icon it doesn't know the folder's edge, as it gives it the folder's drawing", () => {
    const { container } = render(<ProjectMark color="blue" icon={"unicorn" as ProjectIcon} />);
    expect(outer(container)).toHaveAttribute("transform", `translate(${-projectInk.folder} 0)`);
  });
});
