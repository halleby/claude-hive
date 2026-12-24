import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReadableCards } from "@hive/shared";
import { api } from "../../api/client";
import { TextBox } from "./TextBox";

afterEach(() => vi.restoreAllMocks());

/** A local time `daysAgo` days back from today, at h:m, as the route sends it. */
function daysAgo(days: number, h: number, m: number): string {
  const t = new Date();
  t.setDate(t.getDate() - days);
  t.setHours(h, m, 0, 0);
  return t.toISOString();
}

/** In the route's order, newest first. */
const CARDS: ReadableCards = {
  cards: [
    { id: "aaaa1111-2222", title: "Fix the bin", lane: "build", at: daysAgo(0, 14, 32) },
    { id: "bbbb2222-3333", title: "Bin page", lane: "done", at: daysAgo(1, 9, 10) },
    { id: "cccc3333-4444", title: "Printer fonts", lane: "spec", at: daysAgo(3, 16, 5) },
  ],
};

function Box({ onSend = () => {}, initial = "" }: { onSend?: () => void; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <TextBox
      aria-label="Box"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onSend={onSend}
      canSend
      commands={{ hive: [], claude: null, cards: { cardId: "c1" }, place: "above" }}
    />
  );
}
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const list = () => screen.findByRole("listbox", { name: "Cards" });

describe("the card list", () => {
  it("fetches once for an opening, shows Looking… with Enter and Tab inert, then narrows locally", async () => {
    let resolve!: (answer: ReadableCards) => void;
    const read = vi.spyOn(api, "readableCards").mockImplementation(() => new Promise((r) => (resolve = r)));
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/hive:read ");
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith({ cardId: "c1" });
    expect(await list()).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Looking…")).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Tab}");
    expect(box()).toHaveValue("/hive:read ");
    expect(onSend).not.toHaveBeenCalled();
    resolve(CARDS);
    expect(await screen.findByText("Printer fonts")).toBeInTheDocument();
    await userEvent.type(box(), "bin");
    expect(read).toHaveBeenCalledTimes(1);
    const rows = screen.getAllByRole("option");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Bin page");
    expect(rows[0]!.querySelector("strong")).toHaveTextContent("Bin");
  });

  it("shows the title, the lane's name and a short time, and no part of the id", async () => {
    vi.spyOn(api, "readableCards").mockResolvedValue(CARDS);
    render(<Box />);
    await userEvent.type(box(), "/hive:read ");
    const rows = await screen.findAllByRole("option");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Fix the bin");
    expect(rows[0]).toHaveTextContent("Build");
    const time = rows[0]!.querySelector("time")!;
    expect(time).toHaveTextContent(/^14:32$/);
    expect(time).toHaveAttribute("datetime", CARDS.cards[0]!.at);
    expect(rows[1]).toHaveTextContent("Done");
    expect(rows[1]!.querySelector("time")).toHaveTextContent(/^Yesterday 09:10$/);
    for (const [i, row] of rows.entries()) {
      expect(row).not.toHaveTextContent(CARDS.cards[i]!.id.slice(0, 4));
      expect(row).toHaveAttribute("title", CARDS.cards[i]!.title);
    }
    expect(screen.getByText("↑ ↓ to move · Enter or Tab to pick · Esc to name it in your words")).toBeInTheDocument();
  });

  it("gives the time the full date as its tooltip: done for a Done card, made for any other", async () => {
    const at = new Date(2026, 11, 12, 16, 5).toISOString();
    vi.spyOn(api, "readableCards").mockResolvedValue({
      cards: [
        { id: "dddd4444-5555", title: "Landed one", lane: "done", at },
        { id: "eeee5555-6666", title: "Made one", lane: "ideas", at },
      ],
    });
    render(<Box />);
    await userEvent.type(box(), "/hive:read ");
    const rows = await screen.findAllByRole("option");
    expect(rows[0]!.querySelector("time")).toHaveAttribute("title", "Done 12 Dec 2026, 16:05");
    expect(rows[1]!.querySelector("time")).toHaveAttribute("title", "Made 12 Dec 2026, 16:05");
  });

  it("keeps the route's order, and among the titles a word starts, still newest first; an id's start finds its card", async () => {
    vi.spyOn(api, "readableCards").mockResolvedValue({
      cards: [
        { id: "aaaa1111-2222", title: "Fix the bin", lane: "build", at: daysAgo(0, 14, 32) },
        { id: "ffff6666-7777", title: "Bin sweep", lane: "ideas", at: daysAgo(0, 9, 0) },
        { id: "cccc3333-4444", title: "Printer fonts", lane: "spec", at: daysAgo(3, 16, 5) },
        { id: "bbbb2222-3333", title: "Bin page", lane: "done", at: daysAgo(40, 9, 10) },
      ],
    });
    render(<Box />);
    await userEvent.type(box(), "/hive:read ");
    await screen.findByText("Printer fonts");
    expect(screen.getAllByRole("option").map((row) => row.getAttribute("title"))).toEqual([
      "Fix the bin", "Bin sweep", "Printer fonts", "Bin page",
    ]);
    await userEvent.type(box(), "bin");
    expect(screen.getAllByRole("option").map((row) => row.getAttribute("title"))).toEqual(["Bin sweep", "Bin page", "Fix the bin"]);
    await userEvent.clear(box());
    await userEvent.type(box(), "/hive:read cccc");
    const rows = await screen.findAllByRole("option");
    expect(rows.map((row) => row.getAttribute("title"))).toEqual(["Printer fonts"]);
    await userEvent.keyboard("{Enter}");
    expect(box()).toHaveValue("/hive:read cccc3333-4444 ");
  });

  it("picks with Enter, Tab and a click, writing the id and a space, and doesn't send", async () => {
    vi.spyOn(api, "readableCards").mockResolvedValue(CARDS);
    const onSend = vi.fn();
    const { unmount } = render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/hive:read ");
    await screen.findByText("Bin page");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(box()).toHaveValue("/hive:read bbbb2222-3333 ");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
    unmount();

    const again = render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/hive:read prin");
    await screen.findByRole("option", { name: /Printer fonts/ });
    await userEvent.keyboard("{Tab}");
    expect(box()).toHaveValue("/hive:read cccc3333-4444 ");
    again.unmount();

    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/hive:read ");
    const row = await screen.findByText("Fix the bin");
    fireEvent.mouseDown(row);
    expect(box()).toHaveValue("/hive:read aaaa1111-2222 ");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("closes on Esc for that word, taking Esc first", async () => {
    vi.spyOn(api, "readableCards").mockResolvedValue(CARDS);
    const escapes = vi.fn();
    const onWindowKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") escapes();
    };
    window.addEventListener("keydown", onWindowKey);
    render(<Box />);
    await userEvent.type(box(), "/hive:read ");
    await screen.findByText("Bin page");
    expect(box().parentElement).toHaveAttribute("data-takes-escape");
    await userEvent.keyboard("{Escape}");
    window.removeEventListener("keydown", onWindowKey);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(escapes).not.toHaveBeenCalled();
    await userEvent.type(box(), "the bin");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box()).toHaveValue("/hive:read the bin");
  });

  it("closes on a failed read, and on a query nothing matches", async () => {
    vi.spyOn(api, "readableCards").mockRejectedValue(new Error("no"));
    const { unmount } = render(<Box />);
    await userEvent.type(box(), "/hive:read ");
    await vi.waitFor(() => expect(screen.queryByText("Looking…")).toBeNull());
    expect(screen.queryByRole("listbox")).toBeNull();
    unmount();

    vi.restoreAllMocks();
    vi.spyOn(api, "readableCards").mockResolvedValue(CARDS);
    render(<Box />);
    await userEvent.type(box(), "/hive:read ");
    await screen.findByText("Bin page");
    await userEvent.type(box(), "zzz");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("drops a late answer for an earlier opening", async () => {
    const resolvers: ((a: ReadableCards) => void)[] = [];
    vi.spyOn(api, "readableCards").mockImplementation(() => new Promise((r) => resolvers.push(r)));
    render(<Box />);
    await userEvent.type(box(), "/hive:read ");
    await list();
    await userEvent.type(box(), "{Escape}");
    await userEvent.clear(box());
    await userEvent.type(box(), "/hive:read ");
    await vi.waitFor(() => expect(resolvers).toHaveLength(2));
    resolvers[0]!({ cards: [{ id: "old00000-0", title: "Old one", lane: "plan", at: daysAgo(2, 8, 0) }] });
    resolvers[1]!(CARDS);
    expect(await screen.findByText("Bin page")).toBeInTheDocument();
    expect(screen.queryByText("Old one")).toBeNull();
  });

  it("doesn't open for a third word or an @ word", async () => {
    vi.spyOn(api, "readableCards").mockResolvedValue(CARDS);
    render(<Box />);
    await userEvent.type(box(), "/hive:read @sr");
    expect(screen.queryByRole("listbox", { name: "Cards" })).toBeNull();
  });

  it("opens after a partway /hive:read and after a second one, and Enter and Tab pick there", async () => {
    vi.spyOn(api, "readableCards").mockResolvedValue(CARDS);
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "Compare /hive:read ");
    await screen.findByText("Bin page");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(box()).toHaveValue("Compare /hive:read bbbb2222-3333 ");
    // The pick wrote the box behind user-event's back: tell it what the box holds now.
    fireEvent.change(box(), { target: { value: `${box().value}and /hive:read prin` } });
    await screen.findByRole("option", { name: /Printer fonts/ });
    await userEvent.keyboard("{Tab}");
    expect(box()).toHaveValue("Compare /hive:read bbbb2222-3333 and /hive:read cccc3333-4444 ");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("leaves a / word right after /hive:read to the Commands list", async () => {
    vi.spyOn(api, "readableCards").mockResolvedValue(CARDS);
    vi.spyOn(api, "commands").mockResolvedValue({ commands: [] });
    render(<Box />);
    await userEvent.type(box(), "see /hive:read /rea");
    expect(await screen.findByRole("listbox", { name: "Commands" })).toBeInTheDocument();
    expect(screen.queryByRole("listbox", { name: "Cards" })).toBeNull();
  });

  it("lets Shift+Enter write a new line, and Ctrl+Enter press the box's button", async () => {
    vi.spyOn(api, "readableCards").mockResolvedValue(CARDS);
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/hive:read ");
    await screen.findByText("Bin page");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(box()).toHaveValue("/hive:read ");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    expect(box()).toHaveValue("/hive:read \n");
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("lists nothing in a box that has no cards to offer", async () => {
    const read = vi.spyOn(api, "readableCards");
    render(<TextBox aria-label="Box" defaultValue="" onSend={() => {}} canSend commands={{ hive: [], claude: null, place: "below" }} />);
    await userEvent.type(box(), "/hive:read ");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});
