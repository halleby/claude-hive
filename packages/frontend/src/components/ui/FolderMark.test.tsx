import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FolderMark } from "./FolderMark";

const css = import.meta.glob<string>("./FolderMark.module.css", { query: "?raw", import: "default", eager: true })["./FolderMark.module.css"]!;
const tokens = import.meta.glob<string>("../../styles/tokens.css", { query: "?raw", import: "default", eager: true })["../../styles/tokens.css"]!;

describe("FolderMark", () => {
  it("is a decorative square holding the folder's line icon at its middle size", () => {
    const { container } = render(<FolderMark className="extra" />);
    const mark = container.firstElementChild!;
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark.className).toContain("extra");
    const icon = mark.querySelector('svg[data-icon="navigation.folder"]')!;
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("data-size", "md");
  });

  it("is a square of --folder-mark-size, 13 of the large project mark's 16 units", () => {
    expect(css).toContain("width: var(--folder-mark-size)");
    expect(css).toContain("height: var(--folder-mark-size)");
    expect(css).not.toContain("var(--project-mark-size)");
    expect(tokens).toMatch(/--folder-mark-size: calc\(var\(--project-mark-size\) \* 13 \/ 16\);/);
    expect(tokens).toMatch(/--project-mark-size: 24px;/);
  });
});
