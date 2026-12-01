import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Button, ButtonLink } from "./Button";
import { Segmented } from "./Segmented";

const css = import.meta.glob<string>("./Button.module.css", { query: "?raw", import: "default", eager: true })["./Button.module.css"]!;
const globalCss = import.meta.glob<string>("../../styles/global.css", { query: "?raw", import: "default", eager: true })[
  "../../styles/global.css"
]!;

/** The body of the first rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? "" : css.slice(start, css.indexOf("}", start));
};

describe("Button", () => {
  it.each(["primary", "secondary", "ghost", "danger"] as const)("carries its %s variant", (variant) => {
    render(<Button variant={variant}>Go</Button>);
    expect(screen.getByRole("button", { name: "Go" })).toHaveAttribute("data-variant", variant);
  });

  it("is a secondary button of type button by default", () => {
    render(<Button>Go</Button>);
    const button = screen.getByRole("button", { name: "Go" });
    expect(button).toHaveAttribute("data-variant", "secondary");
    expect(button).toHaveAttribute("type", "button");
    expect(button).not.toHaveAttribute("data-compact");
    expect(button).not.toHaveAttribute("data-size");
  });

  it("is 28px with compact and 24px at size sm", () => {
    render(
      <>
        <Button compact>Compact</Button>
        <Button size="sm">Small</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Compact" })).toHaveAttribute("data-compact");
    expect(screen.getByRole("button", { name: "Small" })).toHaveAttribute("data-size", "sm");
    expect(rule(".button[data-compact]")).toContain("min-height: var(--control-height-compact)");
    expect(rule(".button[data-size=\"sm\"]")).toContain("min-height: var(--control-height-sm)");
    expect(rule(".button")).toContain("min-height: var(--control-height)");
  });

  it("marks the asking Chat, and has no recommended look", () => {
    // docs/specs/2026-12-01-bring-in-martin-s-18-new-commits-in-the.md: "(Recommended)" is in the button's words
    // (Martin's 720153a), so the outline the restyle drew for it is gone.
    render(
      <>
        <Button aria-pressed={false}>12 pt (Recommended)</Button>
        <Button asking size="sm">Chat</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "12 pt (Recommended)" })).not.toHaveAttribute("data-recommended");
    expect(css).not.toContain("data-recommended");
    expect(css).not.toContain(["--color", "recommended"].join("-"));
    const chat = screen.getByRole("button", { name: "Chat" });
    expect(chat).toHaveAttribute("data-asking");
    expect(rule(".button[data-asking]:hover")).toContain("background: var(--color-needs-you-bg)");
    // The asking Chat's mark is the hand, in front of the words and in the needs-you ink; the drawn dot is gone
    const hand = chat.firstElementChild;
    expect(hand?.getAttribute("data-icon")).toBe("badges.needs-you");
    expect(hand).toHaveAttribute("aria-hidden", "true");
    expect(hand).toHaveAttribute("data-size", "md");
    expect(chat.querySelectorAll("svg")).toHaveLength(1);
    expect(chat).toHaveTextContent(/^Chat$/);
    expect(rule(".button[data-asking]:hover")).toContain("color: var(--color-needs-you-text)");
    expect(css).not.toContain("::before");
    expect(css).not.toContain("--pill-mark");
  });

  it("draws its icon in front of the words: 16px, or 14px at size sm, and the words stay the name", () => {
    render(
      <>
        <Button icon="laneActions.retry">Retry</Button>
        <Button icon="laneActions.retry" compact>Again</Button>
        <Button icon="laneActions.start" size="sm">Start</Button>
        <Button>Plain</Button>
      </>,
    );
    const retry = screen.getByRole("button", { name: "Retry" });
    expect(retry.firstElementChild?.getAttribute("data-icon")).toBe("laneActions.retry");
    expect(retry.firstElementChild).toHaveAttribute("data-size", "lg");
    expect(retry.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(retry).toHaveTextContent(/^Retry$/);
    expect(screen.getByRole("button", { name: "Again" }).firstElementChild).toHaveAttribute("data-size", "lg");
    const start = screen.getByRole("button", { name: "Start" });
    expect(start.firstElementChild?.getAttribute("data-icon")).toBe("laneActions.start");
    expect(start.firstElementChild).toHaveAttribute("data-size", "md");
    expect(screen.getByRole("button", { name: "Plain" }).querySelector("svg")).toBeNull();
  });

  it("draws the hand while asking, in place of its own icon", () => {
    render(<Button asking icon="navigation.chat" size="sm">Chat</Button>);
    const icons = [...screen.getByRole("button", { name: "Chat" }).querySelectorAll("svg")];
    expect(icons.map((svg) => svg.getAttribute("data-icon"))).toEqual(["badges.needs-you"]);
  });

  it("draws a lone pressed button as picked, and one pressed inside a group as selected", () => {
    expect(rule('.button[aria-pressed="true"]')).toContain("background: var(--color-picked-bg)");
    expect(rule('.button[aria-pressed="true"]')).toContain("border-color: var(--color-picked-border)");
    expect(rule('[data-segmented] .button[aria-pressed="true"]')).toContain("background: var(--color-selected-bg)");
    expect(rule('[data-segmented] .button[aria-pressed="true"]')).toContain("color: var(--color-selected-text)");
  });

  it("writes ghost words in the accent's own ink, never the raw accent", () => {
    expect(rule('.button[data-variant="ghost"]')).toContain("color: var(--color-accent-text)");
    expect(css).not.toContain("var(--color-accent)");
  });

  it("dims a disabled button to 45%", () => {
    expect(rule(".button:disabled")).toContain("opacity: 0.45");
  });

  it("passes clicks and its own props through", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick} className="mine" title="Hint">Go</Button>);
    const button = screen.getByRole("button", { name: "Go" });
    expect(button).toHaveClass("mine");
    expect(button).toHaveAttribute("title", "Hint");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("ButtonLink", () => {
  it("is a link with a button's look", () => {
    render(
      <MemoryRouter>
        <ButtonLink to="/projects/p1/chat" size="sm" asking aria-label="Chat, a question waits">
          Chat
        </ButtonLink>
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Chat, a question waits" });
    expect(link).toHaveAttribute("href", "/projects/p1/chat");
    expect(link).toHaveAttribute("data-size", "sm");
    expect(link).toHaveAttribute("data-asking");
    expect(link).toHaveAttribute("data-variant", "secondary");
    expect(link.firstElementChild?.getAttribute("data-icon")).toBe("badges.needs-you");
    expect(link.firstElementChild).toHaveAttribute("data-size", "md");
    expect(link).toHaveTextContent(/^Chat$/);
  });

  it("draws its icon in front of the words, as Button does", () => {
    render(
      <MemoryRouter>
        <ButtonLink to="/" icon="navigation.new-idea">New idea</ButtonLink>
        <ButtonLink to="/" icon="laneActions.start" size="sm">Open</ButtonLink>
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "New idea" });
    expect(link.firstElementChild?.getAttribute("data-icon")).toBe("navigation.new-idea");
    expect(link.firstElementChild).toHaveAttribute("data-size", "lg");
    expect(link).toHaveTextContent(/^New idea$/);
    expect(screen.getByRole("link", { name: "Open" }).firstElementChild).toHaveAttribute("data-size", "md");
  });

  it("stays a button under the pointer: the page's link hover can't outrank .button's colour and no underline", () => {
    // global.css's link rules have no specificity, so `.button` (0,1,0) and its hover keep their colour, and the
    // underline that text links get on hover never reaches a link drawn as a button. The hover rule comes after the
    // base rule, so a plain text link still underlines.
    const withoutComments = globalCss.replace(/\/\*[\s\S]*?\*\//g, "");
    const base = withoutComments.search(/:where\(a\)\s*\{[^}]*text-decoration: none/);
    const hover = withoutComments.search(/:where\(a:hover\)\s*\{[^}]*text-decoration: underline/);
    expect(base).toBeGreaterThan(-1);
    expect(hover).toBeGreaterThan(base);
    expect(withoutComments).not.toMatch(/(^|[\s,}])a(:hover)?\s*[{,]/);
    expect(rule(".button")).toContain("color: var(--color-text)");
    expect(rule(".button")).toContain("text-decoration: none");
    expect(rule(".button:where(:hover:not(:disabled))")).toContain("text-decoration: none");
  });
});

describe("Segmented", () => {
  it("is a named group that marks its buttons as a segmented control, and they keep aria-pressed", async () => {
    const onPick = vi.fn();
    render(
      <Segmented label="Board layout">
        <Button aria-pressed onClick={() => onPick("lane")}>By lane</Button>
        <Button aria-pressed={false} onClick={() => onPick("project")}>By project</Button>
      </Segmented>,
    );
    const group = screen.getByRole("group", { name: "Board layout" });
    expect(group).toHaveAttribute("data-segmented");
    expect(screen.getByRole("button", { name: "By lane" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "By project" })).toHaveAttribute("aria-pressed", "false");
    expect(group.contains(screen.getByRole("button", { name: "By lane" }))).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    expect(onPick).toHaveBeenCalledWith("project");
  });
});
