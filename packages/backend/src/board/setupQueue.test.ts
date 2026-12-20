// The setup queue's order (docs/specs/2026-12-18-worktree-setups-take-turns.md, The pump).
import { describe, expect, it } from "vitest";
import type { Lane } from "@hive/shared";
import { setupOrder, setupPlaces } from "./setupQueue";

const c = (id: string, lane: Lane, setupTicket: number | null) => ({ id, lane, setupTicket });

describe("setupOrder", () => {
  it("puts a card in Build, Check or Try it before an earlier ticket in Refine", () => {
    const order = setupOrder([c("refine", "refine", 1), c("mockup", "mockup", 2), c("tryit", "tryit", 3)]);
    expect(order.map((x) => x.id)).toEqual(["tryit", "refine", "mockup"]);
  });

  it("goes by ticket inside each group", () => {
    const order = setupOrder([
      c("check", "check", 9), c("spec", "spec", 4), c("build", "build", 7), c("refine", "refine", 2), c("tryit", "tryit", 8),
    ]);
    expect(order.map((x) => x.id)).toEqual(["build", "tryit", "check", "refine", "spec"]);
  });

  it("sorts a card in Plan or Ship with the cards in Refine", () => {
    const order = setupOrder([c("ship", "ship", 3), c("refine", "refine", 2), c("plan", "plan", 1), c("build", "build", 5)]);
    expect(order.map((x) => x.id)).toEqual(["build", "plan", "refine", "ship"]);
  });

  it("leaves out a card with no ticket", () => {
    const order = setupOrder([c("running", "build", null), c("waits", "refine", 3), c("idea", "ideas", null)]);
    expect(order.map((x) => x.id)).toEqual(["waits"]);
  });

  it("doesn't change the list it's given", () => {
    const cards = [c("refine", "refine", 1), c("tryit", "tryit", 2)];
    setupOrder(cards);
    expect(cards.map((x) => x.id)).toEqual(["refine", "tryit"]);
  });
});

describe("setupPlaces", () => {
  it("gives each waiting card its place, 1 first, and none to a card with no ticket", () => {
    const places = setupPlaces([c("a", "refine", 1), c("b", "refine", 2), c("t", "tryit", 3), c("x", "build", null)]);
    expect([...places]).toEqual([["t", 1], ["a", 2], ["b", 3]]);
  });
});
