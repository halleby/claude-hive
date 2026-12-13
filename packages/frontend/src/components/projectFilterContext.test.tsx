import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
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
import { PROJECT_FILTER_KEY, ProjectFilterProvider, useProjectFilter } from "./projectFilterContext";

const project = (id: string, name: string, path = `/r/${id}`): ProjectSummary => ({
  id,
  name,
  path,
  trustWarning: false,
  notify: true,
  color: "blue",
  icon: "anchor",
});
const A = project("A", "alpha");
const B = project("B", "beta");
const C = project("C", "gamma");
const D = project("D", "delta");

// A folder, clau-apps, holds O and T; H and F sit beside it in /w (docs/specs/2026-12-06-project-folders-on-home.md).
const H = project("H", "hive", "/w/hive");
const O = project("O", "one", "/w/clau-apps/one");
const T = project("T", "two", "/w/clau-apps/two");
const F = project("F", "flux", "/w/flux");

const boardOf = (...projects: ProjectSummary[]): BoardResponse => ({ projects, cards: [], chats: [] });

function Probe({ ids = ["A", "B", "C"] }: { ids?: string[] }) {
  const { projects, folders, label, filtered, isShown, toggle, only, canHide, showAll } = useProjectFilter();
  const folder = folders.folders[0]?.projectIds ?? [];
  return (
    <div>
      <p data-testid="count">{projects.length}</p>
      <p data-testid="label">{label}</p>
      <p data-testid="filtered">{String(filtered)}</p>
      <p data-testid="shown">{ids.filter(isShown).join(",")}</p>
      <p data-testid="can hide">{ids.filter((id) => canHide([id])).join(",")}</p>
      <p data-testid="can hide folder">{String(canHide(folder))}</p>
      <p data-testid="folders">{folders.folders.map((f) => `${f.name}:${f.projectIds.join("+")}`).join(",")}</p>
      {ids.map((id) => (
        <span key={id}>
          <button onClick={() => toggle([id])}>toggle {id}</button>
          <button onClick={() => only([id])}>only {id}</button>
        </span>
      ))}
      <button onClick={() => toggle(folder)}>toggle folder</button>
      <button onClick={() => only(folder)}>only folder</button>
      <button onClick={() => toggle(["A", "Z"])}>toggle A and Z</button>
      <button onClick={() => only(["Z"])}>only Z</button>
      <button onClick={() => only(ids)}>only all</button>
      <button onClick={showAll}>show all</button>
    </div>
  );
}

const text = (id: string) => screen.getByTestId(id).textContent;
const stored = () => localStorage.getItem(PROJECT_FILTER_KEY);
const store = (value: unknown) => localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(value));

async function renderLoaded(ids?: string[], projects = [A, B, C]) {
  vi.spyOn(api, "board").mockResolvedValue(boardOf(...projects));
  const view = render(
    <ProjectFilterProvider>
      <Probe ids={ids} />
    </ProjectFilterProvider>,
  );
  await screen.findByText(String(projects.length), { selector: '[data-testid="count"]' });
  return view;
}

const click = (name: string) => userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  localStorage.clear();
  listeners.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("ProjectFilterProvider", () => {
  it("shows every project with nothing stored", async () => {
    await renderLoaded();
    expect(text("label")).toBe("All projects");
    expect(text("filtered")).toBe("false");
    expect(text("shown")).toBe("A,B,C");
  });

  it("only() shows only that project and stores the others as hidden", async () => {
    await renderLoaded();
    await click("only A");
    expect(text("shown")).toBe("A");
    expect(text("label")).toBe("alpha");
    expect(text("filtered")).toBe("true");
    expect(JSON.parse(stored()!)).toEqual(["B", "C"]);
    // Only on the one already shown changes nothing.
    await click("only A");
    expect(JSON.parse(stored()!)).toEqual(["B", "C"]);
  });

  it("a tick means shown: toggle() hides a shown project, and the label says what's left", async () => {
    await renderLoaded(["A", "B", "C", "D"], [A, B, C, D]);
    await click("toggle C");
    expect(text("shown")).toBe("A,B,D");
    expect(text("label")).toBe("All but gamma");
    expect(JSON.parse(stored()!)).toEqual(["C"]);
    await click("toggle D");
    expect(text("shown")).toBe("A,B");
    expect(text("label")).toBe("2 projects");
    expect(JSON.parse(stored()!)).toEqual(["C", "D"]);
    await click("toggle B");
    expect(text("label")).toBe("alpha");
  });

  it("won't hide the last shown project: canHide() is false for it, and toggle() changes nothing", async () => {
    await renderLoaded();
    expect(text("can hide")).toBe("A,B,C");
    await click("toggle A");
    await click("toggle B");
    expect(text("shown")).toBe("C");
    expect(text("can hide")).toBe("A,B");
    await click("toggle C");
    expect(text("shown")).toBe("C");
    expect(text("label")).toBe("gamma");
    expect(JSON.parse(stored()!)).toEqual(["A", "B"]);
  });

  it("showing the last hidden project with toggle() is All projects again, stored as an empty list", async () => {
    await renderLoaded();
    await click("toggle A");
    expect(text("label")).toBe("All but alpha");
    await click("toggle A");
    expect(text("filtered")).toBe("false");
    expect(text("label")).toBe("All projects");
    expect(text("shown")).toBe("A,B,C");
    expect(JSON.parse(stored()!)).toEqual([]);
  });

  it("drops ids of projects that don't exist, and does nothing with none left", async () => {
    await renderLoaded();
    await click("toggle A and Z");
    expect(text("shown")).toBe("B,C");
    expect(JSON.parse(stored()!)).toEqual(["A"]);
    await click("only Z");
    expect(text("shown")).toBe("B,C");
    expect(JSON.parse(stored()!)).toEqual(["A"]);
  });

  it("showAll() clears the filter and stores an empty list", async () => {
    await renderLoaded();
    await click("only A");
    await click("show all");
    expect(text("label")).toBe("All projects");
    expect(text("shown")).toBe("A,B,C");
    expect(JSON.parse(stored()!)).toEqual([]);
  });

  it("keeps the filter across a remount, standing in for a reload", async () => {
    const { unmount } = await renderLoaded();
    await click("only A");
    unmount();
    await renderLoaded();
    expect(text("label")).toBe("alpha");
    expect(text("filtered")).toBe("true");
    expect(text("shown")).toBe("A");
  });

  it("clears a stored value that hides every project once the list loads, and not before", async () => {
    store(["A", "B", "C"]);
    let resolve!: (board: BoardResponse) => void;
    vi.spyOn(api, "board").mockImplementation(() => new Promise((r) => (resolve = r)));
    const write = vi.spyOn(Storage.prototype, "setItem");
    render(
      <ProjectFilterProvider>
        <Probe ids={["A", "B", "C", "D"]} />
      </ProjectFilterProvider>,
    );
    expect(write).not.toHaveBeenCalled();
    await act(async () => resolve(boardOf(A, B, C)));
    expect(text("label")).toBe("All projects");
    expect(text("filtered")).toBe("false");
    expect(text("shown")).toBe("A,B,C,D");
    expect(JSON.parse(stored()!)).toEqual([]);
    // A project added later is one of all, not the only one shown.
    act(() => {
      for (const listener of listeners) listener({ type: "project.updated", project: D });
    });
    expect(text("label")).toBe("All projects");
    expect(text("shown")).toBe("A,B,C,D");
  });

  it("shows All projects for a stored value of unknown ids only", async () => {
    store(["Z"]);
    const write = vi.spyOn(Storage.prototype, "setItem");
    await renderLoaded();
    expect(text("label")).toBe("All projects");
    expect(text("filtered")).toBe("false");
    expect(text("shown")).toBe("A,B,C");
    expect(write).not.toHaveBeenCalled();
  });

  it.each([["{"], ['"A"'], ['{"0":"B"}'], ["[1,2]"], ['["B",3]']])("reads %s as no filter", async (raw) => {
    localStorage.setItem(PROJECT_FILTER_KEY, raw);
    await renderLoaded();
    expect(text("filtered")).toBe("false");
    expect(text("shown")).toBe("A,B,C");
  });

  it("reads storage that refuses as no filter", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await renderLoaded();
    expect(text("filtered")).toBe("false");
    expect(text("shown")).toBe("A,B,C");
  });

  it("keeps the filter for the visit when storage refuses the write", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await renderLoaded();
    await click("only A");
    expect(text("shown")).toBe("A");
    expect(text("label")).toBe("alpha");
  });

  it("goes by the stored ids before the list loads, without filtering, labelling or writing", async () => {
    store(["B"]);
    let resolve!: (board: BoardResponse) => void;
    vi.spyOn(api, "board").mockImplementation(() => new Promise((r) => (resolve = r)));
    const write = vi.spyOn(Storage.prototype, "setItem");
    render(
      <ProjectFilterProvider>
        <Probe />
      </ProjectFilterProvider>,
    );
    expect(text("shown")).toBe("A,C");
    expect(text("filtered")).toBe("false");
    expect(text("label")).toBe("All projects");
    await click("toggle A");
    await click("only A");
    await click("show all");
    expect(text("shown")).toBe("A,C");
    expect(write).not.toHaveBeenCalled();

    await act(async () => resolve(boardOf(A, B, C)));
    expect(text("filtered")).toBe("true");
    expect(text("label")).toBe("All but beta");
    expect(text("shown")).toBe("A,C");
  });

  it("stores only existing ids, dropping a stale one", async () => {
    store(["B", "Z"]);
    await renderLoaded();
    expect(text("shown")).toBe("A,C");
    await click("toggle C");
    expect(JSON.parse(stored()!)).toEqual(["B", "C"]);
  });

  it("shows an id it doesn't know, and a project added while the filter is on", async () => {
    store(["B", "C"]);
    await renderLoaded(["A", "B", "C", "D"]);
    expect(text("shown")).toBe("A,D");
    expect(text("label")).toBe("alpha");
    act(() => {
      for (const listener of listeners) listener({ type: "project.updated", project: D });
    });
    expect(text("count")).toBe("4");
    expect(text("shown")).toBe("A,D");
    expect(text("label")).toBe("2 projects");
  });

  it("drops a removed project, and clears the filter when it was the only one shown", async () => {
    store(["B", "C"]);
    await renderLoaded(["A", "B", "C", "D"]);
    expect(text("label")).toBe("alpha");
    act(() => {
      for (const listener of listeners) listener({ type: "project.deleted", projectId: "A" });
    });
    expect(text("count")).toBe("2");
    expect(text("label")).toBe("All projects");
    expect(text("filtered")).toBe("false");
    expect(JSON.parse(stored()!)).toEqual([]);
    // Adding a project afterwards doesn't bring B and C's old hiding back: everything stays shown.
    act(() => {
      for (const listener of listeners) listener({ type: "project.updated", project: D });
    });
    expect(text("count")).toBe("3");
    expect(text("label")).toBe("All projects");
    expect(text("filtered")).toBe("false");
    expect(text("shown")).toBe("A,B,C,D");
  });

  it("clears a filter whose only shown project went while the page was closed", async () => {
    store(["B", "C"]);
    await renderLoaded(["B", "C", "D"], [B, C]);
    expect(text("label")).toBe("All projects");
    expect(JSON.parse(stored()!)).toEqual([]);
    act(() => {
      for (const listener of listeners) listener({ type: "project.updated", project: D });
    });
    expect(text("label")).toBe("All projects");
    expect(text("shown")).toBe("B,C,D");
  });

  it("renames the label when a shown project is removed and others stay shown", async () => {
    store(["C"]);
    await renderLoaded();
    expect(text("label")).toBe("All but gamma");
    act(() => {
      for (const listener of listeners) listener({ type: "project.deleted", projectId: "B" });
    });
    expect(text("label")).toBe("alpha");
    expect(text("filtered")).toBe("true");
  });

  it("keeps isShown the same function across renders that change nothing it reads", async () => {
    const seen = new Set<unknown>();
    function Recorder() {
      const { isShown } = useProjectFilter();
      seen.add(isShown);
      return null;
    }
    function Host() {
      const [n, setN] = useState(0);
      return (
        <>
          <button onClick={() => setN(n + 1)}>render {n}</button>
          <Recorder />
        </>
      );
    }
    vi.spyOn(api, "board").mockResolvedValue(boardOf(A, B, C));
    render(
      <ProjectFilterProvider>
        <Host />
        <Probe />
      </ProjectFilterProvider>,
    );
    await screen.findByText("3", { selector: '[data-testid="count"]' });
    const before = seen.size;
    await click("render 0");
    await click("render 1");
    expect(seen.size).toBe(before);
  });

  it("shows everything and does nothing outside a provider", async () => {
    store(["B"]);
    render(<Probe />);
    expect(text("label")).toBe("All projects");
    expect(text("filtered")).toBe("false");
    expect(text("shown")).toBe("A,B,C");
    expect(text("can hide")).toBe("");
    expect(text("folders")).toBe("");
    await click("toggle A");
    await click("only A");
    await click("show all");
    expect(text("shown")).toBe("A,B,C");
    expect(JSON.parse(stored()!)).toEqual(["B"]);
  });
});

describe("ProjectFilterProvider with a project folder", () => {
  const ids = ["H", "O", "T", "F"];
  const loaded = () => renderLoaded(ids, [H, O, T, F]);

  it("finds the folder from the projects' paths, as Home does", async () => {
    await loaded();
    expect(text("folders")).toBe("clau-apps:O+T");
  });

  it("hides a folder's projects with one toggle, and names the label after it", async () => {
    await loaded();
    await click("toggle folder");
    expect(text("shown")).toBe("H,F");
    expect(text("label")).toBe("All but clau-apps");
    expect(JSON.parse(stored()!)).toEqual(["O", "T"]);
    await click("toggle folder");
    expect(text("label")).toBe("All projects");
    expect(JSON.parse(stored()!)).toEqual([]);
  });

  it("shows all of a folder that shows some of its projects", async () => {
    await loaded();
    await click("toggle O");
    expect(text("shown")).toBe("H,T,F");
    expect(text("label")).toBe("All but one");
    await click("toggle folder");
    expect(text("shown")).toBe("H,O,T,F");
    expect(text("filtered")).toBe("false");
  });

  it("only() on a folder shows its projects, and the label names the folder", async () => {
    await loaded();
    await click("only folder");
    expect(text("shown")).toBe("O,T");
    expect(text("label")).toBe("clau-apps");
    expect(JSON.parse(stored()!)).toEqual(["H", "F"]);
    // Hiding the whole folder would hide everything.
    expect(text("can hide folder")).toBe("false");
    await click("toggle folder");
    expect(text("shown")).toBe("O,T");
  });

  it("names one shown project before its folder, and counts what fits no name", async () => {
    await loaded();
    await click("only O");
    expect(text("label")).toBe("one");
    await click("toggle H");
    expect(text("label")).toBe("2 projects");
    await click("toggle folder");
    expect(text("label")).toBe("All but flux");
  });

  // The spec's label order: "one project shows" comes before "All but <folder>". With one project outside the folder,
  // hiding the folder names that project (Check round 1, How to verify 1).
  it("names the one project left when a hidden folder leaves only it", async () => {
    await renderLoaded(["H", "O", "T"], [H, O, T]);
    expect(text("folders")).toBe("clau-apps:O+T");
    await click("toggle folder");
    expect(text("shown")).toBe("H");
    expect(text("label")).toBe("hive");
    expect(JSON.parse(stored()!)).toEqual(["O", "T"]);
  });

  it("only() over every project is All projects", async () => {
    await loaded();
    expect(text("can hide folder")).toBe("true");
    await click("toggle folder");
    await click("only all");
    expect(text("filtered")).toBe("false");
    expect(JSON.parse(stored()!)).toEqual([]);
  });

  it("shows a project added to a hidden folder, and the label stops naming the folder", async () => {
    store(["O", "T"]);
    await loaded();
    expect(text("label")).toBe("All but clau-apps");
    const third = project("X", "three", "/w/clau-apps/three");
    act(() => {
      for (const listener of listeners) listener({ type: "project.updated", project: third });
    });
    expect(text("folders")).toBe("clau-apps:O+T+X");
    expect(text("label")).toBe("3 projects");
  });
});


describe("at phone width, now that Home holds the filter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("applies a stored filter, and the filter's actions work", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {},
    }));
    store(["B"]);
    vi.spyOn(api, "board").mockResolvedValue(boardOf(A, B, C));
    render(
      <ProjectFilterProvider>
        <Probe />
      </ProjectFilterProvider>,
    );
    await screen.findByText("3");
    await waitFor(() => expect(text("shown")).toBe("A,C"));
    expect(text("filtered")).toBe("true");
    expect(text("label")).toBe("All but beta");
    await click("show all");
    expect(text("shown")).toBe("A,B,C");
    expect(stored()).toBe(JSON.stringify([]));
  });
});
