import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, HiveEvent, ProjectSummary } from "@hive/shared";

// Subscribes in an effect, as the real hook does, so every mounted listener hears every event.
const listeners = new Set<(event: HiveEvent) => void>();
vi.mock("../api/events", async () => {
  const { useEffect, useRef } = await import("react");
  return {
    useHiveEvents: (handler: (event: HiveEvent) => void) => {
      const ref = useRef(handler);
      ref.current = handler;
      useEffect(() => {
        const listener = (event: HiveEvent) => ref.current(event);
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      }, []);
    },
    useStreamOpen: () => {},
    subscribe: () => () => {},
    onStreamOpen: () => () => {},
  };
});

import { api } from "../api/client";
import { ProjectFilter } from "./ProjectFilter";
import { ProjectFilterProvider } from "./projectFilterContext";

const project = (id: string, name: string, path = `/r/${id}`): ProjectSummary => ({
  id,
  name,
  path,
  trustWarning: false,
  notify: true,
  color: "blue",
  icon: "anchor",
});
const boardOf = (...projects: ProjectSummary[]): BoardResponse => ({ projects, cards: [], chats: [] });
const three = [project("A", "A"), project("B", "B"), project("C", "C")];
// clau-apps holds one and two; hive and flux sit beside it in /w, so it's a folder as on Home.
const withFolder = [
  project("H", "hive", "/w/hive"),
  project("O", "one", "/w/clau-apps/one"),
  project("T", "two", "/w/clau-apps/two"),
  project("F", "flux", "/w/flux"),
];

async function show(projects: ProjectSummary[] = three) {
  const spy = vi.spyOn(api, "board").mockResolvedValue(boardOf(...projects));
  const view = render(
    <MemoryRouter>
      <ProjectFilterProvider>
        <ProjectFilter />
        <button>outside</button>
      </ProjectFilterProvider>
    </MemoryRouter>,
  );
  await vi.waitFor(() => expect(spy).toHaveBeenCalled());
  return view;
}

const button = (name = /^Projects:/) => screen.getByRole("button", { name });
const box = (name: string) => screen.getByRole("checkbox", { name });
const onlyButton = (name: string) => screen.getByRole("button", { name: `Only ${name}` });
/** Every row's words, in order: the box's label, without Only. */
const rows = () =>
  within(screen.getByRole("group", { name: "Show projects" }))
    .getAllByRole("checkbox")
    .map((b) => b.closest("label")!.textContent);
const openFilter = async () => userEvent.click(await screen.findByRole("button", { name: /^Projects:/ }));

beforeEach(() => {
  localStorage.clear();
  listeners.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("ProjectFilter", () => {
  it("isn't there with one project", async () => {
    await show([project("A", "A")]);
    // Give the board's answer time to land.
    await screen.findByRole("button", { name: "outside" });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("button", { name: /^Projects:/ })).toBeNull();
  });

  it("is a closed button named for what's shown, with three projects", async () => {
    await show();
    const projects = await screen.findByRole("button", { name: "Projects: All projects" });
    expect(projects).toHaveAttribute("aria-expanded", "false");
    expect(projects).not.toHaveAttribute("data-filtered");
  });

  it("opens to every box ticked on All projects, in board order, with Only on each project", async () => {
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Projects: All projects" }));
    expect(button()).toHaveAttribute("aria-expanded", "true");
    const group = screen.getByRole("group", { name: "Show projects" });
    expect(button()).toHaveAttribute("aria-controls", group.id);
    expect(rows()).toEqual(["All projects", "A", "B", "C"]);
    for (const name of ["All projects", "A", "B", "C"]) expect(box(name)).toBeChecked();
    for (const name of ["A", "B", "C"]) {
      expect(box(name)).toBeEnabled();
      // A compact ghost button with the visible word Only, named after its row.
      expect(onlyButton(name)).toHaveTextContent(/^Only$/);
      expect(onlyButton(name)).toHaveAttribute("data-compact");
      expect(onlyButton(name)).toHaveAttribute("data-variant", "ghost");
    }
    expect(screen.queryByRole("button", { name: "Only All projects" })).toBeNull();
  });

  it("follows projects.reordered in the list without another load", async () => {
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Projects: All projects" }));
    const group = screen.getByRole("group", { name: "Show projects" });
    const order = () =>
      within(group)
        .getAllByRole("checkbox")
        .map((c) => c.closest("label")?.textContent ?? "")
        .filter((t) => !t.startsWith("All projects"));
    expect(order()).toEqual(["A", "B", "C"]);
    act(() => listeners.forEach((l) => l({ type: "projects.reordered", projectIds: ["C", "A", "B"] })));
    expect(order()).toEqual(["C", "A", "B"]);
    expect(api.board).toHaveBeenCalledTimes(1);
  });

  it("unticks a project to hide it, staying open, and names the button after what's left", async () => {
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Projects: All projects" }));
    await userEvent.click(box("A"));
    expect(screen.getByRole("group", { name: "Show projects" })).toBeInTheDocument();
    expect(box("A")).not.toBeChecked();
    expect(box("B")).toBeChecked();
    expect(box("C")).toBeChecked();
    expect(box("All projects")).not.toBeChecked();
    expect(button()).toHaveAccessibleName("Projects: All but A");
    expect(button()).toHaveAttribute("data-filtered", "true");
    expect(JSON.parse(localStorage.getItem("hive.projectFilter")!)).toEqual(["A"]);
  });

  it("greys the last shown project's box, and says why in its row's title", async () => {
    await show();
    await openFilter();
    await userEvent.click(box("A"));
    await userEvent.click(box("B"));
    expect(button()).toHaveAccessibleName("Projects: C");
    expect(box("C")).toBeChecked();
    expect(box("C")).toBeDisabled();
    expect(box("C").closest("[title]")).toHaveAttribute("title", "The last project shown can't be hidden.");
    expect(box("A").closest("[title]")).toBeNull();
    expect(box("A")).toBeEnabled();
  });

  it("shows only one project with Only, greys its box, and All projects shows every project again", async () => {
    await show();
    await openFilter();
    await userEvent.click(onlyButton("B"));
    expect(button()).toHaveAccessibleName("Projects: B");
    expect(box("A")).not.toBeChecked();
    expect(box("B")).toBeChecked();
    expect(box("B")).toBeDisabled();
    expect(box("C")).not.toBeChecked();
    // Only on the row that already is the only one shown changes nothing.
    await userEvent.click(onlyButton("B"));
    expect(button()).toHaveAccessibleName("Projects: B");
    await userEvent.click(box("All projects"));
    for (const name of ["All projects", "A", "B", "C"]) expect(box(name)).toBeChecked();
    expect(button()).toHaveAccessibleName("Projects: All projects");
  });

  it("changes nothing when All projects is clicked while ticked, and clears a filter when it isn't", async () => {
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Projects: All projects" }));
    await userEvent.click(box("All projects"));
    expect(box("All projects")).toBeChecked();
    expect(button()).toHaveAccessibleName("Projects: All projects");
    await userEvent.click(box("B"));
    expect(button()).toHaveAccessibleName("Projects: All but B");
    await userEvent.click(box("All projects"));
    expect(box("All projects")).toBeChecked();
    expect(box("B")).toBeChecked();
    expect(button()).toHaveAccessibleName("Projects: All projects");
    expect(button()).not.toHaveAttribute("data-filtered");
  });

  it("reads a stored hidden id as that project hidden, with its box empty", async () => {
    localStorage.setItem("hive.projectFilter", JSON.stringify(["B"]));
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Projects: All but B" }));
    expect(box("B")).not.toBeChecked();
    expect(box("A")).toBeChecked();
    expect(box("C")).toBeChecked();
  });

  it("closes on Escape, with focus back on the button, and keeps the Escape to itself", async () => {
    const seen: string[] = [];
    const onKey = (event: KeyboardEvent) => seen.push(event.key);
    window.addEventListener("keydown", onKey);
    try {
      await show();
      await userEvent.click(await screen.findByRole("button", { name: "Projects: All projects" }));
      box("B").focus();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("group", { name: "Show projects" })).toBeNull();
      expect(button()).toHaveFocus();
      expect(button()).toHaveAttribute("aria-expanded", "false");
      expect(seen).not.toContain("Escape");
    } finally {
      window.removeEventListener("keydown", onKey);
    }
  });

  it("closes on a mousedown outside", async () => {
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Projects: All projects" }));
    await userEvent.click(screen.getByRole("button", { name: "outside" }));
    expect(screen.queryByRole("group", { name: "Show projects" })).toBeNull();
  });

  it("puts a long name in the button's title", async () => {
    const long = "a-very-long-project-name-that-will-not-fit-in-the-header";
    localStorage.setItem("hive.projectFilter", JSON.stringify(["B"]));
    await show([project("A", long), project("B", "B")]);
    const projects = await screen.findByRole("button", { name: `Projects: ${long}` });
    expect(projects).toHaveAttribute("title", long);
  });
});

describe("ProjectFilter with a project folder", () => {
  it("draws the folder as one row with the folder mark, and its projects in a group under it", async () => {
    await show(withFolder);
    await openFilter();
    expect(rows()).toEqual(["All projects", "clau-apps", "one", "two", "hive", "flux"]);
    const folderRow = box("clau-apps").closest("label")!;
    expect(folderRow.querySelector('svg[data-icon="navigation.folder"]')).not.toBeNull();
    const group = screen.getByRole("group", { name: "clau-apps" });
    expect(within(group).getAllByRole("checkbox").map((b) => b.closest("label")!.textContent)).toEqual(["one", "two"]);
    expect(within(group).queryByRole("checkbox", { name: "clau-apps" })).toBeNull();
    expect(box("clau-apps")).toBeChecked();
    expect(onlyButton("clau-apps")).toBeInTheDocument();
  });

  it("hides all of a folder's projects with its box, and names the button after it", async () => {
    await show(withFolder);
    await openFilter();
    await userEvent.click(box("clau-apps"));
    expect(button()).toHaveAccessibleName("Projects: All but clau-apps");
    for (const name of ["clau-apps", "one", "two"]) expect(box(name)).not.toBeChecked();
    for (const name of ["hive", "flux"]) expect(box(name)).toBeChecked();
    expect(JSON.parse(localStorage.getItem("hive.projectFilter")!)).toEqual(["O", "T"]);
  });

  it("shows a folder's box mixed while some of its projects show, and a click shows them all", async () => {
    await show(withFolder);
    await openFilter();
    await userEvent.click(box("one"));
    expect(box("clau-apps")).toBePartiallyChecked();
    expect(button()).toHaveAccessibleName("Projects: All but one");
    await userEvent.click(box("clau-apps"));
    expect(box("clau-apps")).not.toBePartiallyChecked();
    for (const name of ["clau-apps", "one", "two"]) expect(box(name)).toBeChecked();
    expect(button()).toHaveAccessibleName("Projects: All projects");
  });

  it("shows only a folder's projects with its Only, and greys its box", async () => {
    await show(withFolder);
    await openFilter();
    await userEvent.click(onlyButton("clau-apps"));
    expect(button()).toHaveAccessibleName("Projects: clau-apps");
    for (const name of ["hive", "flux"]) expect(box(name)).not.toBeChecked();
    for (const name of ["clau-apps", "one", "two"]) expect(box(name)).toBeChecked();
    expect(box("clau-apps")).toBeDisabled();
    // One project of the folder can still go: the other shows.
    expect(box("one")).toBeEnabled();
    await userEvent.click(onlyButton("two"));
    expect(button()).toHaveAccessibleName("Projects: two");
    expect(box("two")).toBeDisabled();
    expect(box("clau-apps")).toBePartiallyChecked();
    expect(box("clau-apps")).toBeEnabled();
  });
});

describe("ProjectFilter's icon", () => {
  it("draws the projects-filter icon beside its label, keeps its name, and keeps its caret", async () => {
    await show();
    const b = await screen.findByRole("button", { name: /^Projects:/ });
    expect(b.querySelector('svg[data-icon="navigation.projects-filter"]')).not.toBeNull();
    expect(b.getAttribute("aria-label")).toMatch(/^Projects: /);
    // The caret is the set's own chevron, not a drawing of the button's own.
    expect(b.querySelector('svg[data-icon="controls.expand"]')).not.toBeNull();
    expect(b.querySelectorAll("svg:not([data-icon])")).toHaveLength(0);
  });
});
