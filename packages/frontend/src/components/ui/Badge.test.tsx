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

  it.each([
    ["needs-you", "badges.needs-you", "hand"],
    ["working", "badges.working", "loader"],
    ["stopped", "badges.stopped", "octagon-x"],
    ["versions", "badges.versions", "git-compare"],
    ["done", "lanes.done", "circle-check"],
  ] as const)("draws %s's icon, %s (%s), in front of the word", (tone, icon, _file) => {
    render(<Badge tone={tone}>A word</Badge>);
    const pill = screen.getByText("A word");
    const icons = [...pill.querySelectorAll("svg")];
    expect(icons.map((svg) => svg.getAttribute("data-icon"))).toEqual([icon]);
    expect(pill.firstElementChild).toBe(icons[0]);
    expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    expect(icons[0]).toHaveAttribute("data-size", "md");
    expect(pill).toHaveTextContent(/^A word$/);
  });

  it("draws no icon on a neutral pill", () => {
    render(<Badge>Not judged</Badge>);
    expect(screen.getByText("Not judged").querySelector("svg")).toBeNull();
  });

  it("draws a small pill's icon at 12px", () => {
    render(<Badge tone="working" size="sm">Working</Badge>);
    expect(screen.getByText("Working").querySelector("svg")).toHaveAttribute("data-size", "sm");
  });

  it("draws only the icon on a mark-only pill, still named by its word", () => {
    render(
      <>
        <Badge tone="working" markOnly>Working</Badge>
        <Badge tone="neutral" markOnly>Not judged</Badge>
      </>,
    );
    const pill = screen.getByRole("img", { name: "Working" });
    expect([...pill.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon"))).toEqual(["badges.working"]);
    expect(pill.querySelector("svg")).toHaveAttribute("data-size", "md");
    expect(pill.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(pill).toHaveTextContent("");
    expect(screen.getByRole("img", { name: "Not judged" }).querySelector("svg")).toBeNull();
  });

  it("has no drawn mark left: no ::before and no --pill-mark", () => {
    expect(css).not.toContain("::before");
    expect(css).not.toContain("--pill-mark");
    expect(css).not.toContain("clip-path");
    expect(css).toMatch(/\.badge\s*\{[^}]*gap: var\(--space-2\)/);
  });

  it("takes each state's tint and ink from its role tokens, and the icon takes the ink", () => {
    for (const state of ["needs-you", "working", "stopped", "versions", "done"]) {
      const rule = css.slice(css.indexOf(`.badge[data-tone="${state}"] {`));
      expect(rule).toMatch(new RegExp(`^[^}]*background: var\\(--color-${state}-bg\\)`));
      expect(rule).toMatch(new RegExp(`^[^}]*color: var\\(--color-${state}-text\\)`));
    }
    expect(css).not.toMatch(/\b(fill|stroke)\s*:/);
  });
});
