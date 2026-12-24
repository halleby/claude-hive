// A card in Mockup carries its mockup folder and what the designer named, for the Board tile's Open the mockup link
// (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, The Board tile). Other lanes carry no key.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb, type CardRow } from "./db";
import { cardSummary } from "./hive";

function card(id: string, over: Partial<CardRow> = {}): Parameters<HiveDb["insertCard"]>[0] {
  return {
    id, projectId: "p", title: id, ideaTitle: id, ideaText: "An idea.", lane: "ideas", state: "needs-you",
    branch: null, worktreePath: null, brief: null, moveError: null, specPath: null,
    reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
    feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false, ...over,
  };
}

describe("cardSummary's mockup", () => {
  let db: HiveDb;
  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p", name: "repo", path: "/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  it("carries folder and current for a card in Mockup, null without a mockup", () => {
    const current = { kind: "pages" as const, page: "docs/mockups/m/index.html" };
    db.insertCard(card("m", { lane: "mockup" }));
    db.updateCard("m", { mockup: { folder: "docs/mockups/m", current, kept: null } as CardRow["mockup"] });
    db.insertCard(card("bare", { lane: "mockup" }));
    expect(cardSummary(db.getCard("m")!, null).mockup).toEqual({ folder: "docs/mockups/m", current });
    expect(cardSummary(db.getCard("bare")!, null).mockup).toBeNull();
  });

  it("carries no mockup key in another lane", () => {
    db.insertCard(card("b", { lane: "build" }));
    db.updateCard("b", { mockup: { folder: "docs/mockups/b", current: null, kept: true } as CardRow["mockup"] });
    expect("mockup" in cardSummary(db.getCard("b")!, null)).toBe(false);
  });
});
