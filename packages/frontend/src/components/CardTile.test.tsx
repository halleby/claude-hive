import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardSummary } from "@hive/shared";
import { api } from "../api/client";
import { binned } from "./binFixtures";
import { CardTile } from "./CardTile";
import { waitProject } from "./waitFixtures";

const base: CardSummary = {
  id: "c1",
  projectId: "p1",
  title: "Seed price history",
  lane: "ideas",
  state: "needs-you",
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
};

describe("CardTile", () => {
  it("shows the Needs you pill, and no error", () => {
    render(<CardTile card={{ ...base, lane: "refine" }} />);
    expect(screen.getByText("Needs you")).toHaveAttribute("data-tone", "needs-you");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows no badge for an idea: it waits for Start, not for an answer", () => {
    render(<CardTile card={base} />);
    expect(screen.queryByText("Needs you")).toBeNull();
  });

  it("shows no badge for a landed card", () => {
    render(<CardTile card={{ ...base, lane: "done" }} />);
    expect(screen.queryByText("Needs you")).toBeNull();
  });

  // docs/changelog/2026-12-23-dropped-shows-in-words.md
  it("says Dropped in words under every Card state mark, in Compact too", () => {
    const dropped = { ...base, lane: "done" as const, dropped: { at: "2026-12-23T10:00:00.000Z", from: "check" as const, branchesGone: null } };
    const { rerender } = render(<CardTile card={dropped} />);
    expect(screen.getByText("Dropped")).not.toHaveAttribute("data-card-mark");
    rerender(<CardTile compact card={dropped} />);
    expect(screen.getByText("Dropped")).not.toHaveAttribute("data-card-mark");
  });

  it("shows the Working pill", () => {
    render(<CardTile card={{ ...base, lane: "refine", state: "working" }} />);
    expect(screen.getByText("Working")).toHaveAttribute("data-tone", "working");
  });

  it("carries its state as data-state for the rail: none on an idea, done once landed", () => {
    const { container, rerender } = render(<CardTile card={{ ...base, lane: "refine" }} />);
    const tile = () => container.querySelector("article")!;
    expect(tile()).toHaveAttribute("data-state", "needs-you");
    rerender(<CardTile card={{ ...base, lane: "build", state: "working" }} />);
    expect(tile()).toHaveAttribute("data-state", "working");
    rerender(<CardTile card={base} />);
    expect(tile()).not.toHaveAttribute("data-state");
    rerender(<CardTile card={{ ...base, lane: "done" }} />);
    expect(tile()).toHaveAttribute("data-state", "done");
    rerender(<CardTile compact card={{ ...base, lane: "refine" }} />);
    expect(tile()).toHaveAttribute("data-state", "needs-you");
  });

  it("shows the queue place beside the Working pill, and nothing when not queued", () => {
    const queued = { ...base, lane: "ship" as const, state: "working" as const, queuePlace: 2 };
    const { rerender } = render(<CardTile card={queued} />);
    expect(screen.getByText("Working")).toBeInTheDocument();
    expect(screen.getByText("Queued · 2nd")).toBeInTheDocument();
    rerender(<CardTile card={{ ...queued, queuePlace: null, waiting: null }} />);
    expect(screen.queryByText(/Queued/)).toBeNull();
  });

  it("says it waits for the limit, with the hourglass and the reset in mono, and still opens the card", () => {
    const onOpen = vi.fn();
    const waiting = { kind: "limit", name: "5-hour limit", resetsAt: new Date(Date.now() + 60_000).toISOString() } as const;
    const { container, rerender } = render(<CardTile onOpen={onOpen} card={{ ...base, lane: "build", state: "working", waiting }} />);
    const line = () => container.querySelector('p[class*="waiting"]');
    expect(line()).toHaveTextContent(/^Waiting for the limit · resets (.+ )?\d\d:\d\d$/);
    expect(line()!.querySelector('svg[data-icon="badges.limit-wait"]')).not.toBeNull();
    expect(line()!.querySelector('[class*="time"]')).toHaveTextContent(/^\d\d:\d\d$/);
    fireEvent.click(screen.getByText(/^Waiting for the limit/));
    expect(onOpen).toHaveBeenCalledTimes(1);
    rerender(<CardTile card={{ ...base, lane: "build", state: "working", waiting: { ...waiting, resetsAt: null } }} />);
    expect(line()).toHaveTextContent(/^Waiting for the limit$/);
    expect(line()!.querySelector('svg[data-icon="badges.limit-wait"]')).not.toBeNull();
    rerender(<CardTile card={{ ...base, lane: "build", state: "working" }} />);
    expect(screen.queryByText(/Waiting for the limit/)).toBeNull();
    expect(container.querySelector('svg[data-icon="badges.limit-wait"]')).toBeNull();
  });

  it("puts the queue place in a Compact badge's title and name", () => {
    render(<CardTile compact card={{ ...base, lane: "ship", state: "working", queuePlace: 2 }} />);
    const badge = screen.getByRole("img", { name: "Working · Queued · 2nd" });
    expect(badge).toHaveAttribute("title", "Working · Queued · 2nd");
    expect(screen.queryByText("Queued · 2nd")).toBeNull();
  });

  it("shows the move error", () => {
    render(<CardTile card={{ ...base, moveError: "fatal: 'hive/x' already exists" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("fatal: 'hive/x' already exists");
  });

  it("is draggable only in Ideas, and opens in every lane, Ideas too", () => {
    const onDragStart = vi.fn();
    const onOpen = vi.fn();
    const { container, rerender } = render(<CardTile card={base} onDragStart={onDragStart} onOpen={onOpen} />);
    expect(container.querySelector("article")).toHaveAttribute("draggable", "true");
    fireEvent.click(screen.getByRole("button", { name: "Seed price history" }));
    expect(onOpen).toHaveBeenCalledWith(base);
    rerender(<CardTile card={{ ...base, lane: "refine" }} onDragStart={onDragStart} />);
    expect(container.querySelector("article")).toHaveAttribute("draggable", "false");
    expect(screen.getByRole("button", { name: "Seed price history" })).toBeInTheDocument();
  });

  it("opens in Spec and Plan", () => {
    const { rerender } = render(<CardTile card={{ ...base, lane: "spec" }} />);
    expect(screen.getByRole("button", { name: "Seed price history" })).toBeInTheDocument();
    rerender(<CardTile card={{ ...base, lane: "plan", state: "working" }} />);
    expect(screen.getByText("Working")).toBeInTheDocument();
  });

  it("shows a Mockup card's state badge", () => {
    render(<CardTile card={{ ...base, lane: "mockup", state: "working" }} />);
    expect(screen.getByText("Working")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Seed price history" })).toBeInTheDocument();
  });

  it("isn't draggable where nothing can be dropped (By project gives no onDragStart)", () => {
    const { container } = render(<CardTile card={base} />);
    expect(container.querySelector("article")).toHaveAttribute("draggable", "false");
  });

  describe("Start", () => {
    it("shows on an idea only, and only when the board gives onStart", () => {
      const onStart = vi.fn().mockResolvedValue(undefined);
      const { rerender } = render(<CardTile card={base} />);
      expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
      rerender(<CardTile card={base} onStart={onStart} />);
      // Outlined: what's filled on the board is a card that needs you.
      expect(screen.getByRole("button", { name: "Start" })).toHaveAttribute("data-variant", "secondary");
      expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
      rerender(<CardTile card={{ ...base, lane: "refine" }} onStart={onStart} />);
      expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    });

    it("starts the idea, and is disabled while the move runs", async () => {
      let finish = () => {};
      const onStart = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
      render(<CardTile card={base} onStart={onStart} />);
      await userEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }));
      expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
      await act(async () => finish());
      expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
    });

    it("sits before the badge row's Delete", () => {
      render(<CardTile card={base} onStart={vi.fn()} />);
      const buttons = screen.getAllByRole("button").map((b) => b.textContent);
      expect(buttons.indexOf("Start")).toBeLessThan(buttons.indexOf("Delete"));
    });
  });

  it("shows the lane's name, with a strip screen readers skip, only when asked", () => {
    const { container, rerender } = render(<CardTile card={{ ...base, lane: "build", state: "working" }} />);
    expect(screen.queryByText("Build")).toBeNull();
    rerender(<CardTile card={{ ...base, lane: "build", state: "working" }} showLane />);
    expect(screen.getByText("Build")).toBeInTheDocument();
    const strip = container.querySelector("ol");
    expect(strip).toHaveAttribute("aria-hidden", "true");
    const statuses = [...strip!.querySelectorAll("li")].map((li) => li.getAttribute("data-status"));
    expect(statuses).toEqual(["past", "past", "past", "past", "past", "current", "future", "future", "future", "future"]);
  });

  describe("Delete", () => {
    afterEach(() => vi.restoreAllMocks());

    it("asks first, naming what goes, then deletes", async () => {
      const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
      const onDeleted = vi.fn();
      render(<CardTile card={{ ...base, lane: "build" }} onDeleted={onDeleted} />);
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(screen.getByText("Delete this card and its branch? Work that isn't on main is lost.")).toBeInTheDocument();
      expect(deleted).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(deleted).toHaveBeenCalledWith("c1", []);
      expect(onDeleted).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }));
    });

    it("says less for an idea and a landed card", async () => {
      const { rerender } = render(<CardTile card={base} />);
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(screen.getByText("Delete this idea?")).toBeInTheDocument();
      rerender(<CardTile card={{ ...base, lane: "done" }} />);
      expect(screen.getByText("Delete this card's history? Its commit on main stays.")).toBeInTheDocument();
    });

    it("closes on Cancel or Escape with nothing done, and shows a refusal", async () => {
      const deleted = vi.spyOn(api, "deleteCard").mockRejectedValue(new Error("Wait for the landing to finish."));
      render(<CardTile card={{ ...base, lane: "ship" }} />);
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByText(/Delete this card and its branch/)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByText(/Delete this card and its branch/)).not.toBeInTheDocument();
      expect(deleted).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Wait for the landing to finish.");
    });

    it("isn't draggable while asking", async () => {
      const { container } = render(<CardTile card={base} onDragStart={vi.fn()} />);
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(container.querySelector("article")).toHaveAttribute("draggable", "false");
    });
  });
});

describe("CardTile, compact", () => {
  it("shows a needs-you pill as its mark alone, named and titled 'Needs you'", () => {
    render(<CardTile compact card={{ ...base, lane: "refine" }} />);
    const badge = screen.getByRole("img", { name: "Needs you" });
    expect(badge).toHaveTextContent("");
    expect(badge).toHaveAttribute("data-mark-only");
    expect(badge).toHaveAttribute("data-tone", "needs-you");
    expect(badge).toHaveAttribute("title", "Needs you");
    expect(screen.queryByText("Needs you")).toBeNull();
  });

  it("shows the working mark for working, and a Mockup card's state like any other lane's", () => {
    const { rerender } = render(<CardTile compact card={{ ...base, lane: "refine", state: "working" }} />);
    expect(screen.getByRole("img", { name: "Working" })).toHaveAttribute("data-tone", "working");
    rerender(<CardTile compact card={{ ...base, lane: "mockup" }} />);
    expect(screen.getByRole("img", { name: "Needs you" })).toHaveAttribute("data-tone", "needs-you");
  });

  it("carries the full title as its title and keeps it as the button's name", () => {
    const { container } = render(<CardTile compact card={base} />);
    const button = screen.getByRole("button", { name: "Seed price history" });
    expect(button).toHaveAttribute("title", "Seed price history");
    expect(container.querySelector("article")).toHaveAttribute("data-compact");
  });

  it("still starts and deletes an idea, and shows its move error", async () => {
    const onStart = vi.fn().mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
    render(<CardTile compact card={{ ...base, moveError: "no worktree" }} onStart={onStart} onDeleted={onDeleted} />);
    expect(screen.getByRole("alert")).toHaveTextContent("no worktree");
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Delete this idea?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleted).toHaveBeenCalledWith("c1", []);
    expect(onDeleted).toHaveBeenCalled();
    deleted.mockRestore();
  });

  it("without compact has no data-compact and no title attribute", () => {
    const { container } = render(<CardTile card={base} />);
    expect(container.querySelector("article")).not.toHaveAttribute("data-compact");
    expect(screen.getByRole("button", { name: "Seed price history" })).not.toHaveAttribute("title");
  });
});

describe("CardTile, project color", () => {
  it("never draws its project's color, in either size: that's the dot by the project's name, which a tile sits under", () => {
    const { container, rerender } = render(<CardTile card={{ ...base, lane: "refine" }} />);
    expect(container.querySelector("article")).not.toHaveAttribute("data-project-color");
    expect(container.querySelector("[data-project-color]")).toBeNull();
    rerender(<CardTile compact card={{ ...base, lane: "refine" }} />);
    expect(container.querySelector("[data-project-color]")).toBeNull();
  });
});

describe("CardTile, opening from anywhere on the tile", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.getSelection()?.removeAllRanges();
  });

  it("opens from the article, the badge, the queue label, the lane line, the error line and a Compact badge", () => {
    const onOpen = vi.fn();
    const working = { ...base, lane: "ship" as const, state: "working" as const, queuePlace: 2, moveError: "no worktree" };
    const { container, unmount } = render(<CardTile card={working} onOpen={onOpen} showLane />);
    fireEvent.click(container.querySelector("article")!);
    fireEvent.click(screen.getByText("Working"));
    fireEvent.click(screen.getByText("Queued · 2nd"));
    fireEvent.click(screen.getByText("Ship"));
    fireEvent.click(screen.getByRole("alert"));
    expect(onOpen).toHaveBeenCalledTimes(5);
    expect(onOpen).toHaveBeenCalledWith(working);
    unmount();
    onOpen.mockClear();
    render(<CardTile compact card={{ ...base, lane: "refine" }} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("img", { name: "Needs you" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("opens once from the title", () => {
    const onOpen = vi.fn();
    render(<CardTile card={base} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: "Seed price history" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("leaves Start, Delete and the delete question alone", async () => {
    const onOpen = vi.fn();
    const onStart = vi.fn().mockResolvedValue(undefined);
    const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
    render(<CardTile card={base} onOpen={onOpen} onStart={onStart} />);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onStart).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByText("Delete this idea?"));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleted).toHaveBeenCalledWith("c1", []);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("doesn't open when the click ends a selection on the tile, and does for one elsewhere", () => {
    const onOpen = vi.fn();
    render(<CardTile card={{ ...base, moveError: "fatal: boom" }} onOpen={onOpen} />);
    const range = document.createRange();
    range.selectNodeContents(screen.getByRole("alert"));
    window.getSelection()!.addRange(range);
    fireEvent.click(screen.getByRole("alert"));
    expect(onOpen).not.toHaveBeenCalled();
    window.getSelection()!.removeAllRanges();

    const outside = document.createElement("p");
    outside.textContent = "elsewhere";
    document.body.appendChild(outside);
    const other = document.createRange();
    other.selectNodeContents(outside);
    window.getSelection()!.addRange(other);
    fireEvent.click(screen.getByRole("alert"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    outside.remove();
  });

  it("marks a tile that opens with data-opens, alongside data-draggable", () => {
    const { container, rerender } = render(<CardTile card={base} />);
    const tile = () => container.querySelector("article")!;
    expect(tile()).not.toHaveAttribute("data-opens");
    expect(() => fireEvent.click(tile())).not.toThrow();
    rerender(<CardTile card={base} onOpen={vi.fn()} onDragStart={vi.fn()} />);
    expect(tile()).toHaveAttribute("data-opens");
    expect(tile()).toHaveAttribute("data-draggable");
  });
});

describe("CardTile's icons", () => {
  it("draws the start icon on Start, which keeps its name", () => {
    render(<CardTile card={base} onStart={vi.fn().mockResolvedValue(undefined)} />);
    const start = screen.getByRole("button", { name: "Start" });
    expect(start.querySelector('svg[data-icon="laneActions.start"]')).not.toBeNull();
    expect(start).toHaveTextContent(/^Start$/);
  });

  it("draws the working loader in a Compact mark-only pill, still named Working", () => {
    render(<CardTile compact card={{ ...base, lane: "build", state: "working" }} />);
    const pill = screen.getByRole("img", { name: "Working" });
    expect(pill.querySelector('svg[data-icon="badges.working"]')).not.toBeNull();
  });

  it("draws the working loader in a Compact queued pill, named with its place", () => {
    render(<CardTile compact card={{ ...base, lane: "ship", state: "working", queuePlace: 2 }} />);
    const pill = screen.getByRole("img", { name: "Working · Queued · 2nd" });
    expect(pill.querySelector('svg[data-icon="badges.working"]')).not.toBeNull();
  });
});

describe("CardTile, an idea that waits for another card", () => {
  afterEach(() => vi.restoreAllMocks());
  const waiting: CardSummary = { ...base, waitsFor: [{ id: "w1", title: "Phase 1", lane: "build", project: null }] };
  const tile = (card: CardSummary, extra: Partial<React.ComponentProps<typeof CardTile>> = {}) => (
    <MemoryRouter>
      <CardTile card={card} onStart={async () => {}} onDragStart={() => {}} {...extra} />
    </MemoryRouter>
  );

  it("lists what it waits for under Waits for, linking the card, with the whole title in its tooltip and its lane at the right edge", () => {
    const { container } = render(tile(waiting));
    expect(screen.getByText(/^Waits for/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Phase 1" });
    expect(link).toHaveAttribute("href", "/cards/w1");
    expect(link.closest("[title]")).toHaveAttribute("title", "Phase 1");
    expect(link.closest("li")).toHaveTextContent("Build");
    expect(container.querySelector('p svg[data-icon="badges.waits-for"]')).not.toBeNull();
    expect(screen.queryByText("Needs you")).toBeNull();
  });

  it("greys Start with the reason as its tooltip, and can't be dragged", () => {
    const { container } = render(tile(waiting));
    const start = screen.getByRole("button", { name: "Start" });
    expect(start).toBeDisabled();
    expect(start).toHaveAttribute("title", "Start waits until “Phase 1” is on main.");
    expect(container.querySelector("article")).toHaveAttribute("draggable", "false");
  });

  it("is ready once the card is on main: the done circle and its line, the Needs you pill, Start enabled, draggable", () => {
    const { container } = render(tile({ ...waiting, waitsFor: [{ id: "w1", title: "Phase 1", lane: "done", project: null }] }));
    const line = container.querySelector("p[data-ready]")!;
    expect(line).toHaveTextContent(/^Phase 1 is on main$/);
    expect(line.querySelector('svg[data-icon="lanes.done"]')).not.toBeNull();
    expect(screen.getByText("Needs you").closest("span")!.querySelector('svg[data-icon="badges.needs-you"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
    expect(container.querySelector("article")).toHaveAttribute("draggable", "true");
  });

  it("says the card it waited for is on main when that card is gone", () => {
    const { container } = render(tile({ ...waiting, waitsFor: [{ id: "w1", title: null, lane: null, project: null }] }));
    expect(screen.getByText("The card it waited for is on main")).toBeInTheDocument();
    expect(container.querySelector('p[data-ready] svg[data-icon="lanes.done"]')).not.toBeNull();
  });

  describe("waiting for several cards", () => {
    const flux = waitProject("p1", "flux");
    const kit = waitProject("p2", "clau-appkit");
    const three: CardSummary = {
      ...base,
      waitsFor: [
        { id: "a", title: "Phase 1", lane: "build", project: flux },
        { id: "b", title: "Screens paint their own ground", lane: "check", project: kit },
        { id: "c", title: "New kit parts", lane: "done", project: kit },
      ],
    };

    it("counts the cards and those on main, and lists each with its lane or on main", () => {
      render(tile(three));
      expect(screen.getByText("Waits for 3 cards · 1 on main")).toBeInTheDocument();
      const items = screen.getAllByRole("listitem");
      expect(items).toHaveLength(3);
      expect(items[0]).toHaveTextContent("Phase 1");
      expect(items[0]).toHaveTextContent("Build");
      expect(items[2]).toHaveTextContent("on main");
    });

    it("shows a project only for a card of another project", () => {
      render(tile(three));
      const items = screen.getAllByRole("listitem");
      expect(items[0]).not.toHaveTextContent("flux");
      expect(items[1]).toHaveTextContent("clau-appkit · Screens paint their own ground");
    });

    it("says nothing about main when none has landed, and greys Start with every missing card", () => {
      render(tile({ ...three, waitsFor: three.waitsFor.slice(0, 2) }));
      expect(screen.getByText("Waits for 2 cards")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start" })).toHaveAttribute(
        "title", "Start waits until “Phase 1” and “Screens paint their own ground” are on main.",
      );
    });

    it("is ready once all are on main, in the words for several", () => {
      const done = three.waitsFor.map((link) => ({ ...link, lane: "done" as const }));
      render(tile({ ...three, waitsFor: done }));
      expect(screen.getByText("All 3 cards it waited for are on main")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
    });

    it("reads a deleted card inside the list as A deleted card, on main", () => {
      render(tile({ ...three, waitsFor: [three.waitsFor[0]!, { id: "x", title: null, lane: null, project: null }] }));
      expect(screen.getAllByRole("listitem")[1]).toHaveTextContent("A deleted card");
      expect(screen.getAllByRole("listitem")[1]).toHaveTextContent("on main");
    });

    it("names the ideas that go and the ones that stay in the delete question, and sends only the first", async () => {
      const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
      const deletedWith = {
        goes: [{ id: "i2", title: "Phase 2", through: null, project: flux }],
        stays: [{ id: "o1", title: "Claurity goes live", through: null, project: kit }],
      };
      render(tile({ ...base, lane: "build" }, { deletedWith }));
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(screen.getByText(/This idea waits for it, and is deleted too:/)).toBeInTheDocument();
      expect(screen.getByText("This idea in another project stays, and no longer waits for it:")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(deleted).toHaveBeenCalledWith("c1", ["i2"]);
    });
  });

  it("lists a chain of two in the delete question, marks the one that waits through another, and sends their ids", async () => {
    const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
    const chain = [
      { id: "i2", title: "Phase 2", through: null },
      { id: "i3", title: "Phase 3", through: { id: "i2", title: "Phase 2" } },
    ];
    render(tile({ ...base, lane: "build" }, { deletedWith: { goes: chain, stays: [] } }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText(/These 2 ideas wait for it, and are deleted too:/)).toBeInTheDocument();
    expect(screen.getByText("Phase 2")).toBeInTheDocument();
    expect(screen.getByText("Phase 3 (waits for Phase 2)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleted).toHaveBeenCalledWith("c1", ["i2", "i3"]);
  });

  it("says one idea in the singular", async () => {
    render(tile({ ...base, lane: "build" }, { deletedWith: { goes: [{ id: "i2", title: "Phase 2", through: null }], stays: [] } }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText(/This idea waits for it, and is deleted too:/)).toBeInTheDocument();
  });
});

describe("CardTile, paused", () => {
  const paused: CardSummary = {
    ...base,
    lane: "build",
    state: "paused",
    paused: { since: "2026-12-04T14:02:00", stopped: null, leftQueue: false },
  };

  afterEach(() => vi.useRealTimers());

  it("shows the Paused pill, its state, and 'Paused since' under the track, with no Pause button", () => {
    // The time reads as a day-less clock only on the fixture's own day, so pin "now" to it.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T15:00:00"));
    const { container } = render(<CardTile card={paused} />);
    expect(screen.getByText("Paused")).toHaveAttribute("data-tone", "paused");
    expect(container.querySelector("article")).toHaveAttribute("data-state", "paused");
    expect(container.querySelector("article")?.textContent).toMatch(/Paused since \d/);
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("says the card's own stub is paused", () => {
    const { container } = render(<CardTile card={paused} />);
    expect(container.querySelector("ol")).toHaveAttribute("title", expect.stringContaining("paused"));
    expect(container.querySelector('li[data-state="paused"]')).not.toBeNull();
  });
});

describe("CardTile, Open the mockup", () => {
  const link = { kind: "link" as const, url: "https://claude.ai/design/x" };
  const withMockup = (lane: CardSummary["lane"], current: typeof link | null): CardSummary => ({
    ...base, lane, mockup: { folder: "docs/mockups/c1", current },
  });

  it("shows on a Mockup card with a mockup", () => {
    render(<CardTile card={withMockup("mockup", link)} />);
    expect(screen.getByRole("link", { name: "Open the mockup ↗" })).toHaveAttribute("href", link.url);
  });

  it("shows nothing without a named mockup, or in another lane", () => {
    const { rerender } = render(<CardTile card={withMockup("mockup", null)} />);
    expect(screen.queryByRole("link", { name: "Open the mockup ↗" })).toBeNull();
    rerender(<CardTile card={withMockup("build", link)} />);
    expect(screen.queryByRole("link", { name: "Open the mockup ↗" })).toBeNull();
  });

  it("opens the mockup and not the card on a click", () => {
    const onOpen = vi.fn();
    render(<CardTile card={withMockup("mockup", link)} onOpen={onOpen} />);
    const anchor = screen.getByRole("link", { name: "Open the mockup ↗" });
    anchor.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(anchor);
    expect(onOpen).not.toHaveBeenCalled();
  });
});
