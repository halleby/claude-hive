import { describe, expect, it } from "vitest";
import {
  deletedWith, planWaitMessage, planWaitNow, planWaitWords, sortWaits, startWaitReason, stillWaits, waitedOnMain, waitingChain, waitsLeft,
  waitsOver, type ChainCard, type WaitLink, type WaitProject,
} from "./waits";

const project = (id: string): WaitProject => ({ id, name: id, color: "blue", icon: "anchor" });
/** A card of project p1 an idea waits for, in Build unless it says otherwise. */
const link = (over: Partial<WaitLink> = {}): WaitLink => ({ id: "a", title: "A", lane: "build", project: project("p1"), ...over });
/** A card that landed and was deleted since. */
const gone = (id: string): WaitLink => ({ id, title: null, lane: null, project: null });

describe("stillWaits", () => {
  it("is false for no link, a deleted card and a card in Done", () => {
    expect(stillWaits(null)).toBe(false);
    expect(stillWaits(undefined)).toBe(false);
    expect(stillWaits(gone("a"))).toBe(false);
    expect(stillWaits(link({ lane: "done" }))).toBe(false);
  });

  it("is true for a card that isn't on main yet", () => {
    expect(stillWaits(link({ lane: "build" }))).toBe(true);
    expect(stillWaits(link({ lane: "ideas" }))).toBe(true);
    expect(stillWaits(link({ lane: "ship" }))).toBe(true);
  });
});

// docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, The list
describe("a list of waits", () => {
  it("keeps the cards that aren't on main yet, in their order", () => {
    const links = [link({ id: "a" }), link({ id: "b", lane: "done" }), gone("c"), link({ id: "d", lane: "ship", landed: true }), link({ id: "e", lane: "ship" })];
    expect(waitsLeft(links).map((l) => l.id)).toEqual(["a", "e"]);
    expect(waitsLeft([])).toEqual([]);
    expect(waitsLeft(undefined)).toEqual([]);
  });

  it("is over once it has links and none is left, and never when it's empty", () => {
    expect(waitsOver([])).toBe(false);
    expect(waitsOver(null)).toBe(false);
    expect(waitsOver([link({ lane: "done" }), link({ id: "b" })])).toBe(false);
    expect(waitsOver([link({ lane: "done" }), link({ id: "b", lane: "ship", landed: true }), gone("c")])).toBe(true);
  });

  it("sorts the cards not on main first, then the idea's own project, then Home's order, with gone cards last", () => {
    const links = [
      gone("gone"),
      link({ id: "done-p2", lane: "done", project: project("p2") }),
      link({ id: "done-own", lane: "done", project: project("own") }),
      link({ id: "owed-own", lane: "ship", landed: true, project: project("own") }),
      link({ id: "p3", project: project("p3") }),
      link({ id: "p2-second", project: project("p2") }),
      link({ id: "unknown", project: project("p9") }),
      link({ id: "own", project: project("own") }),
      link({ id: "p2-third", project: project("p2") }),
    ];
    expect(sortWaits(links, "own", ["p3", "p2", "own"]).map((l) => l.id)).toEqual([
      "own", "p3", "p2-second", "p2-third", "unknown", "done-own", "owed-own", "done-p2", "gone",
    ]);
    // The list it was given stays as it was.
    expect(links[0]!.id).toBe("gone");
  });

  it("names how many cards were waited for, once they're all on main", () => {
    expect(waitedOnMain(2)).toBe("Both cards it waited for are on main");
    expect(waitedOnMain(3)).toBe("All 3 cards it waited for are on main");
  });
});

describe("startWaitReason", () => {
  it("names the card in the spec's words", () => {
    expect(startWaitReason(["Phase 1"])).toBe("Start waits until “Phase 1” is on main.");
  });

  it("names every card of two and of three", () => {
    expect(startWaitReason(["A", "B"])).toBe("Start waits until “A” and “B” are on main.");
    expect(startWaitReason(["A", "B", "C"])).toBe("Start waits until “A”, “B” and “C” are on main.");
  });
});

describe("waitingChain", () => {
  const cards: ChainCard[] = [
    { id: "root", projectId: "p1", title: "Root", lane: "build", waitsFor: [] },
    { id: "b", projectId: "p1", title: "B", lane: "ideas", waitsFor: ["root"] },
    { id: "c", projectId: "p1", title: "C", lane: "ideas", waitsFor: [{ id: "b" }] },
    { id: "d", projectId: "p1", title: "D", lane: "ideas", waitsFor: ["root"] },
    // Started: no longer part of any chain.
    { id: "e", projectId: "p1", title: "E", lane: "refine", waitsFor: ["root"] },
    // Waits for E, which started, so it's not in root's chain.
    { id: "f", projectId: "p1", title: "F", lane: "ideas", waitsFor: ["e"] },
    { id: "other", projectId: "p1", title: "Other", lane: "ideas", waitsFor: [] },
  ];

  it("walks breadth-first, in input order within a level, with the idea each waits through", () => {
    expect(waitingChain("root", cards)).toEqual([
      { id: "b", title: "B", through: null },
      { id: "d", title: "D", through: null },
      { id: "c", title: "C", through: { id: "b", title: "B" } },
    ]);
  });

  it("follows only cards in Ideas", () => {
    expect(waitingChain("root", cards).map((e) => e.id)).not.toContain("e");
    expect(waitingChain("e", cards)).toEqual([{ id: "f", title: "F", through: null }]);
  });

  it("is empty for a card in Done, and for a card nothing waits for", () => {
    const done = cards.map((c) => (c.id === "root" ? { ...c, lane: "done" as const } : c));
    expect(waitingChain("root", done)).toEqual([]);
    expect(waitingChain("other", cards)).toEqual([]);
  });

  it("doesn't loop on links that point back", () => {
    const loop: ChainCard[] = [
      { id: "x", projectId: "p1", title: "X", lane: "ideas", waitsFor: ["y"] },
      { id: "y", projectId: "p1", title: "Y", lane: "ideas", waitsFor: ["x"] },
    ];
    expect(waitingChain("x", loop)).toEqual([{ id: "y", title: "Y", through: null }]);
  });

  it("follows every link of a list, across projects, naming an idea once and each idea's project", () => {
    const across: ChainCard[] = [
      { id: "root", projectId: "p1", title: "Root", lane: "build", waitsFor: [] },
      { id: "both", projectId: "p1", title: "Both", lane: "ideas", waitsFor: ["elsewhere", { id: "root" }] },
      { id: "elsewhere", projectId: "p2", title: "Elsewhere", lane: "ideas", waitsFor: ["other", "root"] },
      { id: "after", projectId: "p3", title: "After", lane: "ideas", waitsFor: ["elsewhere", "both"] },
    ];
    expect(waitingChain("root", across, [project("p1"), project("p2")])).toEqual([
      { id: "both", title: "Both", through: null, project: project("p1") },
      { id: "elsewhere", title: "Elsewhere", through: null, project: project("p2") },
      { id: "after", title: "After", through: { id: "both", title: "Both" }, project: null },
    ]);
  });
});

// docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Delete and Remove project
describe("deletedWith", () => {
  it("takes neither the other project's idea nor the one that waits only through it", () => {
    const cards: ChainCard[] = [
      { id: "a", projectId: "p1", title: "A", lane: "build", waitsFor: [] },
      { id: "b", projectId: "p2", title: "B", lane: "ideas", waitsFor: ["a"] },
      { id: "c", projectId: "p1", title: "C", lane: "ideas", waitsFor: ["b"] },
    ];
    expect(deletedWith("a", cards)).toEqual({ goes: [], stays: [{ id: "b", title: "B", through: null }] });
  });

  it("takes the own project's ideas through each other, and says which other projects' ideas lose a wait", () => {
    const cards: ChainCard[] = [
      { id: "a", projectId: "p1", title: "A", lane: "build", waitsFor: [] },
      { id: "b", projectId: "p1", title: "B", lane: "ideas", waitsFor: ["elsewhere", "a"] },
      { id: "c", projectId: "p1", title: "C", lane: "ideas", waitsFor: [{ id: "b" }] },
      { id: "far", projectId: "p2", title: "Far", lane: "ideas", waitsFor: ["c", "elsewhere"] },
      { id: "near", projectId: "p2", title: "Near", lane: "ideas", waitsFor: ["a", "c"] },
      // Only waits for an idea that stays, and for one that started.
      { id: "behind", projectId: "p2", title: "Behind", lane: "ideas", waitsFor: ["far"] },
      { id: "started", projectId: "p1", title: "Started", lane: "refine", waitsFor: ["a"] },
    ];
    expect(deletedWith("a", cards, [project("p1"), project("p2")])).toEqual({
      goes: [
        { id: "b", title: "B", through: null, project: project("p1") },
        { id: "c", title: "C", through: { id: "b", title: "B" }, project: project("p1") },
      ],
      stays: [
        { id: "near", title: "Near", through: null, project: project("p2") },
        { id: "far", title: "Far", through: { id: "c", title: "C" }, project: project("p2") },
      ],
    });
  });

  it("is empty for a card on main, and for one that isn't there", () => {
    const idea: ChainCard = { id: "b", projectId: "p1", title: "B", lane: "ideas", waitsFor: ["a"] };
    const root: ChainCard = { id: "a", projectId: "p1", title: "A", lane: "done", waitsFor: [] };
    expect(deletedWith("a", [root, idea])).toEqual({ goes: [], stays: [] });
    expect(deletedWith("a", [{ ...root, lane: "ship", onMain: true }, idea])).toEqual({ goes: [], stays: [] });
    expect(deletedWith("a", [idea])).toEqual({ goes: [], stays: [] });
  });
});

// docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The wait line
describe("planWaitWords", () => {
  it("names the card that brings the code, and advises Retry once it lands, or Park until then", () => {
    const words = planWaitWords({ missing: "The lanes editor's step list", title: "Editor: lanes and steps" });
    expect(words).toEqual({
      lead: "The plan has to wait for code that isn't in this card's worktree.",
      missing: "Missing: The lanes editor's step list.",
      comesWith: "It comes with “Editor: lanes and steps”.",
      advice: "Retry once “Editor: lanes and steps” has landed: every planner turn first brings in the latest main. Or Park the card: in Ideas it waits for that card, turns ready on Home once it's on main, and starts again from its idea.",
    });
    expect(planWaitMessage(words)).toBe(
      "The plan has to wait for code that isn't in this card's worktree. Missing: The lanes editor's step list. It comes with “Editor: lanes and steps”. Retry once “Editor: lanes and steps” has landed: every planner turn first brings in the latest main. Or Park the card: in Ideas it waits for that card, turns ready on Home once it's on main, and starts again from its idea.",
    );
  });

  it("without a card, says nothing it comes with and advises Retry once the code is on main, or Park", () => {
    const words = planWaitWords({ missing: "  Barley's acceptance API.  ", title: null });
    expect(words.comesWith).toBeNull();
    expect(words.missing).toBe("Missing: Barley's acceptance API.");
    expect(words.advice).toBe(
      "Retry once that code is on main: every planner turn first brings in the latest main. Or Park the card, and Start it again from its idea then.",
    );
    expect(planWaitMessage(words)).toBe(
      "The plan has to wait for code that isn't in this card's worktree. Missing: Barley's acceptance API. Retry once that code is on main: every planner turn first brings in the latest main. Or Park the card, and Start it again from its idea then.",
    );
  });
});

describe("a card that landed with a step still owed", () => {
  it("doesn't make an idea wait, though it is in Ship", () => {
    expect(stillWaits(link({ lane: "ship", landed: true }))).toBe(false);
    expect(stillWaits(link({ lane: "ship", landed: false }))).toBe(true);
  });

  it("has no chain of waiting ideas", () => {
    const cards: ChainCard[] = [
      { id: "root", projectId: "p1", title: "Root", lane: "ship", waitsFor: [], onMain: true },
      { id: "b", projectId: "p1", title: "B", lane: "ideas", waitsFor: ["root"] },
    ];
    expect(waitingChain("root", cards)).toEqual([]);
    expect(waitingChain("root", cards.map((c) => (c.id === "root" ? { ...c, onMain: false } : c))).map((e) => e.id)).toEqual(["b"]);
  });
});

// docs/specs/2026-12-16-way-out-for-stopped-cards.md, Readers that take Done as on main
describe("a Dropped card", () => {
  it("isn't on main: its ideas still form a chain, and Delete takes them", () => {
    const cards: ChainCard[] = [
      { id: "root", projectId: "p1", title: "Root", lane: "done", waitsFor: [], dropped: true },
      { id: "b", projectId: "p1", title: "B", lane: "ideas", waitsFor: ["root"] },
    ];
    expect(waitingChain("root", cards).map((e) => e.id)).toEqual(["b"]);
    expect(deletedWith("root", cards).goes.map((e) => e.id)).toEqual(["b"]);
    expect(waitingChain("root", cards.map((c) => (c.id === "root" ? { ...c, dropped: false } : c)))).toEqual([]);
  });

  it("says a card that landed is on main now, and advises Retry", () => {
    const words = planWaitWords({ missing: "The editor", title: "Editor", landed: true });
    expect(words.comesWith).toBe("It comes with “Editor”.");
    expect(words.advice).toBe("“Editor” is on main now, so Retry: every planner turn first brings in the latest main.");
    // `landed` means nothing without a card.
    expect(planWaitWords({ missing: "X", title: null, landed: true }).advice).toBe(planWaitWords({ missing: "X", title: null }).advice);
  });
});

describe("planWaitNow", () => {
  const stored = "The words as they were written.";
  const card = { id: "c2", title: "Editor", lane: "build" as const, project: null };

  it("builds the words again from the named card as it is now", () => {
    const words = (landed: boolean) => planWaitMessage(planWaitWords({ missing: "The editor", title: "Editor", landed }));
    expect(planWaitNow(stored, { missing: "The editor", card })).toBe(words(false));
    expect(planWaitNow(stored, { missing: "The editor", card: { ...card, lane: "done" } })).toBe(words(true));
    expect(planWaitNow(stored, { missing: "The editor", card: { ...card, lane: "ship", landed: true } })).toBe(words(true));
  });

  it("keeps the stored message with no card, or a card that's gone", () => {
    expect(planWaitNow(stored, { missing: "The editor", card: null })).toBe(stored);
    expect(planWaitNow(stored, { missing: "The editor", card: { id: "c2", title: null, lane: null, project: null } })).toBe(stored);
  });
});
