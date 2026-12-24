import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BinEntry, BoardResponse, CardSummary, HiveEvent } from "@hive/shared";
import { api } from "../api/client";
import { binEntry } from "../components/binFixtures";
import { Bin } from "./Bin";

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
  };
});
const emit = (event: HiveEvent) => act(async () => listeners.forEach((listener) => listener(event)));
vi.mock("../components/Header", () => ({ Header: () => null }));

const project = { id: "p1", name: "flux", color: "blue", icon: "atom" };

async function show(entries: BinEntry[]) {
  const list = vi.spyOn(api, "bin").mockResolvedValue(entries);
  render(<MemoryRouter><Bin /></MemoryRouter>);
  if (entries.length > 0) await screen.findAllByRole("listitem");
  else await screen.findByText("The bin is empty.");
  return list;
}

beforeEach(() => {
  vi.spyOn(api, "board").mockResolvedValue({ projects: [project], cards: [], chats: [] } as unknown as BoardResponse);
  vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 11, 24, 15, 16).getTime());
});
afterEach(() => vi.restoreAllMocks());

describe("Bin", () => {
  it("lists each card with its project, its lane, its times and what went with it", async () => {
    await show([binEntry({ stopped: "developer", paused: true, ideas: [{ id: "i2", title: "Phase 2" }] })]);
    const item = screen.getAllByRole("listitem")[0]!;
    expect(within(item).getByRole("heading", { name: "Printer font" })).toBeInTheDocument();
    expect(item).toHaveTextContent("flux");
    expect(item).toHaveTextContent("Was in Build · deleted at 14:58 · goes for good in 42 min, at 15:58");
    expect(item).toHaveTextContent("Delete stopped the developer. Restored, it's paused until you resume it.");
    expect(item).toHaveTextContent("The idea that waits for it is here too:Phase 2");
  });

  it("says an empty bin is empty, with nothing to empty", async () => {
    await show([]);
    expect(screen.queryByRole("button", { name: "Empty the bin" })).toBeNull();
  });

  it("restores a card, and says where it is now", async () => {
    const list = await show([binEntry()]);
    const restore = vi.spyOn(api, "restoreFromBin").mockResolvedValue({
      card: { id: "c1", title: "Printer font", lane: "build", paused: { since: "t" } } as unknown as CardSummary,
    });
    list.mockResolvedValue([]);
    await userEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(restore).toHaveBeenCalledWith("c1");
    expect(await screen.findByRole("status")).toHaveTextContent("“Printer font” is back in Build, paused. Open the card");
    expect(screen.getByRole("link", { name: "Open the card" })).toHaveAttribute("href", "/cards/c1");
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("shows a refusal by the card you pressed", async () => {
    await show([binEntry(), binEntry({ card: { id: "c2", title: "Other" } })]);
    vi.spyOn(api, "restoreFromBin").mockRejectedValue(new Error("Restore “Printer font” first: this idea waits for it."));
    await userEvent.click(screen.getAllByRole("button", { name: "Restore" })[1]!);
    expect(await within(screen.getAllByRole("listitem")[1]!).findByRole("alert")).toHaveTextContent("Restore “Printer font” first");
  });

  it("asks before Delete for good, closes on Escape, and says what was left behind", async () => {
    const list = await show([binEntry({ branches: ["hive/font"] })]);
    const forGood = vi.spyOn(api, "deleteFromBin").mockResolvedValue({ left: ["The branch hive/font: it's checked out elsewhere."] });
    await userEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    expect(screen.getByText(/Its worktree and the branch hive\/font are removed/)).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Delete for good" })).toBeNull();
    expect(forGood).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    list.mockResolvedValue([]);
    await userEvent.click(within(screen.getByRole("group", { name: "Delete for good" })).getByRole("button", { name: "Delete for good" }));
    expect(forGood).toHaveBeenCalledWith("c1");
    expect(await screen.findByText("The branch hive/font: it's checked out elsewhere.")).toBeInTheDocument();
  });

  it("empties the bin after asking, and counts what goes", async () => {
    const list = await show([binEntry(), binEntry({ card: { id: "c2", lane: "ideas" } })]);
    const empty = vi.spyOn(api, "emptyBin").mockResolvedValue({ left: [] });
    await userEvent.click(screen.getByRole("button", { name: "Empty the bin" }));
    const group = screen.getByRole("group", { name: "Empty the bin" });
    expect(group).toHaveTextContent("Empty the bin? 1 card and 1 idea go for good");
    list.mockResolvedValue([]);
    await userEvent.click(within(group).getByRole("button", { name: "Empty the bin" }));
    expect(empty).toHaveBeenCalled();
    expect(await screen.findByText("The bin is empty.")).toBeInTheDocument();
  });

  // docs/changelog/2026-12-24-pieces-that-met.md
  it("keeps the focus with you: in the question, back on its button, and on the title once the card is gone", async () => {
    const list = await show([binEntry()]);
    vi.spyOn(api, "deleteFromBin").mockResolvedValue({ left: [] });
    const ask = () => screen.getByRole("button", { name: "Delete for good" });
    ask().focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("group", { name: "Delete for good" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(ask()).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(within(screen.getByRole("group")).getByRole("button", { name: "Cancel" }));
    expect(ask()).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    list.mockResolvedValue([]);
    await userEvent.click(within(screen.getByRole("group")).getByRole("button", { name: "Delete for good" }));
    await screen.findByText("The bin is empty.");
    expect(screen.getByRole("heading", { name: "Bin" })).toHaveFocus();
  });

  it("follows the bin's own event", async () => {
    const list = await show([]);
    list.mockResolvedValue([binEntry()]);
    await emit({ type: "bin.updated", count: 1 });
    expect(await screen.findByRole("heading", { name: "Printer font" })).toBeInTheDocument();
  });
});
