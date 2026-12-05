// A tile's coupon track strikes a skipped lane through as the card page's does
// (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md): `cardSummary` fills `CardSummary.skipped` from the
// card's row with the shared rule, so the board, Home and every `card.updated` carry it.
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Lane } from "@hive/shared";
import { HiveDb } from "./db";
import { cardSummary } from "./hive";

describe("cardSummary's skipped lanes", () => {
  let db: HiveDb;

  beforeEach(() => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "repo", path: tmpdir(), trustWarning: false, color: "blue", icon: "anchor", notify: true });
  });
  afterEach(() => db.close());

  const card = (id: string, lane: Lane) => {
    db.insertCard({
      id, projectId: "p1", title: "Font", ideaTitle: "Font", ideaText: "x", lane, state: "needs-you",
      branch: null, worktreePath: null, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
      reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null,
      appStopped: false, landing: null, landed: null, shipAfterCheck: false,
    });
    return db.getCard(id)!;
  };

  it("names Mockup for a card past it that never had a mockup", () => {
    for (const lane of ["spec", "build", "tryit", "done"] as const) {
      expect(cardSummary(card(`c-${lane}`, lane), null).skipped).toEqual(["mockup"]);
    }
  });

  it("names none for a card that went through Mockup", () => {
    card("c1", "build");
    db.updateCard("c1", { mockup: { folder: "docs/mockups/font", current: null, kept: false } });
    expect(cardSummary(db.getCard("c1")!, null).skipped).toEqual([]);
  });

  it("names none before or in Mockup", () => {
    for (const lane of ["ideas", "refine", "mockup"] as const) {
      expect(cardSummary(card(`c-${lane}`, lane), null).skipped).toEqual([]);
    }
  });

  it("names the lanes the card's route leaves out, except one it has a visit to", () => {
    card("c1", "build");
    db.updateCard("c1", { route: { route: "spec", reason: "Small.", skip: ["check", "tryit"] } });
    expect(cardSummary(db.getCard("c1")!, null).skipped).toEqual(["mockup", "check", "tryit"]);
    expect(cardSummary(db.getCard("c1")!, null, null, null, ["check"]).skipped).toEqual(["mockup", "tryit"]);
  });
});
