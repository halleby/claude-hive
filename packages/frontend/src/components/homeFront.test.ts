// What a closed Home entry offers, and where it stands (docs/changelog/2026-12-25-home-that-leads.md).
import { describe, expect, it } from "vitest";
import type { ForYouItem, LaneActionState, PendingItem } from "@hive/shared";
import type { HomeEntryOf } from "./forYou";
import { frontOf, groupOf, inGroups, mainAction, receiptOf, recommendedPick } from "./homeFront";
import { receiptPlace, type Receipt } from "./homeReceipt";
import { keepPlace } from "./OneAtATime";
import { swipeStep } from "./useCardSwipe";

const act = (id: LaneActionState["id"], over: Partial<LaneActionState> = {}): LaneActionState => ({
  id, label: id, primary: false, enabled: true, reason: null, ...over,
});

const item = (over: Partial<Omit<ForYouItem, "card">> & { card?: Partial<ForYouItem["card"]> } = {}): ForYouItem => {
  const { card, ...rest } = over;
  return {
    projectName: "flux", projectColor: "blue", projectIcon: "anchor", since: "2026-12-25T10:00:00Z", kind: "ready", text: "",
    pending: null, actions: [], app: null, once: null, mockup: null, whatYouGet: null, idea: null, ...rest,
    card: {
      id: "c1", projectId: "p1", title: "T", lane: "refine", state: "needs-you", moveError: null, queuePlace: null,
      waiting: null, turnStatus: null, waitsFor: [], ...card,
    },
  } as ForYouItem;
};

const asks = (options: string[], over: Record<string, unknown> = {}): PendingItem =>
  ({
    id: "q1", kind: "question",
    questions: [{ question: "Which?", header: "H", multiSelect: false, options: options.map((label) => ({ label, description: "" })) }],
    ...over,
  }) as unknown as PendingItem;

const onHome = (it: ForYouItem) => ({ kind: "card", item: it }) as HomeEntryOf;

describe("Home's groups", () => {
  it("puts answers and stopped cards first, reading next, Try it and Ship last", () => {
    expect(groupOf(onHome(item({ kind: "question", card: { lane: "tryit" } })))).toBe("quick");
    expect(groupOf(onHome(item({ kind: "stuck", card: { lane: "ship" } })))).toBe("quick");
    expect(groupOf(onHome(item({ kind: "sign-off", card: { lane: "spec" } })))).toBe("read");
    expect(groupOf(onHome(item({ kind: "try-it", card: { lane: "tryit" } })))).toBe("land");
    expect(groupOf(onHome(item({ kind: "land", card: { lane: "ship" } })))).toBe("land");
  });

  it("keeps the longest wait first within a group", () => {
    const first = onHome(item({ kind: "ready", card: { id: "a" } }));
    const second = onHome(item({ kind: "ready", card: { id: "b" } }));
    expect(inGroups([first, second]).find(({ group }) => group === "read")!.entries).toEqual([first, second]);
  });
});

describe("the recommended answer on the front", () => {
  it("is offered for one question with one recommended option, without its suffix", () => {
    const pending = asks(["Per printer (Recommended)", "All printers"]);
    expect(recommendedPick(pending)).toBe("Per printer (Recommended)");
    expect(frontOf(item({ kind: "question", pending }), false)).toEqual({
      act: "pick", label: "Per printer", option: "Per printer (Recommended)",
    });
  });

  it.each([
    ["nothing is recommended", asks(["A", "B"])],
    ["several can be picked", (() => { const p = asks(["A (Recommended)", "B"]); (p as { questions: { multiSelect: boolean }[] }).questions[0]!.multiSelect = true; return p; })()],
    ["an answer could sign the card off", asks(["A (Recommended)", "B"], { offersSignoff: true })],
    ["the label is too long for a button", asks([`${"long ".repeat(12)}(Recommended)`, "B"])],
  ])("only opens the card when %s", (_, pending) => {
    expect(frontOf(item({ kind: "question", pending }), false)).toEqual({ act: "open", label: "Answer" });
  });
});

describe("the front of the other kinds", () => {
  it("never presses a permission from the front", () => {
    expect(frontOf(item({ kind: "permission" }), false)).toEqual({ act: "open", label: "Answer" });
  });

  it("retries a stopped card, and opens one whose verdict offers several ways out", () => {
    const retry = act("retry", { label: "Retry" });
    expect(frontOf(item({ kind: "stuck", actions: [retry] }), false)).toEqual({ act: "action", action: retry });
    const wayOut = act("back-to-spec", { label: "Back to Spec (Recommended)" });
    expect(mainAction(item({ kind: "stuck", actions: [retry, wayOut] }))).toBe(wayOut);
    expect(frontOf(item({ kind: "stuck", actions: [retry, wayOut] }), false)).toEqual({ act: "open", label: "See why" });
  });

  it("shows an unsettled difference before a sign-off", () => {
    const signoff = act("signoff", { primary: true });
    const spec = (settled: (string | null)[]) =>
      item({
        kind: "sign-off", card: { lane: "spec" }, actions: [signoff],
        says: { retelling: null, differences: { items: settled.map((why) => ({ settled: why })) } } as unknown as ForYouItem["says"],
      });
    expect(frontOf(spec([null, "You asked for it"]), false)).toEqual({ act: "open", label: "See the difference" });
    expect(frontOf(spec([null, null]), false)).toEqual({ act: "open", label: "See 2 differences" });
    expect(frontOf(spec(["You asked for it"]), false)).toEqual({ act: "action", action: signoff });
  });

  it("opens the running app on this PC, and says what to try on a phone", () => {
    const tryIt = item({ kind: "try-it", card: { lane: "tryit" }, app: { url: "http://localhost:5213" } as ForYouItem["app"] });
    expect(frontOf(tryIt, false)).toEqual({ act: "app", url: "http://localhost:5213" });
    expect(frontOf(tryIt, true)).toEqual({ act: "open", label: "See what to try" });
  });

  it("offers nothing a card can't do now", () => {
    expect(frontOf(item({ actions: [act("good", { primary: true, enabled: false })] }), false)).toBeNull();
  });
});

describe("what a press leaves behind", () => {
  it("names who carries on after a sign-off, or that the card waits paused", () => {
    expect(receiptOf("signoff", item({ card: { lane: "spec" } }))).toBe("Signed off. The planner starts.");
    expect(receiptOf("signoff", item({ card: { lane: "spec", pauseBeforePlanner: true } as never }))).toMatch(/^Signed off\. It waits, paused/);
  });

  it("stands where the card stood, or last when nothing after it is left", () => {
    const receipt = { after: ["c", "d"] } as Receipt;
    expect(receiptPlace(receipt, ["a", "c", "d"])).toBe(1);
    expect(receiptPlace(receipt, ["a", "d"])).toBe(1);
    expect(receiptPlace(receipt, ["a"])).toBe(1);
  });
});

describe("one card at a time", () => {
  it("stays on its card, and goes to the next one when that's gone", () => {
    expect(keepPlace(["a", "b", "c"], ["a", "b", "c", "d"], "b")).toBe("b");
    expect(keepPlace(["a", "b", "c"], ["a", "c"], "b")).toBe("c");
    expect(keepPlace(["a", "b", "c"], ["a", "b"], "c")).toBe("b");
    expect(keepPlace(["a"], [], "a")).toBeNull();
    expect(keepPlace([], ["a", "b"], null)).toBe("a");
  });

  it("turns to another card only on a drag that went far enough", () => {
    expect(swipeStep(-60, 390)).toBe(0);
    expect(swipeStep(-120, 390)).toBe(1);
    expect(swipeStep(120, 390)).toBe(-1);
  });
});
