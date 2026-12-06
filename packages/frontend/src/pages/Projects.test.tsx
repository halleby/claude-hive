import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROJECT_COLORS, PROJECT_ICONS, type HiveEvent, type ProjectRemoval, type ProjectSummary } from "@hive/shared";

vi.mock("../components/Header", () => ({ Header: () => null }));

const listeners = new Set<(event: HiveEvent) => void>();
const openers = new Set<() => void>();
// One live handler per component: Projects and each project's Rulebook register their own.
vi.mock("../api/events", async () => {
  const { useRef } = await import("react");
  return {
    useHiveEvents: (handler: (event: HiveEvent) => void) => {
      const ref = useRef(handler);
      if (ref.current !== handler) {
        listeners.delete(ref.current);
        ref.current = handler;
      }
      listeners.add(handler);
    },
    useStreamOpen: (handler: () => void) => {
      const ref = useRef(handler);
      if (ref.current !== handler) {
        openers.delete(ref.current);
        ref.current = handler;
      }
      openers.add(handler);
    },
  };
});

import { api } from "../api/client";
import { Projects, removalText } from "./Projects";

const flux: ProjectSummary = { id: "p1", name: "flux", path: "~/work/flux", trustWarning: false, notify: true, color: "blue", icon: "anchor" };
const hive: ProjectSummary = { id: "p2", name: "hive", path: "~/work/hive", trustWarning: true, notify: true, color: "green", icon: "anchor" };

function emit(event: HiveEvent) {
  act(() => {
    for (const listener of listeners) listener(event);
  });
}

async function show(projects: ProjectSummary[] = [flux, hive]) {
  vi.spyOn(api, "rulebook").mockResolvedValue({ path: "docs/hive/rulebook.md", blob: null, groups: [], unread: 0, changed: null });
  vi.spyOn(api, "roles").mockResolvedValue({ roles: [] });
  vi.spyOn(api, "listProjects").mockResolvedValue({ projects });
  render(
    <MemoryRouter>
      <Projects />
    </MemoryRouter>,
  );
  if (projects.length > 0) await screen.findByRole("region", { name: projects[0]!.name });
}

const rulebookSection = () => screen.getAllByRole("region", { name: "Rulebook" });

const panel = (name: string) => screen.getByRole("region", { name });

/** Open the confirm for a project, and wait for the preview's answer. */
async function openConfirm(name: string, removal: ProjectRemoval = { cards: 3, unlanded: 1, chats: 0 }) {
  vi.spyOn(api, "projectRemoval").mockResolvedValue(removal);
  await userEvent.click(within(panel(name)).getByRole("button", { name: "Remove project" }));
  await screen.findByText(new RegExp(`^Remove ${name}\\?`));
}

beforeEach(() => {
  listeners.clear();
  openers.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("Projects page", () => {
  it("loads on open and again when the stream reconnects", async () => {
    await show();
    expect(api.listProjects).toHaveBeenCalledTimes(1);
    await act(async () => {
      for (const open of openers) open();
    });
    expect(api.listProjects).toHaveBeenCalledTimes(2);
  });

  it("shows each project's mark, name, path in mono, and trust warning", async () => {
    await show();
    expect(screen.getByRole("heading", { name: "Projects" })).toBeInTheDocument();
    expect(screen.getByText("Every repo on the board. Add one from the Board.")).toBeInTheDocument();
    const p = within(panel("flux"));
    const heading = p.getByRole("heading", { name: "flux" });
    const mark = heading.querySelector("[data-project-color]")!;
    expect(mark).toHaveAttribute("data-project-color", "blue");
    expect(mark).toHaveAttribute("data-size", "lg");
    expect(mark.querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
    expect(p.getByText("~/work/flux")).toBeInTheDocument();
    expect(p.queryByRole("button", { name: "Check again" })).toBeNull();
    expect(within(panel("hive")).getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });

  it("takes a project from the board Check again returns", async () => {
    await show();
    vi.spyOn(api, "checkProject").mockResolvedValue({ projects: [flux, { ...hive, trustWarning: false }], cards: [], chats: [] });
    await userEvent.click(within(panel("hive")).getByRole("button", { name: "Check again" }));
    expect(within(panel("hive")).queryByRole("button", { name: "Check again" })).toBeNull();
  });

  describe("Color", () => {
    it("is a radio group of the 8 colors, labelled by name, with the current one checked", async () => {
      await show();
      const group = within(panel("flux")).getByRole("group", { name: "Color" });
      const radios = within(group).getAllByRole("radio");
      expect(radios.map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(PROJECT_COLORS.map((c) => c.name));
      expect(within(group).getByRole("radio", { name: "Blue" })).toBeChecked();
      expect(within(group).getByRole("radio", { name: "Orange" })).not.toBeChecked();
      expect(within(group).getByTitle("Orange")).toBeInTheDocument();
      expect(within(panel("hive")).getByRole("radio", { name: "Green" })).toBeChecked();
    });

    it("saves a pick at once, and shows the saved color", async () => {
      await show();
      const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, color: "pink" });
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Pink" }));
      expect(update).toHaveBeenCalledWith("p1", { color: "pink" });
      expect(within(panel("flux")).getByRole("radio", { name: "Pink" })).toBeChecked();
      expect(
        within(panel("flux")).getByRole("heading", { name: "flux" }).querySelector("[data-project-color]"),
      ).toHaveAttribute("data-project-color", "pink");
    });

    it("shows an error and goes back to the stored color when saving fails", async () => {
      await show();
      vi.spyOn(api, "updateProject").mockRejectedValue(new Error("Pick one of the palette's colors."));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Pink" }));
      expect(await within(panel("flux")).findByRole("alert")).toHaveTextContent("Pick one of the palette's colors.");
      expect(within(panel("flux")).getByRole("radio", { name: "Blue" })).toBeChecked();
      expect(within(panel("flux")).getByRole("radio", { name: "Pink" })).not.toBeChecked();
    });
  });

  describe("Icon", () => {
    const headMark = () => within(panel("flux")).getByRole("heading", { name: "flux" }).querySelector("[data-project-color]")!;

    it("is a radio group of every project icon, in order, named by the icon's name, with the current one checked", async () => {
      await show();
      const group = within(panel("flux")).getByRole("group", { name: "Icon" });
      const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
      expect(radios).toHaveLength(48);
      expect(radios.map((r) => r.labels?.[0]?.textContent)).toEqual(PROJECT_ICONS.map((i) => i.name));
      // One shared name is what gives the browser's arrow keys: ArrowRight and ArrowDown move to the next radio.
      // jsdom doesn't move a radio on an arrow key by itself, so this is the part that can be tested here.
      expect(new Set(radios.map((r) => r.name))).toEqual(new Set(["icon-p1"]));
      expect(within(group).getByRole("radio", { name: "Anchor" })).toBeChecked();
      expect(within(group).getByRole("radio", { name: "Bee" })).not.toBeChecked();
    });

    it("draws the picked icon in the project's color and the others in none", async () => {
      await show();
      const group = within(panel("flux")).getByRole("group", { name: "Icon" });
      const swatches = [...group.querySelectorAll("label")].map((l) => l.querySelector("[data-project-color]"));
      expect(swatches.filter(Boolean)).toHaveLength(1);
      expect(swatches[0]).toHaveAttribute("data-project-color", "blue");
      expect(swatches[0]!.querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
      expect(group.querySelectorAll("svg")).toHaveLength(48);
    });

    it("saves a pick at once, and the panel's head mark changes", async () => {
      await show();
      const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, icon: "bee" });
      expect(headMark().querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
      expect(headMark()).toHaveAttribute("data-size", "lg");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      expect(update).toHaveBeenCalledWith("p1", { icon: "bee" });
      expect(within(panel("flux")).getByRole("radio", { name: "Bee" })).toBeChecked();
      expect(headMark().querySelector('svg[data-icon="projects.bee"]')).not.toBeNull();
    });

    it("puts the old icon back and shows an error when saving fails", async () => {
      await show();
      vi.spyOn(api, "updateProject").mockRejectedValue(new Error("Pick one of the project icons."));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      expect(await within(panel("flux")).findByRole("alert")).toHaveTextContent("Pick one of the project icons.");
      expect(within(panel("flux")).getByRole("radio", { name: "Anchor" })).toBeChecked();
      expect(within(panel("flux")).getByRole("radio", { name: "Bee" })).not.toBeChecked();
      expect(headMark().querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
    });

    it("says 'Could not change the icon.' when the failure carries no message", async () => {
      await show();
      vi.spyOn(api, "updateProject").mockRejectedValue("boom");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      expect(await within(panel("flux")).findByRole("alert")).toHaveTextContent("Could not change the icon.");
    });

    it("shows the latest of several quick picks, whatever order their answers come back in", async () => {
      await show();
      const answers: ((p: ProjectSummary) => void)[] = [];
      vi.spyOn(api, "updateProject").mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Cat" }));
      expect(answers).toHaveLength(2);
      // The later pick's answer comes first, then the earlier one's: the earlier one is stale and changes nothing.
      await act(async () => answers[1]!({ ...flux, icon: "cat" }));
      await act(async () => answers[0]!({ ...flux, icon: "bee" }));
      expect(headMark().querySelector('svg[data-icon="projects.cat"]')).not.toBeNull();
      expect(within(panel("flux")).getByRole("radio", { name: "Cat" })).toBeChecked();
    });

    it("keeps the latest pick on screen while an earlier save ends", async () => {
      await show();
      const answers: ((p: ProjectSummary) => void)[] = [];
      vi.spyOn(api, "updateProject").mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Cat" }));
      await act(async () => answers[0]!({ ...flux, icon: "bee" }));
      // No flicker back to bee or anchor: cat is still the pending pick.
      expect(headMark().querySelector('svg[data-icon="projects.cat"]')).not.toBeNull();
      await act(async () => answers[1]!({ ...flux, icon: "cat" }));
      expect(headMark().querySelector('svg[data-icon="projects.cat"]')).not.toBeNull();
    });

    it("lays the icons out as an even grid, with 44px targets on a phone", () => {
      const source = Object.entries(
        import.meta.glob<string>("./Projects.module.css", { query: "?raw", import: "default", eager: true }),
      )[0]![1];
      const grid = source.slice(source.indexOf(".iconGrid {"), source.indexOf("}", source.indexOf(".iconGrid {")));
      expect(grid).toContain("display: grid");
      expect(grid).toContain("grid-template-columns: repeat(var(--project-icon-columns), var(--target-min))");
      const phone = source.slice(source.indexOf("@media (max-width: 40rem)"));
      expect(phone).toContain("width: var(--target-touch)");
      expect(phone).toContain("height: var(--target-touch)");
    });

    it("redraws the panel's mark on project.updated", async () => {
      await show();
      emit({ type: "project.updated", project: { ...flux, icon: "atom" } });
      expect(headMark().querySelector('svg[data-icon="projects.atom"]')).not.toBeNull();
      expect(within(panel("flux")).getByRole("radio", { name: "Atom" })).toBeChecked();
    });
  });

  it("upserts on project.updated and drops a panel on project.deleted", async () => {
    await show();
    emit({ type: "project.updated", project: { ...flux, color: "teal", name: "flux2" } });
    expect(within(panel("flux2")).getByRole("radio", { name: "Teal" })).toBeChecked();
    emit({ type: "project.deleted", projectId: "p2" });
    expect(screen.queryByRole("region", { name: "hive" })).toBeNull();
    expect(api.listProjects).toHaveBeenCalledTimes(1);
  });

  it("follows projects.reordered without another load", async () => {
    await show();
    const names = () =>
      screen
        .getAllByRole("region")
        .map((r) => r.getAttribute("aria-label"))
        .filter((n) => n === "flux" || n === "hive");
    expect(names()).toEqual(["flux", "hive"]);
    emit({ type: "projects.reordered", projectIds: ["p2", "p1"] });
    expect(names()).toEqual(["hive", "flux"]);
    expect(api.listProjects).toHaveBeenCalledTimes(1);
  });

  it("says so, with a link to the Board, when there are no projects", async () => {
    await show([]);
    expect(await screen.findByText(/No projects yet\. Add one on the/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Board" })).toHaveAttribute("href", "/board");
  });

  describe("Remove project", () => {
    it("says Counting the cards… until the preview arrives, with Remove disabled until then", async () => {
      await show();
      let answer: (r: ProjectRemoval) => void = () => {};
      vi.spyOn(api, "projectRemoval").mockReturnValue(new Promise((r) => (answer = r)));
      const remove = vi.spyOn(api, "removeProject");
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Remove project" }));
      expect(screen.getByText("Counting the cards…")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
      await userEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(remove).not.toHaveBeenCalled();
      await act(async () => answer({ cards: 3, unlanded: 1, chats: 0 }));
      expect(screen.queryByText("Counting the cards…")).toBeNull();
      expect(screen.getByText(/^Remove flux\? Its 3 cards/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled();
    });

    it("words the loss for unlanded work, none, and no cards", async () => {
      await show();
      await openConfirm("flux", { cards: 7, unlanded: 3, chats: 0 });
      expect(
        await screen.findByText(
          "Remove flux? Its 7 cards are deleted with their worktrees, branches and history. 3 of them have work that isn't on main, which is lost. The folder and its main stay as they are.",
        ),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

      await openConfirm("flux", { cards: 2, unlanded: 0, chats: 0 });
      expect(
        await screen.findByText(
          "Remove flux? Its 2 cards are deleted with their worktrees, branches and history. None has work that isn't on main. The folder and its main stay as they are.",
        ),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

      await openConfirm("flux", { cards: 0, unlanded: 0, chats: 0 });
      expect(await screen.findByText("Remove flux? It has no cards. The folder stays as it is.")).toBeInTheDocument();
    });

    it("names the chats that go with the project, with cards and without", async () => {
      await show();
      await openConfirm("flux", { cards: 7, unlanded: 3, chats: 2 });
      expect(
        await screen.findByText(
          "Remove flux? Its 7 cards are deleted with their worktrees, branches and history. 3 of them have work that isn't on main, which is lost. Its 2 chats are deleted too. The folder and its main stay as they are.",
        ),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

      await openConfirm("flux", { cards: 0, unlanded: 0, chats: 1 });
      expect(
        await screen.findByText("Remove flux? It has no cards. Its 1 chat is deleted. The folder stays as it is."),
      ).toBeInTheDocument();
    });

    it("reads right for one card", () => {
      expect(removalText("flux", { cards: 1, unlanded: 1, chats: 0 })).toBe(
        "Remove flux? Its 1 card is deleted with its worktree, branch and history. It has work that isn't on main, which is lost. The folder and its main stay as they are.",
      );
      expect(removalText("flux", { cards: 1, unlanded: 0, chats: 0 })).toBe(
        "Remove flux? Its 1 card is deleted with its worktree, branch and history. It has no work that isn't on main. The folder and its main stay as they are.",
      );
      expect(removalText("flux", { cards: 4, unlanded: 1, chats: 0 })).toContain("1 of them has work that isn't on main");
      expect(removalText("flux", { cards: 1, unlanded: 0, chats: 1 })).toContain(
        "It has no work that isn't on main. Its 1 chat is deleted too. The folder and its main stay as they are.",
      );
    });

    it("shows why the count failed, and enables Remove once it has", async () => {
      await show();
      let fail: (error: Error) => void = () => {};
      vi.spyOn(api, "projectRemoval").mockReturnValue(new Promise((_, reject) => (fail = reject)));
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Remove project" }));
      expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled();
      await act(async () => fail(new Error("git isn't answering.")));
      expect(screen.getByText("Remove flux? Couldn't count its cards: git isn't answering.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled();
    });

    it("closes on Cancel and on Escape, with nothing removed", async () => {
      await show();
      const remove = vi.spyOn(api, "removeProject");
      await openConfirm("flux");
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
      await openConfirm("flux");
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
      expect(within(panel("flux")).getByRole("button", { name: "Remove project" })).toBeInTheDocument();
      expect(remove).not.toHaveBeenCalled();
    });

    it("says Removing… while it runs, and drops the panel when it is clean", async () => {
      await show();
      let finish: (r: { left: string[] }) => void = () => {};
      const remove = vi.spyOn(api, "removeProject").mockReturnValue(new Promise((r) => (finish = r)));
      await openConfirm("flux");
      await userEvent.click(await screen.findByRole("button", { name: "Remove" }));
      expect(remove).toHaveBeenCalledWith("p1");
      expect(screen.getByRole("button", { name: "Removing…" })).toBeDisabled();
      await act(async () => finish({ left: [] }));
      expect(screen.queryByRole("region", { name: "flux" })).toBeNull();
      expect(screen.queryByText(/was removed/)).toBeNull();
    });

    it("shows a refusal's message in the row", async () => {
      await show();
      vi.spyOn(api, "removeProject").mockRejectedValue(
        new Error("A card of this project is landing on main. Wait for it to finish."),
      );
      await openConfirm("flux");
      await userEvent.click(await screen.findByRole("button", { name: "Remove" }));
      expect(await within(panel("flux")).findByRole("alert")).toHaveTextContent("A card of this project is landing on main.");
      expect(panel("flux")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled();
    });

    it("puts what was left behind in a note at the top of the page", async () => {
      await show();
      vi.spyOn(api, "removeProject").mockResolvedValue({
        left: ["Seed it: the branch hive/seed-it is checked out elsewhere."],
      });
      await openConfirm("flux");
      await userEvent.click(await screen.findByRole("button", { name: "Remove" }));
      const note = await screen.findByRole("status");
      expect(note).toHaveTextContent("flux was removed. Left behind:");
      expect(within(note).getByText("Seed it: the branch hive/seed-it is checked out elsewhere.")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "flux" })).toBeNull();
    });
  });
});

describe("Projects page rulebook", () => {
  it("puts each project's Rulebook between Color and Remove project", async () => {
    await show();
    const p = panel("flux");
    const text = p.textContent!;
    expect(rulebookSection()).toHaveLength(2);
    expect(await within(p).findByText(/No rulebook yet/)).toBeTruthy();
    expect(text.indexOf("Color")).toBeLessThan(text.indexOf("Rulebook"));
    expect(p.textContent!.indexOf("Rulebook")).toBeLessThan(p.textContent!.indexOf("Remove project"));
  });
});
