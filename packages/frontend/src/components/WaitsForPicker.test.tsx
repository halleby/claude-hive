import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WaitLink, WaitOption } from "@hive/shared";
import { api } from "../api/client";
import { waitProject } from "./waitFixtures";
import { WaitsForPicker } from "./WaitsForPicker";

afterEach(() => vi.restoreAllMocks());

const flux = waitProject("p1", "flux");
const kit = waitProject("p2", "clau-appkit");
const claurity = waitProject("p3", "claurity");

// Own project first, then Home's order, as the server lists them; board lane order inside each.
const options: WaitOption[] = [
  { id: "r1", title: "Printer list", lane: "refine", loop: false, project: flux },
  { id: "b1", title: "Font size", lane: "build", loop: false, project: flux },
  { id: "i1", title: "Phase 2", lane: "ideas", loop: true, project: flux },
  { id: "k1", title: "Screens paint their own ground", lane: "build", loop: false, project: kit },
  { id: "k2", title: "New kit parts", lane: "done", loop: false, project: kit },
  { id: "c1", title: "Claurity goes live", lane: "ideas", loop: false, project: claurity },
];

const linkOf = (id: string): WaitLink => {
  const o = options.find((x) => x.id === id)!;
  return { id: o.id, title: o.title, lane: o.lane, project: o.project };
};

function Harness({ projectId = "p1", forCard, start = [], onChange = () => {}, note, links, current }: {
  projectId?: string | null; forCard?: string; start?: WaitLink[]; onChange?: (links: WaitLink[]) => void;
  note?: boolean; links?: boolean; current?: WaitLink[];
}) {
  const [value, setValue] = useState<WaitLink[]>(start);
  return (
    <MemoryRouter>
      <WaitsForPicker
        projectId={projectId}
        forCard={forCard}
        value={value}
        note={note}
        links={links}
        current={current}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    </MemoryRouter>
  );
}

const openList = async () => {
  await userEvent.click(await screen.findByRole("button", { name: /^(Nothing|Add a card)$/ }));
  await screen.findByRole("checkbox", { name: "Font size" });
};

describe("WaitsForPicker", () => {
  it("is a group named Waits for, closed on Nothing, and fetches the project's options for the idea", async () => {
    const fetch = vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    render(<Harness forCard="c9" />);
    expect(screen.getByRole("group", { name: "Waits for" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nothing" })).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("p1", "c9"));
    expect(screen.queryByLabelText("Find a card")).toBeNull();
  });

  it("opens a search over every project's cards, grouped by project with the idea's own first", async () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    render(<Harness />);
    await openList();
    expect(screen.getByLabelText("Find a card")).toHaveFocus();
    const groups = screen.getAllByRole("group").filter((g) => g.getAttribute("aria-label"));
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual(["flux", "clau-appkit", "claurity"]);
    expect(within(groups[0]!).getByText("this project")).toBeInTheDocument();
    expect(within(groups[1]!).getByRole("checkbox", { name: "Screens paint their own ground" })).toBeInTheDocument();
  });

  it("finds a card by its title and by its project's name", async () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    render(<Harness />);
    await openList();
    await userEvent.type(screen.getByLabelText("Find a card"), "screens");
    expect(screen.getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual(["Screens paint their own ground"]);
    await userEvent.clear(screen.getByLabelText("Find a card"));
    await userEvent.type(screen.getByLabelText("Find a card"), "claurity");
    expect(screen.getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual(["Claurity goes live"]);
    await userEvent.clear(screen.getByLabelText("Find a card"));
    await userEvent.type(screen.getByLabelText("Find a card"), "zzz");
    expect(screen.getByText("No card matches “zzz”.")).toBeInTheDocument();
  });

  it("greys a card that waits for this idea, with its words", async () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    render(<Harness />);
    await openList();
    const loop = screen.getByRole("checkbox", { name: "Phase 2" });
    expect(loop).toBeDisabled();
    expect(loop.closest("label")).toHaveTextContent("waits for this idea");
    expect(screen.getByRole("checkbox", { name: "Font size" })).toBeEnabled();
  });

  it("ticks and unticks, counts the picks in the foot, and Done closes the list onto rows", async () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await openList();
    expect(screen.getByText("No cards picked")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Font size" }));
    expect(screen.getByText("1 card picked")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Screens paint their own ground" }));
    expect(screen.getByText("2 cards picked")).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith([linkOf("b1"), linkOf("k1")]);
    await userEvent.click(screen.getByRole("checkbox", { name: "Font size" }));
    expect(screen.getByText("1 card picked")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Font size" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByLabelText("Find a card")).toBeNull();
    expect(screen.getByRole("button", { name: "Add a card" })).toHaveFocus();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("shows a row for each pick with its project when that's another one, its lane or on main, and Remove", async () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    const onChange = vi.fn();
    render(<Harness start={[linkOf("b1"), linkOf("k1"), linkOf("k2")]} onChange={onChange} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Font size");
    expect(rows[0]).not.toHaveTextContent("flux");
    expect(rows[0]).toHaveTextContent("Build");
    expect(rows[1]).toHaveTextContent("clau-appkit · Screens paint their own ground");
    expect(rows[1]!.querySelector('svg[data-icon="projects.bee"]')).not.toBeNull();
    expect(rows[2]).toHaveTextContent("New kit parts");
    expect(rows[2]).toHaveTextContent("on main");
    await userEvent.click(within(rows[1]!).getByRole("button", { name: "Remove Screens paint their own ground" }));
    expect(onChange).toHaveBeenLastCalledWith([linkOf("b1"), linkOf("k2")]);
    expect(screen.getByRole("button", { name: "Add a card" })).toBeInTheDocument();
  });

  it("sorts the picks on every pick: not on main first, the idea's own project first, then Home's order", async () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await openList();
    for (const name of ["Claurity goes live", "New kit parts", "Screens paint their own ground", "Font size"]) {
      await userEvent.click(screen.getByRole("checkbox", { name }));
    }
    expect(onChange.mock.lastCall![0].map((l: WaitLink) => l.id)).toEqual(["b1", "k1", "c1", "k2"]);
  });

  it("reads the live saved link before the fetched option", async () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    render(<Harness start={[linkOf("b1")]} current={[{ ...linkOf("b1"), lane: "done" }]} />);
    expect(screen.getByRole("listitem")).toHaveTextContent("on main");
    expect(screen.getByRole("listitem")).not.toHaveTextContent("Build");
  });

  it("fetches again when a saved link's lane changes", async () => {
    const fetch = vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    const view = (lane: "build" | "done") => (
      <WaitsForPicker projectId="p1" forCard="c9" value={[linkOf("b1")]} current={[{ ...linkOf("b1"), lane }]} onChange={() => {}} />
    );
    const { rerender } = render(view("build"));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    rerender(view("done"));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("fetches again when the project changes, and keeps the picks", async () => {
    const fetch = vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    const { rerender } = render(<Harness projectId="p1" start={[linkOf("k1")]} />);
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("p1", undefined));
    rerender(<Harness projectId="p2" start={[linkOf("k1")]} />);
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("p2", undefined));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("is disabled with Choose a project first. until a project is chosen, and fetches nothing", () => {
    const fetch = vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    render(<Harness projectId={null} />);
    expect(screen.getByRole("button", { name: "Nothing" })).toBeDisabled();
    expect(screen.getByText("Choose a project first.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says a deleted card as A deleted card, on main, and keeps it as a row", async () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    render(<Harness start={[{ id: "gone", title: null, lane: null, project: null }]} />);
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("A deleted card");
    expect(row).toHaveTextContent("on main");
    const ready = screen.getByText("The card it waited for is on main");
    expect(ready.querySelector('svg[data-icon="lanes.done"]')).not.toBeNull();
    expect(ready).not.toHaveTextContent("✓");
  });

  it("links the rows' titles only where it's told to", () => {
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
    const { unmount } = render(<Harness start={[linkOf("b1")]} />);
    expect(screen.queryByRole("link")).toBeNull();
    unmount();
    render(<Harness start={[linkOf("b1")]} links />);
    expect(screen.getByRole("link", { name: "Font size" })).toHaveAttribute("href", "/cards/b1");
  });

  describe("the note", () => {
    const note = async (start: WaitLink[]) => {
      vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
      render(<Harness start={start} />);
      await waitFor(() => expect(api.waitOptions).toHaveBeenCalled());
    };

    it("for none says what to pick", async () => {
      await note([]);
      expect(screen.getByText("Pick the cards this idea builds on, and Start waits until they're on main.")).toBeInTheDocument();
    });

    it("for one says what Start waits for and where that card is, or that it's on main", async () => {
      await note([linkOf("b1")]);
      expect(screen.getByText("Start waits until “Font size” is on main. It's in Build now.")).toBeInTheDocument();
    });

    it("for one on main says so with the done circle", async () => {
      await note([linkOf("k2")]);
      const ready = screen.getByText("New kit parts is on main");
      expect(ready.querySelector('svg[data-icon="lanes.done"]')).not.toBeNull();
    });

    it("for two says both, and how many are on main now", async () => {
      await note([linkOf("b1"), linkOf("k2")]);
      expect(screen.getByText("Start waits until both are on main. 1 is now.")).toBeInTheDocument();
    });

    it("for three says all 3, and for all on main says so", async () => {
      await note([linkOf("b1"), linkOf("k1"), linkOf("r1")]);
      expect(screen.getByText("Start waits until all 3 are on main.")).toBeInTheDocument();
    });

    it("for several on main says Both cards or All 3 cards", async () => {
      await note([linkOf("k2"), { id: "zz", title: "Old card", lane: "done", project: null }]);
      expect(screen.getByText("Both cards are on main")).toBeInTheDocument();
    });

    it("is left out with note={false}", async () => {
      vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
      render(<Harness note={false} />);
      await waitFor(() => expect(api.waitOptions).toHaveBeenCalled());
      expect(screen.queryByText(/Pick the cards this idea builds on/)).not.toBeInTheDocument();
    });
  });

  describe("Escape and Enter", () => {
    it("Escape closes the list and nothing around it, from outside the list too", async () => {
      vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
      const outer = vi.fn();
      window.addEventListener("keydown", outer);
      try {
        render(
          <>
            <input aria-label="elsewhere" />
            <Harness />
          </>,
        );
        await openList();
        await userEvent.keyboard("{Escape}");
        expect(screen.queryByLabelText("Find a card")).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Nothing" }));
        screen.getByLabelText("elsewhere").focus();
        await userEvent.keyboard("{Escape}");
        expect(screen.queryByLabelText("Find a card")).toBeNull();
        // Closed, the list takes no Escape: the page's own listeners see it.
        outer.mockClear();
        await userEvent.keyboard("{Escape}");
        expect(outer).toHaveBeenCalled();
      } finally {
        window.removeEventListener("keydown", outer);
      }
    });

    it("carries data-takes-escape while the list is open", async () => {
      vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
      render(<Harness />);
      const group = screen.getByRole("group", { name: "Waits for" });
      expect(group).not.toHaveAttribute("data-takes-escape");
      await openList();
      expect(group).toHaveAttribute("data-takes-escape");
    });

    it("Enter in the search field or on a tick submits no form around it", async () => {
      vi.spyOn(api, "waitOptions").mockResolvedValue({ options });
      const submit = vi.fn((event: { preventDefault(): void }) => event.preventDefault());
      render(
        <form onSubmit={submit}>
          <Harness />
        </form>,
      );
      await openList();
      await userEvent.type(screen.getByLabelText("Find a card"), "font{Enter}");
      expect(submit).not.toHaveBeenCalled();
      screen.getByRole("checkbox", { name: "Font size" }).focus();
      await userEvent.keyboard("{Enter}");
      expect(submit).not.toHaveBeenCalled();
    });
  });
});
