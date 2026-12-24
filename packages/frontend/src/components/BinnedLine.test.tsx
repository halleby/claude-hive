import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardSummary, HiveEvent } from "@hive/shared";
import { api } from "../api/client";
import { showBinned } from "./binned";
import { binEntry } from "./binFixtures";
import { BinnedLine } from "./BinnedLine";

const listeners = new Set<(event: HiveEvent) => void>();
const opened = new Set<() => void>();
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
    useStreamOpen: (handler: () => void) => {
      const ref = useRef(handler);
      ref.current = handler;
      useEffect(() => {
        const listener = () => ref.current();
        opened.add(listener);
        return () => {
          opened.delete(listener);
        };
      }, []);
    },
  };
});
const emit = (event: HiveEvent) => act(async () => listeners.forEach((listener) => listener(event)));

const show = () => render(<MemoryRouter><BinnedLine /></MemoryRouter>);

beforeEach(() => showBinned(null));
afterEach(() => vi.restoreAllMocks());

describe("BinnedLine", () => {
  it("shows nothing until a card is deleted, then says until when it can come back", async () => {
    show();
    expect(screen.queryByRole("status")).toBeNull();
    act(() => showBinned(binEntry({ ideas: [{ id: "i2", title: "Phase 2" }] })));
    expect(screen.getByRole("status")).toHaveTextContent("“Printer font” and 1 idea are in the bin until 15:58.");
    expect(screen.getByRole("link", { name: "Open the bin" })).toHaveAttribute("href", "/bin");
  });

  it("restores the card on Undo and goes", async () => {
    showBinned(binEntry());
    const restore = vi.spyOn(api, "restoreFromBin").mockResolvedValue({ card: {} as CardSummary });
    show();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(restore).toHaveBeenCalledWith("c1");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("stays with the reason when Undo is refused", async () => {
    showBinned(binEntry());
    vi.spyOn(api, "restoreFromBin").mockRejectedValue(new Error("The card is still stopping. Restore it in a moment."));
    show();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The card is still stopping. Restore it in a moment.");
    expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled();
  });

  // docs/changelog/2026-12-24-pieces-that-met.md
  it("goes when the stream opens again and its card left the bin meanwhile", async () => {
    showBinned(binEntry());
    show();
    const list = vi.spyOn(api, "bin").mockResolvedValue([binEntry()]);
    await act(async () => opened.forEach((listener) => listener()));
    expect(screen.getByRole("status")).toBeInTheDocument();
    list.mockResolvedValue([]);
    await act(async () => opened.forEach((listener) => listener()));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("goes on Close, and once its card is out of the bin, but not for another card's", async () => {
    showBinned(binEntry());
    show();
    const list = vi.spyOn(api, "bin").mockResolvedValue([binEntry(), binEntry({ card: { id: "c2" } })]);
    await emit({ type: "bin.updated", count: 2 });
    expect(screen.getByRole("status")).toBeInTheDocument();
    list.mockResolvedValue([binEntry({ card: { id: "c2" } })]);
    await emit({ type: "bin.updated", count: 1 });
    expect(screen.queryByRole("status")).toBeNull();
    act(() => showBinned(binEntry()));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("is gone when you come back to the page", async () => {
    showBinned(binEntry());
    show().unmount();
    await new Promise((resolve) => setTimeout(resolve, 5));
    show();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
