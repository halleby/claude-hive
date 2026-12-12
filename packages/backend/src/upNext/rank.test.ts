// Up next's pure parts (docs/changelog/2026-12-12-up-next.md): the ranker's message, the report's order, the order the
// page shows, and Auto mode's picks.
import { describe, expect, it } from "vitest";
import {
  autoPicks, NOTE_MAX_CHARS, orderFromReport, orderView, rankMessage, type RepoNotes, type StoredOrder, type UpNextBoard,
  type UpNextProject,
} from "./rank";

const project = (id: string, over: Partial<UpNextProject> = {}): UpNextProject => ({
  id, name: id, path: `/repos/${id}`, ready: [], waiting: [], inProgress: [], ...over,
});
const idea = (id: string, over: { parked?: boolean; text?: string } = {}) =>
  ({ id, title: `Idea ${id}`, text: over.text ?? `What ${id} does.`, parked: over.parked ?? false });
const notes = (over: Partial<RepoNotes> = {}): RepoNotes => ({
  files: [{ path: "TODO.md", text: null }, { path: "docs/TODO.md", text: null }, { path: "docs/CLAUDE_TODO.md", text: null }],
  commits: [], ...over,
});

describe("the ranker's message", () => {
  it("gives each idea that can start a short id in board order, and maps it back to the card", () => {
    const card = (id: string) => ({ ...idea(id), id: `card-${id}` });
    const board: UpNextBoard = {
      projects: [project("alpha", { ready: [card("a1"), card("a2")] }), project("beta", { ready: [card("b1")] })],
    };
    const message = rankMessage(board, new Map());
    expect([...message.ids]).toEqual([["i1", "card-a1"], ["i2", "card-a2"], ["i3", "card-b1"]]);
    expect(message.text).toContain('- id i1: "Idea a1"');
    expect(message.text).toContain('- id i3: "Idea b1"');
    expect(message.text).not.toContain("card-"); // card ids never reach the ranker
  });

  it("names what each project has in progress, its waiting ideas, its commits and its notes", () => {
    const board: UpNextBoard = {
      projects: [project("alpha", {
        ready: [idea("a1", { parked: true })],
        waiting: [{ title: "Phase 2", waitsFor: ["Phase 1", "The API"] }],
        inProgress: ["Phase 1"],
      })],
    };
    const text = rankMessage(board, new Map([["alpha", notes({
      files: [{ path: "TODO.md", text: "- Ship the photo library" }, { path: "docs/CLAUDE_TODO.md", text: "" }],
      commits: ["Land phase 0", "Fix the build"],
    })]])).text;
    expect(text).toContain('In progress: "Phase 1".');
    expect(text).toContain("(parked once: started, then sent back to Ideas)");
    expect(text).toContain('- "Phase 2" waits for "Phase 1", "The API"');
    expect(text).toContain("Last commits on main, newest first:\n- Land phase 0\n- Fix the build");
    expect(text).toContain("TODO.md:\n<<<\n- Ship the photo library\n>>>");
    expect(text).not.toContain("docs/CLAUDE_TODO.md:"); // an empty file adds nothing
  });

  it("cuts a long notes file, and says so", () => {
    const board: UpNextBoard = { projects: [project("alpha", { ready: [idea("a1")] })] };
    const long = "x".repeat(NOTE_MAX_CHARS + 500);
    const text = rankMessage(board, new Map([["alpha", notes({ files: [{ path: "TODO.md", text: long }] })]])).text;
    expect(text).toContain(`${"x".repeat(NOTE_MAX_CHARS)}\n(cut here: the file goes on)`);
    expect(text).not.toContain("x".repeat(NOTE_MAX_CHARS + 1));
  });

  it("leaves out a project with nothing to start, except the ideas that wait there", () => {
    const board: UpNextBoard = {
      projects: [
        project("alpha", { ready: [idea("a1")] }),
        project("beta", { waiting: [{ title: "Beta 2", waitsFor: ["Idea a1"] }], inProgress: ["Beta 1"] }),
        project("gamma"),
      ],
    };
    const text = rankMessage(board, new Map([["beta", notes({ commits: ["Beta's commit"] })]])).text;
    expect(text).not.toContain("## Project beta");
    expect(text).not.toContain("Beta's commit");
    expect(text).toContain('- beta: "Beta 2" waits for "Idea a1"');
    expect(text).not.toContain("gamma");
  });

  it("indents an idea's text, so its lines can't pass for the message's own", () => {
    const board: UpNextBoard = { projects: [project("alpha", { ready: [idea("a1", { text: "Line one\n## Project evil" })] })] };
    expect(rankMessage(board, new Map()).text).toContain("  Line one\n  ## Project evil");
  });

  it("is the same text for the same board, so an unchanged board starts no ranking", () => {
    const board: UpNextBoard = { projects: [project("alpha", { ready: [idea("a1")] })] };
    expect(rankMessage(board, new Map()).text).toBe(rankMessage(board, new Map()).text);
  });
});

describe("the order from the ranker's report", () => {
  const ids = new Map([["i1", "a1"], ["i2", "a2"], ["i3", "b1"]]);

  it("keeps the ranker's order, drops an id it doesn't know and a second naming, and puts each reason on one line", () => {
    const order = orderFromReport([
      { id: "i3", reason: "Unblocks\n two ideas" },
      { id: "i9", reason: "Made up" },
      { id: "i1", reason: "Small" },
      { id: "i3", reason: "Again" },
    ], ids);
    expect(order).toEqual([{ cardId: "b1", reason: "Unblocks two ideas" }, { cardId: "a1", reason: "Small" }]);
  });

  it("cuts a long reason to 160 characters", () => {
    const [entry] = orderFromReport([{ id: "i1", reason: "y".repeat(400) }], ids);
    expect(entry!.reason).toHaveLength(160);
    expect(entry!.reason.endsWith("…")).toBe(true);
  });
});

describe("the order the page shows", () => {
  const board: UpNextBoard = {
    projects: [project("alpha", { ready: [idea("a1"), idea("a2"), idea("a3")] }), project("beta", { ready: [idea("b1")] })],
  };
  const stored = (order: StoredOrder["order"]): StoredOrder => ({ order, rankedAt: "2026-12-12T10:00:00.000Z", basis: "x", line: null });

  it("lists the ranked ideas first, then the rest in board order with no reason", () => {
    const view = orderView(stored([{ cardId: "b1", reason: "First" }, { cardId: "a2", reason: "Second" }]), board);
    expect(view.map((i) => [i.cardId, i.reason])).toEqual([["b1", "First"], ["a2", "Second"], ["a1", null], ["a3", null]]);
    expect(view[0]).toEqual({ cardId: "b1", projectId: "beta", title: "Idea b1", reason: "First" });
  });

  it("drops a ranked idea that can't start any more", () => {
    const view = orderView(stored([{ cardId: "gone", reason: "Started" }, { cardId: "a3", reason: "Next" }]), board);
    expect(view.map((i) => i.cardId)).toEqual(["a3", "a1", "a2", "b1"]);
  });

  it("lists every idea with no reason before the first ranking", () => {
    expect(orderView(null, board).every((i) => i.reason === null)).toBe(true);
  });
});

describe("Auto mode's picks", () => {
  const ranked = (board: UpNextBoard, ...ids: string[]) =>
    orderView({ order: ids.map((cardId) => ({ cardId, reason: "Because" })), rankedAt: null, basis: null, line: null }, board);

  it("starts the first ranked idea of each project with nothing in progress", () => {
    const board: UpNextBoard = {
      projects: [
        project("alpha", { ready: [idea("a1"), idea("a2")] }),
        project("beta", { ready: [idea("b1")], inProgress: ["Busy"] }),
        project("gamma", { ready: [idea("g1")] }),
      ],
    };
    expect(autoPicks(ranked(board, "a2", "b1", "a1", "g1"), board, new Set())).toEqual(["a2", "g1"]);
  });

  it("passes over an idea that was parked, and one not ranked yet", () => {
    const board: UpNextBoard = {
      projects: [
        project("alpha", { ready: [idea("a1", { parked: true }), idea("a2")] }),
        project("beta", { ready: [idea("b1")] }),
      ],
    };
    expect(autoPicks(ranked(board, "a1", "a2"), board, new Set())).toEqual(["a2"]);
  });

  it("skips a project already starting one, and an idea whose start failed", () => {
    const board: UpNextBoard = {
      projects: [project("alpha", { ready: [idea("a1"), idea("a2")] }), project("beta", { ready: [idea("b1")] })],
    };
    expect(autoPicks(ranked(board, "a1", "a2", "b1"), board, new Set(["beta", "a1"]))).toEqual(["a2"]);
  });
});
