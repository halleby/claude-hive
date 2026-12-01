import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge, type BadgeTone } from "./Badge";

const css = import.meta.glob<string>("./Badge.module.css", { query: "?raw", import: "default", eager: true })["./Badge.module.css"]!;

const TONES: BadgeTone[] = ["needs-you", "working", "stopped", "versions", "done", "neutral"];

describe("Badge, the status pill", () => {
  it.each(TONES)("carries its tone %s, and its word as text", (tone) => {
    render(<Badge tone={tone}>A word</Badge>);
    const pill = screen.getByText("A word");
    expect(pill).toHaveAttribute("data-tone", tone);
    expect(pill).not.toHaveAttribute("data-mark-only");
  });

  it("is neutral when given no tone", () => {
    render(<Badge>Not judged</Badge>);
    expect(screen.getByText("Not judged")).toHaveAttribute("data-tone", "neutral");
  });

  it("is 20px high at size sm, and has no size attribute at its 24px default", () => {
    const { rerender } = render(<Badge tone="working">Working</Badge>);
    expect(screen.getByText("Working")).not.toHaveAttribute("data-size");
    rerender(<Badge tone="working" size="sm">Working</Badge>);
    expect(screen.getByText("Working")).toHaveAttribute("data-size", "sm");
  });

  it("shows the mark alone with markOnly: the word is its name and title, and no word shows", () => {
    render(<Badge tone="needs-you" markOnly>Needs you</Badge>);
    const pill = screen.getByRole("img", { name: "Needs you" });
    expect(pill).toHaveAttribute("title", "Needs you");
    expect(pill).toHaveAttribute("data-mark-only");
    expect(pill).toHaveAttribute("data-tone", "needs-you");
    expect(pill).toHaveTextContent("");
  });

  it("lets a caller name a mark-only pill itself", () => {
    render(
      <Badge tone="working" markOnly aria-label="Working · Queued · 2nd" title="Working · Queued · 2nd">
        Working
      </Badge>,
    );
    expect(screen.getByRole("img", { name: "Working · Queued · 2nd" })).toHaveAttribute("title", "Working · Queued · 2nd");
  });

  it("draws each state's mark in CSS: a circle, a triangle, a square, a diamond and a ring, and none for neutral", () => {
    expect(css).toMatch(/\.badge:not\(\[data-tone="neutral"\]\)::before\s*\{[^}]*content: ""/);
    expect(css).toMatch(/\[data-tone="working"\]::before\s*\{[^}]*clip-path: polygon\(0 0, 100% 50%, 0 100%\)/);
    expect(css).toMatch(/\[data-tone="versions"\]::before\s*\{[^}]*clip-path: polygon\(50% 0, 100% 50%, 50% 100%, 0 50%\)/);
    expect(css).toMatch(/\[data-tone="stopped"\]::before\s*\{[^}]*border-radius: var\(--radius-sm\)/);
    expect(css).toMatch(/\[data-tone="done"\]::before\s*\{[^}]*box-shadow: inset/);
  });

  it("takes each state's tint, ink and mark from its role tokens", () => {
    for (const state of ["needs-you", "working", "stopped", "versions", "done"]) {
      const rule = css.slice(css.indexOf(`.badge[data-tone="${state}"] {`));
      expect(rule).toMatch(new RegExp(`^[^}]*--pill-mark: var\\(--color-${state}\\)`));
      expect(rule).toMatch(new RegExp(`^[^}]*background: var\\(--color-${state}-bg\\)`));
      expect(rule).toMatch(new RegExp(`^[^}]*color: var\\(--color-${state}-text\\)`));
    }
  });
});
