// Home one card at a time, and the answer on a closed card (docs/changelog/2026-12-25-home-that-leads.md).
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ForYouItem } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {}, useStreamOpen: () => {}, subscribe: () => () => {}, onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import type { HomeEntryOf } from "./forYou";
import { ForYouProvider } from "./forYou";
import { ForYouEntry } from "./ForYouEntry";
import { HomeGroups } from "./HomeGroups";
import { useReceipts } from "./homeReceipt";
import { OneAtATime } from "./OneAtATime";

const item = (id: string, over: Partial<ForYouItem> = {}): ForYouItem =>
  ({
    card: {
      id, projectId: "p1", title: `Card ${id}`, lane: "refine", state: "needs-you", moveError: null, queuePlace: null,
      waiting: null, turnStatus: null, waitsFor: [],
    },
    projectName: "flux", projectColor: "blue", projectIcon: "anchor", since: "2026-12-25T10:00:00Z", kind: "ready", text: `Text ${id}`,
    pending: null, actions: [{ id: "good", label: "Good · on to Mockup", primary: true, enabled: true, reason: null }],
    app: null, once: null, mockup: null, whatYouGet: null, idea: null, ...over,
  }) as ForYouItem;

const question = (id: string): ForYouItem =>
  item(id, {
    kind: "question", actions: [],
    pending: {
      id: "q1", kind: "question",
      questions: [{
        question: "Per printer or all?", header: "Scope", multiSelect: false,
        options: [{ label: "Per printer (Recommended)", description: "" }, { label: "All printers", description: "" }],
      }],
    } as unknown as ForYouItem["pending"],
  });

const NOW = Date.parse("2026-12-25T11:00:00Z");
const entries = (...items: ForYouItem[]) => items.map((it) => ({ kind: "card", item: it }) as HomeEntryOf);
const OPEN = { isOpen: () => false, setOpen: () => {} };

let setList: (next: HomeEntryOf[]) => void;
function Page({ first, one }: { first: HomeEntryOf[]; one: boolean }) {
  const [list, set] = useState(first);
  setList = set;
  const receipts = useReceipts(list);
  return one ? (
    <OneAtATime entries={list} nowMs={NOW} openEntries={OPEN} receipts={receipts} working={2} loaded />
  ) : (
    <HomeGroups entries={list} nowMs={NOW} openEntries={OPEN} receipts={receipts} />
  );
}
const show = (first: HomeEntryOf[], one = true) =>
  render(<MemoryRouter><ForYouProvider><Page first={first} one={one} /></ForYouProvider></MemoryRouter>);

beforeEach(() => {
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  window.scrollTo = vi.fn() as never;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("one at a time", () => {
  const card = () => screen.getByRole("article");

  it("shows one card, open, and J, K and Later turn to another", () => {
    show(entries(item("a"), item("b"), item("c")));
    expect(card()).toHaveAccessibleName("Card a");
    expect(card()).toHaveAttribute("data-open", "true");
    fireEvent.keyDown(window, { key: "j" });
    expect(card()).toHaveAccessibleName("Card b");
    fireEvent.keyDown(window, { key: "k" });
    expect(card()).toHaveAccessibleName("Card a");
    fireEvent.click(within(card()).getByRole("button", { name: "Later" }));
    expect(card()).toHaveAccessibleName("Card b");
  });

  it("presses the main button on Enter, but not with a key still down from the card before", async () => {
    const good = vi.spyOn(api, "good").mockResolvedValue({} as never);
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    show(entries(item("a"), item("b")));
    fireEvent.keyDown(window, { key: "Enter" });
    expect(good).not.toHaveBeenCalled();
    now += 1000;
    fireEvent.keyDown(window, { key: "Enter", repeat: true });
    expect(good).not.toHaveBeenCalled();
    await act(async () => void fireEvent.keyDown(window, { key: "Enter" }));
    expect(good).toHaveBeenCalledTimes(1);
  });

  it("goes on to the next card when one is done, says what happened, and ends on Nothing needs you", async () => {
    vi.spyOn(api, "good").mockResolvedValue({} as never);
    const list = entries(item("a"), item("b"));
    show(list);
    await act(async () => void fireEvent.click(within(card()).getByRole("button", { name: "Good · on to Mockup" })));
    act(() => setList([list[1]!]));
    expect(card()).toHaveAccessibleName("Card b");
    expect(screen.getByRole("status")).toHaveTextContent("Card aGood. The designer starts on the mockup.");
    act(() => setList([]));
    expect(screen.getByRole("heading", { name: "Nothing needs you" })).toBeInTheDocument();
    expect(screen.getByText(/2 cards are working/)).toBeInTheDocument();
  });
});

describe("one at a time, as cards come and go", () => {
  it("keeps the words you typed when you turn away and come back", () => {
    show(entries(question("a"), item("b")));
    fireEvent.change(screen.getByPlaceholderText("Or answer in your own words"), { target: { value: "A dial" } });
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.getByRole("article")).toHaveAccessibleName("Card b");
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.getByRole("article")).toHaveAccessibleName("Card a");
    expect(screen.getByPlaceholderText("Or answer in your own words")).toHaveValue("A dial");
  });

  it("still turns with J when a card you left has a menu or a question open", () => {
    show(entries(item("a"), item("b")));
    const open = document.createElement("div");
    open.setAttribute("data-takes-escape", "");
    screen.getByRole("article").append(open);
    fireEvent.keyDown(window, { key: "j" });
    expect(screen.getByRole("article")).toHaveAccessibleName("Card a");
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    fireEvent.keyDown(window, { key: "j" });
    expect(screen.getByRole("article")).toHaveAccessibleName("Card a");
  });

  it("leaves the focus where you are when the card goes by itself, and takes it when you turn to a card", () => {
    const list = entries(item("a"), item("b"), item("c"));
    render(<input aria-label="New idea" />);
    show(list);
    const field = screen.getByLabelText("New idea");
    field.focus();
    act(() => setList(list.slice(1)));
    expect(screen.getByRole("article")).toHaveAccessibleName("Card b");
    expect(field).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: /Card c/ }));
    expect(screen.getByRole("heading", { name: "Card c" })).toHaveFocus();
  });
});

describe("the last press's line", () => {
  it("shows for a press that is answered after its card has left", async () => {
    let answered!: () => void;
    vi.spyOn(api, "good").mockReturnValue(new Promise((resolve) => (answered = () => resolve({} as never))));
    const list = entries(item("a"), item("b"));
    show(list, false);
    fireEvent.click(screen.getAllByRole("button", { name: "Good · on to Mockup" })[0]!);
    act(() => setList([list[1]!]));
    expect(screen.queryByRole("status")).toBeNull();
    await act(async () => answered());
    expect(screen.getByRole("status")).toHaveTextContent("Card a");
    act(() => setList(list));
    act(() => setList([list[1]!]));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("goes for good once its card is back", async () => {
    vi.spyOn(api, "good").mockResolvedValue({} as never);
    const list = entries(item("a"), item("b"));
    show(list, false);
    await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "Good · on to Mockup" })[0]!));
    act(() => setList([list[1]!]));
    expect(screen.getByRole("status")).toHaveTextContent("Card a");
    act(() => setList(list));
    act(() => setList([list[1]!]));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("the list", () => {
  it("draws only the groups that hold a card, with their counts", () => {
    show(entries(item("a"), question("b")), false);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Quick answers 1", "Read and decide 1"]);
  });
});

describe("an answer from the closed card", () => {
  const front = () =>
    render(
      <MemoryRouter><ForYouProvider>
        <ForYouEntry item={question("a")} nowMs={NOW} open={false} onOpenChange={() => {}} />
      </ForYouProvider></MemoryRouter>,
    );

  it("takes a press to pick and another to send, and a quick double press only picks", async () => {
    const answer = vi.spyOn(api, "answer").mockResolvedValue({} as never);
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    front();
    fireEvent.click(screen.getByRole("button", { name: "Per printer" }));
    const send = screen.getByRole("button", { name: "Send “Per printer”" });
    now += 100;
    fireEvent.click(send);
    expect(answer).not.toHaveBeenCalled();
    now += 1000;
    fireEvent.click(send);
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(answer.mock.calls[0])).toContain("Per printer");
  });
});
