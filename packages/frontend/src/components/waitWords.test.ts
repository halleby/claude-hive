// The paused card's words (docs/specs/2026-12-04-pause-a-card.md, The page): the chat's Hive lines and the lane bar's note.
import { describe, expect, it } from "vitest";
import { resetWords } from "@hive/shared";
import { pausedBarNote, pausedChatLines, pausedLine } from "./waitWords";

const since = new Date().toISOString();
const at = resetWords(since);
const paused = (over: { stopped?: string | null; leftQueue?: boolean } = {}) =>
  ({ since, stopped: over.stopped ?? null, leftQueue: over.leftQueue ?? false });

describe("a paused card's words", () => {
  it("says since when, in the reset's words", () => {
    expect(pausedLine(since)).toBe(`Paused since ${at}`);
  });

  it("draws the chat's lines where they apply", () => {
    expect(pausedChatLines({ paused: paused({ stopped: "developer" }), lane: "build", appStopped: false })).toEqual([
      `You paused the card at ${at}.`,
      "The developer's turn stopped. Resume runs it again in the same session.",
    ]);
    expect(pausedChatLines({ paused: paused(), lane: "tryit", appStopped: false })).toEqual([
      `You paused the card at ${at}.`, "Its app stopped.",
    ]);
    expect(pausedChatLines({ paused: paused({ leftQueue: true }), lane: "ship", appStopped: false })).toEqual([
      `You paused the card at ${at}.`, "It left the Land on main queue, and the cards behind it moved up.",
    ]);
    expect(pausedChatLines({ paused: null, lane: "build", appStopped: false })).toEqual([]);
  });

  it("doesn't say Resume runs a turn that waited on a question: your answer starts it", () => {
    const question = { id: "q", kind: "question", questions: [] };
    expect(pausedChatLines({ paused: paused({ stopped: "product owner" }), lane: "refine", appStopped: false, pending: question }))
      .toEqual([`You paused the card at ${at}.`]);
    expect(pausedBarNote({ paused: paused({ stopped: "product owner" }), lane: "refine", appStopped: false, pending: question as never }))
      .toBe("Its question asks you again when you resume.");
  });

  it("gives the lane bar's note the first that holds", () => {
    expect(pausedBarNote({ paused: paused(), lane: "tryit", appStopped: false, pending: null })).toBe("Its app is stopped. Resume starts it again.");
    expect(pausedBarNote({ paused: paused(), lane: "tryit", appStopped: true, pending: null })).toBe("Nothing runs until you resume.");
    expect(pausedBarNote({ paused: paused({ leftQueue: true }), lane: "ship", appStopped: false, pending: null })).toBe("It left the Land on main queue.");
    expect(pausedBarNote({ paused: null, lane: "build", appStopped: false, pending: null })).toBeNull();
  });
});
