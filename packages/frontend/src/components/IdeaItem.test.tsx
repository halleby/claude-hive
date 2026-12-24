import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardSummary, ProjectIdea, ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { binned } from "./binFixtures";
import { IdeaItem, type IdeaMode } from "./IdeaItem";

afterEach(() => vi.restoreAllMocks());
beforeEach(() => {
  vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [] });
});

const inP1 = { id: "p1", name: "flux", color: "blue", icon: "bee" } as const;
const project = { id: "p1", name: "flux", path: "/r/p1", trustWarning: false, color: "blue" } as ProjectSummary;
const card = (extra: Partial<CardSummary> = {}) =>
  ({ id: "c1", projectId: "p1", title: "Bigger font", lane: "ideas", moveError: null, waitsFor: [], ...extra }) as CardSummary;
const idea = (extra: Partial<ProjectIdea> = {}, cardExtra: Partial<CardSummary> = {}): ProjectIdea => ({
  card: card(cardExtra),
  text: "Make it bigger.\nPer printer.",
  fromChat: null,
  ...extra,
});

function Harness({
  value,
  onStarted = () => {},
  onDeleted = () => {},
}: {
  value: ProjectIdea;
  onStarted?: (card: CardSummary) => void;
  onDeleted?: (id: string) => void;
}) {
  const [mode, setMode] = useState<IdeaMode>("view");
  return (
    <MemoryRouter>
      <ul>
        <IdeaItem idea={value} project={project} mode={mode} onMode={setMode} onStarted={onStarted} onDeleted={onDeleted} />
      </ul>
    </MemoryRouter>
  );
}

describe("IdeaItem", () => {
  it("links its title to the card and shows the whole text with its line breaks", () => {
    render(<Harness value={idea()} />);
    expect(screen.getByRole("link", { name: "Bigger font" })).toHaveAttribute("href", "/cards/c1");
    const text = screen.getByText(/Make it bigger/);
    expect(text.textContent).toBe("Make it bigger.\nPer printer.");
  });

  it("links the chat it came from only when there is one", () => {
    const { unmount } = render(<Harness value={idea()} />);
    expect(screen.queryByText(/From the chat/)).not.toBeInTheDocument();
    unmount();
    render(<Harness value={idea({ fromChat: { id: "ch1", title: "Fonts" } })} />);
    expect(screen.getByText(/From the chat/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fonts" })).toHaveAttribute("href", "/projects/p1/chat/ch1");
  });

  it("starts the idea with a move to Refine, greyed while it runs", async () => {
    let finish = (_: CardSummary) => {};
    const move = vi.spyOn(api, "moveCard").mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const onStarted = vi.fn();
    render(<Harness value={idea()} onStarted={onStarted} />);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(move).toHaveBeenCalledWith("c1", { lane: "refine" });
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
    const moved = card({ lane: "refine" });
    finish(moved);
    await vi.waitFor(() => expect(onStarted).toHaveBeenCalledWith(moved));
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("shows a failed Start, and a stored move error, on the idea", async () => {
    vi.spyOn(api, "moveCard").mockRejectedValue(new Error("Git said no"));
    const { unmount } = render(<Harness value={idea()} />);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText("Git said no")).toBeInTheDocument();
    unmount();
    render(<Harness value={idea({}, { moveError: "Worktree failed" })} />);
    expect(screen.getByText("Worktree failed")).toBeInTheDocument();
  });

  describe("waiting for another card", () => {
    const waiting = { waitsFor: [{ id: "w1", title: "Phase 1", lane: "build" as const, project: null }] };

    it("shows the Waits for line, greys Start with the reason under the actions, and has no badge", () => {
      render(<Harness value={idea({}, waiting)} />);
      expect(screen.getByText(/^Waits for/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Phase 1" })).toHaveAttribute("href", "/cards/w1");
      expect(screen.getByText("Build")).toBeInTheDocument();
      expect(screen.getByText(/^Waits for/).closest("p")!.querySelector('svg[data-icon="badges.waits-for"]')).not.toBeNull();
      expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
      expect(screen.getAllByText("Start waits until “Phase 1” is on main.")).toHaveLength(1);
      expect(screen.queryByText("Needs you")).toBeNull();
    });

    it("is ready, with the badge and Start enabled, once the card is on main", () => {
      render(<Harness value={idea({}, { waitsFor: [{ id: "w1", title: "Phase 1", lane: "done", project: null }] })} />);
      const line = screen.getByText(/is on main$/).closest("p")!;
      expect(line).toHaveTextContent(/^Phase 1 is on main$/);
      expect(line.querySelector('svg[data-icon="lanes.done"]')).not.toBeNull();
      expect(screen.getByText("Needs you")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
    });

    it("lists the chain in the delete question and sends its ids", async () => {
      const del = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
      const chain = [
        { id: "c2", title: "Two", through: null },
        { id: "c3", title: "Three", through: { id: "c2", title: "Two" } },
      ];
      function WithChain() {
        const [mode, setMode] = useState<IdeaMode>("delete");
        return (
          <MemoryRouter>
            <ul>
              <IdeaItem
                idea={idea({ deletedWith: { goes: chain, stays: [] } })}
                project={project} mode={mode} onMode={setMode} onStarted={() => {}} onDeleted={() => {}}
              />
            </ul>
          </MemoryRouter>
        );
      }
      render(<WithChain />);
      expect(screen.getByText(/These 2 ideas wait for it, and are deleted too:/)).toBeInTheDocument();
      expect(screen.getByText("Three (waits for Two)")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(del).toHaveBeenCalledWith("c1", ["c2", "c3"]);
    });

    it("saves the picks from Edit's Waits for, and sends an empty list once the last one is removed", async () => {
      vi.mocked(api.waitOptions).mockResolvedValue({
        options: [{ id: "w1", title: "Phase 1", lane: "build", loop: false, project: inP1 }],
      });
      const update = vi.spyOn(api, "updateIdea").mockResolvedValue(card());
      render(<Harness value={idea({}, waiting)} />);
      await userEvent.click(screen.getByRole("button", { name: "Edit" }));
      const picker = screen.getByRole("group", { name: "Waits for" });
      expect(within(picker).getByText("Phase 1")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      await userEvent.click(within(picker).getByRole("button", { name: "Remove Phase 1" }));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(update).toHaveBeenCalledWith("c1", { title: "Bigger font", text: "Make it bigger.\nPer printer.", waitsFor: [] });
    });

    it("follows the live list until the picks are touched, and compares them by id in any order", async () => {
      const two = [
        { id: "w1", title: "Phase 1", lane: "build" as const, project: null },
        { id: "w2", title: "Phase 2", lane: "build" as const, project: null },
      ];
      const { rerender } = render(<Harness value={idea({}, { waitsFor: [two[0]!] })} />);
      await userEvent.click(screen.getByRole("button", { name: "Edit" }));
      const picker = screen.getByRole("group", { name: "Waits for" });
      expect(within(picker).queryByText("Phase 2")).toBeNull();
      rerender(<Harness value={idea({}, { waitsFor: two })} />);
      expect(within(picker).getByText("Phase 2")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("closes only the open list on Escape, then Edit on the next", async () => {
      render(<Harness value={idea({}, waiting)} />);
      await userEvent.click(screen.getByRole("button", { name: "Edit" }));
      await userEvent.click(screen.getByRole("button", { name: "Add a card" }));
      expect(screen.getByLabelText("Find a card")).toHaveFocus();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByLabelText("Find a card")).toBeNull();
      expect(screen.getByRole("form", { name: "Edit this idea" })).toBeInTheDocument();
      // Focus outside the list: Escape still closes the list first.
      await userEvent.click(screen.getByRole("button", { name: "Add a card" }));
      screen.getByLabelText("Title").focus();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByLabelText("Find a card")).toBeNull();
      expect(screen.getByRole("form", { name: "Edit this idea" })).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("form", { name: "Edit this idea" })).toBeNull();
    });

    it("saves nothing on Enter in the search field", async () => {
      const update = vi.spyOn(api, "updateIdea").mockResolvedValue(card());
      render(<Harness value={idea({}, waiting)} />);
      await userEvent.click(screen.getByRole("button", { name: "Edit" }));
      await userEvent.type(screen.getByLabelText("Title"), "!");
      await userEvent.click(screen.getByRole("button", { name: "Add a card" }));
      await userEvent.type(screen.getByLabelText("Find a card"), "ph{Enter}");
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("Edit", () => {
    async function openEdit() {
      render(<Harness value={idea()} />);
      await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    }

    it("opens a Title field and an Idea box with the saved words", async () => {
      await openEdit();
      expect(screen.getByLabelText("Title")).toHaveValue("Bigger font");
      expect(screen.getByLabelText("Idea")).toHaveValue("Make it bigger.\nPer printer.");
    });

    it("greys Save until a field changed and both are filled", async () => {
      await openEdit();
      const save = screen.getByRole("button", { name: "Save" });
      expect(save).toBeDisabled();
      await userEvent.type(screen.getByLabelText("Title"), "!");
      expect(save).toBeEnabled();
      await userEvent.clear(screen.getByLabelText("Idea"));
      expect(save).toBeDisabled();
    });

    it("saves trimmed values on Enter in the box, and closes", async () => {
      const update = vi.spyOn(api, "updateIdea").mockResolvedValue(card());
      await openEdit();
      await userEvent.clear(screen.getByLabelText("Idea"));
      await userEvent.type(screen.getByLabelText("Idea"), "  New text {Enter}");
      expect(update).toHaveBeenCalledWith("c1", { title: "Bigger font", text: "New text", waitsFor: [] });
      await vi.waitFor(() => expect(screen.queryByLabelText("Idea")).not.toBeInTheDocument());
    });

    it("keeps the form and shows the error when saving fails", async () => {
      vi.spyOn(api, "updateIdea").mockRejectedValue(new Error("Disk full"));
      await openEdit();
      await userEvent.type(screen.getByLabelText("Title"), "!");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Disk full")).toBeInTheDocument();
      expect(screen.getByLabelText("Title")).toHaveValue("Bigger font!");
    });

    it("closes on Cancel and on Escape, saving nothing", async () => {
      const update = vi.spyOn(api, "updateIdea").mockResolvedValue(card());
      await openEdit();
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByLabelText("Idea")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Edit" }));
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByLabelText("Idea")).not.toBeInTheDocument();
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("Delete", () => {
    it("asks, then deletes with Deleting… while it runs", async () => {
      let finish = () => {};
      const del = vi.spyOn(api, "deleteCard").mockImplementation(() => new Promise((resolve) => (finish = () => resolve(binned()))));
      const onDeleted = vi.fn();
      render(<Harness value={idea()} onDeleted={onDeleted} />);
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(screen.getByText("Delete this idea?")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(del).toHaveBeenCalledWith("c1", []);
      expect(screen.getByRole("button", { name: "Deleting…" })).toBeDisabled();
      finish();
      await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledWith("c1"));
    });

    it("shows an error under the question", async () => {
      vi.spyOn(api, "deleteCard").mockRejectedValue(new Error("Busy"));
      render(<Harness value={idea()} />);
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(await screen.findByText("Busy")).toBeInTheDocument();
      expect(screen.getByText("Delete this idea?")).toBeInTheDocument();
    });

    it("closes on Cancel and on Escape, deleting nothing", async () => {
      const del = vi.spyOn(api, "deleteCard");
      render(<Harness value={idea()} />);
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByText("Delete this idea?")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByText("Delete this idea?")).not.toBeInTheDocument();
      expect(del).not.toHaveBeenCalled();
    });
  });
});

describe("IdeaItem's Start icon", () => {
  it("draws the start icon on Start, which keeps its name", () => {
    render(<Harness value={idea()} />);
    const start = screen.getByRole("button", { name: "Start" });
    expect(start.querySelector('svg[data-icon="laneActions.start"]')).not.toBeNull();
    expect(start).toHaveTextContent(/^Start$/);
  });
});

// docs/changelog/2026-12-23-file-list-with-at.md: an idea's Edit lists the card's files, its project's
// main, since an idea has no worktree.
describe("IdeaItem's @ list", () => {
  const FOUND = {
    entries: [{ path: "docs/CONCEPT.md", folder: false, hit: [0, 4] as [number, number] }],
    more: 0,
    from: "base" as const,
    projectName: "flux",
  };

  it("lists the card's files in Edit, and its Esc keeps Edit open", async () => {
    const files = vi.spyOn(api, "files").mockResolvedValue(FOUND);
    render(<Harness value={idea()} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.type(screen.getByLabelText("Idea"), " @conc");
    expect(files).toHaveBeenLastCalledWith({ cardId: "c1" }, "conc");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByLabelText("Idea")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByLabelText("Idea")).toBeNull();
  });

  it("lists the project's other cards after /hive:read", async () => {
    const read = vi.spyOn(api, "readableCards").mockResolvedValue({
      cards: [{ id: "aaaa1111", title: "Printer fonts", lane: "done", at: "2026-12-10T09:00:00.000Z" }],
    });
    render(<Harness value={idea()} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.type(screen.getByLabelText("Idea"), " /hive:read ");
    expect(await screen.findByRole("option", { name: /Printer fonts/ })).toBeInTheDocument();
    expect(read).toHaveBeenCalledWith({ cardId: "c1" });
  });
});
