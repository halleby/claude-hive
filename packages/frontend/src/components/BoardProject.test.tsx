// The Board is one line per card, and only an overview (docs/changelog/2026-12-25-board-as-an-overview.md).
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { CardSummary, ProjectSummary } from "@hive/shared";
import { BoardProject } from "./BoardProject";

const project: ProjectSummary = { id: "p1", name: "flux", path: "/r", trustWarning: false, notify: true, color: "blue", icon: "anchor" };
const card = (id: string, lane: CardSummary["lane"], state: CardSummary["state"], over: Partial<CardSummary> = {}): CardSummary => ({
  id, projectId: "p1", title: `Card ${id}`, lane, state, moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [], ...over,
});
const NOW = Date.parse("2026-12-25T11:00:00Z");
const show = (cards: CardSummary[], since = new Map<string, string>()) =>
  render(<MemoryRouter><BoardProject project={project} cards={cards} since={since} nowMs={NOW} onBoard={() => {}} /></MemoryRouter>);

describe("a project on the Board", () => {
  it("has one link per card in progress, the furthest first, each with its lane and state in words", () => {
    show(
      [card("a", "refine", "needs-you"), card("b", "build", "working"), card("i", "ideas", "idle" as never)],
      new Map([["a", "2026-12-25T10:48:00Z"]]),
    );
    const rows = within(screen.getAllByRole("list")[0]!).getAllByRole("link");
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["Card b, Build, Working", "Card a, Refine, Needs you · 12 min"]);
    expect(rows[0]).toHaveAttribute("href", "/cards/b");
    expect(screen.getByText("2 in progress")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 idea" })).toHaveAttribute("href", "/projects/p1/ideas");
  });

  it("opens the project's own page from its name (docs/changelog/2027-01-02-project-page.md)", () => {
    show([]);
    expect(within(screen.getByRole("heading", { name: "flux" })).getByRole("link")).toHaveAttribute("href", "/projects/p1");
  });

  it("lights the card's own stub with its state, and says a queued card's place in the line and the tooltip", () => {
    const { container, unmount } = show([card("a", "refine", "needs-you")]);
    const track = container.querySelector("ol")!;
    expect(track).toHaveAttribute("title", "Refine · Needs you");
    expect(track.querySelector('li[data-status="current"]')).toHaveAttribute("data-state", "needs-you");
    expect(track.querySelector('li[data-status="current"] svg[data-icon="badges.needs-you"]')).not.toBeNull();
    unmount();
    const queued = show([card("q", "ship", "working", { queuePlace: 2 })]).container;
    expect(queued.querySelector("ol")).toHaveAttribute("title", "Ship · Working · Queued · 2nd");
    expect(screen.getByRole("link", { name: "Card q, Ship, Queued · 2nd" })).toBeInTheDocument();
  });

  it("marks a lane the card skipped", () => {
    const { container } = show([card("b", "build", "working", { skipped: ["mockup"] })]);
    const statuses = [...container.querySelectorAll("ol li")].map((li) => li.getAttribute("data-status"));
    expect(statuses.slice(0, 6)).toEqual(["past", "past", "skipped", "past", "past", "current"]);
  });

  it("has no button that acts on a card", () => {
    show([card("a", "refine", "needs-you"), card("b", "ship", "stopped")]);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("opens the landed cards, newest first, from their count", () => {
    show([
      card("old", "done", "done" as never, { landedAt: "2026-12-20T10:00:00Z" }),
      card("new", "done", "done" as never, { landedAt: "2026-12-24T10:00:00Z" }),
    ]);
    const toggle = screen.getByRole("button", { name: /2 landed/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: /Card new/ })).toBeNull();
    fireEvent.click(toggle);
    const list = screen.getByRole("list", { name: "flux, landed" });
    expect(within(list).getAllByRole("link").map((link) => link.textContent)).toEqual([
      expect.stringContaining("Card new"), expect.stringContaining("Card old"),
    ]);
  });
});
