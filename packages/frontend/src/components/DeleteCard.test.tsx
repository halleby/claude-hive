import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BinCardResult, CardDetail } from "@hive/shared";
import { api } from "../api/client";
import { binned } from "./binFixtures";
import { BinnedLine } from "./BinnedLine";
import { DeleteCard } from "./DeleteCard";
import { waitProject } from "./waitFixtures";

const detail = {
  id: "c1", lane: "build", branch: "hive/printer-font-c1", title: "T", waitedBy: [],
} as unknown as CardDetail;

afterEach(() => vi.restoreAllMocks());

vi.mock("../api/events", () => ({ useHiveEvents: () => {}, useStreamOpen: () => {} }));

/** What the card's ☰ menu does: a Delete card button that opens the confirm row from outside. */
function Opener({ detail: d, gone, open = false }: { detail: CardDetail; gone: boolean; open?: boolean }) {
  const [confirming, setConfirming] = useState(open);
  return (
    <>
      <button onClick={() => setConfirming(true)}>Delete card</button>
      <DeleteCard detail={d} gone={gone} confirming={confirming} onClose={() => setConfirming(false)} />
    </>
  );
}

/** The card page at /cards/c1, with the board and its Undo line at /board. */
function Pages({ over = {}, gone = false, open = false }: { over?: Partial<CardDetail>; gone?: boolean; open?: boolean }) {
  return (
    <MemoryRouter initialEntries={["/cards/c1"]}>
      <Routes>
        <Route path="/board" element={<><p>The board</p><BinnedLine /></>} />
        <Route path="/cards/:id" element={<Opener detail={{ ...detail, ...over }} gone={gone} open={open} />} />
      </Routes>
    </MemoryRouter>
  );
}
const show = (over: Partial<CardDetail> = {}, gone = false) => render(<Pages over={over} gone={gone} />);

describe("DeleteCard", () => {
  it("names the branch and the loss, then deletes and goes to the board", async () => {
    const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
    show();
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.getByText(
      "Delete this card? Its worktree and the branch hive/printer-font-c1 are removed, and its history is deleted. " +
        "Work that isn't on main is lost.",
    )).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleted).toHaveBeenCalledWith("c1", []);
    expect(await screen.findByText("The board")).toBeInTheDocument();
  });

  it("names the ideas that wait for the card, one through the other, and sends their ids", async () => {
    const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
    show({
      deletedWith: {
        goes: [
          { id: "i2", title: "Phase 2", through: null },
          { id: "i3", title: "Phase 3", through: { id: "i2", title: "Phase 2" } },
        ],
        stays: [],
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.getByText(/These 2 ideas wait for it, and are deleted too:/)).toBeInTheDocument();
    expect(screen.getByText("Phase 2")).toBeInTheDocument();
    expect(screen.getByText("Phase 3 (waits for Phase 2)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleted).toHaveBeenCalledWith("c1", ["i2", "i3"]);
  });

  it("names the ideas that go and the ideas of other projects that stay, and sends only the ones that go", async () => {
    const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
    show({
      projectId: "p1",
      deletedWith: {
        goes: [{ id: "i2", title: "Phase 2", through: null, project: waitProject("p1", "flux") }],
        stays: [
          { id: "o1", title: "Claurity goes live", through: null, project: waitProject("p2", "claurity") },
          { id: "o2", title: "Clausubs release", through: { id: "o1", title: "Claurity goes live" }, project: waitProject("p3", "clausubs") },
        ],
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.getByText(/This idea waits for it, and is deleted too:/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Ideas deleted too" })).getByText("Phase 2")).toBeInTheDocument();
    expect(screen.getByText("These 2 ideas in other projects stay, and no longer wait for it:")).toBeInTheDocument();
    const stays = within(screen.getByRole("list", { name: "Ideas that stay" }));
    expect(stays.getAllByRole("listitem")[0]).toHaveTextContent("claurity · Claurity goes live");
    expect(stays.getAllByRole("listitem")[1]).toHaveTextContent("clausubs · Clausubs release (waits for Claurity goes live)");
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleted).toHaveBeenCalledWith("c1", ["i2"]);
  });

  it("names only the ideas that stay, with their sentence in the singular, and sends none", async () => {
    const deleted = vi.spyOn(api, "deleteCard").mockResolvedValue(binned());
    show({
      projectId: "p1",
      deletedWith: { goes: [], stays: [{ id: "o1", title: "Claurity goes live", through: null, project: waitProject("p2", "claurity") }] },
    });
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.queryByText(/is deleted too/)).toBeNull();
    expect(screen.getByText("This idea in another project stays, and no longer waits for it:")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleted).toHaveBeenCalledWith("c1", []);
  });

  it("says the card can be taken back for an hour, and hands it to the board's Undo line", async () => {
    vi.spyOn(api, "deleteCard").mockResolvedValue(binned({ card: { title: "T" } }));
    show();
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.getByText("For an hour you can take it back from the bin.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("The board")).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent("“T” is in the bin until 15:58.");
  });

  it("waits for the answer when card.deleted arrives before it, so the board's line has its card", async () => {
    let answer!: (r: BinCardResult) => void;
    vi.spyOn(api, "deleteCard").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { rerender } = show();
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    rerender(<Pages gone open />);
    expect(screen.queryByText("The board")).not.toBeInTheDocument();
    answer(binned());
    expect(await screen.findByText("The board")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("is in the bin until 15:58.");
  });

  it("says a landed card's commit stays, and closes on Escape", async () => {
    show({ lane: "done" });
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.getByText("Delete this card's history? Its commit on main stays.")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Delete card" })).toBeInTheDocument();
  });

  it("shows a refusal", async () => {
    vi.spyOn(api, "deleteCard").mockRejectedValue(new Error("Wait for the landing to finish."));
    show({ lane: "ship" });
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Wait for the landing to finish.");
  });

  it("fetches the card again after a refused delete, so the question names the ideas as they are now", async () => {
    const words = "The ideas that wait for this card changed. Look again before you delete.";
    vi.spyOn(api, "deleteCard").mockRejectedValue(new Error(words));
    const onRefresh = vi.fn();
    render(
      <MemoryRouter>
        <DeleteCard detail={detail} gone={false} confirming onClose={() => {}} onRefresh={onRefresh} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("shows nothing until it is opened from outside, and Cancel closes it again", async () => {
    show();
    expect(screen.queryByRole("group", { name: "Delete this card" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.getByRole("group", { name: "Delete this card" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "Delete this card" })).toBeNull();
  });

  it("goes to the board when the card was deleted elsewhere", async () => {
    show({}, true);
    expect(await screen.findByText("The board")).toBeInTheDocument();
  });
});

describe("DeleteCard after a Park", () => {
  it("names every branch the card has had", () => {
    render(
      <MemoryRouter>
        <DeleteCard
          detail={{ ...detail, parks: [{ lane: "build", branch: "hive/old-c1", at: "t" }] } as unknown as CardDetail}
          gone={false}
          confirming
          onClose={() => {}}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(
      "Delete this card? Its worktree and the branches hive/printer-font-c1 and hive/old-c1 are removed, and its history is deleted. " +
        "Work that isn't on main is lost.",
    )).toBeInTheDocument();
  });

  it("reports its call through onBusy", async () => {
    vi.spyOn(api, "deleteCard").mockRejectedValue(new Error("no"));
    const onBusy = vi.fn();
    render(
      <MemoryRouter>
        <DeleteCard detail={detail} gone={false} confirming onClose={() => {}} onBusy={onBusy} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await screen.findByRole("alert");
    expect(onBusy.mock.calls).toEqual([[true], [false]]);
  });
});
