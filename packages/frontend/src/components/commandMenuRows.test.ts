// The command menu's rows and matcher: what it lists for the field's words, and in which order.
import { describe, expect, it } from "vitest";
import type { BoardResponse, CardSummary, ProjectSummary } from "@hive/shared";
import {
  CARD_LIMIT, NEEDS_YOU_LIMIT, canPause, canResume, cardWhere, holdRows, matches, menuRows, queryWords, rankOf,
  type MenuInput, type MenuResult,
} from "./commandMenuRows";

const project = (id: string, name: string): ProjectSummary => ({
  id, name, path: `/r/${id}`, trustWarning: false, notify: true, color: "blue", icon: "anchor",
});
const card = (
  id: string,
  title: string,
  lane: CardSummary["lane"],
  state: CardSummary["state"] = "working",
  over: Partial<CardSummary> = {},
): CardSummary => ({
  id, projectId: "p1", title, lane, state, moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [], ...over,
});
const PAUSED = { since: "2026-12-25T10:00:00Z", stopped: null, leftQueue: false };
const DROPPED = { at: "2026-12-25T10:00:00Z", from: "check" as const, branchesGone: null };

const flux = project("p1", "flux");
const hive = project("p2", "hive");
const boardOf = (cards: CardSummary[], projects = [flux, hive]): BoardResponse => ({ projects, cards, chats: [] });
const input = (board: BoardResponse | null, over: Partial<MenuInput> = {}): MenuInput => ({
  board, phone: false, restart: true, layout: "tightened", theme: "system", ...over,
});

const groupOf = (result: MenuResult, id: string) => result.groups.find((group) => group.id === id);
const labels = (result: MenuResult, id: string) => (groupOf(result, id)?.rows ?? []).map((row) => row.label);

describe("the matcher", () => {
  it("splits the field on spaces, in lower case", () => {
    expect(queryWords("  Fix   THE printer ")).toEqual(["fix", "the", "printer"]);
    expect(queryWords("   ")).toEqual([]);
  });

  it("matches when every word is found, case ignored", () => {
    expect(matches("Printer font size flux Build Working", ["font", "FLUX".toLowerCase()])).toBe(true);
    expect(matches("Printer font size", ["font", "slider"])).toBe(false);
    expect(matches("anything", [])).toBe(true);
  });

  it("ranks a label the words start over one whose words they start, over the rest", () => {
    expect(rankOf("Board", ["bo"])).toBe(0);
    expect(rankOf("Printer font size", ["printer", "font"])).toBe(0);
    expect(rankOf("Role prompts", ["pro"])).toBe(1);
    expect(rankOf("Chat · flux", ["flux"])).toBe(1);
    expect(rankOf("Layout: Top bar", ["top", "ba"])).toBe(1);
    expect(rankOf("Dashboard", ["board"])).toBe(2);
  });

  it("lists the best fit first, and keeps the source order among rows that fit equally", () => {
    const result = menuRows("s", input(boardOf([])));
    // Settings and Stats start with it; Projects, Usage and Role prompts only hold it.
    expect(labels(result, "pages")).toEqual(["Settings", "Stats", "Projects", "Usage", "Role prompts"]);
  });
});

describe("cards", () => {
  const cards = [
    card("d", "Print queue", "done", "working"),
    card("i", "Print preview", "ideas", "working"),
    card("b", "Print dialog", "build", "working"),
    card("n", "Print margins", "refine", "needs-you"),
    card("s", "Print to file", "check", "stopped"),
    card("x", "Reprint a label", "spec", "needs-you"),
    card("z", "Export", "plan", "working"),
  ];

  it("puts cards that need you or have stopped first, then those in progress, ideas, then landed ones", () => {
    const result = menuRows("print", input(boardOf(cards)));
    // "Reprint a label" needs you, but the word only sits inside it: the rank comes before the state.
    expect(labels(result, "cards")).toEqual([
      "Print margins", "Print to file", "Print dialog", "Print preview", "Print queue", "Reprint a label",
    ]);
    expect(result.cardsMatched).toBe(6);
    expect(result.cardsShown).toBe(6);
  });

  it("finds a card by its project, its lane and its state in words, in every project", () => {
    const other = card("o", "Dark theme", "build", "working", { projectId: "p2" });
    const all = boardOf([...cards, other]);
    expect(labels(menuRows("hive", input(all)), "cards")).toEqual(["Dark theme"]);
    expect(labels(menuRows("stopped", input(all)), "cards")).toEqual(["Print to file"]);
    expect(labels(menuRows("plan export", input(all)), "cards")).toEqual(["Export"]);
    expect(labels(menuRows("nothing-like-it", input(all)), "cards")).toEqual([]);
  });

  it("says where a card is with its state in words, and marks only needs you and stopped", () => {
    expect(cardWhere(card("a", "A", "build", "working"))).toBe("Build · Working");
    expect(cardWhere(card("a", "A", "tryit", "needs-you"))).toBe("Try it · Needs you");
    expect(cardWhere(card("a", "A", "plan", "paused", { paused: PAUSED }))).toBe("Plan · Paused");
    expect(cardWhere(card("a", "A", "ideas"))).toBe("Ideas");
    expect(cardWhere(card("a", "A", "done"))).toBe("Done");
    expect(cardWhere(card("a", "A", "done", "working", { dropped: DROPPED }))).toBe("Dropped");

    const rows = groupOf(menuRows("print", input(boardOf(cards))), "cards")!.rows;
    const tones = rows.map((row) => (row.kind === "card" ? row.tone : "-"));
    expect(tones).toEqual(["needs-you", "stopped", null, null, null, "needs-you"]);
    const first = rows[0]!;
    expect(first.kind === "card" && first.to).toBe("/cards/n");
    expect(first.kind === "card" && first.project).toEqual(flux);
  });

  it(`shows at most ${CARD_LIMIT} cards, and says how many matched`, () => {
    const many = Array.from({ length: 57 }, (_, at) => card(`c${at}`, `Card ${at}`, "build"));
    const result = menuRows("card", input(boardOf(many)));
    expect(groupOf(result, "cards")!.rows).toHaveLength(CARD_LIMIT);
    expect(result.cardsShown).toBe(30);
    expect(result.cardsMatched).toBe(57);
    // The projects, pages and actions aren't cut.
    expect(labels(menuRows("o", input(boardOf(many))), "pages")).toEqual(["Home", "Board", "Projects", "Computer", "Role prompts"]);
  });
});

describe("projects and pages", () => {
  it("offers each project's page, Chat and Ideas, in the board's order", () => {
    const result = menuRows("flux", input(boardOf([])));
    const rows = groupOf(result, "projects")!.rows;
    expect(rows.map((row) => row.label)).toEqual(["flux", "Chat · flux", "Ideas · flux"]);
    expect(rows.map((row) => row.kind === "project" && row.to)).toEqual(["/projects/p1", "/projects/p1/chat", "/projects/p1/ideas"]);
    expect(labels(menuRows("ideas", input(boardOf([]))), "projects")).toEqual(["Ideas · flux", "Ideas · hive"]);
  });

  it("jumps to every page by its name", () => {
    const pages = groupOf(menuRows("", input(null)), "pages")!.rows;
    expect(pages.map((row) => row.kind === "page" && `${row.label} ${row.to}`)).toEqual([
      "Home /", "Board /board", "Next /next", "Projects /projects", "Usage /usage", "Computer /computer",
      "Settings /settings", "Role prompts /roles", "Stats /stats", "Bin /bin",
    ]);
  });
});

describe("the empty field", () => {
  const waiting = Array.from({ length: 10 }, (_, at) => card(`w${at}`, `Waiting ${at}`, "refine", at % 2 ? "stopped" : "needs-you"));
  const others = [card("b", "Busy", "build", "working"), card("i", "An idea", "ideas"), card("d", "Landed", "done")];

  it("lists the cards that need you, at most eight in the board's order, then the pages, then the actions", () => {
    const result = menuRows("", input(boardOf([others[0]!, ...waiting, others[1]!, others[2]!])));
    expect(result.groups.map((group) => [group.id, group.label])).toEqual([
      ["needs-you", "Needs you"], ["pages", "Pages"], ["actions", "Actions"],
    ]);
    expect(labels(result, "needs-you")).toEqual(waiting.slice(0, NEEDS_YOU_LIMIT).map((one) => one.title));
    expect(labels(result, "actions")).toEqual([
      "New idea", "Layout: Top bar", "Layout: Rail", "Layout: Workbench", "Theme: Light", "Theme: Dark",
      "Theme: Match system", "Restart and update",
    ]);
  });

  it("counts an idea whose cards are on main as one that needs you", () => {
    const ready = card("r", "Phase 2", "ideas", "working", {
      waitsFor: [{ id: "x", title: "Phase 1", lane: "done", project: null }],
    });
    expect(labels(menuRows("", input(boardOf([ready]))), "needs-you")).toEqual(["Phase 2"]);
  });

  it("draws no Needs you group with nothing waiting, or before the board answers, and no projects", () => {
    expect(menuRows("", input(boardOf(others))).groups.map((group) => group.id)).toEqual(["pages", "actions"]);
    expect(menuRows("  ", input(null)).groups.map((group) => group.id)).toEqual(["pages", "actions"]);
  });

  it("marks the layout and the theme the page is in, leaves the layouts out at phone width, and Restart and update where it isn't offered", () => {
    const rows = groupOf(menuRows("", input(null, { layout: "rail", theme: "dark" })), "actions")!.rows;
    const current = rows.filter((row) => (row.kind === "layout" || row.kind === "theme") && row.current).map((row) => row.label);
    expect(current).toEqual(["Layout: Rail", "Theme: Dark"]);
    expect(labels(menuRows("", input(null, { phone: true, restart: false })), "actions")).toEqual([
      "New idea", "Theme: Light", "Theme: Dark", "Theme: Match system",
    ]);
  });
});

describe("actions", () => {
  const cards = [
    card("b", "Printer font", "build", "working"),
    card("n", "Label overlap", "tryit", "needs-you"),
    card("p", "Parked plan", "plan", "paused", { paused: PAUSED }),
    card("q", "Queued card", "ship", "working", { queuePlace: 2 }),
    card("l", "Landing card", "ship", "working", { landing: true }),
    card("i", "An idea", "ideas"),
    card("d", "Landed", "done"),
  ];

  it("offers Pause for a card from Refine through Ship that isn't paused, queued or landing, and Resume for a paused one", () => {
    expect(cards.filter(canPause).map((one) => one.id)).toEqual(["b", "n"]);
    expect(cards.filter(canResume).map((one) => one.id)).toEqual(["p"]);
  });

  it("lists the actions first once the first word asks for Pause or Resume, and the cards first before that", () => {
    const ids = (query: string) => menuRows(query, input(boardOf(cards))).groups.map((group) => group.id);
    // "pa" also starts "Parked plan": the cards lead, and the Pause rows stand under Actions.
    expect(ids("pa")[0]).toBe("cards");
    expect(ids("pa").at(-1)).toBe("actions");
    // Three letters and on ask for the action, so Enter runs Pause, not a paused card whose state word matches.
    expect(ids("pau")[0]).toBe("actions");
    expect(ids("pause printer")[0]).toBe("actions");
    expect(ids("res")[0]).toBe("actions");
    // A word that starts neither name never moves them.
    expect(ids("print")[0]).toBe("cards");
  });

  it("shows Pause and Resume only when the first word starts their name", () => {
    expect(holdRows(["p"], cards).map((row) => row.label)).toEqual(["Pause “Printer font”", "Pause “Label overlap”"]);
    expect(holdRows(["pause"], cards).map((row) => row.kind)).toEqual(["pause", "pause"]);
    expect(holdRows(["r"], cards).map((row) => row.label)).toEqual(["Resume “Parked plan”"]);
    expect(holdRows(["resume"], cards).map((row) => row.card.id)).toEqual(["p"]);
    // Not the first word, not a start of either name, or nothing typed.
    expect(holdRows(["printer", "pause"], cards)).toEqual([]);
    expect(holdRows(["pausing"], cards)).toEqual([]);
    expect(holdRows(["ause"], cards)).toEqual([]);
    expect(holdRows([], cards)).toEqual([]);
  });

  it("narrows Pause and Resume by the words after the first, in the card's title", () => {
    expect(holdRows(["pa", "label"], cards).map((row) => row.card.id)).toEqual(["n"]);
    expect(holdRows(["pause", "font", "printer"], cards).map((row) => row.card.id)).toEqual(["b"]);
    expect(holdRows(["pause", "flux"], cards)).toEqual([]);
    expect(holdRows(["res", "plan"], cards).map((row) => row.card.id)).toEqual(["p"]);
  });

  it("lists them among the actions whatever their case, after New idea's own row", () => {
    expect(labels(menuRows("PAUSE label", input(boardOf(cards))), "actions")).toEqual([
      "Pause “Label overlap”", "New idea: “PAUSE label”",
    ]);
    expect(labels(menuRows("re", input(boardOf(cards))), "actions")).toEqual([
      "Resume “Parked plan”", "Restart and update", "New idea: “re”",
    ]);
    // An empty field never offers them.
    expect(labels(menuRows("", input(boardOf(cards))), "actions").some((label) => /^(Pause|Resume)/.test(label))).toBe(false);
  });

  it("always ends with New idea for the words as typed, and keeps the plain New idea where it matches", () => {
    const result = menuRows("  new   idea ", input(boardOf([])));
    const rows = groupOf(result, "actions")!.rows;
    expect(rows.map((row) => row.label)).toEqual(["New idea", "New idea: “new idea”"]);
    expect(rows.map((row) => row.kind === "new-idea" && row.title)).toEqual([null, "new idea"]);
    const none = menuRows("zzz", input(null));
    expect(none.groups.map((group) => group.id)).toEqual(["actions"]);
    expect(labels(none, "actions")).toEqual(["New idea: “zzz”"]);
  });

  it("matches a layout and a theme by their names", () => {
    expect(labels(menuRows("rail", input(null)), "actions")).toEqual(["Layout: Rail", "New idea: “rail”"]);
    expect(labels(menuRows("theme d", input(null)), "actions")).toEqual(["Theme: Dark", "New idea: “theme d”"]);
  });
});

describe("what the list leaves out", () => {
  it("says how many cards need you when the empty field lists only the first eight", () => {
    const waiting = Array.from({ length: 10 }, (_, at) => card(`w${at}`, `Waiting ${at}`, "refine", "needs-you"));
    const cut = menuRows("", input(boardOf(waiting)));
    expect(cut.cardsShown).toBe(NEEDS_YOU_LIMIT);
    expect(cut.cardsMatched).toBe(10);
    const whole = menuRows("", input(boardOf(waiting.slice(0, 3))));
    expect([whole.cardsShown, whole.cardsMatched]).toEqual([3, 3]);
  });

  it("has no New idea and no Restart and update on a page with no header, which draws them", () => {
    const bare = { header: false };
    expect(labels(menuRows("", input(null, bare)), "actions")).toEqual([
      "Layout: Top bar", "Layout: Rail", "Layout: Workbench", "Theme: Light", "Theme: Dark", "Theme: Match system",
    ]);
    expect(labels(menuRows("new idea", input(null, bare)), "actions")).toEqual([]);
    expect(labels(menuRows("restart", input(null, bare)), "actions")).toEqual([]);
    expect(labels(menuRows("rail", input(null, bare)), "actions")).toEqual(["Layout: Rail"]);
    // Pause and Resume are the hive's own calls, so they stay.
    const paused = card("p", "Parked plan", "plan", "paused", { paused: PAUSED });
    expect(labels(menuRows("resume", input(boardOf([paused]), bare)), "actions")).toEqual(["Resume “Parked plan”"]);
  });
});
