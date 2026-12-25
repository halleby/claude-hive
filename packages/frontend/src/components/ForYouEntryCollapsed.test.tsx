// A Home entry collapsed and opened (docs/specs/2026-12-04-collapsed-entries-on-home.md).
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ForYouItem, LaneActionState, PendingItem } from "@hive/shared";
import { api } from "../api/client";
import { ForYouEntry, mainAction } from "./ForYouEntry";
import { DENSITY_KEY } from "./theme";
import styles from "./ForYouEntry.module.css";

const NOW = Date.parse("2026-11-27T11:00:00Z");

const item: ForYouItem = {
  card: {
    id: "c1", projectId: "p", title: "Seed it", lane: "tryit", state: "needs-you", moveError: null, queuePlace: null,
    waiting: null, turnStatus: null, waitsFor: [],
  },
  projectName: "flux",
  projectColor: "amber",
  projectIcon: "anchor",
  since: "2026-11-27T10:00:00Z",
  kind: "try-it",
  text: "Ready to test.",
  pending: null,
  actions: [],
  app: null,
  once: null,
  mockup: null,
  whatYouGet: null,
  idea: null,
};

const act_ = (id: LaneActionState["id"], over: Partial<LaneActionState> = {}): LaneActionState => ({
  id, label: id, primary: false, enabled: true, reason: null, ...over,
});
const accept = act_("accept", { label: "Accept" });
const signoff = act_("signoff", { label: "Sign off", primary: true });
const land = act_("land", { label: "Land on main", primary: true });
const good = act_("good", { label: "Good · on to Mockup", primary: true });

const question: PendingItem = {
  id: "q1",
  kind: "question",
  cardId: "c1",
  createdAt: "2026-11-27T10:00:00Z",
  questions: [
    { question: "Field or slider?", header: "Control", multiSelect: false, options: [{ label: "Field", description: "" }, { label: "Slider", description: "" }] },
  ],
} as unknown as PendingItem;

/** The entry with Home's open state held as Home holds it, so toggling really opens and closes. */
function Harness({ entry, start = false, onOpenChange }: { entry: ForYouItem; start?: boolean; onOpenChange?: (open: boolean) => void }) {
  const [open, setOpen] = useState(start);
  return (
    <ForYouEntry
      item={entry}
      nowMs={NOW}
      open={open}
      onOpenChange={(next) => {
        onOpenChange?.(next);
        setOpen(next);
      }}
    />
  );
}

const show = (entry: ForYouItem, start = false, onOpenChange?: (open: boolean) => void) =>
  render(
    <MemoryRouter>
      <Harness entry={entry} start={start} onOpenChange={onOpenChange} />
    </MemoryRouter>,
  );

const toggle = (title = "Seed it") => screen.getByRole("button", { name: `Details for “${title}”` });
const head = () => screen.getByRole("article").querySelector(`.${styles.head}`) as HTMLElement;
/** The entry's one row of buttons: Details and the front's button, beside the head (docs/changelog/2026-12-25-home-that-leads.md). */
const foot = () => screen.getByRole("article").querySelector(`.${styles.foot}`) as HTMLElement;
/** The front's own buttons, Details left out. */
const front = () => within(foot()).getAllByRole("button").filter((b) => b !== toggle());
const shipped: ForYouItem = { ...item, card: { ...item.card, lane: "ship" }, kind: "land", text: "Ready to land on main." };
const body = () => document.getElementById(toggle().getAttribute("aria-controls")!)!;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  try {
    localStorage.removeItem(DENSITY_KEY);
  } catch {
    // Nothing stored.
  }
});

describe("mainAction", () => {
  const entry = (over: Partial<ForYouItem>, lane: ForYouItem["card"]["lane"] = item.card.lane): ForYouItem => ({
    ...item,
    ...over,
    card: { ...item.card, lane },
  });

  it("picks the first enabled primary action: Start, Good, Keep, Sign off, Land on main", () => {
    expect(mainAction(entry({ kind: "ready", actions: [act_("start", { label: "Start", primary: true })] }, "ideas"))?.id).toBe("start");
    const recommended = act_("skip-mockup", { label: "Good · skip to Spec (Recommended)", primary: true });
    expect(mainAction(entry({ kind: "ready", actions: [recommended, act_("good")] }, "refine"))).toBe(recommended);
    expect(mainAction(entry({ kind: "your-turn", actions: [act_("keep", { primary: true }), act_("dont-keep")] }, "mockup"))?.id).toBe("keep");
    expect(mainAction(entry({ kind: "sign-off", actions: [act_("review"), signoff] }, "spec"))).toBe(signoff);
    expect(mainAction(entry({ kind: "land", actions: [land, act_("back-to-tryit")] }, "ship"))).toBe(land);
  });

  it("picks Try it's Accept, which isn't primary, while it's enabled", () => {
    expect(mainAction(entry({ actions: [accept] }))).toBe(accept);
    expect(mainAction(entry({ actions: [{ ...accept, enabled: false, reason: "Wait." }] }))).toBeNull();
  });

  // docs/changelog/2026-12-23-review-and-sign-off-on-the-closed-row.md
  it("picks Spec's Review & sign off, which isn't primary, while Sign off waits for a review", () => {
    const review = act_("review-signoff", { label: "Review & sign off" });
    const greyed = { ...signoff, enabled: false, reason: "Review the spec first" };
    expect(mainAction(entry({ kind: "review-again", actions: [act_("review"), review, greyed] }, "spec"))).toBe(review);
    expect(mainAction(entry({ kind: "sign-off", actions: [act_("review"), review, signoff] }, "spec"))).toBe(signoff);
    expect(mainAction(entry({ kind: "review-again", actions: [{ ...review, enabled: false, reason: "Wait" }, greyed] }, "spec"))).toBeNull();
  });

  it("picks nothing greyed: a Mockup Keep with no mockup, or Sign off before the review", () => {
    expect(mainAction(entry({ kind: "your-turn", actions: [act_("keep", { primary: true, enabled: false, reason: "No mockup" }), act_("dont-keep")] }, "mockup"))).toBeNull();
    expect(mainAction(entry({ kind: "review-again", actions: [act_("review"), { ...signoff, enabled: false, reason: "Review first" }] }, "spec"))).toBeNull();
  });

  it("picks nothing for a question, a permission, a stuck card or one with nothing running", () => {
    for (const kind of ["question", "permission", "stuck", "waiting"] as const) {
      expect(mainAction(entry({ kind, actions: [good, accept] }, "refine"))).toBeNull();
    }
  });
});

describe("a collapsed entry", () => {
  it("shows the title, the tag, the age and the one line, with the body hidden", () => {
    show({ ...item, actions: [accept] });
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(toggle()).toHaveTextContent(/^Details$/);
    expect(body()).toHaveAttribute("hidden");
    expect(within(head()).getByRole("link", { name: "Seed it" })).toBeInTheDocument();
    expect(within(head()).getByText("Try it", { selector: "span[data-tone]" })).toBeInTheDocument();
    expect(within(head()).getByText("1 h ago")).toBeInTheDocument();
    const line = within(head()).getByText("Ready to test.");
    expect(line).toHaveClass(styles.line!);
    // Accept waits in the open entry: the front leads to what there is to try.
    expect(front().map((b) => b.textContent)).toEqual(["See what to try"]);
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the card" })).toBeNull();
  });

  it("shows a question's first line and Answer, no lane action, and opens to its options", async () => {
    show({ ...item, card: { ...item.card, lane: "refine" }, kind: "question", text: "Field or slider?", pending: question, actions: [] });
    expect(front().map((b) => b.textContent)).toEqual(["Answer"]);
    expect(screen.queryByRole("button", { name: "Field" })).toBeNull();
    await userEvent.click(within(head()).getByText("Field or slider?"));
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /^Field/ })).toBeInTheDocument();
    // Open, the line goes: the question form says it in full.
    expect(head().querySelector(`.${styles.line}`)).toBeNull();
  });

  it("shows Retry alone on a stuck card's row, See why without one, and never a greyed action", () => {
    const retry = act_("retry", { label: "Retry" });
    const { unmount } = show({ ...item, kind: "stuck", actions: [retry, accept] });
    expect(front().map((b) => b.textContent)).toEqual(["Retry"]);
    unmount();
    const second = show({ ...item, kind: "stuck", actions: [{ ...retry, enabled: false, reason: "Wait." }, accept] });
    expect(front().map((b) => b.textContent)).toEqual(["See why"]);
    second.unmount();
    show({ ...item, card: { ...item.card, lane: "spec" }, kind: "your-turn", actions: [act_("review", { label: "Review" }), { ...signoff, enabled: false, reason: "Run the review first" }] });
    expect(front()).toEqual([]);
  });
});

describe("the toggle", () => {
  it("opens and closes on a click on the head or the chevron, and Space and Enter on the chevron", async () => {
    show(item);
    await userEvent.click(within(head()).getByText("flux"));
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(body()).not.toHaveAttribute("hidden");
    await userEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    toggle().focus();
    await userEvent.keyboard(" ");
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Enter}");
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("names the body it controls, and comes after the title and before the entry's button", () => {
    show({ ...shipped, actions: [land] });
    expect(body()).toHaveClass(styles.body!);
    const link = screen.getByRole("link", { name: "Seed it" });
    expect(link.compareDocumentPosition(toggle()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle().compareDocumentPosition(front()[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("doesn't toggle for a click on the title link, the row's button, or the end of a text selection", async () => {
    const signedOff = vi.spyOn(api, "signoff").mockResolvedValue({} as Awaited<ReturnType<typeof api.signoff>>);
    const changes: boolean[] = [];
    show({ ...item, card: { ...item.card, lane: "spec" }, kind: "sign-off", actions: [signoff] }, false, (open) => changes.push(open));
    fireEvent.click(screen.getByRole("link", { name: "Seed it" }));
    expect(changes).toEqual([]);
    await userEvent.click(within(foot()).getByRole("button", { name: "Sign off" }));
    expect(signedOff).toHaveBeenCalledWith("c1");
    expect(changes).toEqual([]);
    const line = within(head()).getByText("Ready to test.");
    vi.spyOn(window, "getSelection").mockReturnValue({ isCollapsed: false, toString: () => "Ready" } as unknown as Selection);
    fireEvent.click(line);
    expect(changes).toEqual([]);
  });

  it("keeps a picked answer and typed words through a close and a reopen", async () => {
    show({ ...item, card: { ...item.card, lane: "refine" }, kind: "question", text: "Field or slider?", pending: question }, true);
    const words = screen.getByPlaceholderText("Or answer in your own words");
    await userEvent.type(words, "A dial");
    await userEvent.click(toggle());
    await userEvent.click(toggle());
    expect(screen.getByPlaceholderText("Or answer in your own words")).toHaveValue("A dial");
  });
});

describe("the row's main action", () => {
  it("asks Land on main's panel in the buttons' place, the entry still closed, and moves focus into it, landing nothing", async () => {
    const landed = vi.spyOn(api, "land");
    vi.spyOn(api, "shipPlan").mockReturnValue(new Promise(() => {}));
    show({ ...item, card: { ...item.card, lane: "ship" }, kind: "land", text: "Ready to land on main.", actions: [land] });
    await userEvent.click(within(foot()).getByRole("button", { name: "Land on main" }));
    expect(screen.getByRole("article")).toHaveAttribute("data-open", "false");
    const panel = screen.getByRole("group", { name: "Land Seed it on main" });
    expect(panel).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(landed).not.toHaveBeenCalled();
  });

  it("shows the confirm row of an action whose session waits in the buttons' place, focused, and calls nothing yet", async () => {
    const moved = vi.spyOn(api, "good");
    const asking = { ...good, confirm: "The product owner is waiting for your reply: per printer?" };
    show({ ...item, card: { ...item.card, lane: "refine" }, kind: "your-turn", actions: [asking] });
    await userEvent.click(within(foot()).getByRole("button", { name: "Good · on to Mockup" }));
    expect(screen.getByRole("article")).toHaveAttribute("data-open", "false");
    expect(screen.getByRole("group", { name: "Confirm Good · on to Mockup" })).toHaveFocus();
    expect(moved).not.toHaveBeenCalled();
  });

  it("puts the focus on the toggle when the question is cancelled, since the button that asked it was gone", async () => {
    const asking = { ...good, confirm: "The product owner is waiting for your reply." };
    show({ ...item, card: { ...item.card, lane: "refine" }, kind: "your-turn", actions: [asking] });
    await userEvent.click(within(foot()).getByRole("button", { name: "Good · on to Mockup" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(toggle()).toHaveFocus();
  });

  it("cancels the open confirm row when the entry closes", async () => {
    const asking = { ...good, confirm: "The product owner is waiting for your reply." };
    show({ ...item, card: { ...item.card, lane: "refine" }, kind: "your-turn", actions: [asking] });
    // The question stands where Details was, so a click on the head opens and closes the entry.
    await userEvent.click(within(foot()).getByRole("button", { name: "Good · on to Mockup" }));
    await userEvent.click(within(head()).getByText("flux"));
    expect(screen.getByRole("group", { name: "Confirm Good · on to Mockup" })).toBeInTheDocument();
    await userEvent.click(within(head()).getByText("flux"));
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
  });

  it("opens the entry on a failed call, to its error line", async () => {
    vi.spyOn(api, "signoff").mockRejectedValue(new Error("The spec changed since the review."));
    show({ ...item, card: { ...item.card, lane: "spec" }, kind: "sign-off", actions: [signoff] });
    await userEvent.click(within(foot()).getByRole("button", { name: "Sign off" }));
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(within(body()).getByRole("alert")).toHaveTextContent("The spec changed since the review.");
  });

  it("stays where it was when the entry opens, and the quiet row leaves it out", async () => {
    show({ ...shipped, actions: [land, act_("pause", { label: "Pause" })] });
    const button = within(foot()).getByRole("button", { name: "Land on main" });
    await userEvent.click(toggle());
    expect(within(foot()).getByRole("button", { name: "Land on main" })).toBe(button);
    expect(within(body()).queryByRole("button", { name: "Land on main" })).toBeNull();
    expect(within(body()).getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("is outlined while closed, so the lit stub is the row's one filled thing, and filled once the entry opens", async () => {
    show({ ...item, card: { ...item.card, lane: "ship" }, kind: "land", actions: [land] });
    expect(within(foot()).getByRole("button", { name: "Land on main" })).toHaveAttribute("data-variant", "secondary");
    await userEvent.click(toggle());
    expect(within(foot()).getByRole("button", { name: "Land on main" })).toHaveAttribute("data-variant", "primary");
    expect(screen.getByRole("article").querySelectorAll('[data-variant="primary"]')).toHaveLength(1);
  });

  it("gives its place to its own question, and comes back on Cancel", async () => {
    const asking = { ...good, confirm: "The product owner is waiting for your reply." };
    show({ ...item, card: { ...item.card, lane: "refine" }, kind: "your-turn", actions: [asking] });
    await userEvent.click(within(foot()).getByRole("button", { name: "Good · on to Mockup" }));
    expect(foot()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(within(foot()).getByRole("button", { name: "Good · on to Mockup" })).toBeEnabled();
  });
});

describe("the leaves-out line", () => {
  const refine: ForYouItem = {
    ...item,
    card: {
      ...item.card,
      lane: "refine",
      route: { route: "spec", reason: "Nothing to show", recommended: [{ lane: "plan", reason: "Small" }], skip: ["plan"], flipped: [] },
    },
    kind: "ready",
    text: "Brief ready. Say Good, or reply to the product owner.",
    actions: [act_("skip-mockup", { label: "Good · skip to Spec (Recommended)", primary: true }), act_("good", { label: "Good · on to Mockup" })],
  };

  it("sits under the row's one line, beside Good", () => {
    show(refine);
    const line = within(head()).getByText("Leaves out Plan.");
    expect(line.parentElement!.previousElementSibling).toHaveTextContent(refine.text);
    expect(within(foot()).getByRole("button", { name: "Good · skip to Spec (Recommended)" })).toBeInTheDocument();
  });

  // docs/changelog/2026-12-23-shorter-good-buttons.md
  it("says which Good is recommended before what it leaves out", () => {
    show({ ...refine, actions: [act_("skip-mockup", { label: "Good · skip to Spec", primary: true, note: "Recommended: skip to Spec." })] });
    const note = within(head()).getByText("Recommended: skip to Spec.");
    expect(within(foot()).getByRole("button", { name: "Good · skip to Spec" })).toBeInTheDocument();
    expect(note.nextElementSibling).toHaveTextContent("Leaves out Plan.");
  });

  it("shows once on the open entry", async () => {
    show(refine, true);
    expect(screen.getAllByText("Leaves out Plan.")).toHaveLength(1);
  });
});

describe("Compact", () => {
  it.each(["compact", "comfortable"])("keeps the main action on the row and the rest at the body's end, in %s alike", (density) => {
    localStorage.setItem(DENSITY_KEY, density);
    show({ ...item, actions: [accept, act_("retry", { label: "Retry" })] }, true);
    const main = foot();
    expect(within(main).getByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(within(main).queryByRole("button", { name: "Retry" })).toBeNull();
    expect(within(body()).getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(within(body()).queryByRole("button", { name: "Accept" })).toBeNull();
  });
});

describe("the open entry stays as it was", () => {
  it("keeps its line at the head, and its app and run-once line in the body", async () => {
    await act(async () => {
      show({ ...item, actions: [accept], app: { url: "http://localhost:5231/" }, once: { line: "Install: done", alert: false } }, true);
    });
    expect(within(head()).getByText("Ready to test.")).toHaveClass(styles.line!);
    expect(within(body()).getByRole("link", { name: "http://localhost:5231/" })).toBeInTheDocument();
    expect(within(body()).getByText("Install: done")).toBeInTheDocument();
  });
});
