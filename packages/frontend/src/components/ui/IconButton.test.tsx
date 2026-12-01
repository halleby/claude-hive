import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

const css = import.meta.glob<string>("./IconButton.module.css", { query: "?raw", import: "default", eager: true })[
  "./IconButton.module.css"
]!;

describe("IconButton", () => {
  it("keeps its accessible name and its own props, and draws ☰ as the menu icon with no text", async () => {
    const onClick = vi.fn();
    render(
      <IconButton aria-label="More" aria-expanded={false} onClick={onClick}>
        <Icon name="navigation.menu" />
      </IconButton>,
    );
    const button = screen.getByRole("button", { name: "More" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveTextContent("");
    expect(button.querySelector("svg path")).not.toBeNull();
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(button.querySelector("svg")).toHaveAttribute("data-icon", "navigation.menu");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("shows the warning mark only when flagged", () => {
    const { rerender } = render(
      <IconButton aria-label="Card menu">
        <Icon name="navigation.menu" />
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "Card menu" })).not.toHaveAttribute("data-warning");
    rerender(
      <IconButton aria-label="More: notifications can't reach you" warning>
        <Icon name="navigation.menu" />
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "More: notifications can't reach you" })).toHaveAttribute("data-warning");
  });

  it("draws the warning mark as a needs-you dot ringed in the page colour", () => {
    const mark = css.slice(css.indexOf(".button[data-warning]::after {"));
    expect(mark).toMatch(/^[^}]*background: var\(--color-notify-warning\)/);
    expect(mark).toMatch(/^[^}]*box-shadow: 0 0 0 var\(--focus-width\) var\(--color-page\)/);
    expect(mark).toMatch(/^[^}]*width: var\(--warning-mark-size\)/);
  });

  it("leaves the icon's size to Icon: it sizes no svg of its own", () => {
    expect(css).not.toMatch(/\bsvg\b/);
    expect(css).not.toContain("--icon-size");
  });
});
