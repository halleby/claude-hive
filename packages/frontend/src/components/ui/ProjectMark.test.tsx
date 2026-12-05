import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ProjectIcon } from "@hive/shared";
import { ProjectMark } from "./ProjectMark";

describe("ProjectMark", () => {
  it("is a decorative span carrying its colour's key and its size, large by default", () => {
    const { container } = render(<ProjectMark color="purple" icon="bee" />);
    const mark = container.querySelector("span")!;
    expect(mark).toHaveAttribute("data-project-color", "purple");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("data-size", "lg");
  });

  it.each([
    ["lg", "lg"],
    ["md", "md"],
    ["sm", "sm"],
  ] as const)("draws the project's icon at the Icon size that matches %s", (size, iconSize) => {
    const { container } = render(<ProjectMark color="teal" icon="sticky-note" size={size} />);
    const mark = container.querySelector("span")!;
    expect(mark).toHaveAttribute("data-size", size);
    const icon = mark.querySelector("svg")!;
    expect(icon).toHaveAttribute("data-icon", "projects.sticky-note");
    expect(icon).toHaveAttribute("data-size", iconSize);
  });

  it("draws the block alone for an icon it doesn't know, and never throws", () => {
    const { container } = render(<ProjectMark color="blue" icon={"unicorn" as ProjectIcon} size="sm" />);
    const mark = container.querySelector("span")!;
    expect(mark).toHaveAttribute("data-project-color", "blue");
    expect(mark.querySelector("svg")).toBeNull();
  });
});
