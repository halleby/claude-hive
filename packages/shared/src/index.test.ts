import { describe, expect, it } from "vitest";
import {
  LANES, NOTIFY_KINDS, NOTIFY_KIND_OF, PROJECT_COLORS, PROJECT_ICONS, canChatAbout, lanesBefore, ordinal, type ForYouKind,
} from "./index";

describe("lanes", () => {
  it("lists the ten lanes in board order", () => {
    expect(LANES.map((l) => l.id)).toEqual([
      "ideas", "refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship", "done",
    ]);
  });

  it("has no implemented flag now that every lane is built", () => {
    for (const lane of LANES) expect(lane).not.toHaveProperty("implemented");
  });

  it("lists the lanes before a lane, in board order", () => {
    expect(lanesBefore("ideas")).toEqual([]);
    expect(lanesBefore("spec")).toEqual(["ideas", "refine", "mockup"]);
    expect(lanesBefore("done")).toEqual(["ideas", "refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship"]);
  });
});

describe("project colors", () => {
  it("lists herdr's 28 unique colors in its order, every one of the 16 before them among them", () => {
    expect(PROJECT_COLORS.map((c) => c.id)).toEqual([
      "crimson", "red", "coral", "orange", "rust", "amber", "gold", "mustard", "lime", "green",
      "mint", "teal", "cyan", "aqua", "sky", "blue", "indigo", "periwinkle", "violet", "lavender",
      "purple", "magenta", "pink", "rose", "brown", "sage", "slate", "stone",
    ]);
    expect(new Set(PROJECT_COLORS.map((c) => c.id)).size).toBe(28);
    expect(new Set(PROJECT_COLORS.map((c) => c.name)).size).toBe(28);
    // Old rows keep their key (docs/changelog/2026-12-06-sixteen-project-colours.md).
    for (const id of [
      "blue", "orange", "green", "purple", "pink", "teal", "amber", "slate",
      "indigo", "sky", "lime", "rose", "red", "brown", "mint", "gold",
    ]) expect(PROJECT_COLORS.map((c) => c.id), id).toContain(id);
    for (const color of PROJECT_COLORS) expect(color.name).toBe(color.id[0]!.toUpperCase() + color.id.slice(1));
  });
});

describe("project icons", () => {
  const ids = PROJECT_ICONS.map((i) => i.id);

  it("lists the 124 icons, unique, in id order", () => {
    expect(ids).toEqual([
      "anchor", "atom", "bee", "beehive", "beer", "bird", "blocks", "book-open", "bot", "bottle", "briefcase", "bug",
      "building", "calendar", "camera", "car", "cat", "chart-bar", "chart-line", "chart-line-up", "circuit-board",
      "cloud", "code", "coffee", "compass", "cooking-pot", "cpu", "credit-card", "crown", "cube", "database", "dice",
      "dog", "drawing-tablet", "dumbbell", "file-text", "fish", "flame", "flask", "flower", "folder", "game-console",
      "gamepad", "gem", "ghost", "gift", "git-branch", "globe", "graduation-cap", "guitar", "hammer",
      "handheld-console", "headphones", "heart", "heart-pulse", "hexagon", "home", "hourglass", "inbox", "joystick",
      "kanban", "key", "laptop", "layers", "leaf", "library", "lightbulb", "list-checks", "lock", "mail", "map",
      "megaphone", "message-circle", "mic", "monitor", "mountain", "music", "package", "paintbrush", "palette",
      "party-popper", "pen-tool", "pencil", "person-standing", "pizza", "plane", "planet", "plant", "podium",
      "presentation", "printer", "puzzle", "rocket", "sailboat", "search", "server", "settings", "shapes", "shield",
      "smartphone", "smile", "sparkles", "sprout", "star", "sticky-note", "sticky-notes", "store", "stylus",
      "sunrise", "target", "tent", "terminal", "thermometer", "timer", "toolbox", "trophy", "users", "vinyl", "wand",
      "wand-sparkles", "whiteboard", "workflow", "wrench", "zap",
    ]);
    expect(new Set(ids).size).toBe(124);
    expect([...ids].sort()).toEqual(ids);
  });

  it("keeps every icon a project may hold from before herdr's set", () => {
    const before = [
      "anchor", "atom", "bee", "beer", "bird", "blocks", "book-open", "briefcase", "camera", "cat", "chart-line-up",
      "code", "coffee", "compass", "credit-card", "dumbbell", "fish", "flame", "flask", "gamepad", "gem", "globe",
      "graduation-cap", "heart", "heart-pulse", "hexagon", "inbox", "layers", "leaf", "lightbulb", "list-checks",
      "message-circle", "mountain", "music", "package", "palette", "pen-tool", "pencil", "person-standing", "plane",
      "presentation", "printer", "puzzle", "rocket", "shapes", "smartphone", "smile", "sprout", "star", "sticky-note",
      "store", "target", "terminal", "timer", "trophy", "users", "wand-sparkles", "zap",
    ];
    expect(before).toHaveLength(58);
    for (const id of before) expect(ids, id).toContain(id);
  });

  it("names each icon in sentence case, from its id", () => {
    for (const icon of PROJECT_ICONS) {
      expect(icon.name).toMatch(/^[A-Z][a-z]+( [a-z]+)*$/);
      expect(icon.name.toLowerCase()).toBe(icon.id.replace(/-/g, " "));
    }
    expect(PROJECT_ICONS.find((i) => i.id === "sticky-note")?.name).toBe("Sticky note");
  });
});

describe("ordinal", () => {
  it("names a queue place in English", () => {
    const places = [1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111, 112].map(ordinal);
    expect(places).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st", "111th", "112th"]);
  });
});

describe("notify kinds", () => {
  it("lists the seven kinds in the Settings page's order, each with a label and a description", () => {
    expect(NOTIFY_KINDS.map((k) => k.id)).toEqual(["questions", "stuck", "usage-limit", "your-turn", "ready", "chat-questions", "landed"]);
    expect(NOTIFY_KINDS[2]).toEqual({
      id: "usage-limit",
      label: "Usage limit",
      description: "The plan's usage limit stops your cards: once each time it's hit, with when it resets",
    });
    for (const kind of NOTIFY_KINDS) {
      expect(kind.label).not.toBe("");
      expect(kind.description).not.toBe("");
    }
  });

  it("puts every For you kind under one of the switches", () => {
    const forYouKinds: ForYouKind[] = [
      "question", "permission", "stuck", "your-turn", "ready", "sign-off", "review-again", "try-it", "land", "waiting",
      "plan-waits", "your-yes", "still-owed",
    ];
    const ids = NOTIFY_KINDS.map((k) => k.id);
    expect(Object.keys(NOTIFY_KIND_OF).sort()).toEqual([...forYouKinds].sort());
    for (const kind of forYouKinds) expect(ids).toContain(NOTIFY_KIND_OF[kind]);
    expect(NOTIFY_KIND_OF.question).toBe("questions");
    expect(NOTIFY_KIND_OF.waiting).toBe("stuck");
    expect(NOTIFY_KIND_OF.land).toBe("ready");
    expect(NOTIFY_KIND_OF["your-yes"]).toBe("ready");
    expect(NOTIFY_KIND_OF["still-owed"]).toBe("ready");
    // A ready brief isn't your turn to reply (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md).
    expect(NOTIFY_KIND_OF.ready).toBe("ready");
    expect(NOTIFY_KIND_OF["your-turn"]).toBe("your-turn");
  });
});

describe("canChatAbout", () => {
  const questions = [{ question: "Per printer or all?", header: "Scope", options: [], multiSelect: false }];

  it("offers Chat about this on a session's plain question", () => {
    expect(canChatAbout({ id: "q", kind: "question", questions })).toBe(true);
  });

  it("leaves it off the keeper's questions, a question asked during a review, a permission and nothing", () => {
    expect(canChatAbout({ id: "q", kind: "question", questions, issueIds: ["i1"] })).toBe(false);
    expect(canChatAbout({ id: "q", kind: "question", questions, duringReview: true })).toBe(false);
    expect(canChatAbout({ id: "p", kind: "permission", toolName: "Bash", detail: "rm -rf" })).toBe(false);
    expect(canChatAbout(null)).toBe(false);
  });
});
