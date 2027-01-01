// Workbench's list and sheet (docs/changelog/2027-01-01-three-desktop-layouts.md): the list keeps Home's groups under
// small labels, and the sheet's greyed Send says why, in front of it.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ForYouItem } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {}, useStreamOpen: () => {}, subscribe: () => () => {}, onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import type { HomeEntryOf } from "./forYou";
import { ForYouProvider } from "./forYou";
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

function Page({ list, bench }: { list: HomeEntryOf[]; bench: boolean }) {
  const receipts = useReceipts(list);
  return <OneAtATime entries={list} nowMs={NOW} openEntries={OPEN} receipts={receipts} working={0} loaded bench={bench} />;
}
const show = (list: HomeEntryOf[], bench = true) =>
  render(<MemoryRouter><ForYouProvider><Page list={list} bench={bench} /></ForYouProvider></MemoryRouter>);

beforeEach(() => {
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  window.scrollTo = vi.fn() as never;
});
afterEach(() => vi.restoreAllMocks());

describe("Workbench's list", () => {
  it("keeps Home's groups, each a label over its own list, and none of them a heading", () => {
    show(entries(item("a"), question("b"), item("c")));
    const queue = screen.getByRole("navigation", { name: "Needs you" });
    const quick = within(queue).getByRole("list", { name: "Quick answers" });
    const read = within(queue).getByRole("list", { name: "Read and decide" });
    expect(within(quick).getAllByRole("button").map((button) => button.textContent)).toEqual([expect.stringContaining("Card b")]);
    expect(within(read).getAllByRole("button").map((button) => button.textContent)).toEqual([
      expect.stringContaining("Card a"),
      expect.stringContaining("Card c"),
    ]);
    // The pane's title is the list's one heading.
    expect(within(queue).getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Needs you 3"]);
    // A group with no card has no label.
    expect(within(queue).queryByText("Try and land")).toBeNull();
  });

  it("picks the card you press, in whichever group it stands", () => {
    show(entries(item("a"), question("b")));
    expect(screen.getByRole("article")).toHaveAccessibleName("Card b");
    fireEvent.click(screen.getByRole("button", { name: /Card a/ }));
    expect(screen.getByRole("article")).toHaveAccessibleName("Card a");
    expect(screen.getByRole("button", { name: /Card a/ })).toHaveAttribute("aria-current", "true");
  });

  it("has no group labels outside Workbench", () => {
    show(entries(item("a"), question("b")), false);
    const queue = screen.getByRole("navigation", { name: "Needs you" });
    expect(within(queue).queryByText("Quick answers")).toBeNull();
    expect(within(queue).getAllByRole("list")).toHaveLength(1);
  });
});

describe("Workbench's sheet", () => {
  it("says why Send is greyed, in front of it, until the question has an answer", () => {
    show(entries(question("b")));
    const card = screen.getByRole("article");
    const reason = within(card).getByText("Pick an answer, or write one.");
    const send = within(card).getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();
    // In front of Send, so the eye and the Tab key meet the reason first.
    expect(reason.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Per printer (Recommended)" }));
    expect(within(card).queryByText("Pick an answer, or write one.")).toBeNull();
    expect(within(card).getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("says nothing by Send outside Workbench", () => {
    show(entries(question("b")), false);
    expect(screen.queryByText("Pick an answer, or write one.")).toBeNull();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("parts the keys hint's two halves", () => {
    show(entries(item("a")));
    expect(screen.getByText(/next, previous/).textContent).toBe("J K next, previous · Enter does it");
  });
});
