import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileMatches, IdeaDraft } from "@hive/shared";
import { api } from "../api/client";
import { PhaseListForm } from "./PhaseListForm";
import { waitProject } from "./waitFixtures";

beforeEach(() => {
  vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [{ id: "k1", title: "Printer list", lane: "build", loop: false, project: waitProject("p1", "flux") }] });
});
afterEach(() => vi.restoreAllMocks());

const ready: IdeaDraft = {
  status: "ready", kind: "phases", title: "", text: "", reason: "",
  phases: [{ title: "Settings", text: "A page." }, { title: "Font", text: "Adjustable." }, { title: "Presets", text: "Saved sizes." }],
};

const titles = () => screen.getAllByLabelText(/^Title of phase/).map((el) => (el as HTMLInputElement).value);
const renderForm = (draft: IdeaDraft = ready, onChanged = () => {}) =>
  render(<PhaseListForm projectId="p1" chatId="c1" draft={draft} onChanged={onChanged} />);

describe("PhaseListForm", () => {
  it("shows the phases in order under a header, and 'Waits for phase N' on the later ones", () => {
    renderForm();
    expect(screen.getByText("Phases · 3")).toBeInTheDocument();
    expect(screen.getByText("Added as 3 ideas in this order, each waiting for the one before it to be on main.")).toBeInTheDocument();
    expect(titles()).toEqual(["Settings", "Font", "Presets"]);
    expect(screen.getByText("Waits for phase 1")).toBeInTheDocument();
    expect(screen.getByText("Waits for phase 2")).toBeInTheDocument();
    // Phase 1 has the picker, with no note.
    expect(screen.getByRole("group", { name: "Waits for" })).toBeInTheDocument();
    expect(screen.queryByText(/Pick the cards this idea builds on/)).not.toBeInTheDocument();
  });

  it("draws Move up, Move down and Remove with their icons, Add a phase and Add & start with theirs, and the later phases' wait with the link icon", () => {
    renderForm();
    const icon = (el: HTMLElement) => el.querySelector("svg")?.getAttribute("data-icon");
    const up = screen.getByRole("button", { name: "Move phase 2 up" });
    expect(icon(up)).toBe("controls.move-up");
    expect(up).toHaveTextContent("Move up");
    const down = screen.getByRole("button", { name: "Move phase 2 down" });
    expect(icon(down)).toBe("controls.move-down");
    expect(down).toHaveTextContent("Move down");
    expect(icon(screen.getByRole("button", { name: "Remove phase 2" }))).toBe("controls.remove");
    expect(icon(screen.getByRole("button", { name: "Add a phase" }))).toBe("controls.add");
    expect(icon(screen.getByRole("button", { name: "Add & start" }))).toBe("laneActions.start");
    expect(icon(screen.getByRole("button", { name: "Add" }))).toBeUndefined();
    for (const n of [1, 2]) {
      const waits = screen.getByText(`Waits for phase ${n}`).parentElement!;
      expect(waits.querySelector('svg[data-icon="badges.waits-for"]')).not.toBeNull();
    }
  });

  it("swaps phases with Move up and Move down, and greys them at the ends", async () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Move phase 1 up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move phase 3 down" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Move phase 1 down" }));
    expect(titles()).toEqual(["Font", "Settings", "Presets"]);
    await userEvent.click(screen.getByRole("button", { name: "Move phase 3 up" }));
    expect(titles()).toEqual(["Font", "Presets", "Settings"]);
  });

  it("greys Remove at one phase, and removes and adds phases", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Remove phase 2" }));
    expect(titles()).toEqual(["Settings", "Presets"]);
    await userEvent.click(screen.getByRole("button", { name: "Remove phase 1" }));
    expect(screen.getByText("Phases · 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove phase 1" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Add a phase" }));
    expect(screen.getByText("Phases · 2")).toBeInTheDocument();
  });

  it("greys Add and Add & start while a field is empty", async () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Add a phase" }));
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add & start" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Title of phase 4"), "Four");
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Idea of phase 4"), "Fourth.");
    expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
  });

  it("sends the phases in the shown order, with the pick, and refetches", async () => {
    const add = vi.spyOn(api, "addPhases").mockResolvedValue({ cards: [] });
    const onChanged = vi.fn();
    renderForm(ready, onChanged);
    await userEvent.click(screen.getByRole("button", { name: "Move phase 1 down" }));
    await userEvent.click(await screen.findByRole("button", { name: "Nothing" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Printer list" }));
    expect(screen.getByRole("button", { name: "Add & start" })).toBeDisabled();
    expect(screen.getByText("Add & start is greyed until then.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(add).toHaveBeenCalledWith("c1", {
      phases: [
        { title: "Font", text: "Adjustable." }, { title: "Settings", text: "A page." }, { title: "Presets", text: "Saved sizes." },
      ],
      waitsFor: ["k1"],
    });
    expect(onChanged).toHaveBeenCalled();
  });

  it("Add & start sends start", async () => {
    const add = vi.spyOn(api, "addPhases").mockResolvedValue({ cards: [] });
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Add & start" }));
    expect(add).toHaveBeenCalledWith("c1", expect.objectContaining({ start: true }));
  });

  it("shows a failed draft's reason above one empty phase", () => {
    renderForm({ status: "failed", kind: "phases", title: "", text: "", reason: "No phases were settled.", phases: [] });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("No phases were settled.");
    expect(screen.getByText("Phases · 1")).toBeInTheDocument();
    expect(titles()).toEqual([""]);
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  it("Cancel closes the draft", async () => {
    const close = vi.spyOn(api, "closeDraft").mockResolvedValue(undefined);
    renderForm();
    await userEvent.click(within(screen.getByRole("button", { name: "Cancel" }).parentElement!).getByRole("button", { name: "Cancel" }));
    expect(close).toHaveBeenCalledWith("c1");
  });
});

describe("PhaseListForm on a phone: the scrolling box and the actions row", () => {
  it("holds the header, the list and the messages in one box, with the actions row beside it", () => {
    const { container } = renderForm();
    const form = container.firstElementChild as HTMLElement;
    const fields = form.querySelector<HTMLElement>('[class*="fields"]')!;
    const actions = form.querySelector<HTMLElement>('[class*="actions"]')!;
    expect(fields.parentElement).toBe(form);
    expect(actions.parentElement).toBe(form);
    expect(fields.contains(screen.getByText("Phases · 3"))).toBe(true);
    expect(fields.contains(screen.getByLabelText("Title of phase 1"))).toBe(true);
    expect(fields.contains(actions)).toBe(false);
    expect(actions.contains(screen.getByRole("button", { name: "Add a phase" }))).toBe(true);
    expect(actions.contains(screen.getByRole("button", { name: "Cancel" }))).toBe(true);
  });

  it("still submits with Enter in a phase's idea field", async () => {
    const add = vi.spyOn(api, "addPhases").mockResolvedValue({ cards: [] } as never);
    renderForm();
    await userEvent.type(screen.getByLabelText("Idea of phase 1"), "{Enter}");
    expect(add).toHaveBeenCalled();
  });
});

// docs/changelog/2026-12-23-file-list-with-at.md: each phase's Idea lists the chat's project's main.
describe("PhaseListForm's @ list", () => {
  const FOUND: FileMatches = {
    entries: [{ path: "docs/CONCEPT.md", folder: false, hit: [0, 4] }],
    more: 0,
    from: "base",
    projectName: "flux",
  };

  it("lists the project's main in a phase's Idea, under the box", async () => {
    const files = vi.spyOn(api, "files").mockResolvedValue(FOUND);
    renderForm();
    await userEvent.type(screen.getAllByLabelText(/^Idea of phase/)[0]!, " @conc");
    expect(files).toHaveBeenLastCalledWith({ projectId: "p1", from: "base" }, "conc");
    const list = await screen.findByRole("listbox");
    expect(list.closest("[data-place]")).toHaveAttribute("data-place", "below");
  });
});
