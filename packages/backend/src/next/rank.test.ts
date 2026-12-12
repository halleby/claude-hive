// Next's pure parts (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md):
// the ranker's message, the report's order and suggestions, what the page shows, and Auto mode's picks.
import { describe, expect, it } from "vitest";
import type { NextSuggestion } from "@hive/shared";
import { parseRankReport } from "../spec/reports";
import {
  autoPicks, CHANGELOG_MAX_CHARS, changelogDetail, declinedSection, NOTE_MAX_CHARS, orderFromReport, orderView,
  rankMessage, SUGGESTIONS_PER_PROJECT, suggestionIdeaText, suggestionsFromReport, suggestionsView, type NextBoard,
  type NextProject, type RepoNotes, type StoredOrder,
} from "./rank";

const project = (id: string, over: Partial<NextProject> = {}): NextProject => ({
  id, name: id, path: `/repos/${id}`, ready: [], waiting: [], inProgress: [], landed: [], ...over,
});
const idea = (id: string, over: { parked?: boolean; text?: string } = {}) =>
  ({ id, title: `Idea ${id}`, text: over.text ?? `What ${id} does.`, parked: over.parked ?? false });
const notes = (over: Partial<RepoNotes> = {}): RepoNotes => ({
  files: [{ path: "TODO.md", text: null }, { path: "docs/TODO.md", text: null }, { path: "docs/CLAUDE_TODO.md", text: null }],
  commits: [], changelog: [], ...over,
});
const stored = (order: StoredOrder["order"], suggestions: NextSuggestion[] = []): StoredOrder =>
  ({ order, suggestions, rankedAt: "2026-12-12T10:00:00.000Z", basis: "x", line: null });

describe("the ranker's message", () => {
  it("gives each idea that can start a short id in board order, and maps it back to the card", () => {
    const card = (id: string) => ({ ...idea(id), id: `card-${id}` });
    const board: NextBoard = {
      projects: [project("alpha", { ready: [card("a1"), card("a2")] }), project("beta", { ready: [card("b1")] })],
    };
    const message = rankMessage(board, new Map());
    expect([...message.ids]).toEqual([["i1", "card-a1"], ["i2", "card-a2"], ["i3", "card-b1"]]);
    expect(message.text).toContain('- id i1: "Idea a1"');
    expect(message.text).toContain('- id i3: "Idea b1"');
    expect(message.text).not.toContain("card-"); // card ids never reach the ranker
  });

  it("gives each project a short id in board order, and maps it back to the project", () => {
    const board: NextBoard = { projects: [project("proj-alpha", { name: "alpha" }), project("proj-beta", { name: "beta" })] };
    const message = rankMessage(board, new Map());
    expect([...message.projects]).toEqual([["p1", "proj-alpha"], ["p2", "proj-beta"]]);
    expect(message.text).toContain("## Project p1: alpha");
    expect(message.text).toContain("## Project p2: beta");
    expect(message.text).not.toContain("proj-");
  });

  it("names what each project has in progress, its waiting ideas, its landed cards, its commits and its notes", () => {
    const board: NextBoard = {
      projects: [project("alpha", {
        ready: [idea("a1", { parked: true })],
        waiting: [{ title: "Phase 2", waitsFor: ["Phase 1", "The API"] }],
        inProgress: ["Phase 1"],
        landed: ["Phase 0", "The setup"],
      })],
    };
    const text = rankMessage(board, new Map([["alpha", notes({
      files: [{ path: "TODO.md", text: "- Ship the photo library" }, { path: "docs/CLAUDE_TODO.md", text: "" }],
      commits: ["Land phase 0", "Fix the build"],
    })]])).text;
    expect(text).toContain('In progress: "Phase 1".');
    expect(text).toContain("(parked once: started, then sent back to Ideas)");
    expect(text).toContain('- "Phase 2" waits for "Phase 1", "The API"');
    expect(text).toContain('Landed cards, newest first:\n- "Phase 0"\n- "The setup"');
    expect(text).toContain("Last commits on main, newest first:\n- Land phase 0\n- Fix the build");
    expect(text).toContain("TODO.md:\n<<<\n- Ship the photo library\n>>>");
    expect(text).not.toContain("docs/CLAUDE_TODO.md:"); // an empty file adds nothing
  });

  it("cuts a long notes file, and says so", () => {
    const board: NextBoard = { projects: [project("alpha", { ready: [idea("a1")] })] };
    const long = "x".repeat(NOTE_MAX_CHARS + 500);
    const text = rankMessage(board, new Map([["alpha", notes({ files: [{ path: "TODO.md", text: long }] })]])).text;
    expect(text).toContain(`${"x".repeat(NOTE_MAX_CHARS)}\n(cut here: the file goes on)`);
    expect(text).not.toContain("x".repeat(NOTE_MAX_CHARS + 1));
  });

  it("lists every project, one with nothing to start too, since its notes can list work to suggest", () => {
    const board: NextBoard = {
      projects: [
        project("alpha", { ready: [idea("a1")] }),
        project("beta", { waiting: [{ title: "Beta 2", waitsFor: ["Idea a1"] }], inProgress: ["Beta 1"] }),
        project("gamma"),
      ],
    };
    const text = rankMessage(board, new Map([["beta", notes({ commits: ["Beta's commit"] })]])).text;
    expect(text).toContain("## Project p2: beta\n\nIn progress: \"Beta 1\".\n\nIdeas that can start: none.");
    expect(text).toContain("- Beta's commit");
    expect(text).toContain('- "Beta 2" waits for "Idea a1"');
    expect(text).toContain("## Project p3: gamma");
  });

  it("gives the newest changelog entries' Detail sections, until the repo's share runs out", () => {
    const board: NextBoard = { projects: [project("alpha")] };
    const changelog = [
      { path: "docs/changelog/2026-12-12-b.md", detail: "- Not verified on a phone." },
      { path: "docs/changelog/2026-12-11-a.md", detail: "y".repeat(CHANGELOG_MAX_CHARS) },
      { path: "docs/changelog/2026-12-10-z.md", detail: "- Left out." },
    ];
    const text = rankMessage(board, new Map([["alpha", notes({ changelog })]])).text;
    expect(text).toContain(
      "Detail sections of the newest changelog entries, newest first:\ndocs/changelog/2026-12-12-b.md:\n<<<\n- Not verified on a phone.\n>>>",
    );
    expect(text).toContain("(cut here: the entry goes on)\n>>>\n(older entries left out)");
    expect(text).not.toContain("Left out.");
  });

  it("indents an idea's text, so its lines can't pass for the message's own", () => {
    const board: NextBoard = { projects: [project("alpha", { ready: [idea("a1", { text: "Line one\n## Project evil" })] })] };
    expect(rankMessage(board, new Map()).text).toContain("  Line one\n  ## Project evil");
  });

  it("is the same text for the same board, so an unchanged board starts no ranking", () => {
    const board: NextBoard = { projects: [project("alpha", { ready: [idea("a1")] })] };
    expect(rankMessage(board, new Map()).text).toBe(rankMessage(board, new Map()).text);
  });
});

describe("a changelog entry's Detail section", () => {
  it("is the text under ## Detail, up to the next ## heading", () => {
    const entry = "# Title\n\nLead.\n\n## Detail\n- Rejected X.\n- Not verified: Y.\n\n## Other\nNot this.";
    expect(changelogDetail(entry)).toBe("- Rejected X.\n- Not verified: Y.");
  });

  it("is empty when the entry has none", () => {
    expect(changelogDetail("# Title\n\nLead only.")).toBe("");
  });
});

describe("the declined suggestions after the message", () => {
  it("names each by its project's short id, and leaves out a project that's gone", () => {
    const projects = new Map([["p1", "alpha"], ["p2", "beta"]]);
    const text = declinedSection([
      { projectId: "beta", title: "Export to CSV", at: "x" },
      { projectId: "gone", title: "Old", at: "x" },
    ], projects);
    expect(text).toContain("## Suggestions the person declined");
    expect(text).toContain('- p2: "Export to CSV"');
    expect(text).not.toContain("Old");
  });

  it("is nothing when nothing was declined", () => {
    expect(declinedSection([], new Map([["p1", "alpha"]]))).toBe("");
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

describe("the suggestions from the ranker's report", () => {
  const projects = new Map([["p1", "alpha"], ["p2", "beta"]]);
  const board: NextBoard = {
    projects: [
      project("alpha", {
        ready: [idea("a1")], waiting: [{ title: "Phase 2", waitsFor: ["x"] }], inProgress: ["Busy card"], landed: ["Done card"],
      }),
      project("beta"),
    ],
  };
  const suggestion = (project: string, title: string, over: Partial<{ text: string; source: string }> = {}) =>
    ({ project, title, text: over.text ?? `Do ${title}.`, source: over.source ?? `TODO.md: ${title}` });
  let n = 0;
  const newId = () => `s${++n}`;

  it("keeps each with its project, in board order, with a new id", () => {
    n = 0;
    const out = suggestionsFromReport([suggestion("p2", "Beta work"), suggestion("p1", "Alpha work")], projects, board, [], [], newId);
    expect(out).toEqual([
      { id: "s1", projectId: "alpha", title: "Alpha work", text: "Do Alpha work.", source: "TODO.md: Alpha work" },
      { id: "s2", projectId: "beta", title: "Beta work", text: "Do Beta work.", source: "TODO.md: Beta work" },
    ]);
  });

  it("drops one in a project it doesn't know, and one with no title or no text", () => {
    const out = suggestionsFromReport([
      suggestion("p9", "Lost"), suggestion("p1", "  "), suggestion("p1", "No text", { text: " " }),
    ], projects, board, [], [], newId);
    expect(out).toEqual([]);
  });

  it("drops one that is the same as an idea, a waiting idea, a card in progress or a landed card, case and punctuation aside", () => {
    const out = suggestionsFromReport([
      suggestion("p1", "idea A1"), suggestion("p1", "Phase 2!"), suggestion("p1", "busy card"), suggestion("p1", "Done-card"),
      suggestion("p1", "New work"),
    ], projects, board, [], [], newId);
    expect(out.map((s) => s.title)).toEqual(["New work"]);
  });

  it("drops one you declined, and a second of the same work", () => {
    const out = suggestionsFromReport([suggestion("p2", "Export to CSV"), suggestion("p2", "New"), suggestion("p2", "new.")],
      projects, board, [{ projectId: "beta", title: "Export to csv", at: "x" }], [], newId);
    expect(out.map((s) => s.title)).toEqual(["New"]);
  });

  it(`keeps at most ${SUGGESTIONS_PER_PROJECT} per project, the ranker's first`, () => {
    const out = suggestionsFromReport(["One", "Two", "Three", "Four"].map((t) => suggestion("p2", t)), projects, board, [], [], newId);
    expect(out.map((s) => s.title)).toEqual(["One", "Two", "Three"]);
  });

  it("keeps the id of the same suggestion made before, so a press meanwhile still finds it", () => {
    const before: NextSuggestion[] = [{ id: "kept", projectId: "beta", title: "Export to CSV", text: "Old.", source: "x" }];
    const [out] = suggestionsFromReport([suggestion("p2", "export to CSV", { text: "New text." })], projects, board, [], before, newId);
    expect(out).toMatchObject({ id: "kept", title: "export to CSV", text: "New text." });
  });

  it("puts a title and a source on one line, cut to 120 and 160 characters", () => {
    const [out] = suggestionsFromReport([suggestion("p2", "T\n".repeat(100), { source: "s ".repeat(200) })],
      projects, board, [], [], newId);
    expect(out!.title.length).toBeLessThanOrEqual(120);
    expect(out!.title).not.toContain("\n");
    expect(out!.source).toHaveLength(160);
  });
});

describe("the suggestions the page shows", () => {
  it("lists those of projects still on the board, in board order", () => {
    const board: NextBoard = { projects: [project("alpha"), project("beta")] };
    const s = (id: string, projectId: string): NextSuggestion => ({ id, projectId, title: id, text: "t", source: "s" });
    const view = suggestionsView(stored([], [s("b", "beta"), s("g", "gone"), s("a", "alpha")]), board);
    expect(view.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("is empty before the first ranking", () => {
    expect(suggestionsView(null, { projects: [project("alpha")] })).toEqual([]);
  });
});

describe("the idea Add makes of a suggestion", () => {
  it("has the suggestion's text, then where it was found", () => {
    expect(suggestionIdeaText({ text: "Export the list as CSV.", source: "docs/TODO.md: Export to CSV" }))
      .toBe("Export the list as CSV.\n\nNext suggested this, from docs/TODO.md: Export to CSV");
  });
});

describe("the ranker's report", () => {
  it("reads the order and the suggestions", () => {
    expect(parseRankReport({
      status: "done", blockedReason: null,
      order: [{ id: "i1", reason: "First" }],
      suggestions: [{ project: "p1", title: " Export ", text: "Do it.", source: "TODO.md: Export" }],
    })).toEqual({
      status: "done",
      order: [{ id: "i1", reason: "First" }],
      suggestions: [{ project: "p1", title: "Export", text: "Do it.", source: "TODO.md: Export" }],
    });
  });

  it("drops a suggestion that isn't four strings, and keeps the order", () => {
    const report = parseRankReport({
      status: "done", blockedReason: null, order: [{ id: "i1", reason: "First" }],
      suggestions: [{ project: "p1", title: "No source", text: "x" }, "junk"],
    });
    expect(report).toEqual({ status: "done", order: [{ id: "i1", reason: "First" }], suggestions: [] });
  });
});

describe("the order the page shows", () => {
  const board: NextBoard = {
    projects: [project("alpha", { ready: [idea("a1"), idea("a2"), idea("a3")] }), project("beta", { ready: [idea("b1")] })],
  };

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
  const ranked = (board: NextBoard, ...ids: string[]) =>
    orderView({ order: ids.map((cardId) => ({ cardId, reason: "Because" })), suggestions: [], rankedAt: null, basis: null, line: null }, board);

  it("starts the first ranked idea of each project with nothing in progress", () => {
    const board: NextBoard = {
      projects: [
        project("alpha", { ready: [idea("a1"), idea("a2")] }),
        project("beta", { ready: [idea("b1")], inProgress: ["Busy"] }),
        project("gamma", { ready: [idea("g1")] }),
      ],
    };
    expect(autoPicks(ranked(board, "a2", "b1", "a1", "g1"), board, new Set())).toEqual(["a2", "g1"]);
  });

  it("passes over an idea that was parked, and one not ranked yet", () => {
    const board: NextBoard = {
      projects: [
        project("alpha", { ready: [idea("a1", { parked: true }), idea("a2")] }),
        project("beta", { ready: [idea("b1")] }),
      ],
    };
    expect(autoPicks(ranked(board, "a1", "a2"), board, new Set())).toEqual(["a2"]);
  });

  it("skips a project already starting one, and an idea whose start failed", () => {
    const board: NextBoard = {
      projects: [project("alpha", { ready: [idea("a1"), idea("a2")] }), project("beta", { ready: [idea("b1")] })],
    };
    expect(autoPicks(ranked(board, "a1", "a2", "b1"), board, new Set(["beta", "a1"]))).toEqual(["a2"]);
  });
});
