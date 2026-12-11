import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { CardSummary, ProjectSummary } from "@hive/shared";
import { ProjectRow } from "./ProjectRow";

const project: ProjectSummary = { id: "p1", name: "flux", path: "~/work/flux", trustWarning: false, notify: true, color: "blue", icon: "anchor" };
const card = (id: string, lane: CardSummary["lane"]): CardSummary => ({
  id,
  projectId: "p1",
  title: `Card ${id}`,
  lane,
  state: "needs-you",
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
});
const landed = [card("d1", "done"), card("d2", "done"), card("d3", "done")];

function row(cards: CardSummary[], compact?: boolean, onOpen = vi.fn()) {
  return (
    <ProjectRow
      project={project}
      cards={cards}
      compact={compact}
      dragging={null}
      onDragStart={vi.fn()}
      onDragEnd={vi.fn()}
      onDrop={vi.fn()}
      onOpen={onOpen}
      onStart={vi.fn()}
      onBoard={vi.fn()}
    />
  );
}

describe("ProjectRow, compact Done", () => {
  it("shows a closed '3 landed' button and no landed tiles", () => {
    render(row(landed, true));
    expect(screen.getByRole("button", { name: "3 landed" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Card d1")).toBeNull();
    expect(screen.queryByRole("group", { name: "flux, landed" })).toBeNull();
  });

  it("opens a strip of the three tiles in board order, and closes it again", async () => {
    render(row(landed, true));
    const button = screen.getByRole("button", { name: "3 landed" });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const strip = screen.getByRole("group", { name: "flux, landed" });
    expect(strip).toHaveAttribute("id", button.getAttribute("aria-controls"));
    expect(within(strip).getAllByRole("button").map((b) => b.textContent)).toEqual(
      expect.arrayContaining(["Card d1", "Card d2", "Card d3"]),
    );
    const titles = within(strip)
      .getAllByRole("button")
      .map((b) => b.textContent)
      .filter((t) => t?.startsWith("Card"));
    expect(titles).toEqual(["Card d1", "Card d2", "Card d3"]);
    await userEvent.click(button);
    expect(screen.queryByRole("group", { name: "flux, landed" })).toBeNull();
  });

  it("follows the cards while open, and goes when none are left", async () => {
    const { rerender } = render(row(landed, true));
    await userEvent.click(screen.getByRole("button", { name: "3 landed" }));
    rerender(row([...landed, card("d4", "done")], true));
    expect(within(screen.getByRole("group", { name: "flux, landed" })).getByText("Card d4")).toBeInTheDocument();
    rerender(row([card("r1", "refine")], true));
    expect(screen.queryByRole("button", { name: /landed/ })).toBeNull();
    expect(screen.queryByRole("group", { name: "flux, landed" })).toBeNull();
  });

  it("has no landed button for a project with no landed cards", () => {
    render(row([card("r1", "refine")], true));
    expect(screen.queryByRole("button", { name: /landed/ })).toBeNull();
  });

  it("shows no path line while the folder's name is the project's, and the full path as the name's title", () => {
    render(row([], true));
    expect(screen.queryByText("~/work/flux")).toBeNull();
    expect(screen.getByRole("heading", { name: "flux" })).toHaveAttribute("title", "~/work/flux");
  });
});

describe("ProjectRow, not compact", () => {
  // docs/changelog/2026-12-06-done-shows-the-latest-landed-card.md
  // A card in progress keeps the row from being a quiet one-liner, which counts its landed cards as Compact does.
  const busy = card("r1", "refine");
  const at = (c: CardSummary, landedAt: string | null): CardSummary => ({ ...c, landedAt });
  const dated = [
    at(card("d1", "done"), "2026-12-01T10:00:00.000Z"),
    at(card("d2", "done"), "2026-12-03T10:00:00.000Z"),
    at(card("d3", "done"), "2026-12-02T10:00:00.000Z"),
  ];
  const stripTitles = () =>
    within(screen.getByRole("group", { name: "flux, landed" }))
      .getAllByRole("button")
      .map((b) => b.textContent)
      .filter((t) => t?.startsWith("Card"));

  it("shows only the newest landed card in Done, with '+2' after it for the rest", () => {
    render(row([...dated, busy]));
    const done = screen.getByRole("group", { name: "flux, Done" });
    expect(within(done).getByText("Card d2")).toBeInTheDocument();
    expect(within(done).queryByText("Card d1")).toBeNull();
    expect(within(done).queryByText("Card d3")).toBeNull();
    const more = within(done).getByRole("button", { name: "2 more landed" });
    expect(more).toHaveTextContent("+2");
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: "flux, landed" })).toBeNull();
  });

  it("opens the other landed cards in the Done cell under '+2', newest first, and closes them again", async () => {
    render(row([...dated, busy]));
    const more = screen.getByRole("button", { name: "2 more landed" });
    await userEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("group", { name: "flux, landed" });
    expect(list).toHaveAttribute("id", more.getAttribute("aria-controls"));
    // In the cell, under the toggle: the board scrolls sideways, so a strip from the row's start would open out of view.
    expect(screen.getByRole("group", { name: "flux, Done" }).contains(list)).toBe(true);
    expect(more.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(stripTitles()).toEqual(["Card d3", "Card d1"]);
    await userEvent.click(more);
    expect(screen.queryByRole("group", { name: "flux, landed" })).toBeNull();
  });

  it("shows a lone landed card with no '+' button", () => {
    render(row([card("d1", "done"), busy]));
    expect(within(screen.getByRole("group", { name: "flux, Done" })).getByText("Card d1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /landed/ })).toBeNull();
  });

  it("never opens the list by itself: down to one landed card it closes, and the next landing leaves it closed", async () => {
    const { rerender } = render(row([...dated, busy]));
    await userEvent.click(screen.getByRole("button", { name: "2 more landed" }));
    rerender(row([dated[1]!, busy]));
    expect(screen.queryByRole("group", { name: "flux, landed" })).toBeNull();
    rerender(row([...dated, busy]));
    expect(screen.getByRole("button", { name: "2 more landed" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: "flux, landed" })).toBeNull();
  });

  it("closes the list on a switch to Compact, so its strip doesn't open by itself", async () => {
    const { rerender } = render(row([...dated, busy]));
    await userEvent.click(screen.getByRole("button", { name: "2 more landed" }));
    rerender(row([...dated, busy], true));
    expect(screen.getByRole("button", { name: "3 landed" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: "flux, landed" })).toBeNull();
  });

  it("puts cards with no landing time after the dated ones, the later in board order first", async () => {
    render(row([...landed, at(card("d4", "done"), "2026-12-01T10:00:00.000Z"), busy]));
    expect(within(screen.getByRole("group", { name: "flux, Done" })).getByText("Card d4")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "3 more landed" }));
    expect(stripTitles()).toEqual(["Card d3", "Card d2", "Card d1"]);
  });
});

describe("ProjectRow, project color", () => {
  const tiles = () => [...document.querySelectorAll("article")].map((t) => t.getAttribute("data-project-color"));
  const pink = { ...project, color: "pink" as const };

  it("gives no tile its project's color, and the heading its dot", () => {
    const { container } = render(<ProjectRow {...row([card("r1", "refine"), card("d1", "done")]).props} project={pink} />);
    expect(tiles()).toEqual([null, null]);
    expect(container.querySelector("h2 [data-project-color]")).toHaveAttribute("data-project-color", "pink");
  });

  it("does the same in Compact, and in its landed strip", async () => {
    render(<ProjectRow {...row([card("r1", "refine"), card("d1", "done")], true).props} project={pink} />);
    expect(tiles()).toEqual([null]);
    await userEvent.click(screen.getByRole("button", { name: "1 landed" }));
    expect(tiles()).toEqual([null, null]);
  });
});

describe("ProjectRow, opening a card from its tile", () => {
  it("opens from a tile's badge, in By lane and in Compact", async () => {
    const onOpen = vi.fn();
    const r = card("r1", "refine");
    const { unmount } = render(row([r], false, onOpen));
    await userEvent.click(screen.getByText("Needs you"));
    expect(onOpen).toHaveBeenCalledWith(r);
    unmount();
    onOpen.mockClear();
    render(row([r], true, onOpen));
    await userEvent.click(screen.getByRole("img", { name: "Needs you" }));
    expect(onOpen).toHaveBeenCalledWith(r);
  });

  it("opens from a tile in Compact's opened landed strip, away from its title", async () => {
    const onOpen = vi.fn();
    render(row(landed, true, onOpen));
    await userEvent.click(screen.getByRole("button", { name: "3 landed" }));
    const tile = within(screen.getByRole("group", { name: "flux, landed" })).getByText("Card d1").closest("article")!;
    await userEvent.click(tile);
    expect(onOpen).toHaveBeenCalledWith(landed[0]);
  });
});

describe("ProjectRow, Ideas shows two", () => {
  const ideas = (n: number) => Array.from({ length: n }, (_, i) => card(`i${i + 1}`, "ideas"));
  const busy = card("r1", "refine");
  // An idea whose card is on main: it needs you.
  const lit = (id: string): CardSummary => ({ ...card(id, "ideas"), waitsFor: [{ id: "x", title: "X", lane: "done", landed: true, project: null }] as CardSummary["waitsFor"] });
  const cell = () => screen.getByRole("group", { name: "flux, Ideas" });

  it("shows the oldest two and a +N toggle, then all of them in place, then two again", async () => {
    render(row([busy, ...ideas(5)]));
    expect(within(cell()).getAllByRole("article")).toHaveLength(2);
    const more = within(cell()).getByRole("button", { name: "3 more ideas" });
    expect(more).toHaveTextContent("+3");
    expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(within(cell()).getAllByRole("article").map((a) => a.textContent)).toHaveLength(5);
    await userEvent.click(more);
    expect(within(cell()).getAllByRole("article")).toHaveLength(2);
  });

  it("keeps Add an idea last, after the toggle", () => {
    render(row([busy, ...ideas(4)]));
    const kids = [...cell().children];
    const add = screen.getByLabelText("Add an idea to flux");
    const toggle = screen.getByRole("button", { name: "2 more ideas" });
    expect(kids.indexOf(add.closest("form")!)).toBe(kids.length - 1);
    expect(kids.indexOf(toggle)).toBe(kids.length - 2);
  });

  it("always shows an idea that needs you, even past two", () => {
    render(<MemoryRouter>{row([...ideas(3), lit("l1"), lit("l2"), lit("l3")])}</MemoryRouter>);
    expect(within(cell()).getAllByRole("article")).toHaveLength(3);
    expect(within(cell()).getByRole("button", { name: "3 more ideas" })).toBeInTheDocument();
  });

  it("has no toggle for two ideas or fewer", () => {
    render(row([busy, ...ideas(2)]));
    expect(screen.queryByRole("button", { name: /more ideas/ })).toBeNull();
  });
});

describe("ProjectRow, a quiet project", () => {
  const busy = card("r1", "refine");
  const ideas = [card("i1", "ideas"), card("i2", "ideas")];
  const lit: CardSummary = { ...card("l1", "ideas"), waitsFor: [{ id: "x", title: "X", lane: "done", landed: true, project: null }] as CardSummary["waitsFor"] };

  it("is one line: its name and Chat, no path, and its ideas as one toggle", () => {
    render(row(ideas));
    expect(screen.getByRole("heading", { name: "flux" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chat" })).toBeInTheDocument();
    expect(screen.queryByText("~/work/flux")).toBeNull();
    const toggle = screen.getByRole("button", { name: "2 ideas" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.queryByLabelText("Add an idea to flux")).toBeNull();
  });

  it("says '1 idea' for one", () => {
    render(row([ideas[0]!]));
    expect(screen.getByRole("button", { name: "1 idea" })).toBeInTheDocument();
  });

  it("opens to the full row, and closes again", async () => {
    render(row(ideas));
    const toggle = screen.getByRole("button", { name: "2 ideas" });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getByLabelText("Add an idea to flux")).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("is one line again once its last idea is gone, with no toggle left to close it", async () => {
    const landed = [card("d1", "done")];
    const { rerender } = render(row([ideas[0]!, ...landed]));
    await userEvent.click(screen.getByRole("button", { name: "1 idea" }));
    expect(screen.getByText("Card d1")).toBeInTheDocument();
    rerender(row(landed));
    expect(screen.queryByText("Card d1")).toBeNull();
    rerender(row([ideas[1]!, ...landed]));
    expect(screen.getByRole("button", { name: "1 idea" })).toHaveAttribute("aria-expanded", "false");
  });

  it("has the Add an idea field as its line when there are no ideas", () => {
    render(row([card("d1", "done")]));
    expect(screen.getByLabelText("Add an idea to flux")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ideas?$/ })).toBeNull();
  });

  it("counts its landed cards as Compact does", () => {
    render(row([card("d1", "done"), card("d2", "done")]));
    expect(screen.getByRole("button", { name: "2 landed" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Card d1")).toBeNull();
  });

  it("is not quiet with a card in progress or an idea that needs you", () => {
    const { unmount } = render(row([busy, ...ideas]));
    expect(screen.queryByRole("button", { name: "2 ideas" })).toBeNull();
    expect(screen.getByText("Card r1")).toBeInTheDocument();
    unmount();
    render(<MemoryRouter>{row([lit, ideas[0]!])}</MemoryRouter>);
    expect(screen.queryByRole("button", { name: /^\d ideas?$/ })).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });
});
