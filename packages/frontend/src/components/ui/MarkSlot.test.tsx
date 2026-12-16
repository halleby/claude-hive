import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkSlot } from "./MarkSlot";
import { ProjectMark } from "./ProjectMark";

const css = import.meta.glob<string>("./MarkSlot.module.css", { query: "?raw", import: "default", eager: true })["./MarkSlot.module.css"]!;
const tokens = import.meta.glob<string>("../../styles/tokens.css", { query: "?raw", import: "default", eager: true })["../../styles/tokens.css"]!;

/** The body of the rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
};

describe("MarkSlot", () => {
  it("holds its one mark, and says it is the slot and its size", () => {
    const { container } = render(
      <MarkSlot size="md" className="name-font">
        <ProjectMark size="md" color="teal" icon="bee" />
      </MarkSlot>,
    );
    const slot = container.firstElementChild!;
    expect(slot).toHaveAttribute("data-mark-slot");
    expect(slot).toHaveAttribute("data-size", "md");
    expect(slot.className).toContain("name-font");
    expect(slot.children).toHaveLength(1);
    expect(slot.firstElementChild).toHaveAttribute("data-project-color", "teal");
  });

  it.each(["lg", "md", "sm"] as const)("is as wide as a %s mark", (size) => {
    const { container } = render(
      <MarkSlot size={size}>
        <ProjectMark size={size} color="teal" icon="bee" />
      </MarkSlot>,
    );
    expect(container.firstElementChild).toHaveAttribute("data-size", size);
    const width = { lg: "var(--project-mark-size)", md: "var(--project-mark-size-md)", sm: "var(--project-mark-size-sm)" }[size];
    expect(size === "lg" ? rule(".slot") : rule(`.slot[data-size="${size}"]`)).toContain(`width: ${width}`);
  });

  it("is a box of no height on the name's baseline, so it never sets the row's height", () => {
    const slot = rule(".slot");
    expect(slot).toContain("height: 0;");
    expect(slot).toContain("align-self: baseline");
    expect(slot).toContain("vertical-align: baseline");
  });

  it("is raised by the name's centre, worked out in its own font", () => {
    const slot = rule(".slot");
    expect(slot).toContain("position: relative");
    expect(slot).toContain("bottom: var(--project-mark-name-centre)");
    expect(tokens).toMatch(/--project-mark-name-centre: calc\(0\.25ex \+ 0\.25cap\);/);
  });

  it("hangs its mark from it, the mark's centre on the slot's line whatever its height", () => {
    const child = rule(".slot > *");
    expect(child).toContain("position: absolute");
    expect(child).toContain("left: 0");
    expect(child).toContain("bottom: 0");
    expect(child).toContain("translate: 0 50%");
  });
});
