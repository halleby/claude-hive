import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROJECT_COLORS, PROJECT_ICONS, type BoardResponse, type HiveEvent, type ProjectRemoval, type ProjectSummary } from "@hive/shared";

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
import { pickerName, Projects, removalText, rulebookSummary } from "./Projects";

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

/** Open a project's row: its trust warning, Rulebook and Remove project show only in an open row. */
async function openRow(name: string) {
  const toggle = within(panel(name)).getByRole("button", { name });
  if (toggle.getAttribute("aria-expanded") !== "true") await userEvent.click(toggle);
}

/** The row's mark, the button that opens its Color and Icon picker. */
const markButton = (name: string) => within(panel(name)).getByRole("button", { name: `Color and icon of ${name}` });
const openPicker = (name: string) => userEvent.click(markButton(name));

/** Open the confirm for a project, and wait for the preview's answer. */
async function openConfirm(name: string, removal: ProjectRemoval = { cards: 3, unlanded: 1, chats: 0 }) {
  vi.spyOn(api, "projectRemoval").mockResolvedValue(removal);
  await openRow(name);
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
    expect(screen.getByText("Every repo on the board.")).toBeInTheDocument();
    const p = within(panel("flux"));
    expect(p.getByRole("heading", { name: "flux" })).toBeInTheDocument();
    const mark = markButton("flux").querySelector("[data-project-color]")!;
    expect(mark).toHaveAttribute("data-project-color", "blue");
    expect(mark).toHaveAttribute("data-size", "lg");
    expect(mark.querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
    expect(p.getByText("~/work/flux")).toBeInTheDocument();
    await openRow("flux");
    await openRow("hive");
    expect(p.queryByRole("button", { name: "Check again" })).toBeNull();
    expect(within(panel("hive")).getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });

  it("takes a project from the board Check again returns", async () => {
    await show();
    vi.spyOn(api, "checkProject").mockResolvedValue({ projects: [flux, { ...hive, trustWarning: false }], cards: [], chats: [] });
    await openRow("hive");
    await userEvent.click(within(panel("hive")).getByRole("button", { name: "Check again" }));
    expect(within(panel("hive")).queryByRole("button", { name: "Check again" })).toBeNull();
  });

  describe("Color", () => {
    it("is a radio group of the palette's colors, labelled by name, with the current one checked", async () => {
      await show();
      await openPicker("flux");
      const group = within(panel("flux")).getByRole("group", { name: "Color" });
      const radios = within(group).getAllByRole("radio");
      expect(radios.map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(PROJECT_COLORS.map((c) => c.name));
      expect(within(group).getByRole("radio", { name: "Blue" })).toBeChecked();
      expect(within(group).getByRole("radio", { name: "Orange" })).not.toBeChecked();
      expect(within(group).getByTitle("Orange")).toBeInTheDocument();
      await openPicker("hive");
      expect(within(panel("hive")).getByRole("radio", { name: "Green" })).toBeChecked();
    });

    it("offers all 28 colors as one radio group, by hue, each a swatch of its own key", async () => {
      await show();
      await openPicker("flux");
      const group = within(panel("flux")).getByRole("group", { name: "Color" });
      const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
      expect(radios).toHaveLength(28);
      expect(new Set(radios.map((r) => r.name))).toEqual(new Set(["color-p1"]));
      expect(radios.map((r) => r.labels?.[0]?.textContent)).toEqual([
        "Crimson", "Red", "Coral", "Orange", "Rust", "Amber", "Gold", "Mustard", "Lime", "Green", "Mint", "Teal", "Cyan", "Aqua",
        "Sky", "Blue", "Indigo", "Periwinkle", "Violet", "Lavender", "Purple", "Magenta", "Pink", "Rose", "Brown", "Sage", "Slate", "Stone",
      ]);
      const keys = radios.map((r) => r.closest("label")!.querySelector("[data-project-color]")!.getAttribute("data-project-color"));
      expect(keys).toEqual(PROJECT_COLORS.map((c) => c.id));
      expect(within(group).getByRole("radio", { name: "Gold" })).not.toBeChecked();
    });

    it("lays the 28 colors out in two rows of 14 on the icons' 32px tracks, and 7 across on a phone", () => {
      const css = Object.values(
        import.meta.glob<string>("../components/ProjectMarkPicker.module.css", { query: "?raw", import: "default", eager: true }),
      )[0]!;
      const tokens = Object.values(
        import.meta.glob<string>("../styles/tokens.css", { query: "?raw", import: "default", eager: true }),
      )[0]!;
      const rule = (source: string, selector: string) => source.slice(source.indexOf(`${selector} {`), source.indexOf("}", source.indexOf(`${selector} {`)));
      const desktop = rule(css, ".swatches");
      expect(desktop).toContain("display: grid");
      expect(desktop).toContain("grid-template-columns: repeat(var(--project-color-columns), var(--target-min))");
      expect(desktop).toContain("gap: var(--space-1)");
      expect(rule(css, ".iconGrid")).toContain("gap: var(--space-1)");
      expect(tokens).toMatch(/--project-color-columns:\s*14;/);
      expect(tokens).toMatch(/--project-icon-columns:\s*14;/);
      const phone = css.slice(css.indexOf("@media (max-width: 40rem)"));
      expect(rule(phone, ".swatches")).toContain("grid-template-columns: repeat(var(--project-color-columns-touch), var(--target-touch))");
      expect(tokens).toMatch(/--project-color-columns-touch:\s*7;/);
    });

    it("lays the icons out 7 across on a phone, in 44px targets", () => {
      const css = Object.values(
        import.meta.glob<string>("../components/ProjectMarkPicker.module.css", { query: "?raw", import: "default", eager: true }),
      )[0]!;
      const tokens = Object.values(
        import.meta.glob<string>("../styles/tokens.css", { query: "?raw", import: "default", eager: true }),
      )[0]!;
      const phone = css.slice(css.indexOf("@media (max-width: 40rem)"));
      const grid = phone.slice(phone.indexOf(".iconGrid {"), phone.indexOf("}", phone.indexOf(".iconGrid {")));
      expect(grid).toContain("grid-template-columns: repeat(var(--project-icon-columns-touch), var(--target-touch))");
      expect(tokens).toMatch(/--project-icon-columns-touch:\s*7;/);
      expect(tokens).toMatch(/--target-touch:\s*44px;/);
    });

    it("saves a picked color on Save, and shows the saved color", async () => {
      await show();
      const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, color: "pink" });
      await openPicker("flux");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Pink" }));
      expect(within(panel("flux")).getByRole("radio", { name: "Pink" })).toBeChecked();
      // Nothing is saved, and the row's mark keeps the stored color, until Save.
      expect(update).not.toHaveBeenCalled();
      expect(markButton("flux").querySelector("[data-project-color]")).toHaveAttribute("data-project-color", "blue");
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Save" }));
      expect(update).toHaveBeenCalledWith("p1", { color: "pink" });
      expect(markButton("flux").querySelector("[data-project-color]")).toHaveAttribute("data-project-color", "pink");
    });

    it("shows an error, keeps the picker open with your pick, and keeps the stored color on the mark when saving fails", async () => {
      await show();
      vi.spyOn(api, "updateProject").mockRejectedValue(new Error("Pick one of the palette's colors."));
      await openPicker("flux");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Pink" }));
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Save" }));
      expect(await within(panel("flux")).findByRole("alert")).toHaveTextContent("Pick one of the palette's colors.");
      expect(within(panel("flux")).getByRole("radio", { name: "Pink" })).toBeChecked();
      expect(markButton("flux").querySelector("[data-project-color]")).toHaveAttribute("data-project-color", "blue");
    });
  });

  describe("Icon", () => {
    const headMark = () => markButton("flux").querySelector("[data-project-color]")!;

    it("is a radio group of every project icon, in order, named by the icon's name, with the current one checked", async () => {
      await show();
      await openPicker("flux");
      const group = within(panel("flux")).getByRole("group", { name: "Icon" });
      const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
      expect(radios).toHaveLength(124);
      expect(radios.map((r) => r.labels?.[0]?.textContent)).toEqual(PROJECT_ICONS.map((i) => i.name));
      // One shared name is what gives the browser's arrow keys: ArrowRight and ArrowDown move to the next radio.
      // jsdom doesn't move a radio on an arrow key by itself, so this is the part that can be tested here.
      expect(new Set(radios.map((r) => r.name))).toEqual(new Set(["icon-p1"]));
      expect(within(group).getByRole("radio", { name: "Anchor" })).toBeChecked();
      expect(within(group).getByRole("radio", { name: "Bee" })).not.toBeChecked();
    });

    it("draws every icon in the project's color, a newly picked one at once", async () => {
      await show();
      await openPicker("flux");
      const group = within(panel("flux")).getByRole("group", { name: "Icon" });
      const colors = () => [...group.querySelectorAll("label [data-project-color]")].map((mark) => mark.getAttribute("data-project-color"));
      expect(colors()).toEqual(PROJECT_ICONS.map(() => "blue"));
      expect([...group.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon"))).toEqual(PROJECT_ICONS.map((i) => `projects.${i.id}`));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Aqua" }));
      expect(colors()).toEqual(PROJECT_ICONS.map(() => "aqua"));
    });

    it("scrolls inside the picker", () => {
      const css = Object.values(
        import.meta.glob<string>("../components/ProjectMarkPicker.module.css", { query: "?raw", import: "default", eager: true }),
      )[0]!;
      const grid = css.slice(css.indexOf(".iconGrid {"), css.indexOf("}", css.indexOf(".iconGrid {")));
      expect(grid).toContain("max-height: var(--project-icon-grid-height)");
      expect(grid).toContain("overflow-y: auto");
    });

    it("saves a picked icon on Save, and the panel's head mark changes", async () => {
      await show();
      const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, icon: "bee" });
      expect(headMark().querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
      expect(headMark()).toHaveAttribute("data-size", "lg");
      await openPicker("flux");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      expect(within(panel("flux")).getByRole("radio", { name: "Bee" })).toBeChecked();
      expect(update).not.toHaveBeenCalled();
      expect(headMark().querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Save" }));
      expect(update).toHaveBeenCalledWith("p1", { icon: "bee" });
      expect(headMark().querySelector('svg[data-icon="projects.bee"]')).not.toBeNull();
    });

    it("keeps the old icon on the mark and shows an error when saving fails", async () => {
      await show();
      vi.spyOn(api, "updateProject").mockRejectedValue(new Error("Pick one of the project icons."));
      await openPicker("flux");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Save" }));
      expect(await within(panel("flux")).findByRole("alert")).toHaveTextContent("Pick one of the project icons.");
      expect(within(panel("flux")).getByRole("radio", { name: "Bee" })).toBeChecked();
      expect(headMark().querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
    });

    it("says 'Could not save the color and icon.' when the failure carries no message", async () => {
      await show();
      vi.spyOn(api, "updateProject").mockRejectedValue("boom");
      await openPicker("flux");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Save" }));
      expect(await within(panel("flux")).findByRole("alert")).toHaveTextContent("Could not save the color and icon.");
    });

    it("saves only the last of several picks, a color and an icon in one call", async () => {
      await show();
      const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, color: "pink", icon: "cat" });
      await openPicker("flux");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Bee" }));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Cat" }));
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Pink" }));
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Save" }));
      expect(update).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith("p1", { color: "pink", icon: "cat" });
      expect(headMark().querySelector('svg[data-icon="projects.cat"]')).not.toBeNull();
    });

    it("keeps what Save stored on the mark until the project it is handed carries it", async () => {
      await show();
      let answer: (p: ProjectSummary) => void = () => {};
      vi.spyOn(api, "updateProject").mockImplementation(() => new Promise((resolve) => (answer = resolve)));
      await openPicker("flux");
      await userEvent.click(within(panel("flux")).getByRole("radio", { name: "Cat" }));
      await userEvent.click(within(panel("flux")).getByRole("button", { name: "Save" }));
      // While the save is under way the picker waits, with both buttons greyed.
      expect(within(panel("flux")).getByRole("button", { name: "Saving…" })).toBeDisabled();
      expect(within(panel("flux")).getByRole("button", { name: "Cancel" })).toBeDisabled();
      await act(async () => answer({ ...flux, icon: "cat" }));
      // No flicker back to anchor: the mark shows the saved icon at once.
      expect(headMark().querySelector('svg[data-icon="projects.cat"]')).not.toBeNull();
    });

    it("lays the icons out as an even grid, with 44px targets on a phone", () => {
      const source = Object.entries(
        import.meta.glob<string>("../components/ProjectMarkPicker.module.css", { query: "?raw", import: "default", eager: true }),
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
      await openPicker("flux");
      expect(within(panel("flux")).getByRole("radio", { name: "Atom" })).toBeChecked();
    });
  });

  it("upserts on project.updated and drops a panel on project.deleted", async () => {
    await show();
    emit({ type: "project.updated", project: { ...flux, color: "teal", name: "flux2" } });
    await openPicker("flux2");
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

  // docs/changelog/2026-12-23-a-project-can-land-by-itself.md
  it("saves Land by itself at once, and says why when it can't", async () => {
    await show([flux]);
    await openRow("flux");
    const toggle = () => within(panel("flux")).getByRole("switch", { name: /Land by itself/ });
    expect(toggle()).not.toBeChecked();
    const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, landByItself: true });
    await userEvent.click(toggle());
    expect(update).toHaveBeenCalledWith(flux.id, { landByItself: true });
    await waitFor(() => expect(toggle()).toBeChecked());
    update.mockRejectedValue(new Error("Nope"));
    await userEvent.click(toggle());
    expect(await within(panel("flux")).findByRole("alert")).toHaveTextContent("Nope");
    expect(toggle()).toBeChecked();
  });

  it("says so when there are no projects, and points at its own Add project field", async () => {
    await show([]);
    expect(await screen.findByText(/No projects yet\. Add one with its path, above\./)).toBeInTheDocument();
    expect(screen.getByLabelText("Project path")).toBeInTheDocument();
  });

  describe("Add project", () => {
    const added: BoardResponse = {
      projects: [flux, hive, { id: "p3", name: "newdir", path: "/tmp/newdir", trustWarning: false, notify: true, color: "orange", icon: "anchor" }],
      cards: [],
      chats: [],
    };

    async function typeMissing(post = vi.spyOn(api, "addProject")) {
      post.mockResolvedValue({ missing: "/tmp/newdir" });
      await show();
      await userEvent.type(screen.getByLabelText("Project path"), "/tmp/newdir");
      await userEvent.click(screen.getByRole("button", { name: "Add project" }));
      await screen.findByRole("group", { name: "Create this folder" });
      return post;
    }

    it("has the field and its button on the page, greyed until a path is typed", async () => {
      await show();
      expect(screen.getByRole("button", { name: "Add project" })).toBeDisabled();
      await userEvent.type(screen.getByLabelText("Project path"), "/r");
      expect(screen.getByRole("button", { name: "Add project" })).toBeEnabled();
    });

    it("adds the project to the list, and clears the field", async () => {
      const post = vi.spyOn(api, "addProject").mockResolvedValue(added);
      await show();
      await userEvent.type(screen.getByLabelText("Project path"), "/tmp/newdir");
      await userEvent.click(screen.getByRole("button", { name: "Add project" }));
      expect(post).toHaveBeenCalledWith({ path: "/tmp/newdir", create: false });
      expect(await screen.findByRole("region", { name: "newdir" })).toBeInTheDocument();
      expect(screen.getByLabelText("Project path")).toHaveValue("");
    });

    it("asks before creating a missing folder, and Cancel, Escape and editing each drop the row", async () => {
      const post = await typeMissing();
      expect(screen.getByText("/tmp/newdir doesn't exist. Create it and make it a git repo?")).toBeInTheDocument();
      expect(screen.getByLabelText("Project path")).toHaveValue("/tmp/newdir");

      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("group", { name: "Create this folder" })).toBeNull();

      await userEvent.click(screen.getByRole("button", { name: "Add project" }));
      await screen.findByRole("group", { name: "Create this folder" });
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("group", { name: "Create this folder" })).toBeNull();

      await userEvent.click(screen.getByRole("button", { name: "Add project" }));
      await screen.findByRole("group", { name: "Create this folder" });
      await userEvent.type(screen.getByLabelText("Project path"), "x");
      expect(screen.queryByRole("group", { name: "Create this folder" })).toBeNull();
      expect(post).toHaveBeenCalledTimes(3);
    });

    it("Create folder posts the same path with create: true, then shows the new project", async () => {
      const post = await typeMissing();
      post.mockResolvedValue(added);
      await userEvent.click(screen.getByRole("button", { name: "Create folder" }));
      expect(post).toHaveBeenLastCalledWith({ path: "/tmp/newdir", create: true });
      expect(await screen.findByRole("region", { name: "newdir" })).toBeInTheDocument();
      expect(screen.getByLabelText("Project path")).toHaveValue("");
      expect(screen.queryByRole("group", { name: "Create this folder" })).toBeNull();
    });

    it("shows a refusal in the error line in place of the row", async () => {
      const post = await typeMissing();
      post.mockRejectedValue(new Error("Permission denied"));
      await userEvent.click(screen.getByRole("button", { name: "Create folder" }));
      expect((await screen.findByText("Permission denied")).closest("[role=alert]")).not.toBeNull();
      expect(screen.queryByRole("group", { name: "Create this folder" })).toBeNull();
    });

    it("an Escape that closes the folder list leaves the row in place", async () => {
      vi.spyOn(api, "folders").mockResolvedValue({ folders: [{ name: "newdir/", value: "/tmp/newdir/" }], more: 0 });
      await typeMissing();
      await userEvent.click(screen.getByLabelText("Project path"));
      await screen.findByRole("listbox");
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(screen.getByRole("group", { name: "Create this folder" })).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("group", { name: "Create this folder" })).toBeNull();
    });
  });

  describe("Remove project", () => {
    it("says Counting the cards… until the preview arrives, with Remove disabled until then", async () => {
      await show();
      let answer: (r: ProjectRemoval) => void = () => {};
      vi.spyOn(api, "projectRemoval").mockReturnValue(new Promise((r) => (answer = r)));
      const remove = vi.spyOn(api, "removeProject");
      await openRow("flux");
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
      expect(removalText("flux", { cards: 0, unlanded: 0, chats: 2, chatFiles: 5 })).toContain(
        "Its 2 chats are deleted, with the 5 files made there. The folder stays as it is.");
      expect(removalText("flux", { cards: 1, unlanded: 0, chats: 1 })).toContain(
        "It has no work that isn't on main. Its 1 chat is deleted too. The folder and its main stay as they are.",
      );
    });

    it("shows why the count failed, and enables Remove once it has", async () => {
      await show();
      let fail: (error: Error) => void = () => {};
      vi.spyOn(api, "projectRemoval").mockReturnValue(new Promise((_, reject) => (fail = reject)));
      await openRow("flux");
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
    await openRow("flux");
    await openRow("hive");
    await openPicker("flux");
    const p = panel("flux");
    const text = p.textContent!;
    expect(rulebookSection()).toHaveLength(2);
    expect(await within(p).findByText(/No rulebook yet/)).toBeTruthy();
    expect(text.indexOf("Color")).toBeLessThan(text.indexOf("Rulebook"));
    expect(p.textContent!.indexOf("Rulebook")).toBeLessThan(p.textContent!.indexOf("Remove project"));
  });
});

describe("Projects page rows", () => {
  const row = (name: string) => screen.getByRole("region", { name });
  const toggle = (name: string) => within(row(name)).getByRole("button", { name });
  const body = (name: string) => document.getElementById(toggle(name).getAttribute("aria-controls")!)!;

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it("shows every row collapsed: a disclosure named by the project, with its path, its rulebook in a word and a chevron", async () => {
    await show();
    for (const name of ["flux", "hive"]) {
      const button = toggle(name);
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(body(name)).not.toBeVisible();
      expect(within(row(name)).getByRole("heading", { name })).toContainElement(button);
      expect(button.querySelector('svg[data-icon="controls.expand"]')).not.toBeNull();
    }
    expect(await within(row("flux")).findByText("No rulebook")).toBeInTheDocument();
    expect(toggle("flux")).toHaveAccessibleDescription("~/work/flux No rulebook");
    expect(within(row("flux")).getByText("~/work/flux")).toHaveAttribute("title", "~/work/flux");
    expect(screen.queryByRole("region", { name: "Rulebook" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove project" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  });

  it("opens a row to its trust warning, rulebook and Remove, from the keyboard too, and closes it again", async () => {
    await show();
    await userEvent.click(toggle("hive"));
    expect(toggle("hive")).toHaveAttribute("aria-expanded", "true");
    expect(body("hive")).toBeVisible();
    const open = within(row("hive"));
    expect(open.getByRole("button", { name: "Check again" })).toBeInTheDocument();
    expect(await open.findByText(/No rulebook yet/)).toBeInTheDocument();
    expect(open.getByRole("region", { name: "Rulebook" })).toBeInTheDocument();
    expect(open.getByRole("button", { name: "Remove project" })).toBeInTheDocument();
    // The other row stays as it was.
    expect(toggle("flux")).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle("hive"));
    expect(toggle("hive")).toHaveAttribute("aria-expanded", "false");
    expect(within(row("hive")).queryByRole("button", { name: "Remove project" })).toBeNull();

    toggle("flux").focus();
    await userEvent.keyboard("{Enter}");
    expect(toggle("flux")).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard(" ");
    expect(toggle("flux")).toHaveAttribute("aria-expanded", "false");
  });

  it("says how many rules the rulebook holds, in the row and again when the rulebook changes", async () => {
    expect(rulebookSummary({ path: "docs/hive/rulebook.md", blob: null, groups: [], unread: 0, changed: null })).toBe("No rulebook");
    expect(rulebookSummary({ path: "docs/hive/rulebook.md", blob: "b1", groups: [], unread: 2, changed: null })).toBe("No rules");
    expect(
      rulebookSummary({ path: "docs/hive/rulebook.md", blob: "b1", groups: [{ role: null, rules: ["One"] }], unread: 0, changed: null }),
    ).toBe("1 rule");
    await show();
    expect(await within(row("flux")).findByText("No rulebook")).toBeInTheDocument();
    vi.mocked(api.rulebook).mockResolvedValue({
      path: "docs/hive/rulebook.md",
      blob: "b2",
      groups: [
        { role: null, rules: ["Ask before adding a library.", "Use the existing button styles."] },
        { role: "designer", rules: ["Put test data in every mockup."] },
      ],
      unread: 0,
      changed: null,
    });
    emit({ type: "rulebook.updated", projectId: "p1" });
    expect(await within(row("flux")).findByText("3 rules")).toBeInTheDocument();
    expect(within(row("hive")).getByText("No rulebook")).toBeInTheDocument();
  });

  it("keeps a rulebook edit while its row is closed", async () => {
    await show();
    await userEvent.click(toggle("flux"));
    await userEvent.click(await within(row("flux")).findByRole("button", { name: "Add a rule" }));
    await userEvent.type(within(row("flux")).getByRole("textbox", { name: "Rule for Every role" }), "Ask first");
    await userEvent.click(toggle("flux"));
    await userEvent.click(toggle("flux"));
    expect(within(row("flux")).getByRole("textbox", { name: "Rule for Every role" })).toHaveValue("Ask first");
  });

  it("drops an open Remove question when its row closes", async () => {
    await show();
    await userEvent.click(toggle("flux"));
    await openConfirm("flux");
    await userEvent.click(toggle("flux"));
    await userEvent.click(toggle("flux"));
    expect(within(row("flux")).getByRole("button", { name: "Remove project" })).toBeInTheDocument();
    expect(within(row("flux")).queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("remembers which rows are open in this browser, and forgets a removed project's", async () => {
    await show();
    await userEvent.click(toggle("hive"));
    expect(JSON.parse(localStorage.getItem("hive.openProjects")!)).toEqual(["p2"]);
    cleanup();
    await show();
    expect(toggle("hive")).toHaveAttribute("aria-expanded", "true");
    expect(toggle("flux")).toHaveAttribute("aria-expanded", "false");
    emit({ type: "project.deleted", projectId: "p2" });
    await userEvent.click(toggle("flux"));
    expect(JSON.parse(localStorage.getItem("hive.openProjects")!)).toEqual(["p1"]);
  });

  it("starts every row collapsed when the stored list can't be read", async () => {
    localStorage.setItem("hive.openProjects", "{not json");
    await show();
    expect(toggle("flux")).toHaveAttribute("aria-expanded", "false");
    expect(toggle("hive")).toHaveAttribute("aria-expanded", "false");
  });
});

describe("Projects page mark picker", () => {
  const row = (name: string) => screen.getByRole("region", { name });
  const markButton = (name: string) => within(row(name)).getByRole("button", { name: pickerName(name) });
  const markOf = (name: string) => markButton(name).querySelector("[data-project-color]")!;
  const picker = (name: string) => within(row(name)).getByRole("dialog", { name: pickerName(name) });

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it("is the row's mark, a button named for what it opens, in a collapsed row and in an open one", async () => {
    await show();
    const mark = markButton("flux");
    expect(mark).toHaveAccessibleName("Color and icon of flux");
    expect(mark).toHaveAttribute("aria-haspopup", "dialog");
    expect(mark).toHaveAttribute("aria-expanded", "false");
    expect(markOf("flux")).toHaveAttribute("data-project-color", "blue");
    expect(markOf("flux")).toHaveAttribute("data-size", "lg");
    expect(markOf("flux").querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();

    await userEvent.click(mark);
    expect(mark).toHaveAttribute("aria-expanded", "true");
    expect(mark).toHaveAttribute("aria-controls", picker("flux").id);
    // The cursor goes to the checked color, where the arrow keys pick from.
    expect(within(picker("flux")).getByRole("radio", { name: "Blue" })).toHaveFocus();
    // The mark closes what it opened.
    await userEvent.click(mark);
    expect(screen.queryByRole("dialog")).toBeNull();

    await userEvent.click(within(row("hive")).getByRole("button", { name: "hive" }));
    await userEvent.click(markButton("hive"));
    expect(within(picker("hive")).getByRole("radio", { name: "Green" })).toBeChecked();
  });

  it("holds the 28 colors and the 124 icons as two radio groups, each with one name and the current one checked", async () => {
    await show();
    await userEvent.click(markButton("flux"));
    const colors = within(picker("flux")).getByRole("group", { name: "Color" });
    const colorRadios = within(colors).getAllByRole("radio") as HTMLInputElement[];
    expect(colorRadios.map((r) => r.labels?.[0]?.textContent)).toEqual(PROJECT_COLORS.map((c) => c.name));
    expect(new Set(colorRadios.map((r) => r.name))).toEqual(new Set(["color-p1"]));
    expect(within(colors).getByRole("radio", { name: "Blue" })).toBeChecked();
    const icons = within(picker("flux")).getByRole("group", { name: "Icon" });
    const iconRadios = within(icons).getAllByRole("radio") as HTMLInputElement[];
    expect(iconRadios).toHaveLength(124);
    expect(iconRadios.map((r) => r.labels?.[0]?.textContent)).toEqual(PROJECT_ICONS.map((i) => i.name));
    expect(new Set(iconRadios.map((r) => r.name))).toEqual(new Set(["icon-p1"]));
    expect(within(icons).getByRole("radio", { name: "Anchor" })).toBeChecked();
  });

  it("saves a picked color through the update call on Save, closes, and the mark shows it", async () => {
    await show();
    const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, color: "pink" });
    await userEvent.click(markButton("flux"));
    await userEvent.click(within(picker("flux")).getByRole("radio", { name: "Pink" }));
    expect(within(picker("flux")).getByRole("radio", { name: "Pink" })).toBeChecked();
    // A pick changes the picker's own preview, and keeps the picker open, so the icon can be picked next.
    expect(within(picker("flux")).getByTestId("picker-preview").querySelector("[data-project-color]")).toHaveAttribute("data-project-color", "pink");
    expect(within(picker("flux")).getByTestId("picker-preview")).toHaveTextContent("flux");
    expect(update).not.toHaveBeenCalled();
    expect(markOf("flux")).toHaveAttribute("data-project-color", "blue");
    await userEvent.click(within(picker("flux")).getByRole("button", { name: "Save" }));
    expect(update).toHaveBeenCalledWith("p1", { color: "pink" });
    expect(markOf("flux")).toHaveAttribute("data-project-color", "pink");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(markButton("flux")).toHaveFocus();
  });

  it("saves a picked icon through the update call on Save, and the mark shows it", async () => {
    await show();
    const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, icon: "bee" });
    await userEvent.click(markButton("flux"));
    await userEvent.click(within(picker("flux")).getByRole("radio", { name: "Bee" }));
    expect(update).not.toHaveBeenCalled();
    await userEvent.click(within(picker("flux")).getByRole("button", { name: "Save" }));
    expect(update).toHaveBeenCalledWith("p1", { icon: "bee" });
    expect(markOf("flux").querySelector('svg[data-icon="projects.bee"]')).not.toBeNull();
  });

  it("saves on Enter, as Save does", async () => {
    await show();
    const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, color: "pink" });
    await userEvent.click(markButton("flux"));
    await userEvent.click(within(picker("flux")).getByRole("radio", { name: "Pink" }));
    await userEvent.keyboard("{Enter}");
    expect(update).toHaveBeenCalledWith("p1", { color: "pink" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("saves nothing on Cancel, on Escape, or on Save with nothing changed", async () => {
    await show();
    const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, color: "pink" });
    await userEvent.click(markButton("flux"));
    await userEvent.click(within(picker("flux")).getByRole("radio", { name: "Pink" }));
    await userEvent.click(within(picker("flux")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(markButton("flux")).toHaveFocus();
    expect(markOf("flux")).toHaveAttribute("data-project-color", "blue");
    // Opened again, the picker starts from the stored mark, not from the dropped pick.
    await userEvent.click(markButton("flux"));
    expect(within(picker("flux")).getByRole("radio", { name: "Blue" })).toBeChecked();
    await userEvent.click(within(picker("flux")).getByRole("radio", { name: "Bee" }));
    await userEvent.keyboard("{Escape}");
    expect(markOf("flux").querySelector('svg[data-icon="projects.anchor"]')).not.toBeNull();
    await userEvent.click(markButton("flux"));
    await userEvent.click(within(picker("flux")).getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  it("shows a failed save in the picker, which stays open with your pick", async () => {
    await show();
    vi.spyOn(api, "updateProject").mockRejectedValue(new Error("Pick one of the palette's colors."));
    await userEvent.click(markButton("flux"));
    await userEvent.click(within(picker("flux")).getByRole("radio", { name: "Pink" }));
    await userEvent.click(within(picker("flux")).getByRole("button", { name: "Save" }));
    expect(await within(picker("flux")).findByRole("alert")).toHaveTextContent("Pick one of the palette's colors.");
    expect(within(picker("flux")).getByRole("radio", { name: "Pink" })).toBeChecked();
    expect(markOf("flux")).toHaveAttribute("data-project-color", "blue");
  });

  it("moves within each radio group with the arrow keys, picking at each step and saving none", async () => {
    await show();
    const update = vi.spyOn(api, "updateProject").mockImplementation(async (_id, body) => ({ ...flux, ...body }));
    await userEvent.click(markButton("flux"));
    await userEvent.keyboard("{ArrowRight}");
    const next = PROJECT_COLORS[PROJECT_COLORS.findIndex((c) => c.id === flux.color) + 1]!;
    expect(within(picker("flux")).getByRole("radio", { name: next.name })).toHaveFocus();
    expect(within(picker("flux")).getByRole("radio", { name: next.name })).toBeChecked();
    // Tab goes on to the Icon group, where the arrows move among the icons only.
    await userEvent.tab();
    expect(within(picker("flux")).getByRole("radio", { name: "Anchor" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(within(picker("flux")).getByRole("radio", { name: PROJECT_ICONS[1]!.name })).toHaveFocus();
    expect(within(picker("flux")).getByRole("radio", { name: PROJECT_ICONS[1]!.name })).toBeChecked();
    expect(update).not.toHaveBeenCalled();
  });

  it("moves a whole row of icons on Up and Down, as many as the grid draws across", async () => {
    await show();
    const update = vi.spyOn(api, "updateProject").mockImplementation(async (_id, body) => ({ ...flux, ...body }));
    await userEvent.click(markButton("flux"));
    const grid = within(picker("flux")).getByRole("group", { name: "Icon" }).querySelector("div")!;
    // jsdom lays nothing out: the grid's columns are given as a browser resolves them, 14 across.
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) =>
      element === grid ? ({ gridTemplateColumns: Array(14).fill("32px").join(" ") } as CSSStyleDeclaration) : real(element, pseudo),
    );
    within(picker("flux")).getByRole("radio", { name: "Anchor" }).focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(within(picker("flux")).getByRole("radio", { name: PROJECT_ICONS[14]!.name })).toHaveFocus();
    expect(within(picker("flux")).getByRole("radio", { name: PROJECT_ICONS[14]!.name })).toBeChecked();
    await userEvent.keyboard("{ArrowUp}");
    expect(within(picker("flux")).getByRole("radio", { name: "Anchor" })).toHaveFocus();
    expect(within(picker("flux")).getByRole("radio", { name: "Anchor" })).toBeChecked();
    // Up from the top row goes nowhere.
    await userEvent.keyboard("{ArrowUp}");
    expect(within(picker("flux")).getByRole("radio", { name: "Anchor" })).toHaveFocus();
    expect(update).not.toHaveBeenCalled();
  });

  it("closes on Escape and gives the cursor back to the mark, leaving an open Remove question open", async () => {
    await show();
    await userEvent.click(within(row("flux")).getByRole("button", { name: "flux" }));
    await openConfirm("flux");
    await userEvent.click(markButton("flux"));
    expect(markButton("flux").closest("[data-takes-escape]")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(markButton("flux")).toHaveFocus();
    expect(markButton("flux")).toHaveAttribute("aria-expanded", "false");
    expect(markButton("flux").closest("[data-takes-escape]")).toBeNull();
    expect(within(row("flux")).getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("closes on a click outside and when the cursor leaves it", async () => {
    await show();
    await userEvent.click(markButton("flux"));
    await userEvent.click(screen.getByRole("heading", { name: "Projects" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(markButton("flux"));
    act(() => within(row("hive")).getByRole("button", { name: "hive" }).focus());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens over a scrim on a phone, and a tap on the scrim closes it", async () => {
    const query = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: vi.fn(() => query) });
    try {
      await show();
      await userEvent.click(markButton("flux"));
      await userEvent.click(within(row("flux")).getByTestId("picker-scrim"));
      expect(screen.queryByRole("dialog")).toBeNull();
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it("draws the picker on the popover ground, and as a sheet across the width with 44px targets on a phone", () => {
    const source = Object.entries(
      import.meta.glob<string>("../components/ProjectMarkPicker.module.css", { query: "?raw", import: "default", eager: true }),
    )[0]![1];
    const rule = (from: string, selector: string) =>
      from.slice(from.indexOf(`${selector} {`), from.indexOf("}", from.indexOf(`${selector} {`)));
    const picker = rule(source, ".picker");
    expect(picker).toContain("background: var(--color-popover-bg)");
    expect(picker).toContain("border: var(--border-width) solid var(--color-border-strong)");
    expect(picker).toContain("box-shadow: var(--shadow-popover)");
    const phone = source.slice(source.indexOf("@media (max-width: 40rem)"));
    expect(rule(phone, ".picker")).toContain("left: var(--space-3)");
    expect(rule(phone, ".picker")).toContain("right: var(--space-3)");
    expect(rule(phone, ".markButton")).toContain("width: var(--target-touch)");
    expect(rule(phone, ".target")).toContain("height: var(--target-touch)");
    expect(rule(phone, ".scrim")).toContain("background: var(--color-scrim)");
  });
});

describe("Projects page row chevron", () => {
  it("points right while the row is closed and down while it's open, as Home's entries and folds turn", () => {
    const source = Object.entries(
      import.meta.glob<string>("./Projects.module.css", { query: "?raw", import: "default", eager: true }),
    )[0]![1];
    const rule = (selector: string) => source.slice(source.indexOf(`${selector} {`), source.indexOf("}", source.indexOf(`${selector} {`)));
    expect(rule(".chevron")).toContain("transform: rotate(-90deg)");
    expect(rule('.toggle[aria-expanded="true"] .chevron')).toContain("transform: none");
    expect(source.replace(/\/\*[\s\S]*?\*\//g, "")).not.toContain("transition");
  });
});

describe("Projects page trust cue", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it("shows the warning icon and Trust warning in a closed row whose project has a trust warning, and in no other", async () => {
    await show();
    const hiveToggle = within(screen.getByRole("region", { name: "hive" })).getByRole("button", { name: "hive" });
    expect(hiveToggle).toHaveAttribute("aria-expanded", "false");
    const cue = within(hiveToggle).getByText("Trust warning");
    expect(cue.querySelector('svg[data-icon="controls.trust-warning"]')).not.toBeNull();
    expect(await within(hiveToggle).findByText("No rulebook")).toBeInTheDocument();
    expect(hiveToggle).toHaveAccessibleDescription("~/work/hive Trust warning No rulebook");
    // It sits beside the rulebook summary, before it.
    expect(cue.nextElementSibling).toHaveTextContent("No rulebook");
    const fluxToggle = within(screen.getByRole("region", { name: "flux" })).getByRole("button", { name: "flux" });
    expect(within(fluxToggle).queryByText("Trust warning")).toBeNull();
  });

  it("goes when Check again clears the warning", async () => {
    await show();
    vi.spyOn(api, "checkProject").mockResolvedValue({ projects: [flux, { ...hive, trustWarning: false }], cards: [], chats: [] });
    const row = screen.getByRole("region", { name: "hive" });
    await userEvent.click(within(row).getByRole("button", { name: "hive" }));
    await userEvent.click(within(row).getByRole("button", { name: "Check again" }));
    expect(within(row).queryByText("Trust warning")).toBeNull();
  });

  it("draws the cue in the needs-you ink, never the lamp's fill, and on the path's line on a phone", () => {
    const source = Object.entries(
      import.meta.glob<string>("./Projects.module.css", { query: "?raw", import: "default", eager: true }),
    )[0]![1];
    const rule = (from: string, selector: string) =>
      from.slice(from.indexOf(`${selector} {`), from.indexOf("}", from.indexOf(`${selector} {`)));
    const trust = rule(source, ".trust");
    expect(trust).toContain("color: var(--color-needs-you-text)");
    expect(trust).not.toContain("background");
    const phone = source.slice(source.indexOf("@media (max-width: 40rem)"));
    expect(rule(phone, ".toggle")).toContain('"path trust chevron"');
  });
});
